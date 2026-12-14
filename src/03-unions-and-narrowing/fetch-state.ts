export type User = {
  id: string;
  name: string;
};

export type FetchState =
  | { status: "idle" }
  | { status: "loading"; startedAt: number }
  | { status: "success"; data: User[] }
  | { status: "error"; error: Error };

export type FetchEvent =
  | { type: "start"; at: number }
  | { type: "resolve"; data: User[] }
  | { type: "reject"; error: Error }
  | { type: "reset" };

export function assertNever(value: never): never {
  throw new Error(`unexpected value: ${JSON.stringify(value)}`);
}

export function transition(state: FetchState, event: FetchEvent): FetchState {
  switch (event.type) {
    case "start":
      if (state.status === "loading") {
        return state;
      }
      return { status: "loading", startedAt: event.at };
    case "resolve":
      if (state.status !== "loading") {
        return state;
      }
      return { status: "success", data: event.data };
    case "reject":
      if (state.status !== "loading") {
        return state;
      }
      return { status: "error", error: event.error };
    case "reset":
      return { status: "idle" };
    default:
      return assertNever(event);
  }
}

export function describeState(state: FetchState): string {
  switch (state.status) {
    case "idle":
      return "待機中";
    case "loading":
      return `読み込み中（${state.startedAt} から）`;
    case "success":
      return `${state.data.length} 件`;
    case "error":
      return `失敗: ${state.error.message}`;
    default:
      return assertNever(state);
  }
}
