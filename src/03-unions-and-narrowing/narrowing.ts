import type { User } from "./fetch-state.ts";

export type Primitive = string | number | boolean;

export function formatValue(value: Primitive | Date | null | undefined): string {
  if (value == null) {
    return "(なし)";
  }
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === "number") {
    return value.toFixed(2);
  }
  if (typeof value === "boolean") {
    return value ? "はい" : "いいえ";
  }
  return value;
}

export type Cat = { name: string; meow(): string };
export type Dog = { name: string; bark(): string };

export function speak(animal: Cat | Dog): string {
  if ("meow" in animal) {
    return animal.meow();
  }
  return animal.bark();
}

export function isUser(value: unknown): value is User {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    typeof value.id === "string" &&
    "name" in value &&
    typeof value.name === "string"
  );
}

export function assertIsUser(value: unknown): asserts value is User {
  if (!isUser(value)) {
    throw new TypeError("not a user");
  }
}

export const Level = {
  Debug: "debug",
  Info: "info",
  Warn: "warn",
  Error: "error",
} as const;

export type Level = (typeof Level)[keyof typeof Level];

export function severity(level: Level): number {
  switch (level) {
    case Level.Debug:
      return 0;
    case Level.Info:
      return 1;
    case Level.Warn:
      return 2;
    case Level.Error:
      return 3;
  }
}
