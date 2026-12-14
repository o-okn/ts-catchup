import { describe, expect, test } from "vitest";
import { portOf, portWithNullish, portWithOr } from "./defaults.ts";

describe("== と ===", () => {
  test("=== は型が違えば false。変換しない", () => {
    const zero: unknown = 0;
    const empty: unknown = "";

    expect(zero === empty).toBe(false);
  });

  test("== は型を変換してから比べるので、直感に反する結果が出る", () => {
    const zero: unknown = 0;
    const empty: unknown = "";
    const zeroString: unknown = "0";

    // biome-ignore lint/suspicious/noDoubleEquals: == の型変換を見せるための例
    expect(zero == empty).toBe(true);
    // biome-ignore lint/suspicious/noDoubleEquals: == の型変換を見せるための例
    expect(zero == zeroString).toBe(true);
    // biome-ignore lint/suspicious/noDoubleEquals: == の型変換を見せるための例
    expect(empty == zeroString).toBe(false);
  });

  test("== で唯一よく使われるのは x == null（null と undefined の両方に一致）", () => {
    const values: unknown[] = [null, undefined, 0, "", false];

    expect(values.map((v) => v == null)).toEqual([true, true, false, false, false]);
  });

  test("オブジェクトの === は中身ではなく同じものかどうかを比べる", () => {
    const a = { x: 1 };
    const b = { x: 1 };

    expect(a === b).toBe(false);
    // biome-ignore lint/suspicious/noSelfCompare: 同じものなら true になることを見せる
    expect(a === a).toBe(true);
    expect(a).toEqual(b);
  });

  test("NaN は自分自身と等しくない。Object.is と Number.isNaN で調べる", () => {
    const n = Number("not a number");

    // biome-ignore lint/suspicious/noSelfCompare: NaN が自分と等しくないことを見せる
    expect(n === n).toBe(false);
    expect(Number.isNaN(n)).toBe(true);
    expect(Object.is(n, Number.NaN)).toBe(true);
  });

  test("TS は型が重ならない比較をコンパイルエラーにする", () => {
    const n = 0;
    const s = "";

    // @ts-expect-error number と string は重ならないので比較が意味をなさない
    expect(n === s).toBe(false);
  });
});

describe("null と undefined", () => {
  test("代入していない変数、ないプロパティ、返り値のない関数は undefined", () => {
    let declared: number | undefined;
    const obj: { a?: number } = {};
    const noReturn = (): void => {};

    expect(declared).toBeUndefined();
    expect(obj.a).toBeUndefined();
    expect(noReturn()).toBeUndefined();
    declared = 1;
    expect(declared).toBe(1);
  });

  test("typeof null は 'object'、typeof undefined は 'undefined'", () => {
    const values: unknown[] = [null, undefined];

    expect(values.map((v) => typeof v)).toEqual(["object", "undefined"]);
  });

  test("JSON には undefined がない。undefined のプロパティは消え、null は残る", () => {
    expect(JSON.stringify({ a: undefined, b: null })).toBe('{"b":null}');
  });

  test("プロパティがない と 値が undefined は in で区別できる", () => {
    const missing: { a?: number | undefined } = {};
    const explicit: { a?: number | undefined } = { a: undefined };

    expect(missing.a).toBe(explicit.a);
    expect("a" in missing).toBe(false);
    expect("a" in explicit).toBe(true);
  });
});

describe("truthy と falsy", () => {
  test("falsy は false, 0, -0, 0n, '', null, undefined, NaN の 8 つだけ", () => {
    const falsy: unknown[] = [false, 0, -0, 0n, "", null, undefined, Number.NaN];

    expect(falsy.every((v) => !v)).toBe(true);
  });

  test("空の配列やオブジェクト、'0'、'false' は truthy", () => {
    const truthy: unknown[] = [[], {}, "0", "false", -1, Number.POSITIVE_INFINITY];

    expect(truthy.every((v) => Boolean(v))).toBe(true);
  });
});

describe("?? と ||、?.", () => {
  test("|| は falsy なら右を使うので、0 を「未指定」と取り違える", () => {
    expect(portWithOr(undefined)).toBe(8080);
    expect(portWithOr(0)).toBe(8080);
    expect(portWithOr(3000)).toBe(3000);
  });

  test("?? は null と undefined のときだけ右を使う", () => {
    expect(portWithNullish(undefined)).toBe(8080);
    expect(portWithNullish(0)).toBe(0);
    expect(portWithNullish(3000)).toBe(3000);
  });

  test("?. は途中が null / undefined なら、そこで止まって undefined を返す", () => {
    expect(portOf({})).toBeUndefined();
    expect(portOf({ server: {} })).toBeUndefined();
    expect(portOf({ server: { port: 3000 } })).toBe(3000);
  });

  test("?. のない書き方で途中が undefined だと TypeError", () => {
    const config: { server?: { port: number } } = {};
    const read = () => {
      // @ts-expect-error server は undefined かもしれない
      return config.server.port;
    };

    expect(read).toThrow(TypeError);
  });
});
