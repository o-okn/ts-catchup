export class Greeter {
  name: string;

  constructor(name: string) {
    this.name = name;
  }

  greet(): string {
    return `hello, ${this.name}`;
  }

  greetArrow = (): string => `hello, ${this.name}`;
}

export function nameOf(this: { name: string }): string {
  return this.name;
}
