# Go ↔ TS 早見表

「Go のあれは TS では何か」を引くための表。1 行に収まらない違いは、右端の章に書いてある。対応するものがないときは「ない」と書き、代わりにどうするかを書いた。

TS の列は、このリポジトリの設定（strict、`nodenext`、`erasableSyntaxOnly`、Node 24 で直接実行）での書き方。

## 型

| Go | TS | 章 |
| --- | --- | --- |
| 型推論 `x := 1` | `const x = 1`（型は `1`）、`let x = 1`（型は `number`） | [02](02-structural-typing.md#1-型推論と型注釈を書く場所) |
| `struct` | object 型（`interface` か `type`） | [02](02-structural-typing.md#2-object-型interface-と-type) |
| `type A B`（新しい型） | ない。`type A = B` は別名で、形が同じなら混ざる。区別したければブランド型 | [02](02-structural-typing.md#5-ブランド型) |
| `type A = B`（別名） | `type A = B` | [02](02-structural-typing.md#2-object-型interface-と-type) |
| interface を暗黙に満たす | interface も object 型も、形（プロパティとメソッド）で満たす | [02](02-structural-typing.md#3-構造的型付け-名前ではなく形で互換性が決まる) |
| 型が違う構造体は代入できない | 形が合えば代入できる。その場のリテラルだけ余分なプロパティが止まる | [02](02-structural-typing.md#4-余分なプロパティのチェック) |
| 非公開フィールドで書き換えを防ぐ | `readonly`、`as const`（型だけ）、`Object.freeze`（実行時、浅い） | [02](02-structural-typing.md#6-readonly-と-as-const) |
| `iota` の定数 | `as const` のオブジェクト + `(typeof X)[keyof typeof X]`（`enum` は使わない） | [03](03-unions-and-narrowing.md#1-リテラル型と-union) |
| sealed interface | 判別共用体 `{ kind: "a"; ... } \| { kind: "b"; ... }` | [03](03-unions-and-narrowing.md#3-判別共用体でステートマシンを表す) |
| type switch、`v, ok := x.(T)` | `typeof`、`in`、`instanceof`、`x.kind === "a"` で絞り込む | [03](03-unions-and-narrowing.md#2-絞り込みnarrowing) |
| `func(v any) (User, bool)` | 型ガード `(v: unknown): v is User`、`asserts v is User` | [03](03-unions-and-narrowing.md#ユーザー定義の型ガードと-asserts) |
| `default: panic("unreachable")` | `assertNever(x)`（`never` でコンパイル時に網羅性を確かめる） | [03](03-unions-and-narrowing.md#4-never-による網羅性チェック) |
| `func F[T any](x T)` | `function f<T>(x: T)` | [04](04-generics.md#1-関数型クラスの型パラメータ) |
| `[T comparable]`、`~int \| ~float64` | `<T extends { length: number }>`（形で制約する。演算子の制約はない） | [04](04-generics.md#2-extends-による制約) |
| 型引数を書かないと推論できずエラー | エラーにならず、制約か `unknown` になる | [04](04-generics.md#3-推論が効く場面と効かない場面) |
| メソッドの型パラメータ（Go 1.27〜。interface のメソッドには書けない） | クラスにも interface のメソッドにも書ける | [04](04-generics.md#go-127-のメソッドの型パラメータ) |
| `reflect.TypeFor[T]()` | ない。型引数は実行時に消える。コンストラクタやスキーマを値で渡す | [04](04-generics.md#5-ts-には実行時の型情報がない) |
| 型パラメータを持つ型は不変 | 配列やプロパティは共変（健全でない）。`in` / `out` で宣言できる | [04](04-generics.md#6-変性共変反変と-in--out-の入口) |
| `reflect` でフィールド名 | `keyof T`（型だけ） | [05](05-type-level.md#keyofインデックスアクセス型型の世界の-typeof) |
| ポインタのフィールドを並べた更新用の型 | `Partial<T>`（mapped 型） | [05](05-type-level.md#mapped-型と修飾子) |
| 文字列から型を作る: `go generate` | template literal 型 + `infer` | [05](05-type-level.md#template-literal-型-ルートからパラメータの型を取り出す) |
| `var _ I = T{}`（代入で検査） | `satisfies`（検査するが型を広げない） | [05](05-type-level.md#satisfies) |
| `reflect.TypeOf(x)`、`%T` | ない。型は実行時に残らない | [00](00-overview.md#型は実行時に残らない) |

## 値・関数

| Go | TS | 章 |
| --- | --- | --- |
| 構造体は値でコピー、共有するならポインタ | オブジェクトは常に参照。選べない | [01](01-javascript-basics.md#1-値と参照) |
| ゼロ値 | ない。`undefined`（未設定）と `null` | [01](01-javascript-basics.md#4-等価性null-と-undefinedtruthy--falsy-と-) |
| `if x != nil` を重ねる | `x?.y?.z` | [01](01-javascript-basics.md#4-等価性null-と-undefinedtruthy--falsy-と-) |
| `*int` で「0」と「未指定」を分ける | `undefined` を未指定にして `x ?? 既定値`（`\|\|` は `0` や `""` も置き換える） | [01](01-javascript-basics.md#4-等価性null-と-undefinedtruthy--falsy-と-) |
| `==` | `===`（`==` は型変換する。使わない） | [01](01-javascript-basics.md#4-等価性null-と-undefinedtruthy--falsy-と-) |
| `v, ok := m[k]` | `ok` は `map.has(k)`。`map.get(k)` は `V \| undefined` で、値が `undefined` のときと区別できない。配列・Record は `noUncheckedIndexedAccess` で `T \| undefined` | [00](00-overview.md#tsconfig-で何をしているか) |
| ループ変数は周回ごと（Go 1.22〜） | `for (let ...)` は周回ごと。`var` は使わない | [01](01-javascript-basics.md#2-let--const--ブロックスコープとクロージャ) |
| メソッド値 `f := obj.M`（レシーバが付いたまま） | `const f = obj.m` は `this` を失う。アロー関数か `bind` | [01](01-javascript-basics.md#3-this-の決まり方アロー関数class-の正体) |
| 埋め込みで委譲 | `class` と `extends`（中身はプロトタイプの鎖） | [01](01-javascript-basics.md#class-の正体はプロトタイプ) |
| 代入・`slices.Clone`・`maps.Clone`（浅いコピー） | `{ ...o }`、`[...a]` | [01](01-javascript-basics.md#5-配列オブジェクトのコピー) |
| 深いコピーは型ごとに書く | `structuredClone`（関数は不可、クラスはプロトタイプを失う） | [01](01-javascript-basics.md#5-配列オブジェクトのコピー) |
| `map[K][]T` に集める | `Map<K, T[]>`、`Object.groupBy` | [04](04-generics.md#1-関数型クラスの型パラメータ) |

## エラー

| Go | TS | 章 |
| --- | --- | --- |
| `error` を戻り値で返す | `throw`。`catch (e)` の `e` は `unknown` | [06](06-errors.md#throw-は何でも投げられるだから-catch-の-e-は-unknown) |
| `fmt.Errorf("...: %w", err)` | `new Error("...", { cause: err })` | [06](06-errors.md#error-のサブクラスと-cause) |
| `errors.Is` / `errors.As` / `errors.AsType` | 標準にない。`instanceof` で `cause` をたどる関数を自分で書く | [06](06-errors.md#error-のサブクラスと-cause) |
| 独自のエラー型 | `class NotFoundError extends Error` | [06](06-errors.md#error-のサブクラスと-cause) |
| `errors.Join` | `AggregateError` | [06](06-errors.md#error-のサブクラスと-cause) |
| `(T, error)` を返す | Result 型 `{ ok: true; value: T } \| { ok: false; error: E }`（想定内の失敗に使う） | [06](06-errors.md#result-型) |
| goroutine の中の `panic` でプロセスが落ちる | 誰も受け取らない Promise の拒否でプロセスが落ちる | [06](06-errors.md#非同期のエラー) |
| `strconv.Atoi` | `Number` / `parseInt`（`"0x10"`・`"1e2"` も通るので正規表現で絞る） | [06](06-errors.md#result-型) |
| `Validate() error` + `errors.Join` | Zod の `safeParse` と `issues` | [08](08-runtime-validation.md#zod-スキーマを書き型はスキーマから導出する) |

## 並行処理

| Go | TS | 章 |
| --- | --- | --- |
| goroutine（複数の OS スレッド） | Promise と async 関数（1 本のスレッド、`await` でだけ切り替わる） | [07](07-async.md#promise-と-async--await-の正体) |
| ランタイムのスケジューラ | イベントループ（マクロタスクとマイクロタスク） | [07](07-async.md#イベントループ-実行順) |
| `wg.Go(...)` を並べて `wg.Wait()` | `await Promise.all([...])` | [07](07-async.md#promiseall--allsettled--race--any) |
| `context.WithCancelCause` / `cancel(err)` | `new AbortController()` / `controller.abort(err)` | [07](07-async.md#キャンセル-abortcontroller-と-contextcontext) |
| `context.WithTimeout` | `AbortSignal.timeout(ms)` | [07](07-async.md#キャンセル-abortcontroller-と-contextcontext) |
| 親の context から子を作る | `AbortSignal.any([parent, AbortSignal.timeout(ms)])` | [07](07-async.md#キャンセル-abortcontroller-と-contextcontext) |
| `select { case <-ctx.Done(): }` | `signal.addEventListener("abort", ...)`、`signal.throwIfAborted()` | [07](07-async.md#キャンセル-abortcontroller-と-contextcontext) |
| `time.Sleep`（context で止める） | `setTimeout` を Promise で包み、`signal` で `clearTimeout` する | [07](07-async.md#キャンセル-abortcontroller-と-contextcontext) |
| ワーカープール、バッファ付き channel のセマフォ | 1 つのイテレータを `limit` 個の async 関数で取り合う | [07](07-async.md#並行数の制限)、[11](11-cli.md#並行数の制限とキャンセル-1) |
| 最初のエラーで残りを止める（`errgroup` 相当） | `Promise.all` は止めない。`AbortController` を別に用意して `abort()` | [11](11-cli.md#go-の方が書きやすかった) |
| `for v := range ch` | `for await (const v of iter)`（非同期イテレータ、pull 型） | [07](07-async.md#非同期イテレータと-channel) |
| `sync.Mutex` | 同期コードの途中では割り込まれないので要らない（`await` をまたぐ不変条件は別） | [07](07-async.md#違いと理由) |
| CPU を使う goroutine | Worker Threads（メモリは共有しない。値はコピー） | [07](07-async.md#cpu-を使う処理はイベントループを止める) |
| `sync/atomic`・共有メモリで並列 | worker はメモリを共有しない（`SharedArrayBuffer` を除く） | [12](12-reading-typescript-go.md#worker_threads-はメモリを共有しない) |

## モジュールとパッケージ

| Go | TS | 章 |
| --- | --- | --- |
| `go.mod` | `package.json`（`"type": "module"`） | [09](09-modules-and-tsconfig.md#esm-と-commonjs) |
| import の単位はパッケージ（ディレクトリ） | import の単位はファイル。相対 import は拡張子付き `./x.ts` | [09](09-modules-and-tsconfig.md#moduleresolution-拡張子を書くか書かないか) |
| 大文字で公開 | `export` を付ける | [09](09-modules-and-tsconfig.md#違いと理由) |
| `internal/` | package.json の `exports`（外に見せる入口）と `imports`（`#internal/*`） | [09](09-modules-and-tsconfig.md#packagejson-の-exports-と-imports) |
| `go.work`、`replace` でローカルを指す | pnpm workspace と `"workspace:*"` | [09](09-modules-and-tsconfig.md#packagejson-の-exports-と-imports) |
| MVS（`go.mod` だけで版が決まる） | 範囲指定 + `pnpm-lock.yaml`、CI は `--frozen-lockfile` | [09](09-modules-and-tsconfig.md#バージョンとロックファイル) |
| モジュール方式は 1 つ | ESM と CommonJS が共存する | [09](09-modules-and-tsconfig.md#esm-と-commonjs) |
| 型はソースにある | JS と別に `.d.ts`。ないパッケージは `@types/*` | [09](09-modules-and-tsconfig.md#型定義dtsと-types) |
| `package main` の `main()` | `if (import.meta.main)`（Node 24.2〜） | [09](09-modules-and-tsconfig.md#packagejson-の-exports-と-imports) |
| ビルドの設定はない | tsconfig（`module`・`moduleResolution`・`target`・`lib`・`strict`） | [09](09-modules-and-tsconfig.md#tsconfig-の主要な設定) |

## テスト

| Go | TS | 章 |
| --- | --- | --- |
| `go test ./...` | `pnpm test`（Vitest。型は見ない） | [00](00-overview.md#道具) |
| `go vet`（とコンパイル） | `pnpm typecheck`（`tsc --noEmit`） | [00](00-overview.md#道具) |
| `gofmt` | `pnpm lint` / `pnpm format`（Biome） | [00](00-overview.md#道具) |
| 「コンパイルが通らない」を `go/types` で確かめる | `// @ts-expect-error` と `expectTypeOf`（`pnpm typecheck` が検査する） | [00](00-overview.md#型テストをどう確かめるか)、[02](02-structural-typing.md#3-構造的型付け-名前ではなく形で互換性が決まる) |
| テーブル駆動テスト | `test.each([...])` | [10](10-runtimes.md#読むファイル)、[11](11-cli.md#読むファイル) |
| `t.Skip` | `test.runIf(cond)` / `test.skipIf(cond)` | [10](10-runtimes.md#パーミッション) |
| `testing/synctest` で時間を進める | `vi.useFakeTimers()`（`AbortSignal.timeout` は進まない） | [07](07-async.md#キャンセル-abortcontroller-と-contextcontext) |
| `httptest.NewServer` で偽のサーバー | `fetch` を引数で受け取り、偽の関数を渡す | [08](08-runtime-validation.md#zod-スキーマを書き型はスキーマから導出する)、[11](11-cli.md#ts-の方が書きやすかった) |
| `httptest.NewRecorder` でハンドラを直接呼ぶ | `handler(new Request(url))` を直接呼ぶ | [10](10-runtimes.md#web-標準の-request--response-で書く) |
| 生成物が古くないかのテスト | 型は計算するので生成物がない | [05](05-type-level.md#違いと理由) |

## よく使う標準ライブラリ

| Go | TS（Node） | 章 |
| --- | --- | --- |
| `json.Unmarshal`（型で検査する） | `JSON.parse`（`any` を返し何も検査しない）。`unknown` で受けて検証する | [08](08-runtime-validation.md#型注釈は検証しない) |
| `os.Getenv` | `process.env`（値は `string \| undefined`）。Zod の `z.coerce` で変換する | [08](08-runtime-validation.md#環境変数-入力の型と出力の型が違う) |
| `net/http` の `http.Handler` | Web 標準の `(req: Request) => Response`。Node で受けるには `node:http` から変換する | [10](10-runtimes.md#web-標準の-request--response-で書く) |
| `http.Get`、`http.Client` | `fetch`（`signal` で止める） | [11](11-cli.md#並行数の制限とキャンセル-1) |
| `//go:embed` | ない。`readFile(new URL("./x", import.meta.url))` で実行時に読む | [10](10-runtimes.md#go-ではこう) |
| `flag` | `util.parseArgs` | [11](11-cli.md#引数-utilparseargs) |
| `time.Duration`、`flag.DurationVar` | ミリ秒の `number`。上限は 2147483647 | [11](11-cli.md#go-の方が書きやすかった) |
| `signal.NotifyContext(ctx, os.Interrupt)` | `process.once("SIGINT", () => controller.abort())` | [11](11-cli.md#並行数の制限とキャンセル-1) |
| `os.Exit(code)` | `process.exitCode = code`（`process.exit` は出力を捨てることがある） | [11](11-cli.md#ts-ではこう) |
| `slices.SortStableFunc` | `Array.prototype.sort`（ES2019 から安定）、`toSorted` | [11](11-cli.md#同じくらいだったところ) |
| 文字列はバイト列（UTF-8） | 文字列は UTF-16 のコード単位。`length` も位置も UTF-16 | [12](12-reading-typescript-go.md#違いと理由) |

## 道具と実行

| Go | TS | 章 |
| --- | --- | --- |
| `go run main.go` | `node main.ts`（型を消すだけ。型チェックしない） | [00](00-overview.md#node-の-type-stripping) |
| `go build` で型チェックと変換を一度に | 型チェックは `tsc`、変換は Node・Vite などで別々 | [00](00-overview.md#違いと理由) |
| `go build` で単一の実行ファイル | npm パッケージで配る。実行ファイルなら Node SEA（バンドラが要る） | [11](11-cli.md#実行ファイルの作り方) |
| ランタイムは実行ファイルに入っている | Node・Deno・Bun から選ぶ。違いは Web 標準 API で吸収する | [10](10-runtimes.md#違いと理由) |
| OS の権限で動く | Node は `--permission`、Deno は既定で拒否 | [10](10-runtimes.md#パーミッション) |
| `go` コマンドが全部やる | pnpm・tsc・Vitest・Biome を組み合わせる | [00](00-overview.md#道具) |
