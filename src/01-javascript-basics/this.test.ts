import { describe, expect, test } from "vitest";
import { Greeter, nameOf } from "./this.ts";

describe("this は呼び出し方で決まる", () => {
  test("obj.method() と呼べば this は obj", () => {
    const g = new Greeter("gopher");

    expect(g.greet()).toBe("hello, gopher");
  });

  test("メソッドを取り出して単独で呼ぶと this は undefined になり落ちる", () => {
    const g = new Greeter("gopher");
    const f = g.greet;

    expect(() => f()).toThrow(TypeError);
  });

  test("別のオブジェクトに付け替えると、this はそのオブジェクトになる", () => {
    const g = new Greeter("gopher");
    const other = { name: "ferris", greet: g.greet };

    expect(other.greet()).toBe("hello, ferris");
  });

  test("bind で this を固定できる", () => {
    const g = new Greeter("gopher");
    const f = g.greet.bind(g);

    expect(f()).toBe("hello, gopher");
  });

  test("call で this を渡して呼べる", () => {
    expect(nameOf.call({ name: "gopher" })).toBe("gopher");
  });

  test("アロー関数は this を持たず、定義した場所の this を使う", () => {
    const g = new Greeter("gopher");
    const f = g.greetArrow;
    const other = { name: "ferris", greet: g.greetArrow };

    expect(f()).toBe("hello, gopher");
    expect(other.greet()).toBe("hello, gopher");
  });

  test("コールバックに渡すとメソッドは this を失う。アロー関数なら失わない", () => {
    const g = new Greeter("gopher");

    expect(() => ["a"].map(g.greet)).toThrow(TypeError);
    expect(["a"].map(g.greetArrow)).toEqual(["hello, gopher"]);
    expect(["a"].map(() => g.greet())).toEqual(["hello, gopher"]);
  });
});

describe("class の正体はプロトタイプ", () => {
  test("class は関数である", () => {
    expect(typeof Greeter).toBe("function");
  });

  test("インスタンスのプロトタイプは Greeter.prototype", () => {
    const g = new Greeter("gopher");

    expect(Object.getPrototypeOf(g)).toBe(Greeter.prototype);
  });

  test("メソッドはインスタンスではなくプロトタイプに 1 つだけある", () => {
    const a = new Greeter("a");
    const b = new Greeter("b");

    expect(Object.hasOwn(a, "greet")).toBe(false);
    expect(Object.hasOwn(Greeter.prototype, "greet")).toBe(true);
    expect(a.greet).toBe(b.greet);
  });

  test("アロー関数のフィールドはインスタンスごとに作られる", () => {
    const a = new Greeter("a");
    const b = new Greeter("b");

    expect(Object.hasOwn(a, "greetArrow")).toBe(true);
    expect(a.greetArrow).not.toBe(b.greetArrow);
  });

  test("プロパティが見つからなければプロトタイプをたどる", () => {
    const g = new Greeter("gopher");

    expect(Object.hasOwn(g, "toString")).toBe(false);
    expect(Object.getPrototypeOf(Greeter.prototype)).toBe(Object.prototype);
    expect(g.toString).toBe(Object.prototype.toString);
  });

  test("Object.keys は自分のプロパティだけを返す", () => {
    const g = new Greeter("gopher");

    expect(Object.keys(g)).toEqual(["name", "greetArrow"]);
  });
});
