export function first<T>(xs: readonly T[]): T | undefined {
  return xs[0];
}

export function groupBy<T, K>(xs: readonly T[], keyOf: (x: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const x of xs) {
    const key = keyOf(x);
    const group = groups.get(key);
    if (group) {
      group.push(x);
    } else {
      groups.set(key, [x]);
    }
  }
  return groups;
}

export function longest<T extends { length: number }>(a: T, b: T): T {
  return b.length > a.length ? b : a;
}

export function pluck<T, K extends keyof T>(xs: readonly T[], key: K): T[K][] {
  return xs.map((x) => x[key]);
}

export function empty<T>(): T[] {
  return [];
}

export function tuple<T extends readonly unknown[]>(...xs: T): T {
  return xs;
}

export function routes<const T extends readonly string[]>(paths: T): T {
  return paths;
}

export function routesWithoutConst<T extends readonly string[]>(paths: T): T {
  return paths;
}

export function create<T>(ctor: new () => T): T {
  return new ctor();
}

export type ApiResponse<T = unknown> = { ok: true; data: T } | { ok: false; error: string };
