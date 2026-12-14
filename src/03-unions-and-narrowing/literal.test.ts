import { describe, expect, expectTypeOf, test } from "vitest";
import { Level, severity } from "./narrowing.ts";

type Direction = "north" | "east" | "south" | "west";

function turnRight(d: Direction): Direction {
  switch (d) {
    case "north":
      return "east";
    case "east":
      return "south";
    case "south":
      return "west";
    case "west":
      return "north";
  }
}

describe("リテラル型と union", () => {
  test("リテラル型は 1 つの値だけを持つ型", () => {
    const d: Direction = "north";

    // @ts-expect-error "up" は Direction にない
    const wrong: Direction = "up";

    expect(turnRight(d)).toBe("east");
    expect(wrong).toBe("up");
  });

  test("union は「どれか 1 つ」。数値や真偽値のリテラルも混ぜられる", () => {
    type DiceFace = 1 | 2 | 3 | 4 | 5 | 6;
    const roll: DiceFace = 6;

    // @ts-expect-error 7 は DiceFace にない
    const bad: DiceFace = 7;

    expect(roll + bad).toBe(13);
  });

  test("string を受け取る関数に Direction は渡せるが、逆はできない", () => {
    const upper = (s: string) => s.toUpperCase();
    const input: string = "north";

    expect(upper(turnRight("west"))).toBe("NORTH");
    // @ts-expect-error string は Direction より広い
    expect(turnRight(input)).toBe("east");
  });

  test("enum の代わりに as const のオブジェクトを使う", () => {
    expectTypeOf<Level>().toEqualTypeOf<"debug" | "info" | "warn" | "error">();
    expect(severity(Level.Warn)).toBe(2);
    expect(severity("error")).toBe(3);
    expect(Object.values(Level)).toEqual(["debug", "info", "warn", "error"]);
  });
});
