import { describe, expect, expectTypeOf, test } from "vitest";
import type { User } from "./fetch-state.ts";
import { assertIsUser, type Cat, type Dog, formatValue, isUser, speak } from "./narrowing.ts";

describe("絞り込み（narrowing）", () => {
  test("typeof、instanceof、== null で分岐すると、各枝で型が狭まる", () => {
    expect(formatValue(null)).toBe("(なし)");
    expect(formatValue(undefined)).toBe("(なし)");
    expect(formatValue(new Date("2026-12-14T00:00:00Z"))).toBe("2026-12-14");
    expect(formatValue(1.5)).toBe("1.50");
    expect(formatValue(true)).toBe("はい");
    expect(formatValue("go")).toBe("go");
  });

  test("枝の中で型がどう狭まるか", () => {
    const kind = (value: string | number | null): string => {
      if (typeof value === "string") {
        expectTypeOf(value).toEqualTypeOf<string>();
        return "string";
      }
      if (value === null) {
        expectTypeOf(value).toEqualTypeOf<null>();
        return "null";
      }
      expectTypeOf(value).toEqualTypeOf<number>();
      return "number";
    };

    expect([kind("go"), kind(null), kind(1)]).toEqual(["string", "null", "number"]);
  });

  test("typeof null は 'object' なので、object の絞り込みには null の除外が要る", () => {
    const keys = (value: object | string | null): string[] => {
      if (typeof value === "object") {
        expectTypeOf(value).toEqualTypeOf<object | null>();
        return value === null ? [] : Object.keys(value);
      }
      return [value];
    };

    expect(keys(null)).toEqual([]);
    expect(keys({ a: 1 })).toEqual(["a"]);
    expect(keys("go")).toEqual(["go"]);
  });

  test("in で、そのプロパティを持つほうに絞り込む", () => {
    const cat: Cat = { name: "tama", meow: () => "nya" };
    const dog: Dog = { name: "pochi", bark: () => "wan" };

    expect(speak(cat)).toBe("nya");
    expect(speak(dog)).toBe("wan");
  });

  test("instanceof はプロトタイプの鎖を見る。実行時に存在するコンストラクタにしか使えない", () => {
    const e: unknown = new RangeError("out of range");

    if (e instanceof Error) {
      expectTypeOf(e).toEqualTypeOf<Error>();
      expect(e.message).toBe("out of range");
    }
    expect(e instanceof RangeError).toBe(true);
  });
});

describe("ユーザー定義の型ガードと asserts", () => {
  test("value is User を返す関数で、unknown を User に絞り込む", () => {
    const data: unknown = JSON.parse('{"id":"u_1","name":"gopher"}');

    if (isUser(data)) {
      expectTypeOf(data).toEqualTypeOf<User>();
      expect(data.name).toBe("gopher");
    }
    expect(isUser({ id: 1, name: "gopher" })).toBe(false);
    expect(isUser(null)).toBe(false);
  });

  test("asserts は、通らなければ例外、通れば以降の型を狭める", () => {
    const data: unknown = JSON.parse('{"id":"u_1","name":"gopher"}');
    assertIsUser(data);

    expectTypeOf(data).toEqualTypeOf<User>();
    expect(data.id).toBe("u_1");
    expect(() => assertIsUser({ id: "u_1" })).toThrow(TypeError);
  });

  test("型ガードの中身が間違っていても、TS は信じる", () => {
    const lyingGuard = (value: unknown): value is User => typeof value === "object";
    const data: unknown = {};

    if (lyingGuard(data)) {
      expectTypeOf(data).toEqualTypeOf<User>();
      expect(data.name).toBeUndefined();
    }
  });

  test("filter に型ガードを渡すと、配列の要素の型も狭まる", () => {
    const values: unknown[] = [{ id: "u_1", name: "a" }, 1, { id: "u_2", name: "b" }];
    const users = values.filter(isUser);

    expectTypeOf(users).toEqualTypeOf<User[]>();
    expect(users.map((u) => u.id)).toEqual(["u_1", "u_2"]);
  });

  test("TS 5.5 からは、単純な式なら型ガードを書かなくても推論される", () => {
    const values = ["a", undefined, "b"];
    const defined = values.filter((v) => v !== undefined);

    expectTypeOf(defined).toEqualTypeOf<string[]>();
    expect(defined).toEqual(["a", "b"]);
  });
});
