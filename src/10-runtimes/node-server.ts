import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { Readable } from "node:stream";
import type { Handler } from "./handler.ts";

export type RunningServer = {
  url: string;
  close: () => Promise<void>;
};

// Node の http モジュールは Request / Response を使わないので、間で変換する。
// Deno.serve や Bun.serve はこの変換を持っていて、handler をそのまま渡せる。
export function serve(handler: Handler, port = 0): Promise<RunningServer> {
  const server = createServer((req, res) => {
    let request: Request;
    try {
      request = toRequest(req);
    } catch (error: unknown) {
      res.statusCode = 400;
      res.end(String(error));
      return;
    }
    handler(request)
      .then((response) => writeResponse(response, res))
      .catch((error: unknown) => {
        res.statusCode = 500;
        res.end(String(error));
      });
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      const { port: actual } = addressOf(server.address());
      resolve({
        url: `http://127.0.0.1:${actual}`,
        close: () =>
          new Promise((done, fail) => {
            server.close((error) => (error ? fail(error) : done()));
            server.closeAllConnections();
          }),
      });
    });
  });
}

function addressOf(address: string | AddressInfo | null): AddressInfo {
  if (address === null || typeof address === "string") {
    throw new Error(`unexpected address: ${address}`);
  }
  return address;
}

function toRequest(req: IncomingMessage): Request {
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (Array.isArray(value)) {
      for (const v of value) headers.append(name, v);
    } else if (value !== undefined) {
      headers.set(name, value);
    }
  }
  const method = req.method ?? "GET";
  const hasBody = method !== "GET" && method !== "HEAD";
  // new URL(req.url, base) だと "//notes" がホスト名として読まれるので、文字列をつないでパスとして扱う。
  return new Request(new URL(`http://${req.headers.host ?? "localhost"}${req.url ?? "/"}`), {
    method,
    headers,
    ...(hasBody ? { body: Readable.toWeb(req), duplex: "half" } : {}),
  });
}

async function writeResponse(response: Response, res: ServerResponse): Promise<void> {
  res.statusCode = response.status;
  response.headers.forEach((value, name) => {
    res.setHeader(name, value);
  });
  if (response.body === null) {
    res.end();
    return;
  }
  for await (const chunk of response.body) {
    res.write(chunk);
  }
  res.end();
}
