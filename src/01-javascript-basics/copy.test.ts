import { describe, expect, expectTypeOf, test } from "vitest";
import { Greeter } from "./this.ts";

type User = {
  name: string;
  tags: string[];
  address: { city: string };
  joinedAt: Date;
};

function makeUser(): User {
  return {
    name: "gopher",
    tags: ["go"],
    address: { city: "Tokyo" },
    joinedAt: new Date("2026-01-01T00:00:00Z"),
  };
}

describe("浅いコピー", () => {
  test("スプレッドは 1 段目だけコピーする。入れ子は共有される", () => {
    const u = makeUser();
    const c = { ...u };
    c.name = "ferris";
    c.tags.push("rust");
    c.address.city = "Osaka";

    expect(u.name).toBe("gopher");
    expect(u.tags).toEqual(["go", "rust"]);
    expect(u.address.city).toBe("Osaka");
    expect(c.address).toBe(u.address);
  });

  test("配列のスプレッドと slice も浅いコピー", () => {
    const rows = [{ id: 1 }, { id: 2 }];
    const spread = [...rows];
    const sliced = rows.slice();
    spread.push({ id: 3 });

    expect(rows).toHaveLength(2);
    expect(spread[0]).toBe(rows[0]);
    expect(sliced[1]).toBe(rows[1]);
  });

  test("入れ子を変えたいなら、変える段までスプレッドで作り直す", () => {
    const u = makeUser();
    const c = { ...u, address: { ...u.address, city: "Osaka" } };

    expect(u.address.city).toBe("Tokyo");
    expect(c.address.city).toBe("Osaka");
    expect(c.tags).toBe(u.tags);
  });
});

describe("structuredClone（深いコピー）", () => {
  test("入れ子まで別のオブジェクトになる。Date も Date のまま", () => {
    const u = makeUser();
    const c = structuredClone(u);
    c.tags.push("rust");
    c.address.city = "Osaka";

    expect(u.tags).toEqual(["go"]);
    expect(u.address.city).toBe("Tokyo");
    expect(c.joinedAt).toBeInstanceOf(Date);
    expect(c.joinedAt).not.toBe(u.joinedAt);
    expect(c.joinedAt.getTime()).toBe(u.joinedAt.getTime());
  });

  test("Map や循環参照もコピーできる", () => {
    type Node = { name: string; self?: Node };
    const node: Node = { name: "a" };
    node.self = node;
    const m = new Map([["k", node]]);

    const c = structuredClone(m);
    const copied = c.get("k");

    expect(copied).not.toBe(node);
    expect(copied?.self).toBe(copied);
  });

  test("関数はコピーできず DataCloneError になる", () => {
    expect(() => structuredClone({ f: () => 1 })).toThrow(DOMException);
  });

  test("クラスのインスタンスはプロトタイプを失い、ただのオブジェクトになる", () => {
    class Money {
      amount: number;
      constructor(amount: number) {
        this.amount = amount;
      }
      format(): string {
        return `${this.amount} JPY`;
      }
    }
    const m = new Money(100);
    const c = structuredClone(m);

    expectTypeOf(c).toEqualTypeOf<Money>();
    expect(c).not.toBeInstanceOf(Money);
    expect(Object.getPrototypeOf(c)).toBe(Object.prototype);
    expect(Object.keys(c)).toEqual(["amount"]);
    expect("format" in c).toBe(false);
  });

  test("インスタンスのフィールドに関数があると（アロー関数のフィールドなど）コピーできない", () => {
    expect(() => structuredClone(new Greeter("gopher"))).toThrow(DOMException);
  });

  test("JSON 経由のコピーは Date を文字列に、undefined を消してしまう", () => {
    const u = { ...makeUser(), nickname: undefined };
    const c: unknown = JSON.parse(JSON.stringify(u));

    expect(c).toEqual({
      name: "gopher",
      tags: ["go"],
      address: { city: "Tokyo" },
      joinedAt: "2026-01-01T00:00:00.000Z",
    });
    expect(typeof c === "object" && c !== null && "nickname" in c).toBe(false);
  });
});
