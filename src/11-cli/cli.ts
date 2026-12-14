import { parseArgs } from "node:util";
import { countByLabel, formatTable } from "./aggregate.ts";
import { type Fetch, fetchIssuesPage, type Issue, type IssueState } from "./github.ts";
import { mapWithConcurrency } from "./limit.ts";

export const USAGE = `使い方: issue-labels [options] <owner/repo>

GitHub のリポジトリの issue をラベルごとに数える（pull request は除く）。

options:
  --state <open|closed|all>  対象の issue（既定: open）
  --concurrency <n>          同時に取得するページ数（既定: 4）
  --timeout <ms>             全体のタイムアウト（既定: 30000）
  --max-pages <n>            取得するページ数の上限（既定: 10）
  -h, --help                 この説明を出す
`;

export const ExitCode = {
  ok: 0,
  error: 1,
  usage: 2,
  interrupted: 130,
} as const;

export type ExitCode = (typeof ExitCode)[keyof typeof ExitCode];

export type Deps = {
  fetch: Fetch;
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  env: Record<string, string | undefined>;
  signal: AbortSignal;
};

export type Options = {
  owner: string;
  repo: string;
  state: IssueState;
  concurrency: number;
  timeoutMs: number;
  maxPages: number;
};

const PER_PAGE = 100;

export class UsageError extends Error {
  override name = "UsageError";
}

export function parseOptions(argv: readonly string[]): Options | "help" {
  let parsed: ReturnType<typeof parseCli>;
  try {
    parsed = parseCli(argv);
  } catch (error: unknown) {
    throw new UsageError(error instanceof Error ? error.message : String(error));
  }
  const { values, positionals } = parsed;
  if (values.help) {
    return "help";
  }
  if (positionals.length !== 1) {
    throw new UsageError("<owner/repo> を 1 つ指定する");
  }
  const [owner, repo, ...rest] = (positionals[0] ?? "").split("/");
  if (!owner || !repo || rest.length > 0) {
    throw new UsageError(`<owner/repo> の形ではない: ${positionals[0]}`);
  }
  const state = values.state;
  if (state !== "open" && state !== "closed" && state !== "all") {
    throw new UsageError(`--state は open / closed / all のどれか: ${state}`);
  }
  return {
    owner,
    repo,
    state,
    concurrency: positiveInt("--concurrency", values.concurrency),
    timeoutMs: positiveInt("--timeout", values.timeout, MAX_TIMEOUT_MS),
    maxPages: positiveInt("--max-pages", values["max-pages"]),
  };
}

function parseCli(argv: readonly string[]) {
  return parseArgs({
    args: [...argv],
    allowPositionals: true,
    strict: true,
    options: {
      state: { type: "string", default: "open" },
      concurrency: { type: "string", default: "4" },
      timeout: { type: "string", default: "30000" },
      "max-pages": { type: "string", default: "10" },
      help: { type: "boolean", short: "h", default: false },
    },
  });
}

// setTimeout（と AbortSignal.timeout）は 32 ビット符号付き整数を超える ms を 1ms に置き換える。
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

function positiveInt(name: string, value: string, max = Number.MAX_SAFE_INTEGER): number {
  if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > max) {
    throw new UsageError(`${name} は 1〜${max} の整数: ${value}`);
  }
  return Number(value);
}

export async function fetchAllIssues(
  deps: Pick<Deps, "fetch" | "env">,
  opts: Options,
  signal: AbortSignal,
): Promise<{ issues: Issue[]; pages: number; lastPage: number }> {
  const base = {
    owner: opts.owner,
    repo: opts.repo,
    state: opts.state,
    perPage: PER_PAGE,
    token: deps.env.GITHUB_TOKEN,
  };
  const first = await fetchIssuesPage(deps.fetch, { ...base, page: 1 }, signal);
  const pages = Math.min(first.lastPage, opts.maxPages);
  const rest = Array.from({ length: pages - 1 }, (_, i) => i + 2);
  const others = await mapWithConcurrency(rest, opts.concurrency, (page) =>
    fetchIssuesPage(deps.fetch, { ...base, page }, signal),
  );
  return {
    issues: [first, ...others].flatMap((p) => p.issues),
    pages,
    lastPage: first.lastPage,
  };
}

export async function run(argv: readonly string[], deps: Deps): Promise<ExitCode> {
  let opts: Options | "help";
  try {
    opts = parseOptions(argv);
  } catch (error: unknown) {
    if (error instanceof UsageError) {
      deps.stderr(`error: ${error.message}\n\n${USAGE}`);
      return ExitCode.usage;
    }
    throw error;
  }
  if (opts === "help") {
    deps.stdout(USAGE);
    return ExitCode.ok;
  }

  const timeout = AbortSignal.timeout(opts.timeoutMs);
  const signal = AbortSignal.any([deps.signal, timeout]);
  try {
    const { issues, pages, lastPage } = await fetchAllIssues(deps, opts, signal);
    const rows = countByLabel(issues);
    const total = issues.filter((i) => i.pull_request === undefined).length;
    deps.stdout(formatTable(rows, total));
    if (lastPage > pages) {
      deps.stderr(`warning: ${lastPage} ページのうち ${pages} ページだけ数えた（--max-pages）\n`);
    }
    return ExitCode.ok;
  } catch (error: unknown) {
    if (deps.signal.aborted) {
      deps.stderr("中断した\n");
      return ExitCode.interrupted;
    }
    if (timeout.aborted) {
      deps.stderr(`タイムアウトした（${opts.timeoutMs}ms）\n`);
      return ExitCode.error;
    }
    deps.stderr(`error: ${error instanceof Error ? error.message : String(error)}\n`);
    return ExitCode.error;
  }
}
