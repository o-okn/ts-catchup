import { run } from "./cli.ts";

const controller = new AbortController();
process.once("SIGINT", () => controller.abort());

process.exitCode = await run(process.argv.slice(2), {
  fetch: (url, init) => fetch(url, init),
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
  env: process.env,
  signal: controller.signal,
});
