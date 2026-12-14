import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

function moduleSource(i: number): string {
  const prev = i - 1;
  const imports =
    prev >= 0 ? `import { make as makePrev, type Shape as ShapePrev } from "./m${prev}.ts";\n` : "";
  const value = prev >= 0 ? 'makePrev({ kind: "circle", r: 1 }).area + 1' : "1";
  const extra = prev >= 0 ? "\nexport type Both = Shape | ShapePrev;\n" : "";
  return `${imports}
export type Shape =
  | { kind: "circle"; r: number }
  | { kind: "rect"; w: number; h: number }
  | { kind: "m${i}"; items: readonly string[] };

export type Box<T> = { readonly value: T; readonly tag: "m${i}" };
export type Unbox<T> = T extends Box<infer U> ? U : never;
export type Getters<T> = { [K in keyof T as \`get\${Capitalize<string & K>}\`]: () => T[K] };

export function area(s: Shape): number {
  switch (s.kind) {
    case "circle":
      return Math.PI * s.r ** 2;
    case "rect":
      return s.w * s.h;
    case "m${i}":
      return s.items.length;
  }
}

export function make<S extends Shape>(shape: S): { shape: S; area: number } {
  return { shape, area: area(shape) };
}

export function box<T>(value: T): Box<T> {
  return { value, tag: "m${i}" };
}

export const g: Getters<{ area: number; name: string }> = {
  getArea: () => area({ kind: "rect", w: ${i}, h: 2 }),
  getName: () => "m${i}",
};

export const n: Unbox<Box<number>> = box(${value}).value;
${extra}`;
}

export const benchTsconfig = {
  compilerOptions: {
    target: "esnext",
    lib: ["esnext"],
    module: "nodenext",
    moduleResolution: "nodenext",
    types: [],
    strict: true,
    noEmit: true,
    allowImportingTsExtensions: true,
    skipLibCheck: true,
  },
  include: ["*.ts"],
};

export function generateProject(count: number): Map<string, string> {
  const files = new Map<string, string>();
  for (let i = 0; i < count; i++) files.set(`m${i}.ts`, moduleSource(i));
  files.set("tsconfig.json", `${JSON.stringify(benchTsconfig, null, 2)}\n`);
  files.set("package.json", '{ "type": "module" }\n');
  return files;
}

export function writeProject(dir: string, count: number): void {
  mkdirSync(dir, { recursive: true });
  for (const [name, text] of generateProject(count)) writeFileSync(join(dir, name), text);
}

if (import.meta.main) {
  const [dir, count = "500"] = process.argv.slice(2);
  if (dir === undefined) {
    console.error("使い方: node src/12-reading-typescript-go/bench.ts <出力先> [ファイル数]");
    process.exit(1);
  }
  writeProject(dir, Number(count));
  console.log(`${dir} に ${count} ファイル書いた`);
}
