export const levels = ["debug", "info", "warn", "error"] as const;

export type Level = (typeof levels)[number];

export type Settings = {
  readonly level: Level;
  readonly tags: readonly string[];
};

export function isLevel(s: string): s is Level {
  return levels.some((l) => l === s);
}

export function withTag(s: Settings, tag: string): Settings {
  return { ...s, tags: [...s.tags, tag] };
}
