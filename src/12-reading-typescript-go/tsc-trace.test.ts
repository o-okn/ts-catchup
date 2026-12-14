import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
  checkerOf,
  filesPerChecker,
  parseTrace,
  phasesOf,
  runTsc,
  traceFile,
} from "./tsc-trace.ts";

const sample = readFileSync(new URL("./sample.ts", import.meta.url), "utf8");
const fixture = readFileSync(
  new URL("../../go/12-reading-typescript-go/testdata/trace.json", import.meta.url),
  "utf8",
);

describe("trace.json を読む（Go 版と同じ fixture）", () => {
  const events = parseTrace(fixture);

  test("1 つのファイルは parse → bind → check → emit の順に通る", () => {
    expect(phasesOf(events, "/sample.ts")).toEqual([
      "parse:createSourceFile",
      "bind:bindSourceFile",
      "check:checkSourceFile",
      "emit:emit",
    ]);
  });

  test("どのファイルをどの checker が見たか", () => {
    expect(Object.fromEntries(checkerOf(events))).toEqual({
      "/lib/lib.es5.d.ts": 0,
      "/lib/lib.es2015.core.d.ts": 1,
      "/lib/lib.es2016.d.ts": 2,
      "/lib/lib.es2017.d.ts": 3,
      "/project/sample.ts": 2,
    });
    expect(Object.fromEntries(filesPerChecker(events))).toEqual({ 0: 1, 1: 1, 2: 2, 3: 1 });
  });

  test("形の合わないイベントは捨てる", () => {
    expect(parseTrace('[{"name":"x"}, 1, null]')).toEqual([]);
    expect(() => parseTrace("{}")).toThrow();
  });
});

describe("本物の tsc（TypeScript 7.0.2）で trace を取る", () => {
  test("sample.ts も parse → bind → check → emit（--noEmit でも emit の入口は通る）", () => {
    const run = traceFile(sample);

    expect(run.status).toBe(0);
    expect(phasesOf(run.events, "/sample.ts")).toEqual([
      "parse:createSourceFile",
      "bind:bindSourceFile",
      "check:checkSourceFile",
      "emit:emit",
    ]);
  });

  test("checker は既定で 4 つ。lib の .d.ts も含めて分担する", () => {
    const run = traceFile(sample);
    expect([...filesPerChecker(run.events).keys()].toSorted()).toEqual([0, 1, 2, 3]);
  });

  test("--checkers 2 で 2 つに、--singleThreaded で 1 つになる", () => {
    const two = traceFile(sample, ["--checkers", "2"]);
    expect([...filesPerChecker(two.events).keys()].toSorted()).toEqual([0, 1]);

    const single = traceFile(sample, ["--singleThreaded"]);
    expect([...filesPerChecker(single.events).keys()]).toEqual([0]);
  });

  test("型エラーは TS2322。--noEmit で出力がないので終了コードは 1", () => {
    const run = traceFile("export const s: string = 1 + 2;\n");

    expect(run.status).toBe(1);
    expect(run.stdout).toContain("error TS2322: Type 'number' is not assignable to type 'string'.");
  });

  test("tsc --version は 7.0.2", () => {
    expect(runTsc(["--version"], process.cwd()).stdout.trim()).toBe("Version 7.0.2");
  });
});
