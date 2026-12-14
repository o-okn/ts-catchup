import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { fileURLToPath } from "node:url";
import { describe, expect, expectTypeOf, test } from "vitest";
import * as userModule from "./user.ts";
import { greet, type User } from "./user.ts";

const userSource = readFileSync(new URL("./user.ts", import.meta.url), "utf8");

describe("実行時に型は消える", () => {
  test("型の export は実行時のモジュールに残らない", () => {
    expect(Object.keys(userModule)).toEqual(["greet"]);
  });

  test("Node の type stripping は型注釈を空白に置き換えるだけ", () => {
    const js = stripTypeScriptTypes(userSource);

    expect(js).not.toContain("type User");
    expect(js).not.toContain(": string");
    expect(js).toContain("export function greet(user      )");
    expect(js.length).toBe(userSource.length);
    expect(js.split("\n").length).toBe(userSource.split("\n").length);
  });

  test("type stripping は型を検査しない", () => {
    const js = stripTypeScriptTypes('const n: number = "not a number";');

    expect(js).toBe('const n         = "not a number";');
  });

  test("node は .ts をそのまま実行できる", () => {
    const hello = fileURLToPath(new URL("./hello.ts", import.meta.url));
    const result = spawnSync(process.execPath, [hello], { encoding: "utf8" });

    expect(result.status).toBe(0);
    expect(result.stdout).toBe("gopher (16)\n");
  });
});

describe("型は実行時の値を守らない", () => {
  test("型エラーのある呼び出しも、実行すれば普通に動く", () => {
    // @ts-expect-error age がないので型エラー。実行はできる
    expect(greet({ name: "gopher" })).toBe("gopher (undefined)");
  });

  test("JSON.parse の結果は any なので、型注釈をつけても中身は検査されない", () => {
    const user: User = JSON.parse('{"name":"gopher"}');

    expect(user.age).toBeUndefined();
    expect(greet(user)).toBe("gopher (undefined)");
  });
});

describe("型テスト（tsc が検査する）", () => {
  test("greet は User を受け取り string を返す", () => {
    expectTypeOf(greet).parameter(0).toEqualTypeOf<User>();
    expectTypeOf(greet).returns.toEqualTypeOf<string>();
  });
});
