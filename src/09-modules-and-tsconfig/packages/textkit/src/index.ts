import { normalize } from "#internal/normalize.ts";

export { slugify } from "./slug.ts";

export function wordCount(text: string): number {
  const words = normalize(text).split(/\s+/);
  return words.filter((w) => w !== "").length;
}
