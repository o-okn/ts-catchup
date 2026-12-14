import { describe, expect, expectTypeOf, test } from "vitest";
import { Ferris, Gopher, label, length, Money, type Named, Points, type Vec } from "./shapes.ts";

describe("構造的型付け: 名前ではなく形で互換性が決まる", () => {
  test("Point 型の引数に、別の名前の Vec 型の値を渡せる", () => {
    const v: Vec = { x: 3, y: 4 };

    expect(length(v)).toBe(5);
  });

  test("プロパティが多い分には、少ない型に代入できる", () => {
    const user = { name: "gopher", age: 16 };

    expect(label(user)).toBe("<gopher>");
    expectTypeOf(user).toExtend<Named>();
  });

  test("クラスも形で比べる。Gopher のインスタンスを Ferris 型の変数に入れられる", () => {
    const f: Ferris = new Gopher("gopher");

    expect(f.name).toBe("gopher");
    expect(f instanceof Ferris).toBe(false);
  });

  test("# の private フィールドを持つクラスは、形が同じでも別の型になる", () => {
    // @ts-expect-error Money と Points は # の private フィールドが別物なので互換でない
    const p: Points = new Money(100);

    expect(p.amount).toBe(100);
    expect(new Points(1).kind()).toBe("Points");
  });

  test("引数の少ない関数は、引数の多い関数の型に代入できる", () => {
    const callback: (value: string, index: number) => string = (value) => value.toUpperCase();

    expect(["go", "ts"].map(callback)).toEqual(["GO", "TS"]);
  });
});

type Options = {
  verbose?: boolean;
  retries?: number;
};

describe("余分なプロパティのチェック", () => {
  test("オブジェクトリテラルを直接渡すと、余分なプロパティはエラーになる", () => {
    // @ts-expect-error age は Named にない
    expect(label({ name: "gopher", age: 16 })).toBe("<gopher>");
  });

  test("一度変数に入れてから渡すと、余分なプロパティは見逃される", () => {
    const user = { name: "gopher", age: 16 };

    expect(label(user)).toBe("<gopher>");
  });

  test("打ち間違いも、リテラルなら捕まる", () => {
    // @ts-expect-error verbos は Options にない（verbose の打ち間違い）
    const opts: Options = { verbos: true };

    expect(opts).toEqual({ verbos: true });
  });

  test("全部が省略可能な型（weak type）には、1 つも重ならない値は変数経由でも入らない", () => {
    const typo = { verbos: true };
    // @ts-expect-error Options と共通のプロパティが 1 つもない
    const opts: Options = typo;

    expect(opts).toEqual({ verbos: true });
  });

  test("1 つでも重なれば、変数経由の打ち間違いは見逃される", () => {
    const typo = { retries: 3, verbos: true };
    const opts: Options = typo;

    expect(opts.verbose).toBeUndefined();
  });
});
