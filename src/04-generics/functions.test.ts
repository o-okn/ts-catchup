import { describe, expect, expectTypeOf, test } from "vitest";
import {
  type ApiResponse,
  create,
  empty,
  first,
  groupBy,
  longest,
  pluck,
  routes,
  routesWithoutConst,
  tuple,
} from "./functions.ts";

type User = { id: number; name: string; team: "api" | "web" };

const users: User[] = [
  { id: 1, name: "gopher", team: "api" },
  { id: 2, name: "ferris", team: "web" },
  { id: 3, name: "duke", team: "api" },
];

describe("関数の型パラメータ", () => {
  test("引数から T が推論される", () => {
    expectTypeOf(first(users)).toEqualTypeOf<User | undefined>();
    expectTypeOf(first(["a"])).toEqualTypeOf<string | undefined>();
    expect(first(users)?.name).toBe("gopher");
  });

  test("groupBy はキーの型も推論し、Map で返す", () => {
    const byTeam = groupBy(users, (u) => u.team);

    expectTypeOf(byTeam).toEqualTypeOf<Map<"api" | "web", User[]>>();
    expect(byTeam.get("api")?.map((u) => u.id)).toEqual([1, 3]);
    expect(byTeam.get("web")?.map((u) => u.id)).toEqual([2]);
  });

  test("Map のキーは === で比べる。オブジェクトのキーは中身でなく同一性", () => {
    const byPair = groupBy([1, 2], (n) => ({ odd: n % 2 === 1 }));

    expect(byPair.size).toBe(2);
    expect(byPair.get({ odd: true })).toBeUndefined();
  });

  test("標準の Object.groupBy もある（ES2024）。キーは文字列になる", () => {
    const grouped = Object.groupBy(users, (u) => u.team);

    expectTypeOf(grouped).toEqualTypeOf<Partial<Record<"api" | "web", User[]>>>();
    expect(grouped.api?.length).toBe(2);
  });
});

describe("extends による制約", () => {
  test("length を持つものなら何でも渡せる（形による制約）", () => {
    expect(longest("go", "rust")).toBe("rust");
    expect(longest([1, 2, 3], [4])).toEqual([1, 2, 3]);
    expectTypeOf(longest("go", "rust")).toEqualTypeOf<string>();
  });

  test("制約を満たさない型はエラー", () => {
    // @ts-expect-error number には length がない
    expect(longest(1, 2)).toBe(1);
  });

  test("K extends keyof T で、T のキーだけを受け取る", () => {
    expectTypeOf(pluck(users, "name")).toEqualTypeOf<string[]>();
    expectTypeOf(pluck(users, "team")).toEqualTypeOf<Array<"api" | "web">>();
    expect(pluck(users, "id")).toEqual([1, 2, 3]);

    // @ts-expect-error email は User のキーではない
    expect(pluck(users, "email")).toEqual([undefined, undefined, undefined]);
  });

  test("number | bigint に制約しても、T どうしで + はできない", () => {
    function add<T extends number | bigint>(a: T, b: T): number | bigint {
      if (typeof a === "number" && typeof b === "number") {
        return a + b;
      }
      if (typeof a === "bigint" && typeof b === "bigint") {
        return a + b;
      }
      throw new TypeError("mixed number and bigint");
    }
    // @ts-expect-error T が number か bigint かは決まっていないので + は使えない
    const sum = <T extends number | bigint>(a: T, b: T) => a + b;

    expect(add(1, 2)).toBe(3);
    expect(add(1n, 2n)).toBe(3n);
    expect(sum(1, 2)).toBe(3);
  });
});

describe("推論が効く場面と効かない場面", () => {
  test("引数に出てこない型パラメータは推論できず unknown になる", () => {
    const xs = empty();
    const ns = empty<number>();

    expectTypeOf(xs).toEqualTypeOf<unknown[]>();
    expectTypeOf(ns).toEqualTypeOf<number[]>();
  });

  test("代入先の型からは推論される", () => {
    const ns: number[] = empty();

    expectTypeOf(ns).toEqualTypeOf<number[]>();
  });

  test("型引数は全部書くか全部省くか。一部だけは書けない", () => {
    // @ts-expect-error pluck は型パラメータを 2 つ取るので、1 つだけは書けない
    const names = pluck<User>(users, "name");

    expect(names).toEqual(["gopher", "ferris", "duke"]);
  });

  test("デフォルト型のある型パラメータは省けるが、推論ではなくデフォルト型で埋まる", () => {
    function pair<A, B = string>(a: A, b: B): [A, B] {
      return [a, b];
    }
    const inferred = pair(1, true);
    const partial = pair<number>(1, "x");

    expectTypeOf(inferred).toEqualTypeOf<[number, boolean]>();
    expectTypeOf(partial).toEqualTypeOf<[number, string]>();
    // @ts-expect-error B は推論されず string になるので、true は渡せない
    expect(pair<number>(1, true)).toEqual([1, true]);
  });

  test("可変長引数はタプルとして推論される", () => {
    expectTypeOf(tuple(1, "a", true)).toEqualTypeOf<[number, string, boolean]>();
  });

  test("const 型パラメータを付けると、リテラル型のまま推論される", () => {
    const r = routes(["/users", "/teams"]);
    const w = routesWithoutConst(["/users", "/teams"]);

    expectTypeOf(r).toEqualTypeOf<readonly ["/users", "/teams"]>();
    expectTypeOf(w).toEqualTypeOf<string[]>();
    expect(r).toEqual(w);
  });
});

describe("デフォルト型と、実行時に型がないこと", () => {
  test("型引数を省くとデフォルト型が使われる", () => {
    const r: ApiResponse = { ok: true, data: 1 };
    const typed: ApiResponse<User> = { ok: true, data: { id: 1, name: "gopher", team: "api" } };

    if (r.ok) {
      expectTypeOf(r.data).toEqualTypeOf<unknown>();
    }
    if (typed.ok) {
      expectTypeOf(typed.data).toEqualTypeOf<User>();
    }
    expect(r.ok && typed.ok).toBe(true);
  });

  test("T から値を作れないので、コンストラクタを値として渡す", () => {
    class Counter {
      count = 0;
    }
    const c = create(Counter);

    expectTypeOf(c).toEqualTypeOf<Counter>();
    expect(c).toBeInstanceOf(Counter);
  });

  test("ジェネリクスの関数は実行時には 1 つ。型引数ごとに別の関数ができるわけではない", () => {
    const forNumbers: (xs: readonly number[]) => number | undefined = first;
    const forStrings: (xs: readonly string[]) => string | undefined = first;

    expect(forNumbers).toBe(forStrings);
    expect(first.length).toBe(1);
  });
});
