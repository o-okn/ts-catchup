import { describe, expect, test } from "vitest";
import { moveBy, type Point, resetLocal, shout } from "./values.ts";

describe("値と参照", () => {
  test("プリミティブは代入でコピーされ、元の変数は変わらない", () => {
    const a = "go";
    let b = a;
    b += "pher";

    expect(a).toBe("go");
    expect(b).toBe("gopher");
  });

  test("文字列は不変。メソッドは新しい文字列を返す", () => {
    const s = "gopher";

    expect(shout(s)).toBe("GOPHER");
    expect(s).toBe("gopher");
  });

  test("オブジェクトの代入は参照のコピー。同じものを指す", () => {
    const p: Point = { x: 1, y: 2 };
    const q = p;
    q.x = 10;

    expect(p.x).toBe(10);
    expect(q).toBe(p);
  });

  test("関数に渡したオブジェクトを書き換えると、呼び出し元から見える", () => {
    const p: Point = { x: 1, y: 2 };
    moveBy(p, 5);

    expect(p).toEqual({ x: 6, y: 2 });
  });

  test("引数の変数に別のオブジェクトを入れ直しても、呼び出し元は変わらない", () => {
    const p: Point = { x: 1, y: 2 };
    const r = resetLocal(p);

    expect(p).toEqual({ x: 1, y: 2 });
    expect(r).toEqual({ x: 0, y: 0 });
  });

  test("const は変数の再代入を禁じるだけで、中身の書き換えは止めない", () => {
    const p: Point = { x: 1, y: 2 };
    p.y = 20;

    expect(p.y).toBe(20);
  });

  test("Object.freeze は浅い。入れ子の中身は書き換えられる", () => {
    const frozen = Object.freeze({ p: { x: 1, y: 2 } });
    frozen.p.x = 100;

    expect(frozen.p.x).toBe(100);
    expect(Object.isFrozen(frozen)).toBe(true);
    expect(Object.isFrozen(frozen.p)).toBe(false);
  });
});
