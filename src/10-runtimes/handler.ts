export type Handler = (request: Request) => Promise<Response>;

export function createHandler(notes: string): Handler {
  return async (request) => {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/") {
      return new Response("ok\n", { headers: { "content-type": "text/plain; charset=utf-8" } });
    }

    if (request.method === "GET" && url.pathname === "/notes") {
      const query = url.searchParams.get("q") ?? "";
      const lines = notes.split("\n").filter((line) => line !== "" && line.includes(query));
      return Response.json({ query, lines });
    }

    if (request.method === "POST" && url.pathname === "/echo") {
      const text = await request.text();
      return new Response(text.toUpperCase(), {
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }

    if (request.method === "GET" && url.pathname === "/count") {
      const raw = url.searchParams.get("to") || "3";
      const to = /^\+?\d+$/.test(raw) ? Number(raw) : Number.NaN;
      if (!(to >= 1 && to <= 100)) {
        return Response.json({ error: "to は 1〜100 の整数" }, { status: 400 });
      }
      return new Response(countStream(to), {
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }

    return Response.json({ error: "not found" }, { status: 404 });
  };
}

function countStream(to: number): ReadableStream<Uint8Array> {
  let i = 0;
  return new ReadableStream<string>({
    pull(controller) {
      i += 1;
      controller.enqueue(`${i}\n`);
      if (i >= to) {
        controller.close();
      }
    },
  }).pipeThrough(new TextEncoderStream());
}
