import type { Issue } from "./github.ts";

export const NO_LABEL = "(ラベルなし)";

export type LabelCount = { label: string; count: number };

export function countByLabel(issues: readonly Issue[]): LabelCount[] {
  const counts = new Map<string, number>();
  for (const issue of issues) {
    if (issue.pull_request !== undefined) {
      continue;
    }
    const labels = issue.labels.length === 0 ? [NO_LABEL] : issue.labels.map((l) => l.name);
    for (const label of new Set(labels)) {
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
  }
  return [...counts]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0));
}

export function formatTable(rows: readonly LabelCount[], total: number): string {
  const width = Math.max(5, ...rows.map((r) => r.label.length));
  const lines = rows.map((r) => `${r.label.padEnd(width)}  ${String(r.count).padStart(5)}`);
  lines.push(`${"total".padEnd(width)}  ${String(total).padStart(5)}`);
  return `${lines.join("\n")}\n`;
}
