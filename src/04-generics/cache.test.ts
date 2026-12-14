import { describe, expect, expectTypeOf, test } from "vitest";
import { TtlCache } from "./cache.ts";

function clock(start = 0): { now: () => number; advance: (ms: number) => void } {
  let t = start;
  return {
    now: () => t,
    advance: (ms) => {
      t += ms;
    },
  };
}

describe("型付きのキャッシュ（クラスの型パラメータ）", () => {
  test("K と V はコンストラクタの型引数で決める", () => {
    const cache = new TtlCache<string, number>(1000);
    cache.set("a", 1);

    expectTypeOf(cache.get("a")).toEqualTypeOf<number | undefined>();
    expect(cache.get("a")).toBe(1);

    // @ts-expect-error 値は number
    cache.set("b", "two");
  });

  test("TTL を過ぎたら消える", () => {
    const c = clock();
    const cache = new TtlCache<string, number>(1000, c.now);
    cache.set("a", 1);

    c.advance(999);
    expect(cache.get("a")).toBe(1);
    c.advance(1);
    expect(cache.get("a")).toBeUndefined();
    expect(cache.size).toBe(0);
  });

  test("getOrSet はないときだけ load を呼ぶ", () => {
    const cache = new TtlCache<number, string>(1000, clock().now);
    const calls: number[] = [];
    const load = (id: number) => {
      calls.push(id);
      return `user-${id}`;
    };

    expect(cache.getOrSet(1, load)).toBe("user-1");
    expect(cache.getOrSet(1, load)).toBe("user-1");
    expect(calls).toEqual([1]);
  });

  test("値が undefined でも、入っていれば load を呼ばない", () => {
    const cache = new TtlCache<number, string | undefined>(1000, clock().now);
    let calls = 0;
    const load = () => {
      calls += 1;
      return undefined;
    };

    expect(cache.getOrSet(1, load)).toBeUndefined();
    expect(cache.getOrSet(1, load)).toBeUndefined();
    expect(calls).toBe(1);
  });

  test("メソッドにも型パラメータを付けられる", () => {
    const cache = new TtlCache<string, number>(1000, clock().now);
    cache.set("a", 1);
    const labels = cache.map((n) => `#${n}`);

    expectTypeOf(labels).toEqualTypeOf<TtlCache<string, string>>();
    expect(labels.get("a")).toBe("#1");
  });

  test("型引数を書かないと unknown になる", () => {
    const cache = new TtlCache(1000);

    expectTypeOf(cache).toEqualTypeOf<TtlCache<unknown, unknown>>();
  });
});
