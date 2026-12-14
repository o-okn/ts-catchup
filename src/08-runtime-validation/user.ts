export type User = {
  name: string;
  age: number;
};

export function parseUserUnchecked(json: string): User {
  return JSON.parse(json);
}

export function parseJson(json: string): unknown {
  return JSON.parse(json);
}

export function isUser(value: unknown): value is User {
  return (
    typeof value === "object" &&
    value !== null &&
    "name" in value &&
    typeof value.name === "string" &&
    "age" in value &&
    typeof value.age === "number" &&
    Number.isInteger(value.age) &&
    value.age >= 0
  );
}
