import { execFile, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { connect } from "node:net";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createHandler } from "./handler.ts";
import { type RunningServer, serve } from "./node-server.ts";

const notes = readFileSync(new URL("./notes.md", import.meta.url), "utf8");
const handler = createHandler(notes);
const run = promisify(execFile);
function rawRequest(port: number, text: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = connect(port, "127.0.0.1", () => {
      socket.end(text);
    });
    let data = "";
    socket.setEncoding("utf8");
    socket.on("data", (chunk: string) => {
      data += chunk;
    });
    socket.on("end", () => resolve(data));
    socket.on("error", reject);
  });
}

const nodeMajor = Number(process.versions.node.split(".")[0]);

describe("Web 標準の Request / Response で書いたハンドラ", () => {
  test("サーバーを立てずに、Request を渡して Response を受け取れる", async () => {
    const res = await handler(new Request("http://example.test/notes?q=Go"));

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/json");
    expect(await res.json()).toEqual({
      query: "Go",
      lines: ["- Go は net/http がサーバーもクライアントも持っている"],
    });
  });

  test("本文は Web Streams で、少しずつ読める", async () => {
    const res = await handler(new Request("http://example.test/count?to=3"));
    const body = res.body;
    if (body === null) {
      expect.unreachable();
    }

    const chunks: string[] = [];
    for await (const chunk of body.pipeThrough(new TextDecoderStream())) {
      chunks.push(chunk);
    }
    expect(chunks).toEqual(["1\n", "2\n", "3\n"]);
  });

  test.each([
    ["abc", 400],
    ["1.0", 400],
    ["0x5", 400],
    ["0", 400],
    ["101", 400],
    ["", 200],
    ["7", 200],
    ["%2B5", 200],
  ])("URL と URLSearchParams で入力を読み、検証する（to=%s → %i）", async (to, status) => {
    const res = await handler(new Request(`http://example.test/count?to=${to}`));

    expect(res.status).toBe(status);
  });
});

describe("Node で HTTP サーバーとして動かす", () => {
  let server: RunningServer;

  beforeAll(async () => {
    server = await serve(handler);
  });

  afterAll(async () => {
    await server.close();
  });

  test("ポート 0 で、空いているポートを OS に選ばせる", () => {
    expect(server.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    expect(server.url).not.toMatch(/:0$/);
  });

  test("fetch で自分のサーバーを叩ける。クライアントも同じ Web 標準 API", async () => {
    const res = await fetch(`${server.url}/notes?q=Deno`);

    expect(await res.json()).toEqual({
      query: "Deno",
      lines: ["- Node・Deno・Bun はどれも fetch / Request / Response を持っている"],
    });
  });

  test("リクエストの本文も Request に変換される", async () => {
    const res = await fetch(`${server.url}/echo`, { method: "POST", body: "gopher" });

    expect(await res.text()).toBe("GOPHER");
  });

  test("ストリームの本文もそのまま流れる", async () => {
    const res = await fetch(`${server.url}/count?to=5`);

    expect(await res.text()).toBe("1\n2\n3\n4\n5\n");
  });

  test("// で始まるパスもパスとして扱う（ホスト名にならない）", async () => {
    const { port } = new URL(server.url);
    const raw = await rawRequest(
      Number(port),
      "GET //notes HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n",
    );

    expect(raw).toMatch(/^HTTP\/1\.1 404 /);
  });

  test("知らないパスは 404", async () => {
    const res = await fetch(`${server.url}/nope`);

    expect(res.status).toBe(404);
  });

  test.runIf(nodeMajor === 24)(
    "Node 24 では --permission でもネットワークは制限されない（権限モデルはファイルなどが対象）",
    async () => {
      const script = `const r = await fetch(${JSON.stringify(`${server.url}/`)}); console.log(await r.text());`;
      const { stdout } = await run(process.execPath, [
        "--permission",
        "--input-type=module",
        "-e",
        script,
      ]);

      expect(stdout).toBe("ok\n\n");
    },
  );

  test("Host ヘッダが URL として不正でも、プロセスは落ちず 400 を返す", async () => {
    const { port } = new URL(server.url);
    const raw = await rawRequest(
      Number(port),
      "GET / HTTP/1.1\r\nHost: exa mple\r\nConnection: close\r\n\r\n",
    );

    expect(raw).toMatch(/^HTTP\/1\.1 400 /);
    expect(await (await fetch(`${server.url}/`)).text()).toBe("ok\n");
  });
});

describe("Node の権限モデル", () => {
  const notesPath = fileURLToPath(new URL("./notes.md", import.meta.url));
  const readNotes = `require("node:fs").readFileSync(${JSON.stringify(notesPath)}, "utf8")`;

  test("--permission を付けると、許可していないファイルは読めない", () => {
    const result = spawnSync(process.execPath, ["--permission", "-e", readNotes], {
      encoding: "utf8",
    });

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("ERR_ACCESS_DENIED");
  });

  test("--allow-fs-read で許可したファイルは読める", () => {
    const result = spawnSync(
      process.execPath,
      ["--permission", `--allow-fs-read=${notesPath}`, "-e", readNotes],
      { encoding: "utf8" },
    );

    expect(result.status).toBe(0);
  });

  test("付けなければ、何でも読める（Deno と逆の既定）", () => {
    const result = spawnSync(process.execPath, ["-e", readNotes], { encoding: "utf8" });

    expect(result.status).toBe(0);
  });
});

describe("Node が TS をそのまま実行するときの制限", () => {
  function runTs(source: string, flags: string[] = []): ReturnType<typeof spawnSync> {
    return spawnSync(
      process.execPath,
      [...flags, "--no-warnings", "--input-type=module-typescript", "-e", source],
      { encoding: "utf8" },
    );
  }

  test("型注釈は消すだけなので動く", () => {
    const result = runTs("const n: number = 1; console.log(n + 1);");

    expect(result.stdout).toBe("2\n");
  });

  test.each([
    ["enum", "enum Color { Red } console.log(Color.Red);"],
    ["値を持つ namespace", "namespace N { export const x = 1; } console.log(N.x);"],
    [
      "コンストラクタの引数プロパティ",
      "class P { constructor(public x: number) {} } console.log(new P(1).x);",
    ],
  ])("%s は消すだけでは JS にならないので動かない", (_, source) => {
    const result = runTs(source);

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX");
  });

  test("--experimental-transform-types を付けると、変換して動かす", () => {
    const result = runTs("enum Color { Red, Green } console.log(Color.Green);", [
      "--experimental-transform-types",
    ]);

    expect(result.stdout).toBe("1\n");
  });

  test("型だけの namespace（declare）は消せるので動く", () => {
    expect(stripTypeScriptTypes("declare namespace N { const x: number; }")).toMatch(/^\s*$/);
  });
});
