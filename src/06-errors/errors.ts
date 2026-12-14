export class NotFoundError extends Error {
  override readonly name = "NotFoundError";
  readonly resource: string;
  readonly id: string;

  constructor(resource: string, id: string, options?: ErrorOptions) {
    super(`${resource} ${id} not found`, options);
    this.resource = resource;
    this.id = id;
  }
}

export class ValidationError extends Error {
  override readonly name = "ValidationError";
  readonly field: string;

  constructor(field: string, message: string, options?: ErrorOptions) {
    super(`${field}: ${message}`, options);
    this.field = field;
  }
}

export function toError(thrown: unknown): Error {
  if (Error.isError(thrown)) {
    return thrown;
  }
  return new Error(`non-error thrown: ${String(thrown)}`, { cause: thrown });
}

export function findError<T extends Error>(
  err: unknown,
  ctor: abstract new (...args: never[]) => T,
): T | undefined {
  if (err instanceof ctor) {
    return err;
  }
  if (err instanceof AggregateError) {
    for (const inner of err.errors) {
      const found = findError(inner, ctor);
      if (found !== undefined) {
        return found;
      }
    }
  }
  if (err instanceof Error && err.cause !== undefined) {
    return findError(err.cause, ctor);
  }
  return undefined;
}

export function hasError(err: unknown, target: unknown): boolean {
  if (err === target) {
    return true;
  }
  if (err instanceof AggregateError && err.errors.some((inner) => hasError(inner, target))) {
    return true;
  }
  if (err instanceof Error && err.cause !== undefined) {
    return hasError(err.cause, target);
  }
  return false;
}

export const ErrPermission = new Error("permission denied");

const users = new Map([["1", "gopher"]]);

export function findUser(id: string): string {
  const name = users.get(id);
  if (name === undefined) {
    throw new NotFoundError("user", id);
  }
  return name;
}

export function loadProfile(id: string): string {
  try {
    return `profile of ${findUser(id)}`;
  } catch (e) {
    throw new Error(`load profile ${id}`, { cause: e });
  }
}
