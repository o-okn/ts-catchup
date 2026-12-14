import { describe, expect, expectTypeOf, test } from "vitest";
import { z } from "zod";
import { type Config, type ConfigInput, loadConfig } from "./env.ts";
import { type Fetch, fetchRepo, type Repo, RepoFetchError, RepoSchema } from "./github.ts";
import { nonEmptyString, type StandardSchemaV1, validate } from "./standard-schema.ts";
import { isUser, parseJson, parseUserUnchecked, type User } from "./user.ts";

describe("型注釈は何も検証しない", () => {
  test("JSON.parse の戻り値は any なので、User と書けば User として通ってしまう", () => {
    const user = parseUserUnchecked('{"name":"gopher","age":"sixteen"}');

    expectTypeOf(user.age).toEqualTypeOf<number>();
    expect(typeof user.age).toBe("string");
    expect(user.age.toFixed).toBeUndefined();
  });

  test("足りないフィールドは undefined のまま。Go のようにゼロ値で埋まらない", () => {
    const user = parseUserUnchecked('{"name":"gopher"}');

    expect(user.age).toBeUndefined();
  });

  test("unknown で受ければ、検査しないと使えない", () => {
    const value = parseJson('{"name":"gopher","age":16}');

    // @ts-expect-error unknown のプロパティは読めない
    value.name;

    if (isUser(value)) {
      expectTypeOf(value).toEqualTypeOf<User>();
      expect(value.name).toBe("gopher");
    } else {
      expect.unreachable();
    }
  });

  test("手書きの型ガードは、書いた検査しかしない", () => {
    expect(isUser({ name: "gopher", age: 16 })).toBe(true);
    expect(isUser({ name: "gopher", age: "16" })).toBe(false);
    expect(isUser({ name: "gopher", age: -1 })).toBe(false);
    expect(isUser(null)).toBe(false);
    expect(isUser({ name: "gopher", age: 16, admin: true })).toBe(true);
  });
});

const repoJson = {
  full_name: "o-okn/ts-catchup",
  stargazers_count: 3,
  topics: ["typescript", "go"],
  license: null,
  pushed_at: "2026-12-01T09:00:00Z",
  description: "スキーマにないフィールド",
};

function fakeFetch(body: unknown, init?: ResponseInit): { fetch: Fetch; urls: string[] } {
  const urls: string[] = [];
  return {
    urls,
    fetch: async (url) => {
      urls.push(url);
      return Response.json(body, init);
    },
  };
}

describe("Zod: スキーマから型を導出する", () => {
  test("z.infer はスキーマから型を作る。型とスキーマを二重に書かない", () => {
    expectTypeOf<Repo>().toEqualTypeOf<{
      full_name: string;
      stargazers_count: number;
      topics: string[];
      license: { spdx_id: string } | null;
      pushed_at: string;
    }>();
  });

  test("parse は通った値だけを返し、知らないフィールドは落とす", () => {
    const repo = RepoSchema.parse(repoJson);

    expect(repo.full_name).toBe("o-okn/ts-catchup");
    expect(Object.keys(repo)).not.toContain("description");
  });

  test("safeParse は例外を投げず、どこが違うかを issues で返す", () => {
    const result = RepoSchema.safeParse({ ...repoJson, stargazers_count: -1, topics: "go" });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((i) => i.path.join("."))).toEqual([
        "stargazers_count",
        "topics",
      ]);
    }
  });

  test("API のレスポンスを検証して返す", async () => {
    const { fetch, urls } = fakeFetch(repoJson);

    const repo = await fetchRepo("o-okn", "ts-catchup", fetch);

    expect(urls).toEqual(["https://api.github.com/repos/o-okn/ts-catchup"]);
    expect(repo.topics).toEqual(["typescript", "go"]);
    expectTypeOf(repo).toEqualTypeOf<Repo>();
  });

  test("形が違うレスポンスは、使う前にエラーになる", async () => {
    const { fetch } = fakeFetch({ ...repoJson, pushed_at: "yesterday" });

    const error = await fetchRepo("o-okn", "ts-catchup", fetch).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(RepoFetchError);
    expect(String(error)).toContain("pushed_at");
  });

  test("HTTP のエラーは本文を検証する前に止める", async () => {
    const { fetch } = fakeFetch({ message: "Not Found" }, { status: 404 });

    await expect(fetchRepo("o-okn", "nope", fetch)).rejects.toThrow("404");
  });
});

describe("環境変数を検証する", () => {
  test("文字列を数値や真偽値に変換し、既定値を入れる", () => {
    const result = loadConfig({ DATABASE_URL: "postgres://localhost/app", PORT: "8080" });

    expect(result).toEqual({
      ok: true,
      config: {
        PORT: 8080,
        DATABASE_URL: "postgres://localhost/app",
        LOG_LEVEL: "info",
        DEBUG: false,
      },
    });
  });

  test("間違いはまとめて返す", () => {
    const result = loadConfig({ PORT: "http", DATABASE_URL: "mysql://x", DEBUG: "maybe" });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain("PORT");
      expect(result.message).toContain("DATABASE_URL");
      expect(result.message).toContain("DEBUG");
    }
  });

  test("入力の型と出力の型は違う。z.infer は出力の型", () => {
    expectTypeOf<Config["PORT"]>().toEqualTypeOf<number>();
    expectTypeOf<ConfigInput["PORT"]>().toEqualTypeOf<unknown>();
    expectTypeOf<Config["LOG_LEVEL"]>().toEqualTypeOf<"debug" | "info" | "warn" | "error">();
    expectTypeOf<ConfigInput["LOG_LEVEL"]>().toEqualTypeOf<
      "debug" | "info" | "warn" | "error" | undefined
    >();
  });
});

describe("Standard Schema: ライブラリをまたぐ共通の入口", () => {
  test("Zod のスキーマは Standard Schema を実装している", async () => {
    expectTypeOf(RepoSchema).toExtend<StandardSchemaV1<unknown, Repo>>();
    expect(RepoSchema["~standard"].vendor).toBe("zod");

    const result = await validate(RepoSchema, { ...repoJson, topics: [1] });

    expect(result).toEqual({ ok: false, messages: [expect.stringMatching(/^topics\.0: /)] });
  });

  test("同じ validate 関数に、手書きのスキーマも渡せる", async () => {
    expect(await validate(nonEmptyString, "go")).toEqual({ ok: true, value: "go" });
    expect(await validate(nonEmptyString, "")).toEqual({
      ok: false,
      messages: ["空でない文字列が必要"],
    });
  });

  test("validate の戻り値の型は、渡したスキーマの出力型になる", async () => {
    const result = await validate(z.array(z.number()), [1, 2]);

    if (result.ok) {
      expectTypeOf(result.value).toEqualTypeOf<number[]>();
    }
  });
});
