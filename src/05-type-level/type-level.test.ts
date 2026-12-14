import { describe, expect, expectTypeOf, test } from "vitest";
import type {
  Awaited1,
  ElementOf,
  IsString,
  MyAwaited,
  MyExclude,
  MyExtract,
  MyNonNullable,
  MyOmit,
  MyParameters,
  MyReturnType,
  ToArray,
  ToArrayNonDist,
} from "./conditional.ts";
import {
  type Config,
  type ConfigKey,
  type ConfigValue,
  defaultConfig,
  getConfig,
  type Method,
  type PortType,
} from "./keyof.ts";
import {
  type Getters,
  type Mutable,
  type MyPartial,
  type MyPick,
  type MyReadonly,
  type MyRecord,
  type MyRequired,
  makeGetters,
  type OmitByValue,
  type User,
} from "./mapped.ts";
import { buildPath, matchRoute, type ParamNames, type RouteParams } from "./route.ts";
import { annotated, type RouteName, routes, routesConst } from "./satisfies.ts";
import type { DeepReadonly, Merged, Repeat } from "./too-much.ts";

describe("keyof・インデックスアクセス型・型の世界の typeof", () => {
  test("typeof で値から型を取り出す", () => {
    expectTypeOf<Config>().toEqualTypeOf<{ port: number; host: string; debug: boolean }>();
  });

  test("keyof はキーの union", () => {
    expectTypeOf<ConfigKey>().toEqualTypeOf<"port" | "host" | "debug">();
  });

  test("T[K] でプロパティの型を引く。K に union を渡すと値の型の union", () => {
    expectTypeOf<PortType>().toEqualTypeOf<number>();
    expectTypeOf<ConfigValue>().toEqualTypeOf<number | string | boolean>();
  });

  test("K extends keyof T で、キーごとに戻り値の型が変わる", () => {
    expectTypeOf(getConfig(defaultConfig, "port")).toEqualTypeOf<number>();
    expectTypeOf(getConfig(defaultConfig, "host")).toEqualTypeOf<string>();
    // @ts-expect-error 存在しないキーは渡せない
    getConfig(defaultConfig, "timeout");
  });

  test("as const の配列から、要素の union を作る", () => {
    expectTypeOf<Method>().toEqualTypeOf<"GET" | "POST" | "PUT" | "DELETE">();
  });
});

describe("mapped 型", () => {
  test("readonly と ? を付ける", () => {
    expectTypeOf<MyReadonly<{ a: number }>>().toEqualTypeOf<{ readonly a: number }>();
    expectTypeOf<MyPartial<{ a: number }>>().toEqualTypeOf<{ a?: number }>();
    expectTypeOf<MyReadonly<User>>().toEqualTypeOf<Readonly<User>>();
    expectTypeOf<MyPartial<User>>().toEqualTypeOf<Partial<User>>();
  });

  test("-? と -readonly で外す", () => {
    expectTypeOf<MyRequired<User>>().toEqualTypeOf<{
      readonly id: number;
      name: string;
      email: string;
    }>();
    expectTypeOf<Mutable<User>>().toEqualTypeOf<{ id: number; name: string; email?: string }>();
  });

  test("keyof T をたどる mapped 型は、元の修飾子を引き継ぐ（homomorphic）", () => {
    expectTypeOf<MyPick<User, "id" | "email">>().toEqualTypeOf<{
      readonly id: number;
      email?: string;
    }>();
    expectTypeOf<MyPick<User, "id">>().toEqualTypeOf<Pick<User, "id">>();
  });

  test("keyof T をたどらない mapped 型は修飾子を引き継がない", () => {
    expectTypeOf<MyRecord<"a" | "b", number>>().toEqualTypeOf<{ a: number; b: number }>();
    expectTypeOf<MyRecord<"a", number>>().toEqualTypeOf<Record<"a", number>>();
  });

  test("as でキーを付け替える。修飾子（? や readonly）は付け替えたキーにも残る", () => {
    expectTypeOf<Getters<User>>().toEqualTypeOf<{
      readonly getId: () => number;
      getName: () => string;
      getEmail?: () => string | undefined;
    }>();
    expectTypeOf(makeGetters({ id: 1, name: "gopher" }).getName).returns.toEqualTypeOf<string>();
  });

  test("as で never を返すとキーが消える", () => {
    expectTypeOf<OmitByValue<{ a: number; b: string; c: number }, number>>().toEqualTypeOf<{
      b: string;
    }>();
  });

  test("readonly は型だけの約束。実行時には書き換えられる", () => {
    const user: MyReadonly<{ name: string }> = { name: "gopher" };
    const loose: { name: string } = user;
    loose.name = "changed";
    expect(user.name).toBe("changed");
  });
});

describe("conditional 型", () => {
  test("T extends U ? X : Y", () => {
    expectTypeOf<IsString<"a">>().toEqualTypeOf<true>();
    expectTypeOf<IsString<1>>().toEqualTypeOf<false>();
  });

  test("裸の型パラメータに union を渡すと、要素ごとに分配される", () => {
    expectTypeOf<IsString<"a" | 1>>().toEqualTypeOf<boolean>();
    expectTypeOf<ToArray<string | number>>().toEqualTypeOf<string[] | number[]>();
  });

  test("[T] で包むと分配されない", () => {
    expectTypeOf<ToArrayNonDist<string | number>>().toEqualTypeOf<(string | number)[]>();
  });

  test("never は空の union なので、分配すると never になる", () => {
    expectTypeOf<ToArray<never>>().toEqualTypeOf<never>();
    expectTypeOf<ToArrayNonDist<never>>().toEqualTypeOf<never[]>();
  });

  test("分配を使って Exclude / Extract / NonNullable を書く", () => {
    type T = "a" | "b" | "c";
    expectTypeOf<MyExclude<T, "a">>().toEqualTypeOf<"b" | "c">();
    expectTypeOf<MyExtract<T, "a" | "z">>().toEqualTypeOf<"a">();
    expectTypeOf<MyNonNullable<string | null | undefined>>().toEqualTypeOf<string>();
    expectTypeOf<MyExclude<T, "a">>().toEqualTypeOf<Exclude<T, "a">>();
  });

  test("infer で型の一部を取り出す", () => {
    const parse = (input: string, radix: number) => Number.parseInt(input, radix);
    expectTypeOf<MyReturnType<typeof parse>>().toEqualTypeOf<number>();
    expectTypeOf<MyParameters<typeof parse>>().toEqualTypeOf<[input: string, radix: number]>();
    expectTypeOf<MyReturnType<typeof parse>>().toEqualTypeOf<ReturnType<typeof parse>>();
    expectTypeOf<ElementOf<readonly ["x", "y"]>>().toEqualTypeOf<"x" | "y">();
  });

  test("再帰すると入れ子もほどける", () => {
    expectTypeOf<Awaited1<Promise<Promise<number>>>>().toEqualTypeOf<Promise<number>>();
    expectTypeOf<MyAwaited<Promise<Promise<number>>>>().toEqualTypeOf<number>();
    expectTypeOf<MyAwaited<Promise<Promise<number>>>>().toEqualTypeOf<
      Awaited<Promise<Promise<number>>>
    >();
  });

  test("Omit はキーの絞り込み付き mapped 型で書ける", () => {
    expectTypeOf<MyOmit<User, "email">>().toEqualTypeOf<{ readonly id: number; name: string }>();
    expectTypeOf<MyOmit<User, "email">>().toEqualTypeOf<Omit<User, "email">>();
  });
});

describe("template literal 型", () => {
  test("ルートの文字列からパラメータ名を取り出す", () => {
    expectTypeOf<ParamNames<"/users/:id">>().toEqualTypeOf<"id">();
    expectTypeOf<ParamNames<"/users/:userId/posts/:postId">>().toEqualTypeOf<"userId" | "postId">();
    expectTypeOf<ParamNames<"/health">>().toEqualTypeOf<never>();
    expectTypeOf<RouteParams<"/users/:userId/posts/:postId">>().toEqualTypeOf<{
      userId: string;
      postId: string;
    }>();
  });

  test("matchRoute の戻り値は、パターンから決まる型を持つ", () => {
    const params = matchRoute("/users/:userId/posts/:postId", "/users/42/posts/7");
    expectTypeOf(params).toEqualTypeOf<{ userId: string; postId: string } | undefined>();
    expect(params).toEqual({ userId: "42", postId: "7" });
    expect(params?.userId).toBe("42");
    // @ts-expect-error パターンにないパラメータは読めない
    params?.id;
  });

  test("合わないパスは undefined", () => {
    expect(matchRoute("/users/:id", "/users")).toBeUndefined();
    expect(matchRoute("/users/:id", "/teams/1")).toBeUndefined();
    expect(matchRoute("/users/:id", "/users/")).toBeUndefined();
    expect(matchRoute("/users/:id", "/users/%E0")).toBeUndefined();
  });

  test("パターンが文字列リテラルでないと、型は何も教えてくれない", () => {
    const pattern: string = "/users/:id";
    expectTypeOf<ParamNames<string>>().toEqualTypeOf<never>();
    const params = matchRoute(pattern, "/users/1");
    expectTypeOf(params).toEqualTypeOf<RouteParams<string> | undefined>();
    expect(params).toEqual({ id: "1" });
    // @ts-expect-error 実行時には id があるが、型には何のキーもない
    params?.id;
  });

  test("buildPath は必要なパラメータを型で要求する", () => {
    expect(buildPath("/users/:id/posts/:postId", { id: "a b", postId: "7" })).toBe(
      "/users/a%20b/posts/7",
    );
    // @ts-expect-error postId が足りない
    expect(() => buildPath("/users/:id/posts/:postId", { id: "1" })).toThrow("missing param");
  });
});

describe("satisfies", () => {
  test("型注釈は、値の型を注釈の型まで広げる", () => {
    expectTypeOf(annotated.getUser).toEqualTypeOf<
      { method: Method; path: `/${string}` } | undefined
    >();
  });

  test("satisfies は検査だけして、推論された型を残す。キーも literal も残る", () => {
    expectTypeOf(routes.getUser).toEqualTypeOf<{ method: "GET"; path: "/users/:id" }>();
    expectTypeOf(routes).not.toHaveProperty("deleteUser");
    // @ts-expect-error routes にないキーは型エラー。注釈した annotated では通ってしまう（下）
    routes.deleteUser;
    expectTypeOf(annotated.deleteUser).toEqualTypeOf<
      { method: Method; path: `/${string}` } | undefined
    >();
  });

  test("as const を足すと readonly も付く", () => {
    expectTypeOf(routesConst.getUser).toEqualTypeOf<{
      readonly method: "GET";
      readonly path: "/users/:id";
    }>();
    expectTypeOf<RouteName>().toEqualTypeOf<"getUser" | "createUser">();
    expectTypeOf(matchRoute(routesConst.getUser.path, "/users/1")).toEqualTypeOf<
      { id: string } | undefined
    >();
  });

  test("satisfies で型に合わない値は弾かれる", () => {
    const bad = {
      // @ts-expect-error PATCH は Method にない
      update: { method: "PATCH", path: "/users/:id" },
    } satisfies Record<string, { method: Method; path: string }>;
    expect(bad.update.method).toBe("PATCH");
  });
});

describe("やりすぎの線引き", () => {
  test("DeepReadonly は入れ子まで readonly にする", () => {
    type Nested = { a: { b: number[] } };
    expectTypeOf<DeepReadonly<Nested>>().toEqualTypeOf<{
      readonly a: { readonly b: readonly number[] };
    }>();
  });

  test("Simplify は交差型をひとつの object 型に見せる", () => {
    expectTypeOf<Merged>().toEqualTypeOf<{ a: number; b: string }>();
  });

  test("再帰が深すぎると tsc があきらめる", () => {
    expectTypeOf<Repeat<"ab", 3>>().toEqualTypeOf<"ababab">();
    // @ts-expect-error Type instantiation is excessively deep and possibly infinite.
    type TooDeep = Repeat<"a", 2000>;
    expectTypeOf<TooDeep>().not.toBeNever();
  });
});
