import { describe, expect, expectTypeOf, test } from "vitest";
import { TypedEmitter } from "./emitter.ts";

type Events = {
  login: [userId: string];
  logout: [userId: string, reason: "timeout" | "manual"];
  tick: [];
};

describe("型安全なイベントエミッター", () => {
  test("イベント名ごとに、リスナーの引数の型が決まる", () => {
    const em = new TypedEmitter<Events>();
    const log: string[] = [];
    em.on("login", (userId) => log.push(`in:${userId}`));
    em.on("logout", (userId, reason) => log.push(`out:${userId}:${reason}`));
    em.on("tick", () => log.push("tick"));

    em.emit("login", "u_1");
    em.emit("logout", "u_1", "timeout");
    em.emit("tick");

    expect(log).toEqual(["in:u_1", "out:u_1:timeout", "tick"]);
  });

  test("引数の型や数が違うとエラー", () => {
    const em = new TypedEmitter<Events>();

    // @ts-expect-error reason は "timeout" | "manual"
    em.emit("logout", "u_1", "kicked");
    // @ts-expect-error login は引数を 1 つ取る
    em.emit("login");
    // @ts-expect-error signup というイベントはない
    em.on("signup", () => {});
    expect(true).toBe(true);
  });

  test("on が返す関数で登録を外せる", () => {
    const em = new TypedEmitter<Events>();
    let count = 0;
    const off = em.on("tick", () => {
      count += 1;
    });

    em.emit("tick");
    off();
    em.emit("tick");

    expect(count).toBe(1);
  });

  test("interface にも型パラメータを持つメソッドを書け、クラスはそれを満たす", () => {
    interface Listenable<Ev extends Record<string, unknown[]>> {
      on<E extends keyof Ev>(event: E, listener: (...args: Ev[E]) => void): () => void;
    }
    const em: Listenable<Events> = new TypedEmitter<Events>();

    expectTypeOf(em.on<"tick">)
      .parameter(0)
      .toEqualTypeOf<"tick">();
    expect(typeof em.on("tick", () => {})).toBe("function");
  });
});
