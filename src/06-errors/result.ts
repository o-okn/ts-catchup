export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

export function ok<T>(value: T): { ok: true; value: T } {
  return { ok: true, value };
}

export function err<E>(error: E): { ok: false; error: E } {
  return { ok: false, error };
}

export type AgeError =
  { kind: "not-a-number"; input: string } | { kind: "out-of-range"; value: number };

export function parseAge(input: string): Result<number, AgeError> {
  const n = Number(input);
  if (input.trim() === "" || !Number.isInteger(n)) {
    return err({ kind: "not-a-number", input });
  }
  if (n < 0 || n > 150) {
    return err({ kind: "out-of-range", value: n });
  }
  return ok(n);
}

export function describeAgeError(e: AgeError): string {
  switch (e.kind) {
    case "not-a-number":
      return `${JSON.stringify(e.input)} is not an integer`;
    case "out-of-range":
      return `${e.value} is out of range`;
  }
}

export function tryCatch<T>(fn: () => T): Result<T, unknown> {
  try {
    return ok(fn());
  } catch (e) {
    return err(e);
  }
}
