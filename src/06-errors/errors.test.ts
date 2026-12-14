import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { describe, expect, expectTypeOf, test } from "vitest";
import { withAwait, withoutAwait } from "./async.ts";
import {
  ErrPermission,
  findError,
  findUser,
  hasError,
  loadProfile,
  NotFoundError,
  toError,
  ValidationError,
} from "./errors.ts";
import { type AgeError, describeAgeError, parseAge, type Result, tryCatch } from "./result.ts";

function catchThrown(fn: () => unknown): unknown {
  try {
    fn();
  } catch (e) {
    return e;
  }
  throw new Error("did not throw");
}

describe("throw は何でも投げられる", () => {
  test("Error 以外の値も投げられる", () => {
    expect(
      catchThrown(() => {
        throw "just a string";
      }),
    ).toBe("just a string");
    expect(
      catchThrown(() => {
        throw 42;
      }),
    ).toBe(42);
    expect(
      catchThrown(() => {
        throw undefined;
      }),
    ).toBeUndefined();
  });

  test("だから catch の e は unknown。使う前に絞り込む", () => {
    try {
      throw new ValidationError("age", "must be positive");
    } catch (e) {
      expectTypeOf(e).toEqualTypeOf<unknown>();
      // @ts-expect-error unknown のままではプロパティを読めない
      e.message;
      if (e instanceof ValidationError) {
        expectTypeOf(e).toEqualTypeOf<ValidationError>();
        expect(e.field).toBe("age");
      }
    }
  });

  test("toError は何が投げられても Error にそろえる", () => {
    const original = new Error("boom");
    expect(toError(original)).toBe(original);

    const fromString = toError("oops");
    expect(fromString.message).toBe("non-error thrown: oops");
    expect(fromString.cause).toBe("oops");
  });

  test("Error.isError は別の realm の Error も見分ける。instanceof は見分けられない", () => {
    const foreign: unknown = runInNewContext('new Error("from another realm")');
    expect(foreign instanceof Error).toBe(false);
    expect(Error.isError(foreign)).toBe(true);

    const fake = { name: "Error", message: "looks like an error" };
    expect(Error.isError(fake)).toBe(false);
  });
});

describe("Error のサブクラスと cause", () => {
  test("サブクラスは instanceof と name で見分ける", () => {
    const e = catchThrown(() => findUser("404"));
    expect(e).toBeInstanceOf(NotFoundError);
    expect(e).toBeInstanceOf(Error);
    expect(e).toMatchObject({ name: "NotFoundError", message: "user 404 not found", id: "404" });
    expect(String(e)).toBe("NotFoundError: user 404 not found");
  });

  test("cause でラップすると、元のエラーをたどれる（Go の %w と errors.As）", () => {
    const e = catchThrown(() => loadProfile("404"));
    expect(e).not.toBeInstanceOf(NotFoundError);
    expect(e).toMatchObject({ message: "load profile 404" });

    const found = findError(e, NotFoundError);
    expectTypeOf(found).toEqualTypeOf<NotFoundError | undefined>();
    expect(found?.id).toBe("404");
    expect(findError(e, ValidationError)).toBeUndefined();
  });

  test("同じ値かどうかで比べる（Go の errors.Is と番兵エラー）", () => {
    const wrapped = new Error("delete user", { cause: ErrPermission });
    expect(hasError(wrapped, ErrPermission)).toBe(true);
    expect(hasError(wrapped, new Error("permission denied"))).toBe(false);
  });

  test("AggregateError は複数のエラーを持つ（Go の errors.Join）", () => {
    const e = new AggregateError(
      [new ValidationError("name", "required"), new ValidationError("age", "must be positive")],
      "invalid user",
    );
    expect(e.errors).toHaveLength(2);
    expect(findError(e, ValidationError)?.field).toBe("name");
    expect(hasError(new Error("save", { cause: e }), e.errors[1])).toBe(true);
  });

  test("Promise.any がすべて失敗すると AggregateError になる", async () => {
    const e = await Promise.any([
      Promise.reject(new Error("a")),
      Promise.reject(new Error("b")),
    ]).catch((thrown: unknown) => thrown);
    expect(e).toBeInstanceOf(AggregateError);
    expect(e instanceof AggregateError && e.errors.map(String)).toEqual(["Error: a", "Error: b"]);
  });
});

describe("Result 型", () => {
  test("成功と失敗を判別共用体で返す", () => {
    expect(parseAge("16")).toEqual({ ok: true, value: 16 });
    expect(parseAge("abc")).toEqual({ ok: false, error: { kind: "not-a-number", input: "abc" } });
    for (const input of ["", "1.5", "0x10", "1e2"]) {
      expect(parseAge(input)).toMatchObject({ ok: false, error: { kind: "not-a-number" } });
    }
    expect(parseAge("200")).toEqual({ ok: false, error: { kind: "out-of-range", value: 200 } });
  });

  test("ok を見るまで value は読めない", () => {
    const r = parseAge("16");
    expectTypeOf(r).toEqualTypeOf<Result<number, AgeError>>();
    // @ts-expect-error 失敗かもしれないので value はない
    r.value;
    if (r.ok) {
      expectTypeOf(r.value).toEqualTypeOf<number>();
    } else {
      expectTypeOf(r.error).toEqualTypeOf<AgeError>();
    }
  });

  test("失敗の種類も型で網羅できる", () => {
    const r = parseAge("-1");
    expect(r.ok ? "" : describeAgeError(r.error)).toBe("-1 is out of range");
  });

  test("tryCatch で例外を Result に変える。失敗の型は unknown にしかならない", () => {
    const r = tryCatch(() => JSON.parse("{"));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expectTypeOf(r.error).toEqualTypeOf<unknown>();
      expect(r.error).toBeInstanceOf(SyntaxError);
    }
  });
});

describe("非同期のエラー（次の章へのつなぎ）", () => {
  test("async 関数の throw は、拒否された Promise になる", async () => {
    await expect(withAwait()).resolves.toBe("caught");
  });

  test("await せずに return すると、try/catch をすり抜ける", async () => {
    await expect(withoutAwait()).rejects.toThrow("not caught here");
  });

  test("誰も受け取らない拒否は、Node のプロセスを落とす", () => {
    const script = fileURLToPath(new URL("./unhandled.ts", import.meta.url));
    const result = spawnSync(process.execPath, [script], { encoding: "utf8" });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("nobody handles me");
    expect(result.stdout).not.toContain("not reached");
  });
});
