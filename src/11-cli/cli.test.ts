import { describe, expect, expectTypeOf, test } from "vitest";
import { countByLabel, formatTable, NO_LABEL } from "./aggregate.ts";
import { type Deps, ExitCode, parseOptions, run, UsageError } from "./cli.ts";
import { type Fetch, type Issue, issuesUrl, lastPageOf } from "./github.ts";
import { mapWithConcurrency } from "./limit.ts";

function issue(number: number, labels: string[], pr = false): Issue {
  return {
    number,
    title: `issue ${number}`,
    labels: labels.map((name) => ({ name })),
    ...(pr ? { pull_request: {} } : {}),
  };
}

// GitHub の /repos/{owner}/{repo}/issues を真似る偽の fetch。ページごとに issue を返し、Link ヘッダを付ける。
function fakeGitHub(pages: Issue[][], opts: { delayMs?: number } = {}) {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  let inFlight = 0;
  let maxInFlight = 0;

  const fetch: Fetch = async (url, init) => {
    calls.push({ url, headers: init.headers });
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    try {
      await sleep(opts.delayMs ?? 0, init.signal);
      const page = Number(new URL(url).searchParams.get("page"));
      const body = pages[page - 1];
      if (body === undefined) {
        return Response.json({ message: "Not Found" }, { status: 404, statusText: "Not Found" });
      }
      const last = new URL(url);
      last.searchParams.set("page", String(pages.length));
      return Response.json(body, { headers: { link: `<${last}>; rel="last"` } });
    } finally {
      inFlight -= 1;
    }
  };

  return { fetch, calls, maxInFlight: () => maxInFlight };
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });
}

function deps(fetch: Fetch, overrides: Partial<Deps> = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const d: Deps = {
    fetch,
    stdout: (t) => out.push(t),
    stderr: (t) => err.push(t),
    env: {},
    signal: new AbortController().signal,
    ...overrides,
  };
  return { deps: d, stdout: () => out.join(""), stderr: () => err.join("") };
}

describe("引数のパース（util.parseArgs）", () => {
  test("既定値", () => {
    expect(parseOptions(["o-okn/ts-catchup"])).toEqual({
      owner: "o-okn",
      repo: "ts-catchup",
      state: "open",
      concurrency: 4,
      timeoutMs: 30000,
      maxPages: 10,
    });
  });

  test("オプションを読む", () => {
    expect(
      parseOptions(["--state", "all", "--concurrency=2", "--max-pages", "3", "a/b"]),
    ).toMatchObject({ state: "all", concurrency: 2, maxPages: 3 });
    expect(parseOptions(["-h"])).toBe("help");
  });

  test.each([
    [[], "<owner/repo> を 1 つ指定する"],
    [["a"], "<owner/repo> の形ではない"],
    [["a/b/c"], "<owner/repo> の形ではない"],
    [["--state", "draft", "a/b"], "--state は"],
    [["--concurrency", "0", "a/b"], "--concurrency は 1〜"],
    [["--timeout", "1.5", "a/b"], "--timeout は 1〜2147483647 の整数"],
    [["--timeout", "3000000000", "a/b"], "--timeout は 1〜2147483647 の整数"],
    [["--verbose", "a/b"], "Unknown option '--verbose'"],
  ])("%j は UsageError", (argv, message) => {
    expect(() => parseOptions(argv)).toThrow(UsageError);
    expect(() => parseOptions(argv)).toThrow(message);
  });
});

describe("集計", () => {
  test("ラベルごとに数え、多い順、同数なら名前順。pull request は除く", () => {
    const rows = countByLabel([
      issue(1, ["bug"]),
      issue(2, ["bug", "docs"]),
      issue(3, []),
      issue(4, ["docs"]),
      issue(5, ["bug"], true),
      issue(6, ["a-first"]),
    ]);

    expect(rows).toEqual([
      { label: "bug", count: 2 },
      { label: "docs", count: 2 },
      { label: NO_LABEL, count: 1 },
      { label: "a-first", count: 1 },
    ]);
  });

  test("表にする", () => {
    expect(formatTable([{ label: "bug", count: 2 }], 3)).toBe("bug        2\ntotal      3\n");
  });

  test("Link ヘッダから最後のページを読む", () => {
    const link =
      '<https://api.github.com/repositories/1/issues?page=2>; rel="next", <https://api.github.com/repositories/1/issues?page=7>; rel="last"';
    expect(lastPageOf(link, 1)).toBe(7);
    expect(lastPageOf(null, 3)).toBe(3);
  });

  test("URL を組み立てる", () => {
    expect(
      issuesUrl({ owner: "o-okn", repo: "ts-catchup", state: "all", page: 2, perPage: 100 }),
    ).toBe("https://api.github.com/repos/o-okn/ts-catchup/issues?state=all&per_page=100&page=2");
  });
});

describe("並行数の制限", () => {
  test("同時に動く数が limit を超えず、結果は入力の順に並ぶ", async () => {
    let inFlight = 0;
    let max = 0;
    const result = await mapWithConcurrency([30, 10, 20, 5, 15], 2, async (ms) => {
      inFlight += 1;
      max = Math.max(max, inFlight);
      await new Promise((r) => setTimeout(r, ms));
      inFlight -= 1;
      return ms * 2;
    });

    expect(result).toEqual([60, 20, 40, 10, 30]);
    expect(max).toBe(2);
  });

  test("戻り値の型は fn の戻り値の配列", async () => {
    const result = mapWithConcurrency(["a"], 1, async (s) => s.length);
    expectTypeOf(result).toEqualTypeOf<Promise<number[]>>();
    await result;
  });
});

describe("run", () => {
  const pages = [
    [issue(1, ["bug"]), issue(2, ["docs"])],
    [issue(3, ["bug"]), issue(4, [], true)],
    [issue(5, [])],
    [issue(6, ["bug"])],
  ];

  test("全ページを並行数を制限して取得し、ラベルごとに数える", async () => {
    const gh = fakeGitHub(pages, { delayMs: 5 });
    const { deps: d, stdout, stderr } = deps(gh.fetch);

    const code = await run(["--concurrency", "2", "o-okn/ts-catchup"], d);

    expect(code).toBe(ExitCode.ok);
    expect(stderr()).toBe("");
    expect(stdout()).toBe(
      ["bug          3", "(ラベルなし)      1", "docs         1", "total        5", ""].join("\n"),
    );
    expect(gh.calls.map((c) => new URL(c.url).searchParams.get("page"))).toEqual([
      "1",
      "2",
      "3",
      "4",
    ]);
    expect(gh.maxInFlight()).toBe(2);
  });

  test("GITHUB_TOKEN があれば Authorization ヘッダに入れる", async () => {
    const gh = fakeGitHub(pages);
    const { deps: d } = deps(gh.fetch, { env: { GITHUB_TOKEN: "t0ken" } });

    await run(["a/b"], d);

    expect(gh.calls[0]?.headers.authorization).toBe("Bearer t0ken");
  });

  test("--max-pages で止め、warning を出す", async () => {
    const gh = fakeGitHub(pages);
    const { deps: d, stderr } = deps(gh.fetch);

    expect(await run(["--max-pages", "2", "a/b"], d)).toBe(ExitCode.ok);
    expect(gh.calls).toHaveLength(2);
    expect(stderr()).toContain("4 ページのうち 2 ページ");
  });

  test("引数が間違っていれば 2 で終わり、使い方を出す", async () => {
    const { deps: d, stderr } = deps(fakeGitHub(pages).fetch);

    expect(await run(["nope"], d)).toBe(ExitCode.usage);
    expect(stderr()).toContain("使い方:");
  });

  test("HTTP のエラーは 1", async () => {
    const { deps: d, stderr } = deps(fakeGitHub([]).fetch);

    expect(await run(["a/b"], d)).toBe(ExitCode.error);
    expect(stderr()).toContain("404 Not Found");
  });

  test("形の違うレスポンスは検証で止める", async () => {
    const fetch: Fetch = async () => Response.json([{ number: "1", title: "x", labels: [] }]);
    const { deps: d, stderr } = deps(fetch);

    expect(await run(["a/b"], d)).toBe(ExitCode.error);
    expect(stderr()).toContain("unexpected response");
  });

  test("タイムアウトすると、取得中のリクエストも止まる", async () => {
    const gh = fakeGitHub(pages, { delayMs: 10_000 });
    const { deps: d, stderr } = deps(gh.fetch);

    const started = Date.now();
    expect(await run(["--timeout", "50", "a/b"], d)).toBe(ExitCode.error);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(stderr()).toContain("タイムアウトした（50ms）");
  });

  test("中断（Ctrl+C）は 130", async () => {
    const controller = new AbortController();
    const gh = fakeGitHub(pages, { delayMs: 10_000 });
    const { deps: d, stderr } = deps(gh.fetch, { signal: controller.signal });

    const done = run(["a/b"], d);
    setTimeout(() => controller.abort(), 20);

    expect(await done).toBe(ExitCode.interrupted);
    expect(stderr()).toBe("中断した\n");
  });
});
