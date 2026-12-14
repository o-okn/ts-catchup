# 11. 総まとめ: 小さな CLI を TS と Go の両方で作る

## やりたいこと

ここまでの章の内容を使って、同じ CLI を TS と Go で作り、どこが書きやすく、どこが書きにくかったかを比べる。

作ったのは `issue-labels`。GitHub の公開 API から、指定したリポジトリの issue を取得し、ラベルごとに数えて表示する。

出力の形（数字はテストの偽の GitHub のもの）:

```
$ node src/11-cli/main.ts --state all o-okn/ts-catchup
bug          3
(ラベルなし)      1
docs         1
total        5
```

仕様:

- `GET /repos/{owner}/{repo}/issues?state=...&per_page=100&page=N` をページごとに取る。issues の API は pull request も返すので、`pull_request` があるものは数えない
- 1 ページ目の `Link` ヘッダの `rel="last"` から最後のページ番号を読み、2 ページ目以降を**並行数を制限して**取得する（`--max-pages` で上限）
- 全体のタイムアウト（`--timeout`）と、Ctrl+C でのキャンセル。どちらも取得中のリクエストまで止める
- レスポンスは検証してから使う。形が違えば止める
- 終了コード: 0 成功、1 実行時のエラー（HTTP、検証、タイムアウト）、2 引数の間違い、130 中断
- `GITHUB_TOKEN` があれば `Authorization` に入れる（レート制限を緩めるため）

テストはどちらも HTTP をモックし、実際の GitHub API は叩かない。

ディレクトリは `src/11-cli/`・`go/11-cli/` にした。issue 本文では `src/12-cli/` となっていたが、docs の番号（`11-cli.md`）にそろえた。

## Go ではこう

[go/11-cli/](../go/11-cli/main.go) は `package main` で、`main` は薄くし、本体は `run` に置いた。

```go
func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	code := run(ctx, os.Args[1:], os.Stdout, os.Stderr, os.Getenv, http.DefaultClient, "https://api.github.com")
	stop()
	os.Exit(code)
}
```

外とつながるもの（引数、出力先、環境変数、HTTP クライアント、API の URL）を全部 `run` の引数にしたので、テストでは `bytes.Buffer` と `httptest.NewServer` を渡すだけでよい。

### 引数: flag

```go
fs := flag.NewFlagSet("issue-labels", flag.ContinueOnError)
fs.IntVar(&opts.concurrency, "concurrency", 4, "同時に取得するページ数")
fs.DurationVar(&opts.timeout, "timeout", 30*time.Second, "全体のタイムアウト")
```

- 型付きで読める。`-timeout 50ms` は `time.Duration` になり、`-concurrency abc` は `flag` がエラーにする
- 使い方（`-h`）は `PrintDefaults` が自動で作る
- ただし Go の `flag` は**最初の位置引数で読むのをやめる**ので、`a/b -state all` は `-state` を位置引数として扱う（テストの「flag が後ろ」）。GNU 流の `--long` や、位置引数のあとのオプションは書けない

### 並行数の制限とキャンセル

```go
ctx, cancel := context.WithCancelCause(ctx)
defer cancel(nil)

sem := make(chan struct{}, opts.concurrency)
var wg sync.WaitGroup
for p := 2; p <= pages; p++ {
	wg.Go(func() {
		select {
		case sem <- struct{}{}:
		case <-ctx.Done():
			return
		}
		defer func() { <-sem }()
		res, err := fetchIssuesPage(ctx, client, baseURL, req)
		if err != nil {
			cancel(err)
			return
		}
		results[p-1] = res
	})
}
wg.Wait()
```

- バッファ付きチャネルをセマフォにし、goroutine ごとに 1 ページ取る。並行で動くのは `concurrency` 個まで
- `context.WithTimeout` と `signal.NotifyContext` で作った `ctx` を `http.NewRequestWithContext` に渡すと、タイムアウトや Ctrl+C で取得中のリクエストも止まる
- 1 つ失敗したら `cancel(err)` で残りを止め、`context.Cause` で最初のエラーを取り出す。`golang.org/x/sync/errgroup` を使えばこれが 1 行になるが、外部依存なので標準ライブラリだけで書いた
- テストは `go test -race` でも確かめた

### 検証

`json.NewDecoder(...).Decode(&issues)` が型を検査し（`"number":"1"` はエラー）、`Issue.Validate()` が値を検査する（`number` が正、`labels` がある）。08 章のやり方そのまま。

## TS ではこう

[src/11-cli/](../src/11-cli/cli.ts) も同じ形で、[main.ts](../src/11-cli/main.ts) は薄く、本体は `run(argv, deps)`。

```ts
const controller = new AbortController();
process.once("SIGINT", () => controller.abort());

process.exitCode = await run(process.argv.slice(2), {
  fetch: (url, init) => fetch(url, init),
  stdout: (text) => process.stdout.write(text),
  stderr: (text) => process.stderr.write(text),
  env: process.env,
  signal: controller.signal,
});
```

Go の `run` の引数を 1 つのオブジェクト `deps` にまとめた。TS は名前付き引数がないので、引数が多いときはオブジェクトで渡すのが普通。テストでは `fetch` を偽物にし、`stdout` / `stderr` を配列に積む関数にする。

`process.exit(code)` ではなく `process.exitCode = code` にしているのは、`exit` を呼ぶとまだ書き出していない標準出力が捨てられることがあるから。イベントループが空になれば Node は自然に終わり、そのとき `exitCode` が使われる。

### 引数: util.parseArgs

```ts
parseArgs({
  args: [...argv],
  allowPositionals: true,
  strict: true,
  options: {
    state: { type: "string", default: "open" },
    concurrency: { type: "string", default: "4" },
    help: { type: "boolean", short: "h", default: false },
  },
});
```

- `--long`、`--long=value`、`-h`、位置引数のあとのオプションも読める（`a/b --state all` も通る）
- `type` は `"string"` と `"boolean"` だけ。数値や時間は文字列で受け取り、自分で検証する（`positiveInt`）。Go の `flag.IntVar` / `DurationVar` にあたるものはない
- 戻り値の `values` の型は `options` の定義から推論される（`values.state` は `string`、`values.help` は `boolean`）。05 章の型レベルプログラミングがここで効いている
- 使い方の文章は自動では作られないので、`USAGE` を手で書いた

### 並行数の制限とキャンセル

[limit.ts](../src/11-cli/limit.ts):

```ts
// 引数の型は省略した抜粋
export async function mapWithConcurrency<T, R>(items, limit, fn): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;

  async function worker(): Promise<void> {
    while (next < items.length) {
      const index = next;
      next += 1;
      // ...
      results[index] = await fn(item);
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return results;
}
```

- `limit` 個の「ワーカー」が共有のカウンタ `next` から次の仕事を取る。`next += 1` にロックが要らないのは、JS がシングルスレッドで、`await` の間にしか他の処理が割り込まないから（[07 章](07-async.md#イベントループ-実行順)のイベントループ）。Go で同じことを goroutine でやると、カウンタにはミューテックスかアトミックが要る
- 結果は入力の順に並ぶ。`Promise.all` は 1 つでも失敗すると reject するので、最初のエラーで `run` の `catch` に飛ぶ。ただし他のワーカーは止まらない。止めるのは `signal`

```ts
const timeout = AbortSignal.timeout(opts.timeoutMs);
const signal = AbortSignal.any([deps.signal, timeout]);
```

- `AbortSignal.timeout` が Go の `context.WithTimeout`、`AbortSignal.any` が「どちらかが中断されたら中断」で、親子関係の context に近い。`fetch(url, { signal })` に渡せば取得中のリクエストも止まる
- 中断の理由は `deps.signal.aborted` と `timeout.aborted` を見て分けている。Go の `ctx.Err()` と `errors.Is(err, context.DeadlineExceeded)` にあたる

### 検証

[github.ts](../src/11-cli/github.ts) は 08 章と同じく Zod。

```ts
export const IssueSchema = z.object({
  number: z.number().int().positive(),
  title: z.string(),
  labels: z.array(z.object({ name: z.string() })),
  pull_request: z.object({}).optional(),
});
export type Issue = z.infer<typeof IssueSchema>;
```

`res.json()` を `unknown` で受けて `safeParse` に通す。Go の「型で読んで `Validate()`」が、TS では 1 つのスキーマで済む。

## 書きやすかったところ、書きにくかったところ

### TS の方が書きやすかった

- **引数のパース**: `parseArgs` は `--long=value` や位置引数のあとのオプションを読め、`values` の型も推論される。Go の `flag` は Go 独特の流儀（`-flag`、位置引数の前だけ）で、GNU 流にしたければ外部のライブラリが要る
- **検証**: スキーマ 1 つで型と検証が済む。Go は構造体と `Validate()` の 2 か所を合わせて直す
- **テストの差し替え**: `fetch` は関数なので、偽物の関数を渡すだけ。`Response.json(body, { headers })` でレスポンスもその場で作れる。Go の `httptest.NewServer` は本物のサーバーを立てる分だけ手間だが、そのぶん HTTP の層まで通せる
- **並行数の制限**: シングルスレッドなので、共有のカウンタにロックが要らない。データ競合を考えなくてよい

### Go の方が書きやすかった

- **キャンセルとタイムアウト**: `context` は標準ライブラリのどこでも受け取るので、渡すだけで全部止まる。TS の `AbortSignal` も `fetch` は受け取るが、自分で書いた非同期処理（テストの `sleep` など）は自分で `abort` イベントを聞く必要がある
- **最初のエラーで残りを止める**: `context.WithCancelCause` と `context.Cause` で、止めることと理由を伝えることが一度にできる。TS の `Promise.all` は失敗を伝えるが、残りの Promise は止められない（Promise にキャンセルの仕組みがない）。止めたければ `AbortController` を別に用意して `abort()` を呼ぶ
- **数値・時間のオプション**: `flag.DurationVar` で `50ms` がそのまま `time.Duration` になる。TS は文字列で受けて自分で変換・検証する。`--timeout` には上限（2147483647 ms）も要る。`setTimeout` や `AbortSignal.timeout` は 32 ビット符号付き整数を超える値を黙って 1ms にするので、大きすぎる値を渡すと即座にタイムアウトする
- **使い方の表示**: `flag.PrintDefaults` が自動で作る
- **エラーの種類で分ける**: `errors.Is(err, context.DeadlineExceeded)` で、ラップされたエラーの奥まで見られる。TS の `catch (error: unknown)` は何が来るか分からないので、`instanceof` と signal の状態を見て推測する
- **配る**: `go build` で実行ファイルが 1 つできる（下）

### 同じくらいだったところ

- 構造: どちらも「`main` は薄く、`run` に外とのつながりを渡す」形にでき、テストのしやすさは同じ
- ページングと集計のロジック: ほぼ同じ行数。ソートは Go の `slices.SortStableFunc` + `cmp.Compare`、TS の `Array.prototype.sort`（ES2019 から安定ソートが保証されている）

## 実行ファイルの作り方

### Go: go build

```sh
cd go && go build -o issue-labels ./11-cli
GOOS=linux GOARCH=amd64 go build -o issue-labels-linux ./11-cli
```

このマシン（macOS arm64、Go 1.27.1）で試した結果:

- `issue-labels` は 9.4 MB。これ 1 つで動く（`-h` と引数の間違いで終了コード 2 を確かめた）
- `GOOS=linux GOARCH=amd64` を付けるだけで、Linux 用の静的リンクされた実行ファイル（`ELF 64-bit LSB executable, x86-64, ... statically linked`）ができる。クロスコンパイルに別の道具は要らない

生成物はコミットしていない。

### Node: single executable application (SEA)

Node の SEA は「`node` 本体の実行ファイルをコピーし、そこに自分のスクリプトを埋め込む」仕組み。手順は:

1. スクリプトを **1 つのファイル**にする（Node 24 の SEA は埋め込むスクリプトを 1 つしか持てない）
2. `sea-config.json` を書き、`node --experimental-sea-config sea-config.json` で埋め込み用のデータ（blob）を作る
3. `node` の実行ファイルをコピーし、`postject` という道具で blob を書き込む。macOS では署名を外して付け直す

このマシンで試せたのは 2 まで。小さな `hello.js` から `sea-prep.blob` を作れた（`Wrote single executable preparation blob to sea-prep.blob`）。3 は `postject`（npm のパッケージ）が要り、入っていないので試していない。

この CLI をそのまま SEA にするには、さらに 1 の段階で **バンドラ（esbuild など）が要る**。`main.ts` は複数の `.ts` ファイルと zod を import しているので、それを 1 つの JS ファイルにまとめなければならない。リポジトリの約束で依存を足さないので、ここは試していない。

できあがるファイルの大きさは `node` 本体（このマシンで 115 MB）とほぼ同じになる。

| | Go | Node SEA |
| --- | --- | --- |
| 道具 | `go build` だけ | バンドラ + `node --experimental-sea-config` + `postject` |
| 大きさ | 9.4 MB | `node` 本体と同じくらい（100 MB 超） |
| クロスコンパイル | `GOOS` / `GOARCH` を付けるだけ | 対象の OS の `node` 実行ファイルを用意して埋め込む |
| 状態 | 標準の使い方 | Node 24 では experimental のフラグ |

なぜこう違うか。Go はコンパイルして機械語にする言語で、ランタイム（GC やスケジューラ）は小さく、実行ファイルに一緒にリンクされる。使わない標準ライブラリはリンクされない。Node は JS エンジン（V8）とランタイムを丸ごと持った 1 つのプログラムで、JS はその上で解釈・JIT コンパイルされる。だから「配る」には、どうしてもエンジンごと配ることになる。実務の TS の CLI は、実行ファイルにせず npm のパッケージとして配り（`npx` で実行する）、Node は利用者が入れておく前提にすることが多い。

## 違いと理由

| | Go | TS |
| --- | --- | --- |
| 引数 | `flag`。型付き、`-flag`、位置引数の前だけ | `util.parseArgs`。文字列と真偽値だけ、`--long`、どこでも |
| 並行 | goroutine + セマフォ。共有データにはロックが要る | Promise + ワーカー。シングルスレッドなのでロックは要らない |
| キャンセル | `context`。標準ライブラリ全体が受け取る | `AbortSignal`。`fetch` は受け取るが、自分の処理は自分で聞く |
| 最初のエラーで残りを止める | `WithCancelCause` | `Promise.all` は止めない。`AbortController` を別に使う |
| 検証 | 型で読み、`Validate()` | スキーマ（Zod）1 つ |
| テストの差し替え | `httptest.NewServer`、`io.Writer` | 偽の `fetch` 関数、出力を積む関数 |
| 配る | `go build` で 1 ファイル | npm パッケージ、または SEA（バンドラが要る） |

ここまでの章で見てきた違いが、1 つのプログラムの中にそろって出てくる。型は実行時に消えるのでスキーマで検証し（08 章）、並行はイベントループの上の Promise で書き（07 章）、モジュールは ESM で分け（09 章）、Node の上で動く（10 章）。Go は同じことを、型と `context` と goroutine と `go build` という、言語と標準ライブラリに最初から入っている道具でやる。

## 読むファイル

- [src/11-cli/cli.ts](../src/11-cli/cli.ts) — 引数、`run`、タイムアウトと中断
- [src/11-cli/github.ts](../src/11-cli/github.ts) — API の呼び出し、Zod の検証、`Link` ヘッダ
- [src/11-cli/limit.ts](../src/11-cli/limit.ts) — 並行数の制限
- [src/11-cli/aggregate.ts](../src/11-cli/aggregate.ts) — 集計と表
- [src/11-cli/main.ts](../src/11-cli/main.ts) — `node src/11-cli/main.ts [options] <owner/repo>`
- [src/11-cli/cli.test.ts](../src/11-cli/cli.test.ts)
- [go/11-cli/main.go](../go/11-cli/main.go) — `flag`、`run`、セマフォ、`context`
- [go/11-cli/github.go](../go/11-cli/github.go)、[aggregate.go](../go/11-cli/aggregate.go)
- [go/11-cli/cli_test.go](../go/11-cli/cli_test.go) — `httptest.NewServer` で偽の GitHub を立てる

参考:

- [GitHub REST API: List repository issues](https://docs.github.com/en/rest/issues/issues#list-repository-issues)、[Using pagination in the REST API](https://docs.github.com/en/rest/using-the-rest-api/using-pagination-in-the-rest-api)
- [Node.js: util.parseArgs](https://nodejs.org/docs/latest-v24.x/api/util.html#utilparseargsconfig)、[AbortSignal.any](https://nodejs.org/docs/latest-v24.x/api/globals.html#static-method-abortsignalanysignals)、[Single executable applications](https://nodejs.org/docs/latest-v24.x/api/single-executable-applications.html)
- [Go: flag](https://pkg.go.dev/flag)、[context](https://pkg.go.dev/context)、[sync.WaitGroup.Go](https://pkg.go.dev/sync#WaitGroup.Go)
