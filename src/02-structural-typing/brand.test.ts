import { describe, expect, expectTypeOf, test } from "vitest";
import { findOrders, type OrderID, parseOrderID, parseUserID, type UserID } from "./brand.ts";

describe("ブランド型", () => {
  test("parseUserID は形を確かめてから UserID を返す", () => {
    const id = parseUserID("u_42");

    expectTypeOf(id).toEqualTypeOf<UserID>();
    expect(id).toBe("u_42");
    expect(() => parseUserID("42")).toThrow("invalid user id");
  });

  test("ただの string は UserID の引数に渡せない", () => {
    // @ts-expect-error string は UserID ではない
    expect(findOrders("u_42")).toEqual(["o_421"]);
  });

  test("OrderID も UserID の引数に渡せない", () => {
    const order = parseOrderID("o_1");

    // @ts-expect-error OrderID は UserID ではない
    const call = () => findOrders(order);

    expect(order).toBe("o_1");
    expect(typeof call).toBe("function");
  });

  test("UserID は string として使える", () => {
    const id = parseUserID("u_42");

    expectTypeOf(id).toExtend<string>();
    expect(id.toUpperCase()).toBe("U_42");
    expectTypeOf<OrderID>().not.toEqualTypeOf<UserID>();
  });

  test("実行時にはただの文字列。ブランドは型の中にしかない", () => {
    const id = parseUserID("u_42");

    expect(typeof id).toBe("string");
    expect(Object.getOwnPropertySymbols(Object(id))).toEqual([]);
  });
});
