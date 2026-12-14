export type DeepReadonly<T> = T extends (...args: never[]) => unknown
  ? T
  : T extends object
    ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
    : T;

export type Simplify<T> = { [K in keyof T]: T[K] } & {};

export type Merged = Simplify<{ a: number } & { b: string }>;

export type Repeat<
  S extends string,
  N extends number,
  Acc extends string[] = [],
> = Acc["length"] extends N ? "" : `${S}${Repeat<S, N, [...Acc, S]>}`;
