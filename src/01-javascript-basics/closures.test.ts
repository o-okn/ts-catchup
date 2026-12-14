import { describe, expect, test } from "vitest";
import { captureSharedLet, captureWithLet, captureWithVar, makeCounter } from "./closures.ts";

describe("クロージャ", () => {
  test("関数は外側の変数そのもの（値のコピーではない）を捕まえる", () => {
    const next = makeCounter();
    next();
    next();

    expect(next()).toBe(3);
  });

  test("makeCounter を呼ぶたびに別の変数ができる", () => {
    const a = makeCounter();
    const b = makeCounter();
    a();
    a();

    expect(a()).toBe(3);
    expect(b()).toBe(1);
  });
});

describe("ループ変数とクロージャ", () => {
  test("for (let i ...) は周回ごとに新しい i を作る", () => {
    expect(captureWithLet(3).map((f) => f())).toEqual([0, 1, 2]);
  });

  test("for (var i ...) の i は関数全体で 1 つ。全部が最後の値を見る", () => {
    expect(captureWithVar(3).map((f) => f())).toEqual([3, 3, 3]);
  });

  test("let でもループの外で宣言すれば 1 つの変数を共有する", () => {
    expect(captureSharedLet(3).map((f) => f())).toEqual([3, 3, 3]);
  });
});

describe("ブロックスコープ", () => {
  test("let はブロックの中だけで見える", () => {
    const x = "outer";
    {
      const x = "inner";
      expect(x).toBe("inner");
    }
    expect(x).toBe("outer");
  });

  test("宣言より前に let の変数を読むと ReferenceError（TDZ）", () => {
    const read = () => value;
    expect(read).toThrow(ReferenceError);
    const value = 1;
    expect(read()).toBe(1);
  });
});
