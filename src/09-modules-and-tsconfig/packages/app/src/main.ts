import { wordCount } from "@ts-catchup/textkit";
import { slugify } from "@ts-catchup/textkit/slug";

export function summarize(title: string): string {
  return `${slugify(title)} (${wordCount(title)} words)`;
}

if (import.meta.main) {
  console.log(summarize(process.argv[2] ?? "Hello TypeScript World"));
}
