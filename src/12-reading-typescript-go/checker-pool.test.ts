import { Worker } from "node:worker_threads";
import { describe, expect, test } from "vitest";
import {
  Checker,
  createPool,
  lightestFirst,
  type Pool,
  roundRobin,
  type SourceFile,
} from "./checker-pool.ts";

const files: SourceFile[] = [
  { name: "lib.d.ts", weight: 10, uses: ["Array", "String"] },
  { name: "a.ts", weight: 4, uses: ["Array", "User"] },
  { name: "b.ts", weight: 3, uses: ["Array", "User"] },
  { name: "c.ts", weight: 3, uses: ["String"] },
  { name: "d.ts", weight: 2, uses: ["Array"] },
];

describe("checker の割り当て（Go 版と同じ規則）", () => {
  const ids = (pool: Pool) =>
    Object.fromEntries(files.map((f) => [f.name, pool.checkerFor(f.name)?.id]));
  const loads = (pool: Pool) =>
    pool.checkers.map((c) =>
      files.filter((f) => pool.checkerFor(f.name) === c).reduce((sum, f) => sum + f.weight, 0),
    );

  test("roundRobin（7.0.2 の割り当て方）は重さを見ないので偏る", () => {
    const pool = createPool(files, 2, roundRobin);
    expect(ids(pool)).toEqual({ "lib.d.ts": 0, "a.ts": 1, "b.ts": 0, "c.ts": 1, "d.ts": 0 });
    expect(loads(pool)).toEqual([15, 7]);
  });

  test("lightestFirst は重い順に、そのとき軽い checker に入れる", () => {
    const pool = createPool(files, 2, lightestFirst);
    expect(ids(pool)).toEqual({ "lib.d.ts": 0, "a.ts": 1, "b.ts": 1, "c.ts": 1, "d.ts": 0 });
    expect(loads(pool)).toEqual([12, 10]);
  });

  test("checker の数はファイル数より多くならず、最低 1", () => {
    expect(createPool(files, 100, roundRobin).checkers).toHaveLength(files.length);
    expect(createPool(files, 0, roundRobin).checkers).toHaveLength(1);
  });

  test("checker はキャッシュを共有しないので、数を増やすと同じ型を作り直す", () => {
    const one = createPool(files, 1, roundRobin);
    one.checkAll();
    expect(one.totalMisses()).toBe(3);

    const four = createPool(files, 4, roundRobin);
    four.checkAll();
    expect(four.totalMisses()).toBeGreaterThan(3);
    expect(four.checkAll().get("a.ts")).toEqual(["type Array", "type User"]);
  });
});

describe("JS のスレッド（worker_threads）はメモリを共有しない", () => {
  function echo(message: unknown): Promise<unknown> {
    const worker = new Worker(
      `const { parentPort } = require("node:worker_threads");
       parentPort.on("message", (m) => { m.touched = true; parentPort.postMessage(m); });`,
      { eval: true },
    );
    return new Promise((resolve, reject) => {
      worker.once("message", (m: unknown) => {
        void worker.terminate();
        resolve(m);
      });
      worker.once("error", reject);
      worker.postMessage(message);
    });
  }

  test("送ったオブジェクトはコピーされ、worker での変更は元に届かない", async () => {
    const original = { name: "a.ts" };
    const received = await echo(original);

    expect(received).toEqual({ name: "a.ts", touched: true });
    expect(received).not.toBe(original);
    expect(original).toEqual({ name: "a.ts" });
  });

  test("クラスのインスタンスは送れても、プロトタイプ（メソッド）は落ちる", async () => {
    const received = await echo(new Checker(0));

    expect(received).toBeInstanceOf(Object);
    expect(received).not.toBeInstanceOf(Checker);
    expect(received).toEqual({ id: 0, misses: 0, touched: true });
    expect(received).not.toHaveProperty("check");
  });

  test("関数は送れない（型チェッカーのようにクロージャを抱えた構造は渡せない）", () => {
    expect(() => structuredClone({ check: () => "type" })).toThrow(/could not be cloned/);
  });
});
