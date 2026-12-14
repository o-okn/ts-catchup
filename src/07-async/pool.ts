export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, signal: AbortSignal) => Promise<R>,
  signal?: AbortSignal,
): Promise<R[]> {
  if (!Number.isInteger(limit) || limit < 1) {
    throw new RangeError(`limit must be a positive integer: ${limit}`);
  }
  signal?.throwIfAborted();

  const controller = new AbortController();
  const inner = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
  const results: R[] = new Array(items.length);
  const queue = items.entries();

  async function worker(): Promise<void> {
    for (const [index, item] of queue) {
      inner.throwIfAborted();
      results[index] = await fn(item, inner);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => worker());
  try {
    await Promise.all(workers);
  } catch (e) {
    controller.abort(e);
    await Promise.allSettled(workers);
    throw e;
  }
  return results;
}
