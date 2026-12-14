import { describe, expect, expectTypeOf, test } from "vitest";
import {
  assertNever,
  describeState,
  type FetchEvent,
  type FetchState,
  transition,
  type User,
} from "./fetch-state.ts";

const users: User[] = [{ id: "u_1", name: "gopher" }];

function run(events: FetchEvent[]): FetchState {
  return events.reduce<FetchState>(transition, { status: "idle" });
}

describe("判別共用体で通信の状態を表す", () => {
  test("idle → loading → success", () => {
    const s = run([
      { type: "start", at: 100 },
      { type: "resolve", data: users },
    ]);

    expect(s).toEqual({ status: "success", data: users });
    expect(describeState(s)).toBe("1 件");
  });

  test("idle → loading → error → loading", () => {
    const failed = run([
      { type: "start", at: 100 },
      { type: "reject", error: new Error("timeout") },
    ]);

    expect(describeState(failed)).toBe("失敗: timeout");
    expect(transition(failed, { type: "start", at: 200 })).toEqual({
      status: "loading",
      startedAt: 200,
    });
  });

  test("loading でないときの resolve と reject は無視する", () => {
    const idle: FetchState = { status: "idle" };

    expect(transition(idle, { type: "resolve", data: users })).toBe(idle);
    expect(transition(idle, { type: "reject", error: new Error("x") })).toBe(idle);
  });

  test("loading 中の start は無視する", () => {
    const loading: FetchState = { status: "loading", startedAt: 1 };

    expect(transition(loading, { type: "start", at: 2 })).toBe(loading);
  });

  test("reset はどこからでも idle に戻す", () => {
    const s = run([{ type: "start", at: 1 }, { type: "reset" }]);

    expect(s).toEqual({ status: "idle" });
    expect(describeState(s)).toBe("待機中");
  });

  test("status を見ると、その状態にあるプロパティだけが使える", () => {
    const s: FetchState = run([{ type: "start", at: 100 }]);

    // @ts-expect-error status を見る前は data があるか分からない
    expect(s.data).toBeUndefined();

    if (s.status === "loading") {
      expectTypeOf(s).toEqualTypeOf<{ status: "loading"; startedAt: number }>();
      expect(s.startedAt).toBe(100);
    }
  });

  test("ありえない状態は作れない", () => {
    // @ts-expect-error idle なのに data を持つ状態は FetchState にない
    const impossible: FetchState = { status: "idle", data: users };

    expect(impossible.status).toBe("idle");
  });
});

describe("never による網羅性チェック", () => {
  test("case を足し忘れると、default の assertNever が型エラーになる", () => {
    function label(s: FetchState): string {
      switch (s.status) {
        case "idle":
          return "idle";
        case "loading":
          return "loading";
        case "success":
          return "success";
        default:
          // @ts-expect-error error の case がないので、ここで s は never にならない
          return assertNever(s);
      }
    }

    expect(label({ status: "idle" })).toBe("idle");
    expect(() => label({ status: "error", error: new Error("x") })).toThrow("unexpected value");
  });

  test("戻り値の型があれば、default がなくても足し忘れは型エラーになる", () => {
    // @ts-expect-error error の case がないと最後まで return しない道が残る
    function label(s: FetchState): string {
      switch (s.status) {
        case "idle":
        case "loading":
        case "success":
          return s.status;
      }
    }

    expect(label({ status: "error", error: new Error("x") })).toBeUndefined();
  });

  test("全部の case を書くと、default の中で値は never になる", () => {
    const check = (s: FetchState): FetchState["status"] => {
      switch (s.status) {
        case "idle":
        case "loading":
        case "success":
        case "error":
          return s.status;
        default:
          expectTypeOf(s).toBeNever();
          return assertNever(s);
      }
    };

    expect(check({ status: "idle" })).toBe("idle");
  });

  test("型を無視して外から来た値は、実行時に assertNever で止まる", () => {
    const fromOutside: FetchState = JSON.parse('{"status":"cancelled"}');

    expect(() => describeState(fromOutside)).toThrow('unexpected value: {"status":"cancelled"}');
  });
});
