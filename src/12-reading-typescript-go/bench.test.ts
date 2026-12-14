import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { generateProject, writeProject } from "./bench.ts";
import { runTsc } from "./tsc-trace.ts";

describe("時間比較用のプロジェクトを作る", () => {
  test("n 個のモジュールと tsconfig.json・package.json", () => {
    const files = generateProject(3);
    expect([...files.keys()]).toEqual(["m0.ts", "m1.ts", "m2.ts", "tsconfig.json", "package.json"]);
    expect(files.get("m0.ts")).not.toContain("import");
    expect(files.get("m2.ts")).toContain('from "./m1.ts"');
  });

  test("作ったプロジェクトは型エラーなく通る", () => {
    const dir = mkdtempSync(join(tmpdir(), "tsc-bench-"));
    try {
      writeProject(dir, 20);

      const result = runTsc(["-p", "."], dir);
      expect(result.stdout).toBe("");
      expect(result.status).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
