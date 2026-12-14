# Go を書く人が TS でつまずくところ

このリポジトリを書いていて実際に出会ったものだけを集めた。どれも「Go の感覚で書くと、コンパイルは通るのに（あるいはコンパイルが通らずに）思ったのと違う」ものだ。それぞれ、詳しく書いた章と、出会った場所（その章の PR やレビュー）を付けた。

ほとんどは次の 2 つに行き着く。

1. **TS の型は実行時に消える。** 型は `tsc` が検査するだけで、実行時の振る舞いを何も変えない（[00 章](00-overview.md#型は実行時に残らない)）
2. **実行するのは JS で、JS の規則は互換性のために変えられない。** `==`、`this`、`null` と `undefined`、何でも `throw` できること、などはすべて歴史の名残（[01 章](01-javascript-basics.md)）

## 書き方と設定

### 相対 import に `.ts` を付ける

```ts
import { greet } from "./user.ts"; // .ts まで書く
```

Go の import はパッケージ（ディレクトリ）単位なので、ファイル名を書く感覚がない。TS をフロントで書いてきた人は、拡張子を書かない書き方に慣れている。このリポジトリでは `./user` も `./user.js` も通らず、`./user.ts` と書く。

- Node の ESM は import の文字列を URL として扱い、拡張子を補わない。だから `moduleResolution: nodenext` は拡張子を要求する
- tsc のエラーは `./user.js` を勧めてくる（TS は「出力後の `.js` のパスを書く」のが原則だった）。このリポジトリは出力せず Node に `.ts` を直接実行させるので、`allowImportingTsExtensions` を有効にして `.ts` と書く
- フロントのコードで拡張子を書かないのは、`moduleResolution: bundler`（バンドラが補う）だから。同じ TS でも、どこで動くかで正しい書き方が変わる

詳しくは [00 章の tsconfig](00-overview.md#tsconfig-で何をしているか)、[09 章の moduleResolution](09-modules-and-tsconfig.md#moduleresolution-拡張子を書くか書かないか)。出会った場所: 雛形の PR #15 で決め、以降の全章がこの規則。

### `enum` が使えない

Go の `iota` の代わりに `enum` を書こうとすると、`erasableSyntaxOnly` でコンパイルエラーになる。Node でそのまま実行すると `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX` で落ちる。値の `namespace` と、コンストラクタの引数プロパティ（`constructor(public x: number)`）も同じ。

`enum` は型ではなく、実行時のオブジェクトを作る構文だからだ（`Color.Red` は `0`、`Color[0]` は `"Red"`）。Node 24 の type stripping は型注釈を空白に置き換えるだけで、変換が要る構文は断る。代わりに `as const` のオブジェクトと、そこから取り出した union を使う。

```ts
export const Level = { Debug: "debug", Info: "info" } as const;
export type Level = (typeof Level)[keyof typeof Level]; // "debug" | "info"
```

詳しくは [03 章](03-unions-and-narrowing.md#1-リテラル型と-union)、Node の振る舞いは [10 章](10-runtimes.md#ts-をそのまま実行する仕組み)。出会った場所: PR #23（03 章）、PR #22（10 章のテスト）。

### `@types/node` が読まれない（TS 7）

TS 7 では tsconfig の `types` の既定が `[]` になり、`@types/node` を入れただけでは `process` や `node:fs` の型が見えない。`types: ["node"]` を明示する。TS 7 は言語としては 6.0 と同じだが、既定値（`strict` が `true` など）が変わり、古いオプション（`moduleResolution: node10` など）が消えている。

詳しくは [00 章の tsconfig](00-overview.md#tsconfig-で何をしているか)。出会った場所: PR #15（雛形）。

### `pnpm test` が通っても型テストは確かめていない

Vitest は型を消して実行するだけなので、`expectTypeOf` や `@ts-expect-error` が間違っていても `pnpm test` は通る。型テストは `pnpm typecheck`（`tsc --noEmit`）で落ちる。Go なら `go test` がコンパイルも兼ねるので、この区別がない。

詳しくは [00 章](00-overview.md#型テストをどう確かめるか)。出会った場所: PR #15。

### `node` が tsconfig を知らない

`node file.ts` は型を消して実行するだけで、tsconfig を読まない。`paths` に別名を書いても Node は解決しないので、Node で動かすなら package.json の `imports`（`#internal/*` など）を使う。`node_modules` の中の `.ts` は型を消さない（`ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING`）。

詳しくは [10 章](10-runtimes.md#ts-をそのまま実行する仕組み)、[09 章](09-modules-and-tsconfig.md#packagejson-の-exports-と-imports)。出会った場所: PR #19（09 章。`--preserve-symlinks` で落ちることをテストにした）。

### `import.meta.main` は Node 24.2 から

Go の `func main()` にあたるものは JS にない。「このファイルが直接実行されたときだけ」を `if (import.meta.main)` で書けるが、これは Node 24.2 で入った。24.0〜24.1 では `undefined` になり、何も起きない（エラーにもならない）。

詳しくは [09 章](09-modules-and-tsconfig.md#packagejson-の-exports-と-imports)。出会った場所: PR #19 のレビュー第 1 回。

### `new URL(...).pathname` をファイルパスに使わない

`new URL("./hello.ts", import.meta.url).pathname` は、パスに空白や日本語があるとパーセントエンコードされたままになる。ファイルパスが要るときは `fileURLToPath(new URL(...))` を使う。Go の `filepath` にはない種類の落とし穴で、ESM ではファイルの場所が `import.meta.url`（URL）でしか分からないことから来ている。

出会った場所: PR #15 のレビュー第 1 回（00 章のテスト）。

## 値と参照

### オブジェクトは常に参照。関数に渡すと書き換えられる

Go の `func f(p Point)` のつもりで `function f(p: Point)` を書くと、呼び出し元のオブジェクトを書き換えてしまう。JS には「構造体をコピーして渡す」がなく、値かポインタかを選べない。書き換えさせたくないなら、コピーを渡すか `readonly` の型で防ぐ。

詳しくは [01 章](01-javascript-basics.md#1-値と参照)。

### `structuredClone` はクラスのプロトタイプを落とす。型は嘘をつく

深いコピーに `structuredClone` を使うと、クラスのインスタンスはただのオブジェクトになり、メソッドが消える。関数を持つオブジェクトは `DataCloneError` で失敗する。なのに型は `<T>(value: T) => T` なので、戻り値は元のクラスの型のまま。

```ts
const c = structuredClone(new Money(100)); // 型は Money
c.format();                                // 実行時に TypeError
```

`structuredClone` はもともとワーカーとデータを受け渡すための「構造化複製」で、データとして送れるものしか扱えない。Go には汎用の深いコピーがないので、型ごとに `Clone` を書くのと同じく、何がコピーされるかは自分で把握する。

詳しくは [01 章](01-javascript-basics.md#5-配列オブジェクトのコピー)。出会った場所: PR #18（01 章。`expectTypeOf` で型が `Money` のままであることもテストにした）。

### メソッドを取り出すと `this` を失う

Go のメソッド値（`f := obj.M`）はレシーバが付いたままだが、JS の `const f = obj.m` は `this` を失い、呼ぶと `TypeError` になる。コールバックに渡すときも同じ。`this` は定義したときでなく、呼んだときに決まる。アロー関数か `bind` で固定する。

詳しくは [01 章](01-javascript-basics.md#3-this-の決まり方アロー関数class-の正体)。

### `||` で既定値を入れると `0` や `""` も置き換わる

Go のゼロ値の感覚で `x || 10` と書くと、`0` が渡されたときも `10` になる。「未指定」だけを置き換えるなら `x ?? 10`。`==` は型変換するので使わず、`===` を使う（Biome も `==` を止める）。

詳しくは [01 章](01-javascript-basics.md#4-等価性null-と-undefinedtruthy--falsy-と-)。

### `undefined` の値と「ない」を取り違える

`map.get(k) !== undefined` で「キーがある」と判定すると、値そのものが `undefined` のエントリを「ない」と取り違える。Go の `v, ok := m[k]` のように 2 つを分けたいなら `map.has(k)` を見る。`exactOptionalPropertyTypes` は、プロパティについて同じ区別（`{ x?: number }` に `x: undefined` を入れない）を型で強制する設定。

出会った場所: PR #26 のレビュー第 1 回（04 章の `TtlCache.getOrSet` が、値が `undefined` のときに毎回読み込み直していた）。

## 型

### 型注釈は検査しない。`JSON.parse` の結果は何でも通る

```ts
const user: User = JSON.parse('{"name":"gopher"}'); // 通る。user.age は undefined
```

`JSON.parse` は `any` を返し、`any` はどの型にも代入できる。`: User` は「User であってほしい」という宣言にすぎない。Go の `json.Unmarshal` は型を見て変換・検査するが、TS の型は実行時にないので同じことができない。外から来るデータは `unknown` で受けて、型ガードか Zod で検証する。

詳しくは [00 章](00-overview.md#型は実行時に残らない)、[08 章](08-runtime-validation.md#型注釈は検証しない)。

### 型ガードの中身は検査されない

`(v: unknown): v is User => typeof v === "object"` のように嘘を書いても、tsc は信じる。型ガードは `as` と同じく「ここは人が保証する」場所。このリポジトリは `as` を使わない代わりに型ガードを使っているが、実行時の値と型を結びつけるところには、必ずこの 1 点が残る。

詳しくは [03 章](03-unions-and-narrowing.md#ユーザー定義の型ガードと-asserts)（テストの `lyingGuard`）、[05 章](05-type-level.md#template-literal-型-ルートからパラメータの型を取り出す)、[08 章](08-runtime-validation.md#unknown-で受けて絞り込む)。

### 形が同じなら別の型でも混ざる

`type UserID = string` と `type OrderID = string` は同じ型で、互いに代入できる。Go の `type UserID string` のような「名前で区別する型」は TS にない。区別したければブランド型（`string & { readonly [brand]: true }`）を作り、検査する関数を通らないと作れないようにする。

詳しくは [02 章](02-structural-typing.md#5-ブランド型)。出会った場所: PR #20（02 章）。

### 余分なプロパティが止まるのは、その場のリテラルだけ

`const p: Point = { x: 1, y: 2, z: 3 }` は型エラーになるが、いったん変数に入れてから渡すと通る。構造的型付けは「多い分にはよい」が原則で、打ち間違いを捕まえるために、その場のリテラルだけを例外にしている。

詳しくは [02 章](02-structural-typing.md#4-余分なプロパティのチェック)。

### `readonly` は型だけで、抜け道もある

`readonly` は実行時に消える。さらに、`readonly` のプロパティを持つ型は、`readonly` でない型に代入できてしまう（配列は止まる）。Go の非公開フィールドのように「外からは絶対に書き換えられない」ものではなく、うっかりを防ぐ道具。

詳しくは [02 章](02-structural-typing.md#6-readonly-と-as-const)。

### 推論に失敗してもエラーにならない

Go は型引数を推論できないとコンパイルエラーにする。TS は黙って制約（なければ `unknown`）にする。`empty<T>(): T[]` を型引数なしで呼ぶと `unknown[]` になる。要素を使おうとした時点でエラーになるので安全側ではあるが、エラーの場所が呼び出しから離れる。型引数を一部だけ書くこともできない（デフォルト型のあるものだけ省ける）。

詳しくは [04 章](04-generics.md#3-推論が効く場面と効かない場面)。出会った場所: PR #26 のレビュー第 1 回（「全部書くか全部省くか」という説明が言い過ぎだった）。

### `[]Cat` を `[]Animal` に渡せてしまう

Go では型パラメータを持つ型もスライスも不変で、`[]Cat` は `[]Animal` ではない。TS は配列を共変として扱うので `Cat[]` を `Animal[]` に渡せ、受け取った側が `Dog` を push できる（健全でない）。メソッド記法で書いた関数の引数は双変になる。

詳しくは [04 章](04-generics.md#6-変性共変反変と-in--out-の入口)。

### Go 側も変わっている: Go 1.27 のメソッドの型パラメータ

逆向きのつまずきもあった。issue #5 は「Go にはメソッドの型パラメータがない」という前提で書かれていたが、Go 1.27 で `func (c *Cache[K, V]) Map[U any](...)` と書けるようになっていた。ただし interface のメソッドには書けず、型パラメータを持つメソッドは interface を実装しない（Go の interface は実行時のメソッド表で動くため）。TS では interface に型パラメータ付きのメソッドを書け、クラスがそれを満たす。古い知識で「Go ではできない」と書く前に、`go.mod` の版とリリースノートを確かめる。

詳しくは [04 章](04-generics.md#go-127-のメソッドの型パラメータ)。出会った場所: PR #26 の「判断したこと」。

## エラー

### `catch (e)` の `e` は `unknown`

JS は `Error` 以外も `throw` できる（文字列でも `undefined` でも）。だから `catch` で受けた値は `unknown` で、`e.message` を直接読めない。`instanceof Error` か `Error.isError` で確かめてから使う。`instanceof` は別の realm（`node:vm` や iframe）で作られた `Error` を見分けられない。

詳しくは [06 章](06-errors.md#throw-は何でも投げられるだから-catch-の-e-は-unknown)。出会った場所: PR #21（06 章）。

### `try` の中の `return promise` は捕まえられない

```ts
try {
  return failLater(); // await していないので、拒否は try を抜けたあとに起きる
} catch {
  // ここには来ない
}
```

`return await failLater()` にすると捕まえられる。Go では関数が戻った時点で `err` が決まっているので、この区別がない。

詳しくは [06 章](06-errors.md#非同期のエラー)。

### 誰も受け取らない拒否でプロセスが落ちる

Promise の拒否を誰も `await` / `catch` しないと、Node は既定でプロセスを終了コード 1 で落とす。Go で goroutine の中の `panic` がプロセスを落とすのに近い。

詳しくは [06 章](06-errors.md#非同期のエラー)。出会った場所: PR #21（子プロセスで実行して確かめた）。

### HTTP ハンドラの例外で、サーバーごと落ちる

10 章のサーバーで、`Host` ヘッダが URL として不正なリクエスト（`Host: exa mple`）を 1 つ送るだけで、Node のプロセスが落ちた。`node:http` のリクエストを Web 標準の `Request` に変換するところで `new URL` が同期的に例外を投げ、`request` イベントの中の未捕捉例外になったからだ。

Go の `net/http` はハンドラの `panic` を接続ごとに回復するので、1 つのリクエストでサーバーが落ちることはない。Node はそうしない。リクエストごとの処理は自分で `try` / `catch` で囲み、400 などを返す。

詳しくは [10 章](10-runtimes.md#サーバーを立てる部分だけがランタイムごとに違う)。出会った場所: PR #22 のレビュー第 1 回（P1）。同じレビューの第 2 回では、`new URL("//notes", base)` が `//notes` をホスト名として読むことも見つかった。

### `decodeURIComponent` は例外を投げる

Go の `url.PathUnescape` はエラーを値で返すが、JS の `decodeURIComponent("%E0")` は `URIError` を投げる。「合わなければ `undefined`」のつもりの関数が、不正な入力で例外を投げていた。標準ライブラリの関数が失敗をどう伝えるか（値か例外か）は、シグネチャからは分からない。

詳しくは [05 章](05-type-level.md#template-literal-型-ルートからパラメータの型を取り出す)。出会った場所: PR #17 のレビュー第 1 回（P2）。

### `Number` と `parseInt` は `strconv.Atoi` より多くを受け付ける

`Number("0x10")` は `16`、`Number("1e2")` は `100`、`Number("")` は `0`。`parseInt("1.0")` は `1`。Go 版（`strconv.Atoi`）と同じ入力だけを通したいなら、先に正規表現で 10 進の整数に絞る。逆に `strconv.Atoi` は `"+5"` を受け付けるので、そこも合わせる。

詳しくは [06 章](06-errors.md#result-型)。出会った場所: PR #21 のレビュー第 1 回、PR #22 のレビュー第 1 回・第 2 回（10 章の `?to=`）。

## 非同期

### `process.nextTick` と Promise の順番は、呼んだ場所で変わる

マクロタスク（`setTimeout` のコールバックなど）の中では nextTick が先、マイクロタスクの中（`await` のあと）では Promise が先になる。ESM のトップレベルはマイクロタスクの中なので、`.ts` のファイルで試すと「nextTick が後」になり、よくある説明（nextTick が先）と食い違う。新しいコードでは `queueMicrotask` を使う。

詳しくは [07 章](07-async.md#イベントループ-実行順)。出会った場所: PR #24（07 章。書いてみて分かり、両方をテストにした）。

### `Promise.all` は残りを止めない

`Promise.all` は 1 つが失敗するとすぐ拒否するが、ほかの Promise は走り続ける。Promise にキャンセルの仕組みはない。Go の `context.WithCancelCause` のように「最初のエラーで残りを止める」なら、`AbortController` を別に用意し、各処理に `signal` を渡して `abort()` を呼ぶ。`signal` を受け取った関数が自分で `abort` を聞かない限り、何も止まらない。

詳しくは [07 章](07-async.md#キャンセル-abortcontroller-と-contextcontext)、[11 章](11-cli.md#go-の方が書きやすかった)。

### `setTimeout` や `AbortSignal.timeout` に大きすぎる値を渡すと即座に発火する

2147483647 ms（32 ビット符号付き整数の最大）を超える値は 1 ms に置き換えられる。例外にはならず、標準エラーに `TimeoutOverflowWarning` が出るだけなので気づきにくい。11 章の CLI では `--timeout` に大きな値を渡すと即タイムアウトした。Go の `time.Duration` にはこの上限がない。外から受けた時間には上限を検証する。

詳しくは [11 章](11-cli.md#go-の方が書きやすかった)。出会った場所: PR #27 のレビュー第 1 回。

### `AbortSignal.timeout` はフェイクタイマーで進まない

`vi.useFakeTimers()` は `setTimeout` などを差し替えるが、`AbortSignal.timeout` は Node 内部のタイマーを使うので進まない。Go の `testing/synctest` は goroutine ごと時間を進めるので、この区別がない。そのテストだけ実時間で短く動かす。

詳しくは [07 章](07-async.md#キャンセル-abortcontroller-と-contextcontext)。出会った場所: PR #24。

### CPU を使う処理はほかの全部を止める

同期のループで CPU を使っている間、イベントループは次のタスクを取り出せない。サーバーならその間、ほかのリクエストに応答しない。Go のランタイムは goroutine を途中で切り替えるが、JS は切り替えない。重い計算は Worker Threads に逃がす。worker はメモリを共有せず、渡した値はコピーされ、関数やメソッドは届かない。

詳しくは [07 章](07-async.md#cpu-を使う処理はイベントループを止める)、[12 章](12-reading-typescript-go.md#worker_threads-はメモリを共有しない)。

### `process.exit` は出力を捨てることがある

Go の `os.Exit` の感覚で `process.exit(code)` を呼ぶと、まだ書き出していない標準出力が捨てられることがある。`process.exitCode = code` にして、イベントループが空になって自然に終わるのを待つ。

詳しくは [11 章](11-cli.md#ts-ではこう)。

## ランタイムと道具

### Node の権限モデルはネットワークを制限しない（Node 24）

`node --permission` はファイル・子プロセス・ワーカーなどを止めるが、Node 24 ではネットワークは対象外。Deno の `--allow-net` と同じつもりでいると外に出られてしまう。

詳しくは [10 章](10-runtimes.md#パーミッション)。出会った場所: PR #22（テストで確かめた。Node の版で変わりうるので Node 24 のときだけ走らせている）。

### 文字列の位置と長さは UTF-16

Go の文字列はバイト列（UTF-8）で、`len` はバイト数。JS の文字列は UTF-16 のコード単位で、`"あ".length` は 1、`"𠮷".length` は 2。Go と TS で同じ文字列の位置を突き合わせるときは単位をそろえる。

詳しくは [12 章](12-reading-typescript-go.md#違いと理由)。出会った場所: PR #25（12 章。Go 版と TS 版のスキャナーで位置がずれる）。
