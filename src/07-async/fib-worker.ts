import { parentPort, workerData } from "node:worker_threads";
import { fib } from "./cpu.ts";

if (typeof workerData !== "number") {
  throw new TypeError("workerData must be a number");
}
parentPort?.postMessage(fib(workerData));
