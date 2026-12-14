export type IsString<T> = T extends string ? true : false;

export type MyExclude<T, U> = T extends U ? never : T;

export type MyExtract<T, U> = T extends U ? T : never;

export type MyNonNullable<T> = T extends null | undefined ? never : T;

export type ToArray<T> = T extends unknown ? T[] : never;

export type ToArrayNonDist<T> = [T] extends [unknown] ? T[] : never;

export type MyReturnType<F> = F extends (...args: never[]) => infer R ? R : never;

export type MyParameters<F> = F extends (...args: infer P) => unknown ? P : never;

export type ElementOf<T> = T extends readonly (infer E)[] ? E : never;

export type Awaited1<T> = T extends Promise<infer V> ? V : T;

export type MyAwaited<T> = T extends PromiseLike<infer V> ? MyAwaited<V> : T;

export type MyOmit<T, K extends PropertyKey> = {
  [P in keyof T as P extends K ? never : P]: T[P];
};
