export type MyReadonly<T> = {
  readonly [K in keyof T]: T[K];
};

export type MyPartial<T> = {
  [K in keyof T]?: T[K];
};

export type MyRequired<T> = {
  [K in keyof T]-?: T[K];
};

export type Mutable<T> = {
  -readonly [K in keyof T]: T[K];
};

export type MyPick<T, K extends keyof T> = {
  [P in K]: T[P];
};

export type MyRecord<K extends PropertyKey, V> = {
  [P in K]: V;
};

export type Getters<T> = {
  [K in keyof T as `get${Capitalize<K & string>}`]: () => T[K];
};

export type OmitByValue<T, V> = {
  [K in keyof T as T[K] extends V ? never : K]: T[K];
};

export type User = {
  readonly id: number;
  name: string;
  email?: string;
};

export function makeGetters(user: User): Getters<User> {
  return {
    getId: () => user.id,
    getName: () => user.name,
    getEmail: () => user.email,
  };
}
