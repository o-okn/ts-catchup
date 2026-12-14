import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, expectTypeOf, test } from "vitest";
import { kind, sum } from "./interop.ts";
import legacy from "./legacy.cjs";
import { summarize } from "./packages/app/src/main.ts";

const here = (path: string): string => fileURLToPath(new URL(path, import.meta.url));
const appDir = here("./packages/app/");
const appMain = here("./packages/app/src/main.ts");

function node(
  args: string[],
  cwd?: string,
): { status: number | null; stdout: string; stderr: string } {
  return spawnSync(process.execPath, args, { encoding: "utf8", cwd });
}

describe("pnpm workspace の社内パッケージ", () => {
  test("app は workspace:* で textkit に依存し、パッケージ名で import する", () => {
    expect(summarize("Hello TypeScript World")).toBe("hello-typescript-world (3 words)");
  });

  test("node でそのまま実行できる", () => {
    const result = node([appMain, "Ｇｏ と TypeScript"]);

    expect(result.stderr).toBe("");
    expect(result.stdout).toBe("go-と-typescript (3 words)\n");
  });

  test("exports に書いていないパスは、パッケージの外から import できない", () => {
    const script =
      'import("@ts-catchup/textkit/src/internal/normalize.ts").catch((e) => console.log(e.code));';
    const result = node(["--input-type=module", "-e", script], appDir);

    expect(result.stdout).toBe("ERR_PACKAGE_PATH_NOT_EXPORTED\n");
  });

  test("imports（#internal/*）はそのパッケージの中でしか使えない", () => {
    const script = 'import("#internal/normalize.ts").catch((e) => console.log(e.code));';
    const result = node(["--input-type=module", "-e", script], appDir);

    expect(result.stdout).toBe("ERR_PACKAGE_IMPORT_NOT_DEFINED\n");
  });

  test("node_modules の中の .ts は型を消してくれない。symlink の実体が外にあるから動いている", () => {
    const result = node(["--preserve-symlinks", appMain]);

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING");
  });
});

describe("ESM と CommonJS", () => {
  test("ESM から CommonJS を import すると、module.exports が default になる", () => {
    expect(legacy.add(1, 2)).toBe(3);
    expect(sum).toBe(3);
    expect(kind).toBe("commonjs");
  });

  test("CommonJS の型は .d.cts に書く。export = は module.exports の型", () => {
    expectTypeOf(legacy.add).toEqualTypeOf<(a: number, b: number) => number>();
    expectTypeOf(legacy.kind).toEqualTypeOf<"commonjs">();
  });

  test("require でも ESM を読める（Node 22.12 以降の require(esm)）", () => {
    const require = createRequire(import.meta.url);
    const slug: unknown = require("./packages/textkit/src/slug.ts");

    expect(slug).toHaveProperty("slugify");
    expect(Object.prototype.toString.call(slug)).toBe("[object Module]");
  });
});

const tscBin = here("../../node_modules/typescript/bin/tsc");
const workDir = mkdtempSync(join(tmpdir(), "ts-catchup-09-"));
let projectCount = 0;

afterAll(() => {
  rmSync(workDir, { recursive: true, force: true });
});

type Project = {
  compilerOptions: Record<string, unknown>;
  files: Record<string, string>;
};

function tsc(project: Project): { ok: boolean; output: string; dir: string } {
  projectCount += 1;
  const dir = join(workDir, `p${projectCount}`);
  const files: Record<string, string> = {
    "package.json": JSON.stringify({ type: "module" }),
    ...project.files,
    "tsconfig.json": JSON.stringify({
      compilerOptions: { types: [], ...project.compilerOptions },
    }),
  };
  for (const [name, content] of Object.entries(files)) {
    const path = join(dir, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  }
  const result = spawnSync(process.execPath, [tscBin, "-p", dir], { encoding: "utf8" });
  return { ok: result.status === 0, output: result.stdout, dir };
}

const readEmitted = (dir: string, name: string): string => readFileSync(join(dir, name), "utf8");

describe("tsconfig の設定を 1 つずつ確かめる", () => {
  const importWithoutExtension = {
    "a.ts": 'import { x } from "./x";\nexport const y = x;\n',
    "x.ts": "export const x = 1;\n",
  };

  test("moduleResolution: nodenext は相対 import に拡張子を求める", () => {
    const result = tsc({
      compilerOptions: { module: "nodenext", noEmit: true },
      files: importWithoutExtension,
    });

    expect(result.ok).toBe(false);
    expect(result.output).toContain("TS2835");
    expect(result.output).toContain("Did you mean './x.js'?");
  });

  test("moduleResolution: bundler は拡張子なしを許す（解決はバンドラに任せる前提）", () => {
    const result = tsc({
      compilerOptions: { module: "preserve", moduleResolution: "bundler", noEmit: true },
      files: importWithoutExtension,
    });

    expect(result).toMatchObject({ ok: true, output: "" });
  });

  test("ESM か CommonJS かは、近くの package.json の type で決まる", () => {
    const source = "export const x = 1;\n";
    const esm = tsc({ compilerOptions: { module: "nodenext" }, files: { "a.ts": source } });
    const cjs = tsc({
      compilerOptions: { module: "nodenext" },
      files: { "a.ts": source, "package.json": JSON.stringify({ type: "commonjs" }) },
    });

    expect(readEmitted(esm.dir, "a.js")).toBe("export const x = 1;\n");
    expect(readEmitted(cjs.dir, "a.js")).toContain("exports.x = 1;");
  });

  test("lib は使える API（型定義）を決める。toSorted は es2023 から", () => {
    const files = { "a.ts": "export const y = [2, 1].toSorted();\n" };
    const old = tsc({
      compilerOptions: { module: "nodenext", lib: ["es2022"], noEmit: true },
      files,
    });
    const latest = tsc({
      compilerOptions: { module: "nodenext", lib: ["esnext"], noEmit: true },
      files,
    });

    expect(old.output).toContain("TS2550");
    expect(latest.ok).toBe(true);
  });

  test("target は出力する JS の構文を決める。?? は es2020 から", () => {
    const files = { "a.ts": 'export const f = (a: string | undefined) => a ?? "default";\n' };
    const es2019 = tsc({ compilerOptions: { module: "nodenext", target: "es2019" }, files });
    const es2020 = tsc({ compilerOptions: { module: "nodenext", target: "es2020" }, files });

    expect(readEmitted(es2019.dir, "a.js")).toContain("a !== null && a !== void 0 ? a");
    expect(readEmitted(es2020.dir, "a.js")).toContain('a ?? "default"');
  });

  test("strict は TS 7 で既定 true。外すと暗黙の any や null の検査がなくなる", () => {
    const files = {
      "a.ts": "export function f(a) { return a; }\nexport const n: number = null;\n",
    };
    const byDefault = tsc({ compilerOptions: { module: "nodenext", noEmit: true }, files });
    const loose = tsc({
      compilerOptions: { module: "nodenext", strict: false, noEmit: true },
      files,
    });

    expect(byDefault.output).toContain("TS7006");
    expect(byDefault.output).toContain("TS2322");
    expect(loose).toMatchObject({ ok: true, output: "" });
  });

  test("declaration は型だけを .d.ts に書き出す。実装は消える", () => {
    const result = tsc({
      compilerOptions: { module: "nodenext", declaration: true, emitDeclarationOnly: true },
      files: {
        "a.ts":
          "type Secret = { k: string };\nexport function f(a: number): Secret {\n  return { k: String(a) };\n}\n",
      },
    });

    const dts = readEmitted(result.dir, "a.d.ts");
    expect(dts).toContain("export declare function f(a: number): Secret;");
    expect(dts).not.toContain("String(a)");
  });
});
