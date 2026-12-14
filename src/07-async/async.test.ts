import { afterEach, beforeEach, describe, expect, expectTypeOf, test, vi } from "vitest";
import { busyWait, fib, fibInWorker } from "./cpu.ts";
import {
  awaitYields,
  nextTickVsPromise,
  promiseExecutorIsSync,
  runOrderExample,
} from "./event-loop.ts";
import { fromArray, take, ticker } from "./iterate.ts";
import { mapWithConcurrency } from "./pool.ts";
import { delayed, failAfter, sleep } from "./sleep.ts";

describe("イベントループ: 実行順", () => {
  test("同期 → マイクロタスク → マクロタスク", async () => {
    const log: string[] = [];
    await runOrderExample(log);
    expect(log).toEqual([
      "1 sync start",
      "2 sync end",
      "3 then (microtask)",
      "4 queueMicrotask (microtask)",
      "5 setTimeout (macrotask)",
    ]);
  });

  test("process.nextTick は、マクロタスクから呼ぶと Promise より先", async () => {
    const log: string[] = [];
    await new Promise<void>((resolve) => {
      setTimeout(() => {
        nextTickVsPromise(log);
        setTimeout(resolve, 0);
      }, 0);
    });
    expect(log).toEqual(["nextTick", "promise"]);
  });

  test("process.nextTick は、マイクロタスクの中から呼ぶと Promise より後", async () => {
    const log: string[] = [];
    await Promise.resolve();
    nextTickVsPromise(log);
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    expect(log).toEqual(["promise", "nextTick"]);
  });

  test("await は、待つものが Promise でなくても一度処理を返す", async () => {
    const log: string[] = [];
    const done = awaitYields(log);
    log.push("caller continues");
    await done;
    expect(log).toEqual(["a: before await", "caller continues", "a: after await"]);
  });

  test("new Promise に渡した関数はその場で同期的に実行される", async () => {
    const log: string[] = [];
    await promiseExecutorIsSync(log);
    expect(log).toEqual(["executor runs now", "after new Promise"]);
  });

  test("async 関数は必ず Promise を返す", () => {
    expectTypeOf(awaitYields).returns.toEqualTypeOf<Promise<void>>();
    expect(awaitYields([])).toBeInstanceOf(Promise);
  });
});

describe("フェイクタイマーで時間を進める", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test("Promise の状態は pending → fulfilled と一度だけ変わる", async () => {
    let state = "pending";
    const p = delayed(100, "v").then((v) => {
      state = `fulfilled: ${v}`;
    });
    await vi.advanceTimersByTimeAsync(99);
    expect(state).toBe("pending");
    await vi.advanceTimersByTimeAsync(1);
    expect(state).toBe("fulfilled: v");
    await p;
  });

  test("Promise.all はすべて待つ。1 つでも失敗したら失敗（残りは止まらない）", async () => {
    const all = Promise.all([delayed(100, "a"), delayed(300, "b")]);
    await vi.advanceTimersByTimeAsync(300);
    await expect(all).resolves.toEqual(["a", "b"]);

    let lateFinished = false;
    const failing = Promise.all([
      failAfter(100, "boom"),
      delayed(300, "late").then(() => {
        lateFinished = true;
      }),
    ]);
    const settled = expect(failing).rejects.toThrow("boom");
    await vi.advanceTimersByTimeAsync(100);
    await settled;
    expect(lateFinished).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(lateFinished).toBe(true);
  });

  test("Promise.allSettled は失敗も含めて結果を並べる", async () => {
    const p = Promise.allSettled([delayed(100, "a"), failAfter(200, "boom")]);
    await vi.advanceTimersByTimeAsync(200);
    const results = await p;
    expect(results.map((r) => r.status)).toEqual(["fulfilled", "rejected"]);
    expect(results[0]).toEqual({ status: "fulfilled", value: "a" });
  });

  test("Promise.race は最初に決着したもの（失敗でも）", async () => {
    const p = Promise.race([delayed(200, "slow"), failAfter(100, "fast failure")]);
    const settled = expect(p).rejects.toThrow("fast failure");
    await vi.advanceTimersByTimeAsync(100);
    await settled;
  });

  test("Promise.any は最初に成功したもの。全部失敗なら AggregateError", async () => {
    const p = Promise.any([failAfter(100, "x"), delayed(200, "ok"), delayed(300, "later")]);
    await vi.advanceTimersByTimeAsync(200);
    await expect(p).resolves.toBe("ok");

    const none = Promise.any([failAfter(100, "x"), failAfter(200, "y")]);
    const settled = expect(none).rejects.toBeInstanceOf(AggregateError);
    await vi.advanceTimersByTimeAsync(200);
    await settled;
  });

  test("AbortController で待っている処理を止める（Go の context のキャンセル）", async () => {
    const controller = new AbortController();
    const p = sleep(1000, controller.signal);
    const settled = expect(p).rejects.toThrow("stop");
    await vi.advanceTimersByTimeAsync(100);
    controller.abort(new Error("stop"));
    await settled;
    expect(vi.getTimerCount()).toBe(0);
  });

  test("すでに止まった signal を渡すと、すぐ拒否される", async () => {
    const signal = AbortSignal.abort();
    await expect(sleep(1000, signal)).rejects.toMatchObject({ name: "AbortError" });
  });

  test("並行数の制限: 同時に動くのは limit 個まで、結果は入力の順", async () => {
    let running = 0;
    let maxRunning = 0;
    const started: number[] = [];

    const p = mapWithConcurrency([300, 100, 200, 100, 50], 2, async (ms) => {
      started.push(ms);
      running += 1;
      maxRunning = Math.max(maxRunning, running);
      await sleep(ms);
      running -= 1;
      return ms * 2;
    });

    await vi.advanceTimersByTimeAsync(0);
    expect(started).toEqual([300, 100]);
    await vi.advanceTimersByTimeAsync(100);
    expect(started).toEqual([300, 100, 200]);
    await vi.advanceTimersByTimeAsync(1000);

    await expect(p).resolves.toEqual([600, 200, 400, 200, 100]);
    expect(maxRunning).toBe(2);
  });

  test("並行数の制限: 1 つ失敗したら残りを止める", async () => {
    const started: number[] = [];
    const aborted: number[] = [];

    const p = mapWithConcurrency([1, 2, 3, 4], 2, async (n, signal) => {
      started.push(n);
      if (n === 2) {
        await sleep(50);
        throw new Error("2 failed");
      }
      try {
        await sleep(1000, signal);
      } catch (e) {
        aborted.push(n);
        throw e;
      }
      return n;
    });
    const settled = expect(p).rejects.toThrow("2 failed");
    await vi.advanceTimersByTimeAsync(50);
    await settled;

    expect(started).toEqual([1, 2]);
    expect(aborted).toEqual([1]);
    expect(vi.getTimerCount()).toBe(0);
  });

  test("並行数の制限: 外から渡した signal でも止まる", async () => {
    const controller = new AbortController();
    const p = mapWithConcurrency(
      [1, 2, 3],
      1,
      (n, signal) => delayed(100, n, signal),
      controller.signal,
    );
    const settled = expect(p).rejects.toThrow("cancelled");
    await vi.advanceTimersByTimeAsync(150);
    controller.abort(new Error("cancelled"));
    await settled;
  });

  test("for await で非同期イテレータを読む。break すると生成側も止まる", async () => {
    const controller = new AbortController();
    const p = take(ticker(100, controller.signal), 3);
    await vi.advanceTimersByTimeAsync(300);
    await expect(p).resolves.toEqual([1, 2, 3]);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("非同期イテレータは pull 型", () => {
  test("読む側が次を求めたときだけ生成側が進む", async () => {
    const log: string[] = [];
    const values = await take(fromArray([1, 2, 3, 4], log), 2);
    expect(values).toEqual([1, 2]);
    expect(log).toEqual(["produce 1", "produce 2", "producer closed"]);
  });
});

describe("AbortSignal.timeout と AbortSignal.any（実時間）", () => {
  test("timeout は TimeoutError で止まる", async () => {
    await expect(sleep(1000, AbortSignal.timeout(10))).rejects.toMatchObject({
      name: "TimeoutError",
    });
  });

  test("any は、どれか 1 つが止まったら止まる（親子の context に近い）", async () => {
    const parent = new AbortController();
    const signal = AbortSignal.any([parent.signal, AbortSignal.timeout(1000)]);
    const p = sleep(1000, signal);
    parent.abort(new Error("parent cancelled"));
    await expect(p).rejects.toThrow("parent cancelled");
  });
});

describe("CPU を使う処理", () => {
  test("同期の重い処理はイベントループを止め、タイマーも遅れる", async () => {
    const start = performance.now();
    const fired = new Promise<number>((resolve) => setTimeout(() => resolve(performance.now()), 0));
    busyWait(50);
    expect((await fired) - start).toBeGreaterThanOrEqual(50);
  });

  test("Worker Threads なら別のスレッドで計算できる", async () => {
    await expect(fibInWorker(25)).resolves.toBe(fib(25));
  });
});
