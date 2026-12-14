export function runOrderExample(log: string[]): Promise<void> {
  log.push("1 sync start");

  setTimeout(() => log.push("5 setTimeout (macrotask)"), 0);

  Promise.resolve().then(() => log.push("3 then (microtask)"));
  queueMicrotask(() => log.push("4 queueMicrotask (microtask)"));

  log.push("2 sync end");

  return new Promise((resolve) => setTimeout(resolve, 0));
}

export async function awaitYields(log: string[]): Promise<void> {
  log.push("a: before await");
  await undefined;
  log.push("a: after await");
}

export function promiseExecutorIsSync(log: string[]): Promise<void> {
  const p = new Promise<void>((resolve) => {
    log.push("executor runs now");
    resolve();
  });
  log.push("after new Promise");
  return p;
}

export function nextTickVsPromise(log: string[]): void {
  Promise.resolve().then(() => log.push("promise"));
  process.nextTick(() => log.push("nextTick"));
}
