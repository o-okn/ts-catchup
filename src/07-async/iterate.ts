import { sleep } from "./sleep.ts";

export async function* ticker(
  intervalMs: number,
  signal: AbortSignal,
): AsyncGenerator<number, void, undefined> {
  let n = 0;
  while (!signal.aborted) {
    await sleep(intervalMs, signal).catch(() => undefined);
    if (signal.aborted) {
      return;
    }
    n += 1;
    yield n;
  }
}

export async function* fromArray<T>(
  items: readonly T[],
  log: string[],
): AsyncGenerator<T, void, undefined> {
  try {
    for (const item of items) {
      log.push(`produce ${String(item)}`);
      yield item;
    }
  } finally {
    log.push("producer closed");
  }
}

export async function take<T>(source: AsyncIterable<T>, n: number): Promise<T[]> {
  const out: T[] = [];
  if (n <= 0) {
    return out;
  }
  for await (const v of source) {
    out.push(v);
    if (out.length >= n) {
      break;
    }
  }
  return out;
}
