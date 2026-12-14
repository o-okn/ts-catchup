import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export type TraceEvent = {
  name: string;
  cat: string;
  ph: string;
  ts: number;
  tid: number;
  args: { path?: string; checkerId?: number };
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

function toTraceEvent(v: unknown): TraceEvent | undefined {
  if (!isRecord(v)) return undefined;
  const { name, cat, ph, ts, tid, args } = v;
  if (
    typeof name !== "string" ||
    typeof cat !== "string" ||
    typeof ph !== "string" ||
    typeof ts !== "number" ||
    typeof tid !== "number"
  ) {
    return undefined;
  }
  const event: TraceEvent = { name, cat, ph, ts, tid, args: {} };
  if (isRecord(args)) {
    if (typeof args.path === "string") event.args.path = args.path;
    if (typeof args.checkerId === "number") event.args.checkerId = args.checkerId;
  }
  return event;
}

export function parseTrace(json: string): TraceEvent[] {
  const data: unknown = JSON.parse(json);
  if (!Array.isArray(data)) throw new Error("trace.json は配列のはず");
  return data.flatMap((v) => toTraceEvent(v) ?? []);
}

export function checkerOf(events: readonly TraceEvent[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const e of events) {
    const { path, checkerId } = e.args;
    if (
      e.name === "checkSourceFile" &&
      e.ph === "B" &&
      path !== undefined &&
      checkerId !== undefined
    ) {
      out.set(path, checkerId);
    }
  }
  return out;
}

export function filesPerChecker(events: readonly TraceEvent[]): Map<number, number> {
  const out = new Map<number, number>();
  for (const id of checkerOf(events).values()) out.set(id, (out.get(id) ?? 0) + 1);
  return out;
}

export function phasesOf(events: readonly TraceEvent[], suffix: string): string[] {
  return events
    .filter((e) => e.ph === "B" && e.args.path?.endsWith(suffix))
    .toSorted((a, b) => a.ts - b.ts)
    .map((e) => `${e.cat}:${e.name}`);
}

const tscBin = fileURLToPath(new URL("bin/tsc", import.meta.resolve("typescript/package.json")));

export type TscResult = { status: number | null; stdout: string };

export function runTsc(args: readonly string[], cwd: string): TscResult {
  const result = spawnSync(process.execPath, [tscBin, ...args], { cwd, encoding: "utf8" });
  return { status: result.status, stdout: result.stdout };
}

export type TraceRun = TscResult & { events: TraceEvent[] };

export function traceFile(source: string, extraArgs: readonly string[] = []): TraceRun {
  const dir = mkdtempSync(join(tmpdir(), "tsc-trace-"));
  try {
    writeFileSync(join(dir, "sample.ts"), source);
    const result = runTsc(
      [
        "--ignoreConfig",
        "--noEmit",
        "--strict",
        "--generateTrace",
        "trace",
        ...extraArgs,
        "sample.ts",
      ],
      dir,
    );
    const events = parseTrace(readFileSync(join(dir, "trace", "trace.json"), "utf8"));
    return { ...result, events };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
