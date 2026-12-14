import { describe, expect, expectTypeOf, test } from "vitest";
import { length, type Point } from "./shapes.ts";

describe("型推論", () => {
  test("const の変数はリテラル型、let の変数は広い型になる", () => {
    const fixed = "info";
    let changing = "info";
    changing = "debug";

    expectTypeOf<typeof fixed>().toEqualTypeOf<"info">();
    expectTypeOf<typeof changing>().toEqualTypeOf<string>();
  });

  test("オブジェクトのプロパティは書き換えられるので広い型になる", () => {
    const o = { level: "info", retries: 3 };

    expectTypeOf(o).toEqualTypeOf<{ level: string; retries: number }>();
  });

  test("as const を付けると readonly なリテラル型のまま残る", () => {
    const o = { level: "info", retries: 3 } as const;

    expectTypeOf(o).toEqualTypeOf<{ readonly level: "info"; readonly retries: 3 }>();
  });

  test("戻り値の型は本体から推論される", () => {
    const double = (n: number) => n * 2;

    expectTypeOf(double).returns.toEqualTypeOf<number>();
  });

  test("引数の型は、渡す先が決まっていれば文脈から推論される", () => {
    const points: Point[] = [
      { x: 3, y: 4 },
      { x: 6, y: 8 },
    ];
    const lengths = points.map((p) => length(p));

    expectTypeOf(lengths).toEqualTypeOf<number[]>();
    expect(lengths).toEqual([5, 10]);
  });

  test("型注釈を書くと、推論より注釈が優先される", () => {
    const level: string = "info";

    expectTypeOf(level).toEqualTypeOf<string>();
  });
});
