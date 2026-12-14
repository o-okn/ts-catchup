import { Worker } from "node:worker_threads";

export function fib(n: number): number {
  return n < 2 ? n : fib(n - 1) + fib(n - 2);
}

export function busyWait(ms: number): void {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    // イベントループを止める
  }
}

export function fibInWorker(n: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./fib-worker.ts", import.meta.url), { workerData: n });
    worker.once("message", (value: unknown) => {
      if (typeof value === "number") {
        resolve(value);
      } else {
        reject(new TypeError(`unexpected message: ${String(value)}`));
      }
    });
    worker.once("error", reject);
    worker.once("exit", (code) => {
      if (code !== 0) {
        reject(new Error(`worker exited with code ${code}`));
      }
    });
  });
}
