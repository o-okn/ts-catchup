export interface Point {
  x: number;
  y: number;
}

export type Vec = {
  x: number;
  y: number;
};

export function length(p: Point): number {
  return Math.hypot(p.x, p.y);
}

export interface Named {
  name: string;
}

export function label(n: Named): string {
  return `<${n.name}>`;
}

export class Gopher {
  name: string;
  constructor(name: string) {
    this.name = name;
  }
}

export class Ferris {
  name: string;
  constructor(name: string) {
    this.name = name;
  }
}

export class Money {
  readonly #brand = "Money";
  readonly amount: number;
  constructor(amount: number) {
    this.amount = amount;
  }
  kind(): string {
    return this.#brand;
  }
}

export class Points {
  readonly #brand = "Points";
  readonly amount: number;
  constructor(amount: number) {
    this.amount = amount;
  }
  kind(): string {
    return this.#brand;
  }
}
