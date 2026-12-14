import { describe, expect, test } from "vitest";

type Animal = { name: string };
type Cat = Animal & { meow(): string };
type Dog = Animal & { bark(): string };

const tama: Cat = { name: "tama", meow: () => "nya" };
const pochi: Dog = { name: "pochi", bark: () => "wan" };

describe("変性（共変・反変）", () => {
  test("配列は共変として扱われる。Cat[] を Animal[] として使え、Dog を入れられてしまう", () => {
    const cats: Cat[] = [tama];
    const animals: Animal[] = cats;
    animals.push(pochi);

    expect(cats[1]?.name).toBe("pochi");
    expect(() => cats[1]?.meow()).toThrow(TypeError);
  });

  test("readonly な配列なら push できないので、共変でも安全", () => {
    const cats: readonly Cat[] = [tama];
    const animals: readonly Animal[] = cats;

    expect(animals.map((a) => a.name)).toEqual(["tama"]);
  });

  test("関数の引数は反変。Animal を受け取る関数は Cat を受け取る関数として使える", () => {
    const greetAnimal = (a: Animal) => `hi, ${a.name}`;
    const greetCat: (c: Cat) => string = greetAnimal;

    expect(greetCat(tama)).toBe("hi, tama");
  });

  test("逆は strictFunctionTypes でエラー", () => {
    const meow = (c: Cat) => c.meow();
    // @ts-expect-error Cat しか扱えない関数を、Animal を受け取る関数として使えない
    const speak: (a: Animal) => string = meow;

    expect(() => speak(pochi)).toThrow(TypeError);
  });

  test("ただしメソッド記法で書いた型は、引数が双変（bivariant）でエラーにならない", () => {
    type AnimalHandler = { handle(a: Animal): string };
    const catHandler: AnimalHandler = { handle: (c: Cat) => c.meow() };

    expect(() => catHandler.handle(pochi)).toThrow(TypeError);
  });

  test("in / out で型パラメータの変性を宣言できる", () => {
    interface Producer<out T> {
      get(): T;
    }
    interface Consumer<in T> {
      accept(value: T): string;
    }
    const catProducer: Producer<Cat> = { get: () => tama };
    const animalProducer: Producer<Animal> = catProducer;
    const animalConsumer: Consumer<Animal> = { accept: (a) => a.name };
    const catConsumer: Consumer<Cat> = animalConsumer;

    // @ts-expect-error Producer は out なので、Animal を出すものは Cat を出すものにならない
    const wrong: Producer<Cat> = animalProducer;

    expect(animalProducer.get().name).toBe("tama");
    expect(catConsumer.accept(tama)).toBe("tama");
    expect(wrong.get().name).toBe("tama");
  });
});
