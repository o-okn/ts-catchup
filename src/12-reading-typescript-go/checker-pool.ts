export type SourceFile = {
  name: string;
  weight: number;
  uses: readonly string[];
};

export class Checker {
  readonly id: number;
  misses = 0;
  readonly #cache = new Map<string, string>();

  constructor(id: number) {
    this.id = id;
  }

  #resolve(name: string): string {
    const cached = this.#cache.get(name);
    if (cached !== undefined) return cached;
    this.misses++;
    const type = `type ${name}`;
    this.#cache.set(name, type);
    return type;
  }

  check(file: SourceFile): string[] {
    return file.uses.map((name) => this.#resolve(name));
  }
}

export type Pool = {
  checkers: readonly Checker[];
  checkerFor(name: string): Checker | undefined;
  checkAll(): Map<string, string[]>;
  totalMisses(): number;
};

export type AssignFn = (files: readonly SourceFile[], n: number) => number[];

export const roundRobin: AssignFn = (files, n) => files.map((_, i) => i % n);

export const lightestFirst: AssignFn = (files, n) => {
  const order = files
    .map((_, i) => i)
    .toSorted((a, b) => (files[b]?.weight ?? 0) - (files[a]?.weight ?? 0));
  const out = new Array<number>(files.length).fill(0);
  const loads = new Array<number>(n).fill(0);
  for (const i of order) {
    let lightest = 0;
    loads.forEach((load, j) => {
      if (load < (loads[lightest] ?? 0)) lightest = j;
    });
    loads[lightest] = (loads[lightest] ?? 0) + (files[i]?.weight ?? 0);
    out[i] = lightest;
  }
  return out;
};

export function createPool(files: readonly SourceFile[], count: number, assign: AssignFn): Pool {
  const n = Math.max(Math.min(count, files.length), 1);
  const checkers = Array.from({ length: n }, (_, i) => new Checker(i));
  const assigned = new Map<string, Checker>();
  assign(files, n).forEach((idx, i) => {
    const file = files[i];
    const checker = checkers[idx];
    if (file !== undefined && checker !== undefined) assigned.set(file.name, checker);
  });

  return {
    checkers,
    checkerFor: (name) => assigned.get(name),
    checkAll() {
      const results = new Map<string, string[]>();
      for (const checker of checkers) {
        for (const file of files) {
          if (assigned.get(file.name) === checker) results.set(file.name, checker.check(file));
        }
      }
      return new Map(files.map((f) => [f.name, results.get(f.name) ?? []]));
    },
    totalMisses: () => checkers.reduce((sum, c) => sum + c.misses, 0),
  };
}
