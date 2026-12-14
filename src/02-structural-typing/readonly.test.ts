import { describe, expect, expectTypeOf, test } from "vitest";
import { isLevel, type Level, levels, type Settings, withTag } from "./config.ts";

describe("readonly", () => {
  test("readonly のプロパティには代入できない", () => {
    const s: Settings = { level: "info", tags: [] };

    // @ts-expect-error level は readonly
    s.level = "debug";

    expect(s.level).toBe("debug");
  });

  test("readonly な配列には push がない", () => {
    const s: Settings = { level: "info", tags: ["a"] };

    // @ts-expect-error readonly string[] に push はない
    s.tags.push("b");

    expect(s.tags).toEqual(["a", "b"]);
  });

  test("変えたいときは新しいオブジェクトを作る", () => {
    const s: Settings = { level: "info", tags: ["a"] };
    const t = withTag(s, "b");

    expect(s.tags).toEqual(["a"]);
    expect(t.tags).toEqual(["a", "b"]);
  });

  test("readonly な配列は、ふつうの配列の変数に入れられない", () => {
    const s: Settings = { level: "info", tags: ["a"] };

    // @ts-expect-error readonly string[] は string[] に代入できない
    const tags: string[] = s.tags;

    expect(tags).toBe(s.tags);
  });

  test("readonly なプロパティは、readonly でない型の変数を通すと書き換えられる", () => {
    const frozen: { readonly x: number } = { x: 1 };
    const mutable: { x: number } = frozen;
    mutable.x = 2;

    expect(frozen.x).toBe(2);
  });
});

describe("as const", () => {
  test("配列に as const を付けると readonly なタプルになり、要素から union を作れる", () => {
    expectTypeOf(levels).toEqualTypeOf<readonly ["debug", "info", "warn", "error"]>();
    expectTypeOf<Level>().toEqualTypeOf<"debug" | "info" | "warn" | "error">();
  });

  test("型ガードで string を Level に絞り込む", () => {
    const input: string = "warn";

    if (isLevel(input)) {
      expectTypeOf(input).toEqualTypeOf<Level>();
    }
    expect(isLevel(input)).toBe(true);
    expect(isLevel("trace")).toBe(false);
  });

  test("as const は実行時には何もしない。Object.freeze とは別物", () => {
    expect(Object.isFrozen(levels)).toBe(false);
    expect(Object.isFrozen(Object.freeze([...levels]))).toBe(true);
  });
});
