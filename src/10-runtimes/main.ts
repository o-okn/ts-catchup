import { readFile } from "node:fs/promises";
import { createHandler } from "./handler.ts";
import { serve } from "./node-server.ts";

const notesPath = process.argv[2] ?? new URL("./notes.md", import.meta.url);
const notes = await readFile(notesPath, "utf8");
const server = await serve(createHandler(notes), Number(process.env.PORT ?? "0"));
console.log(`listening on ${server.url}`);

process.once("SIGINT", () => {
  server.close().then(() => process.exit(0));
});
