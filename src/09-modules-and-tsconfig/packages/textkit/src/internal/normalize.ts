export function normalize(text: string): string {
  return text.normalize("NFKC").trim().toLowerCase();
}
