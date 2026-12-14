import { normalize } from "#internal/normalize.ts";

export function slugify(text: string): string {
  return normalize(text)
    .replace(/[^\p{Letter}\p{Number}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
}
