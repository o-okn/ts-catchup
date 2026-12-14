# 00. このリポジトリの読み方と、TS が実行されるまで

## このリポジトリの読み方

章ごとに 3 つのファイル（ディレクトリ）がそろっている。

```
src/NN-<topic>/     TS のコードとテスト（Vitest）
go/NN-<topic>/      同じことをする Go のコードとテスト
docs/NN-<topic>.md  見比べノート（このファイルのような文書）
```

docs を読み、気になったところで元のコードとテストを開く、という順で読む。テストは「この言語ではこう動く」を確かめるために書いてあるので、テストの期待値がそのまま説明になっている。

docs の各章は「やりたいこと → Go ではこう → TS ではこう → 違いと理由 → 読むファイル」の順に書く。

### 道具

| 用途 | TS | Go |
| --- | --- | --- |
| パッケージ管理 | pnpm（`package.json` の `packageManager`） | Go modules（`go/go.mod`） |
| 型チェック | `tsc --noEmit`（`pnpm typecheck`） | `go build` / `go vet` に含まれる |
| テスト | Vitest（`pnpm test`） | `go test` |
| lint と format | Biome（`pnpm lint` / `pnpm format`） | `gofmt`、`go vet` |
| 実行 | `node file.ts`（Node 24 の type stripping） | `go run` |

TypeScript は **7.0.2**（Go で書き直されたネイティブ版。2026-07 に安定版として出た）を使う。`npm view typescript dist-tags` で `latest` が `7.0.2` であることを確かめた。かつてのプレビュー版 `@typescript/native-preview` は、7.0 の公開後は使われなくなっており（nightly は `typescript@next` に移った）、比較用に入れる必要もないので入れていない。

### tsconfig で何をしているか

[tsconfig.json](../tsconfig.json) の主な設定と理由。

| 設定 | 理由 |
| --- | --- |
| `strict` | `null` / `undefined` の検査、暗黙の `any` の禁止など。TS 7 では既定で `true` だが、明示しておく |
| `noUncheckedIndexedAccess` | `arr[i]` や `record[key]` の型が `T \| undefined` になる。Go の `v, ok := m[k]` で ok を見るのに近い |
| `exactOptionalPropertyTypes` | `{ x?: number }` に `x: undefined` を入れるのを禁じる。「ない」と「undefined がある」を区別する |
| `verbatimModuleSyntax` | 型だけの import に `type` を書かせる。書いたものだけが消える、という規則にする（後述の type stripping と相性がよい） |
| `erasableSyntaxOnly` | `enum` や `namespace` のような「消すだけでは JS にならない構文」を禁じる。Node がそのまま実行できる TS だけを書く |
| `module: nodenext` | Node の ESM の規則（相対 import に拡張子が要る、など）で型チェックする |
| `allowImportingTsExtensions` + `noEmit` | `import ... from "./user.ts"` と `.ts` で書く。Node が `.ts` を直接読むのでこう書く必要がある |
| `types: ["node"]` | TS 7 では `types` の既定が `[]` になり、`@types/node` が自動では読まれない |

`include` は `src/**/*.ts`。テストファイルも含むので、`pnpm typecheck` がテストの中の型テストも検査する（後述）。

### 型テストをどう確かめるか

Vitest の `expectTypeOf` と `// @ts-expect-error` で「この式はこの型になる」「この呼び出しは型エラーになる」をテストに書く。

これを検査するのは **`pnpm typecheck`（= `tsc --noEmit`）** にした。Vitest の typecheck モードは使っていない。

- `expectTypeOf` は実行時には何もしない関数で、型が合わないと**型エラー**になる。`vitest run` は型を見ずに実行するので、`pnpm test` だけでは型テストの失敗に気づけない
- `tsconfig.json` の `include` にテストファイルが入っているので、`tsc` が `.test.ts` も検査する。`@ts-expect-error` の下にエラーがなければ「Unused '@ts-expect-error' directive」で落ちる
- Vitest の typecheck モードは内部で `tsc` を呼んで結果を読み直すしくみで、`*.test-d.ts` という別のファイル規則も増える。`tsc` を直接呼べば同じことが一段少なくできる

つまり、型テストは `pnpm typecheck`、実行時の振る舞いは `pnpm test` で確かめる。CI は両方を走らせる。

## やりたいこと

「書いたコードが、どういう段階を経て実行されるのか」を知る。TS を改修で書いていると、型エラーが出ないように書けば動く、という感覚になりやすい。しかし TS の型は実行時には存在しない。これを知らないと、外から来たデータを型で守れていると思い込んだり、`instanceof` で型を調べようとして詰まったりする。

## Go ではこう

Go では、型チェックとコンパイルが 1 つの道具（`go build`）の中で一度に行われる。

```
.go ──(go build: 構文解析 → 型チェック → コード生成)──> 実行ファイル
```

- 型エラーがあれば実行ファイルはできない。「型が合わないまま動く」状態は作れない
- 型の情報は実行時にも残る。`reflect.TypeOf(u).Name()` は `"User"` を返し、`v.(User)` の型アサーションや type switch ができる
- 外から来たデータ（JSON）も、`json.Unmarshal` が構造体の型を見て変換する。型が違えばエラー、欠けたフィールドはゼロ値になる

```go
type User struct {
	Name string `json:"name"`
	Age  int    `json:"age"`
}
```

[go/00-overview/user_test.go](../go/00-overview/user_test.go) より:

```go
typ := reflect.TypeOf(User{})
if typ.Name() != "User" { ... }

var u User
json.Unmarshal([]byte(`{"name":"gopher"}`), &u) // u.Age は 0
json.Unmarshal([]byte(`{"name":"gopher","age":"sixteen"}`), &u) // エラー
```

## TS ではこう

TS では、**型チェックと「JS への変換」が別の工程**で、別の道具がやってもよい。

```
          ┌─(tsc --noEmit: 型チェックだけ。何も出力しない)──> OK / 型エラー
.ts ──────┤
          └─(型を消す: Node の type stripping / Vite などのバンドラ / tsc の emit)──> .js ──> 実行
```

この 2 本は独立している。型エラーがあっても、型を消して実行することはできる。

### Node の type stripping

Node 24 は `.ts` ファイルを直接実行できる（v23.6 で既定で有効、v24.12 で stable）。やっていることは**型注釈を同じ長さの空白に置き換えるだけ**で、型チェックはしない。`tsconfig.json` も読まない。

[src/00-overview/user.ts](../src/00-overview/user.ts):

```ts
export type User = {
  name: string;
  age: number;
};

export function greet(user: User): string {
  return `${user.name} (${user.age})`;
}
```

これを `node:module` の `stripTypeScriptTypes` にかけると、こうなる（Node が `.ts` を実行するときと同じ処理）。

```js
（空白 20 文字）
（空白 15 文字）
（空白 14 文字）
（空白 2 文字）

export function greet(user      )         {
  return `${user.name} (${user.age})`;
}
```

`type User = ...` はまるごと空白に、`: User` や `: string` も空白になる。行と列の位置が元と変わらないので、エラーの行番号がずれず、ソースマップもいらない。テストで長さと行数が変わらないことを確かめている。

空白にするだけなので、**消すだけでは JS にならない構文**（`enum`、値を持つ `namespace`、コンストラクタの引数プロパティ `constructor(private x: number)`）は実行できない（`ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`）。`tsconfig.json` の `erasableSyntaxOnly` はこれらを型チェックの段階で禁じる。

もう 1 つ、型だけの import には `type` が必要になる。

```ts
import { greet, type User } from "./user.ts";
```

Node はファイルを 1 つずつ見て型を消すので、`User` が型なのか値なのかを import 先まで見に行かない。`type` と書いてあれば消し、なければ値として残す（そして実行時に「そんな export はない」で落ちる）。`verbatimModuleSyntax` は、この「書いてある通りに消す」規則を `tsc` 側でも強制する。

### 型は実行時に残らない

[src/00-overview/overview.test.ts](../src/00-overview/overview.test.ts) で確かめていること:

```ts
import * as userModule from "./user.ts";

expect(Object.keys(userModule)).toEqual(["greet"]); // User はない
```

`user.ts` は `User` と `greet` を export しているが、実行時のモジュールにあるのは `greet` だけ。Go の `reflect.TypeOf` にあたるものは TS にはなく、型の名前で値を調べることはできない。

その結果、型が合わない値も実行時には素通りする。

```ts
// @ts-expect-error age がないので型エラー。実行はできる
expect(greet({ name: "gopher" })).toBe("gopher (undefined)");

const user: User = JSON.parse('{"name":"gopher"}');
expect(user.age).toBeUndefined();
```

`JSON.parse` の戻り値の型は `any` で、`any` はどの型の変数にも代入できる。`const user: User = ...` は「User であってほしい」という宣言にすぎず、検査は何も起きない。Go の `json.Unmarshal` なら `Age` はゼロ値の `0` になり、型が違えばエラーになるが、TS では `undefined` がそのまま入る。実行時に検査する方法は「外から来るデータの検証」の章（[08-runtime-validation.md](08-runtime-validation.md)）で扱う。

## 違いと理由

| | Go | TS |
| --- | --- | --- |
| 型チェックと変換 | `go build` が一度にやる | 別の工程。`tsc` は検査、変換は Node や Vite なども担う |
| 型エラーがあるとき | 実行ファイルができない | 型を消せば実行できる |
| 実行時の型情報 | 残る（`reflect`、type switch） | 残らない |
| 外から来たデータ | `json.Unmarshal` が型で変換・検査する | `JSON.parse` は `any` を返し、検査しない |

なぜこうなっているか。

- **TS は JS に「型の注釈」を足した言語として作られた。** 実行するのはあくまで JS エンジン（V8 など）で、ブラウザも Node も型を知らない。TS の設計方針は「型を消せば、そのまま正しい JS になる」ことで、実行時の振る舞いを型で変えない。だから型は消せるし、消したら何も残らない
- **既存の JS 資産と混ぜて使うため。** 型が実行時の振る舞いに影響しないので、JS のライブラリをそのまま呼べるし、型のない JS から少しずつ TS に移せる
- **型チェックが別工程なので、道具を分けられる。** 型チェックは遅いがプロジェクト全体を見る必要がある。型を消すのはファイル単位で速くできる。そこで「開発中の実行やテストは型を消すだけ（Node の type stripping や、Vitest が内部で使う Vite の変換）」「型チェックは `tsc` で別に回す」という分担が普通になった。このリポジトリでも `pnpm test` は型を見ず、`pnpm typecheck` が型を見る
- **TS 7 は `tsc` を Go で書き直したもの。** 型チェックが 8〜12 倍ほど速くなった。言語としての TS は 6.0 と同じで、変わったのは主に既定値（`strict` が既定で `true`、`types` の既定が `[]` など）と、古いオプションの廃止。Go で書き直された中身は「TypeScript 7 を読む」の章（[12-reading-typescript-go.md](12-reading-typescript-go.md)）で読む

Go は最初から「コンパイルして機械語にする」言語で、型はコンパイラが使うだけでなく、インターフェースの動的ディスパッチや `reflect` のために実行時にも残す設計になっている。TS は「実行は JS に任せる」ので、型を実行時に残す場所がそもそもない。

## 読むファイル

- [src/00-overview/user.ts](../src/00-overview/user.ts) — 型と関数
- [src/00-overview/hello.ts](../src/00-overview/hello.ts) — `node src/00-overview/hello.ts` でそのまま実行できる
- [src/00-overview/overview.test.ts](../src/00-overview/overview.test.ts) — 型が消えること、type stripping、型テスト
- [go/00-overview/user.go](../go/00-overview/user.go)
- [go/00-overview/user_test.go](../go/00-overview/user_test.go) — `reflect` で型が残ること、`json.Unmarshal` の振る舞い
- [tsconfig.json](../tsconfig.json)、[vitest.config.ts](../vitest.config.ts)、[biome.json](../biome.json)

参考:

- [Node.js: Modules: TypeScript](https://nodejs.org/docs/latest-v24.x/api/typescript.html)
- [Announcing TypeScript 7.0](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/)
- [TSConfig Reference](https://www.typescriptlang.org/tsconfig/)
