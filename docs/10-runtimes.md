# 10. ランタイム: Node・Deno・Bun で同じコードを動かして比べる

## やりたいこと

同じ小さなプログラム（ファイルを読み、HTTP サーバーを立てる）を、Node・Deno・Bun で動かして比べる。

- TS をそのまま実行できるのはなぜか。どこまでできて、どこからできないか
- ランタイムをまたいで同じコードが動くのはどの部分か（Web 標準 API）
- 権限やパッケージ管理はどう違うか

Go には「ランタイムを選ぶ」という発想がない。この違いがどこから来るのかも見る。

### このマシンで試せたこと

**Deno と Bun はこのマシンに入っていない**（`which deno bun` で見つからない）。リポジトリの約束でインストールはしないので、この章のコードとテストは Node（v24.17.0）で動く部分だけで作った。Deno と Bun の書き方は docs に載せたが、実行して確かめてはいない。各ランタイムの公式ドキュメントに沿って書いている。

## Go ではこう

[go/10-runtimes/handler.go](../go/10-runtimes/handler.go) は `net/http` だけで書いた。

```go
mux := http.NewServeMux()
mux.HandleFunc("GET /notes", func(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query().Get("q")
	// ...
	writeJSON(w, http.StatusOK, map[string]any{"query": query, "lines": lines})
})
```

- サーバーもクライアントも、ルーティング（Go 1.22 から `"GET /notes"` のようにメソッドを書ける）も、JSON も、標準ライブラリにある
- `http.Handler` は「`ResponseWriter` と `*Request` を受け取る」インターフェースで、`httptest.NewRecorder` を渡せばサーバーなしでテストでき、`httptest.NewServer` で本物のサーバーにもできる
- [handler.go](../go/10-runtimes/handler.go) の `DefaultNotes` は `//go:embed notes.md` でファイルを実行ファイルに埋め込んでいる（`//go:embed` は自分のパッケージのディレクトリより上のファイルを指せないので、`notes.md` は `go/10-runtimes/` に置いた）。[server/main.go](../go/10-runtimes/server/main.go) はそれを使う。`go build` でできる約 9 MB のファイル 1 つ（macOS の arm64 で試した。依存はOSのシステムライブラリだけ）をコピーすれば、どこでも動く

「ランタイム」にあたるもの（ガベージコレクタ、goroutine のスケジューラ）は、Go では実行ファイルの中に一緒にリンクされる。実行する側に何かを入れておく必要がない。

## TS ではこう

### Web 標準の Request / Response で書く

[src/10-runtimes/handler.ts](../src/10-runtimes/handler.ts) は、どのランタイムの API も使わずに書いた。

```ts
export type Handler = (request: Request) => Promise<Response>;

export function createHandler(notes: string): Handler {
  return async (request) => {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/notes") {
      const query = url.searchParams.get("q") ?? "";
      const lines = notes.split("\n").filter((line) => line !== "" && line.includes(query));
      return Response.json({ query, lines });
    }
    // ...
  };
}
```

`Request`・`Response`・`Headers`・`URL`・`URLSearchParams`・`ReadableStream`・`TextEncoderStream`・`fetch` は、もともとブラウザの API（WHATWG の Fetch Standard、URL Standard、Streams Standard）。Node・Deno・Bun はどれもこれを実装しているので、この形で書いたハンドラはどこでも動く。Cloudflare Workers のようなサーバーレスの環境も同じ形を使う。

「関数が `Request` を受け取り `Response` を返す」ので、テストではサーバーを立てずに呼べる。Go の `httptest.NewRecorder` と同じ使い方だが、TS 側は `Request` も `Response` もただの値なので、記録用の道具すら要らない。

```ts
const res = await handler(new Request("http://example.test/notes?q=Go"));
expect(await res.json()).toEqual({ query: "Go", lines: [/* ... */] });
```

`/count` は本文を `ReadableStream` で少しずつ作る。Go で `Flush` しながら書くのにあたる。`to` は `/^\+?\d+$/` で 10 進の整数だけを受け付ける。`Number("1.0")` や `Number("0x5")` は数値になってしまうので、Go の `strconv.Atoi` とそろえるには文字列の段階で絞る必要がある。

### サーバーを立てる部分だけがランタイムごとに違う

ハンドラをサーバーにつなぐ部分は、ランタイムごとに API が違う。

**Node**（このリポジトリで動かしたもの）: [src/10-runtimes/node-server.ts](../src/10-runtimes/node-server.ts)、[main.ts](../src/10-runtimes/main.ts)

```ts
const notes = await readFile(notesPath, "utf8");
const server = await serve(createHandler(notes), Number(process.env.PORT ?? "0"));
```

Node の `node:http` は Web 標準より前（2009 年）からある API で、`IncomingMessage` / `ServerResponse` という独自の型を使う。`Request` / `Response` を直接は受け取らないので、`node-server.ts` で相互に変換している（ヘッダ、本文のストリームを `Readable.toWeb` で変換、など）。`Host` ヘッダが URL として不正だと `new URL` が例外を投げるので、変換は try / catch で囲み 400 を返す。ここで投げた例外を放っておくと、`request` イベントの中の未捕捉例外になり、**プロセスごと落ちる**。Go の `net/http` はハンドラの panic を接続ごとに回復するが、Node はそうしない。実務では Hono や `@whatwg-node/server` のようなライブラリがこの変換を持っている。

```sh
node src/10-runtimes/main.ts            # listening on http://127.0.0.1:XXXXX
```

**Deno**（試していない）:

```ts
import { createHandler } from "./handler.ts";

const notes = await Deno.readTextFile(new URL("./notes.md", import.meta.url));
Deno.serve({ port: 0 }, createHandler(notes));
```

```sh
deno run --allow-read=src/10-runtimes/notes.md --allow-net src/10-runtimes/main.deno.ts
```

**Bun**（試していない）:

```ts
import { createHandler } from "./handler.ts";

const notes = await Bun.file(new URL("./notes.md", import.meta.url)).text();
const server = Bun.serve({ port: 0, fetch: createHandler(notes) });
console.log(`listening on ${server.url}`);
```

```sh
bun src/10-runtimes/main.bun.ts
```

Deno と Bun の `serve` はハンドラをそのまま受け取る。どちらも後発で、最初から Web 標準の形で設計できたからだ。この 2 つのファイルはリポジトリに置いていない。`Deno` や `Bun` というグローバルの型がないので `pnpm typecheck` が通らず、実行して確かめることもできないため。

### TS をそのまま実行する仕組み

3 つとも `.ts` を直接実行できるが、やり方が違う。

| | Node | Deno | Bun |
| --- | --- | --- | --- |
| 方式 | 型注釈を空白に置き換えるだけ（type stripping） | 実行前に JS へ変換 | 実行前に JS へ変換 |
| `enum`・値の `namespace`・引数プロパティ | 動かない（`ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`） | 動く | 動く |
| 型チェック | しない | `deno run` はしない。`deno check` で別にする | しない |
| tsconfig | 読まない | `deno.json` の `compilerOptions` を読む | `tsconfig.json` の `paths` などを読む |
| `node_modules` の中の `.ts` | 型を消さない（09 章） | — | 変換する |

Node の制限はテストで確かめている（[runtimes.test.ts](../src/10-runtimes/runtimes.test.ts)）。

```ts
runTs("const n: number = 1; console.log(n + 1);");          // 2
runTs("enum Color { Red } console.log(Color.Red);");         // ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX
runTs("class P { constructor(public x: number) {} } ...");   // ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX
runTs("enum Color { Red, Green } ...", ["--experimental-transform-types"]); // 1
```

`enum` は「型」ではなく、実行時のオブジェクトを作る構文だ（`Color.Red` は `0`、`Color[0]` は `"Red"`）。消すだけでは JS にならないので、Node は変換を要する機能として既定では断り、`--experimental-transform-types` を付けたときだけ変換する。このリポジトリの tsconfig が `erasableSyntaxOnly` でこれらを禁じているのは、Node でそのまま動く TS だけを書くため。

Node が「消すだけ」にとどめたのは、速さと単純さのため。位置が変わらないのでソースマップが要らず、TS のバージョンが上がって新しい型の構文が増えても、「消す」規則は変わりにくい。一方で、TS の型チェックも tsconfig も Node は知らない。`paths` の別名を書いても Node は解決しないので、Node で動かすなら package.json の `imports`（09 章）を使う。

### パーミッション

Deno は**既定で何も許さない**。ファイルの読み書き、ネットワーク、環境変数、子プロセスは、`--allow-read`・`--allow-net`・`--allow-env` などで明示的に許す。上の `deno run` で `--allow-read=src/10-runtimes/notes.md` と書いたのはそのため。

Node は**既定で何でも許す**。`--permission` を付けると権限モデルが有効になり、許したもの以外が拒否される。

```ts
spawnSync(process.execPath, ["--permission", "-e", readNotes]);                          // ERR_ACCESS_DENIED
spawnSync(process.execPath, ["--permission", `--allow-fs-read=${notesPath}`, "-e", readNotes]); // 読める
```

ただし Node 24 の権限モデルが制限するのはファイル、子プロセス、ワーカー、ネイティブアドオン、WASI で、**ネットワークは対象外**（`node --help` に `--allow-net` がない）。テストでも、`--permission` を付けたプロセスから `fetch` で自分のサーバーを叩けることを確かめている（Node 24 のときだけ走らせる。権限モデルは版ごとに対象が広がっているので、新しい Node では変わりうる）。

Bun には権限の仕組みはない。Go にもない。Go は「プログラムは OS のプロセスの権限で動く。制限するのは OS（コンテナ、seccomp など）の仕事」という立場。

### パッケージ管理

| | Node | Deno | Bun |
| --- | --- | --- | --- |
| パッケージマネージャ | 別の道具（npm、pnpm、yarn） | 組み込み（`deno add`） | 組み込み（`bun install`） |
| 設定 | `package.json` | `deno.json`（`package.json` も読める） | `package.json` |
| レジストリ | npm | JSR（`jsr:`）と npm（`npm:`） | npm |
| ロックファイル | `pnpm-lock.yaml` など | `deno.lock` | `bun.lock` |

Deno は最初「URL から直接 import する、`package.json` も `node_modules` もない」設計で出たが、npm のエコシステムを使えないと困るので、`npm:` 指定子や `package.json` を読むように変わった。Bun は最初から Node の互換を目指していて、`node:http` なども動く。

Go は `go` コマンドがビルドもテストも依存の管理もやる。道具が 1 つなので、この表にあたる選択肢がない。

### 単一の実行ファイル

Go は `go build` で実行ファイルが 1 つできる。JS のランタイムでも近いことはできる（Node の single executable applications、`deno compile`、`bun build --compile`）が、どれも「ランタイム本体の実行ファイルに、自分のコードを埋め込む」仕組みで、ランタイムの大きさがそのまま乗る（このマシンの `node` は 115 MB）。Node の方式は 11 章で `go build` と比べる。

## 違いと理由

| | Go | TS（Node・Deno・Bun） |
| --- | --- | --- |
| 実行するもの | 実行ファイル（ランタイムは中にリンクされる） | ランタイムの上でソースを読んで実行 |
| ランタイムの選択 | ない | Node・Deno・Bun・ブラウザなど |
| HTTP サーバー | `net/http`（`http.Handler`） | Web 標準の `Request` → `Response` に寄ってきている。Node だけ独自 API が基本 |
| TS の実行 | — | Node は型を消すだけ、Deno と Bun は変換する |
| 権限 | OS に任せる | Deno は既定で拒否、Node は `--permission` で拒否、Bun はなし |
| 道具 | `go` コマンド 1 つ | ランタイムごとに違う。Node は道具が分かれている |
| 標準ライブラリ | 厚い（HTTP、JSON、テスト、embed） | ランタイムごとに違い、共通部分は Web 標準 API |

なぜこうなっているか。

- **JS の仕様（ECMAScript）は、言語だけを決めていて、入出力を決めていない。** ファイルを読む方法も、サーバーを立てる方法も言語にはない。それを足すのはランタイムの役目で、ブラウザは DOM や `fetch` を、Node は `fs` や `http` を足した。だからランタイムごとに API が違う。Go は言語と標準ライブラリとツールを同じチームが一緒に作っている
- **Web 標準 API がランタイムをまたぐ共通語になった。** ブラウザの API は WHATWG などで仕様が決まっている。後発の Deno と Bun はそれを第一の API に選び、Node も `fetch`（v18）や Web Streams を足して追いついた。「ランタイムに依存しない部分は Web 標準で書き、つなぐ部分だけランタイムごとに書く」のが、今の移植しやすい書き方
- **Node が独自 API を持っているのは、Web 標準より先に生まれたから。** 2009 年にはサーバーで使える標準がなかった。今さら `node:http` を変えると既存のコードが壊れるので、両方を残している
- **Deno の権限は、Node の反省から。** Deno は Node の作者が「Node の設計で後悔していること」を直すために作った。依存したパッケージが何でもできてしまう問題を、既定で拒否する権限で抑える
- **Go には「どこで動かすか」の分岐がない。** 実行ファイルにランタイムを入れて配る設計なので、実行する側の環境の違い（どのランタイムの、どのバージョンか）を気にしなくてよい。代わりに、OS と CPU ごとにビルドする

## 読むファイル

- [src/10-runtimes/handler.ts](../src/10-runtimes/handler.ts) — Web 標準 API だけで書いたハンドラ
- [src/10-runtimes/node-server.ts](../src/10-runtimes/node-server.ts) — Node の `http` と `Request` / `Response` の変換
- [src/10-runtimes/main.ts](../src/10-runtimes/main.ts) — `node src/10-runtimes/main.ts [notes.md]` で動く
- [src/10-runtimes/runtimes.test.ts](../src/10-runtimes/runtimes.test.ts) — ハンドラ、サーバー（ランダムポート、終わったら閉じる）、権限モデル、type stripping の制限
- [go/10-runtimes/handler.go](../go/10-runtimes/handler.go)、[handler_test.go](../go/10-runtimes/handler_test.go)
- [go/10-runtimes/server/main.go](../go/10-runtimes/server/main.go) — `go run ./10-runtimes/server`（`go/` で）

参考:

- [Node.js: Modules: TypeScript](https://nodejs.org/docs/latest-v24.x/api/typescript.html)
- [Node.js: Permissions](https://nodejs.org/docs/latest-v24.x/api/permissions.html)
- [Deno: Security and permissions](https://docs.deno.com/runtime/fundamentals/security/)、[Deno: HTTP Server](https://docs.deno.com/runtime/fundamentals/http_server/)、[Deno: TypeScript support](https://docs.deno.com/runtime/fundamentals/typescript/)
- [Bun: HTTP server](https://bun.sh/docs/api/http)、[Bun: TypeScript](https://bun.sh/docs/runtime/typescript)
- [MDN: Fetch API](https://developer.mozilla.org/ja/docs/Web/API/Fetch_API)、[Streams API](https://developer.mozilla.org/ja/docs/Web/API/Streams_API)
- [Go: net/http](https://pkg.go.dev/net/http)、[embed](https://pkg.go.dev/embed)
