import { describe, expect, expectTypeOf, test } from "vitest";
import type { Point, Vec } from "./shapes.ts";

interface Box {
  width: number;
}

interface Box {
  height: number;
}

interface Base {
  id: string;
}

// @ts-expect-error interface の extends は、同じ名前のプロパティの型がぶつかるとエラーにする
interface Conflicting extends Base {
  id: number;
}

type Intersected = { id: string } & { id: number };

type IdOrName = string | number;

describe("interface と type", () => {
  test("同じ形なら interface と type は同じ型", () => {
    expectTypeOf<Point>().toEqualTypeOf<Vec>();
  });

  test("interface は同じ名前で宣言すると合体する（宣言のマージ）", () => {
    const box: Box = { width: 1, height: 2 };

    expectTypeOf(box).toEqualTypeOf<{ width: number; height: number }>();
    expect(box.width * box.height).toBe(2);
  });

  test("交差型（&）はぶつかったプロパティを never にする。エラーにはならない", () => {
    expectTypeOf<Intersected["id"]>().toBeNever();
  });

  test("union は type でしか書けない", () => {
    expectTypeOf<IdOrName>().toEqualTypeOf<string | number>();
  });

  test("ぶつかった interface も、型の名前としては使える（エラーは宣言の側に出る）", () => {
    expectTypeOf<Conflicting["id"]>().toEqualTypeOf<number>();
  });
});
