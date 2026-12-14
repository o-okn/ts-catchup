# 09. モジュールと tsconfig: ESM・パッケージの仕組みを Go modules と比べる

## やりたいこと

- コードをファイルとパッケージに分け、別の場所から使う。公開する入口を決め、中身は隠す
- 依存のバージョンを決め、誰がいつ入れても同じものが入るようにする
- TS がそのとき「どの規則で import を解決し、どの JS を前提にするか」を tsconfig で決める

Go では `go.mod` と import パスと `internal/` でほぼ全部が決まる。TS（JS）では同じことに `package.json` の `type` / `exports` / `imports`、tsconfig の `module` / `moduleResolution` / `target` / `lib`、そしてロックファイルが関わる。なぜこんなに多いのかを、JS のモジュールの歴史から追う。

## Go ではこう

### モジュールパスと import

[go/go.mod](../go/go.mod) の 1 行目がモジュールパスで、import パスは「モジュールパス + ディレクトリ」になる。

```go
// go/09-modules-and-tsconfig/app/main.go
import textkit "github.com/o-okn/ts-catchup/go/09-modules-and-tsconfig"
```

ファイル単位の import はなく、ディレクトリ（パッケージ）単位。公開するかどうかは名前の大文字・小文字で決まる。

### internal/

`internal/` の下のパッケージは、`internal` の親ディレクトリ以下からしか import できない。[go/09-modules-and-tsconfig/internal/normalize](../go/09-modules-and-tsconfig/internal/normalize/normalize.go) は `go/09-modules-and-tsconfig/` の中（`textkit.go` や `app/`）からは使えるが、隣の `go/08-runtime-validation/` からは使えない。

[textkit_test.go](../go/09-modules-and-tsconfig/textkit_test.go) では、`go build -overlay` で「ディスクには書かずに、そこに main.go があることにして」ビルドし、外からの import が `use of internal package ... not allowed` で落ちることを確かめている。この規則はコンパイラ（`go` コマンド）が強制する。

### バージョンの決まり方

- `go.mod` の `require` は「このバージョン**以上**が要る」という最小バージョン
- 依存グラフ全体で、各モジュールについて要求された最小バージョンのうち**最大のもの**を選ぶ（Minimal Version Selection, MVS）。新しいバージョンが公開されても、誰かが `go.mod` を書き換えない限り選ばれるバージョンは変わらない
- だから `go.mod` だけで再現できる。`go.sum` はロックファイルではなく、ダウンロードした中身のハッシュ（改ざんの検出用）
- メジャーバージョンが変わるとモジュールパスが変わる（`/v2`）。互換のない版は別のモジュールとして並べられる

## TS ではこう

### ESM と CommonJS

JS には言語としてのモジュールがなかった時代が長く、Node は 2009 年に独自の仕組み **CommonJS**（`require` / `module.exports`）を作った。言語標準の **ES Modules**（`import` / `export`）が決まったのは 2015 年（ES2015）で、Node が正式に対応したのは 2020 年前後。npm には CommonJS のパッケージが大量にあるので、今も両方が動く。

| | CommonJS | ESM |
| --- | --- | --- |
| 書き方 | `const x = require("./x")` / `module.exports = ...` | `import x from "./x.js"` / `export ...` |
| 読み込み | 同期。実行してみるまで何が export されるか分からない | 静的。実行前に import / export の関係が決まる。トップレベル await が使える |
| どちらになるか | `.cjs`、または `type` がない / `"commonjs"` の package.json の下の `.js` | `.mjs`、または `"type": "module"` の package.json の下の `.js` |

TS のファイルも同じ規則に従う（`.ts` は `.js`、`.mts` は `.mjs`、`.cts` は `.cjs` と同じ扱い）。テストでは、同じ `export const x = 1;` が package.json の `type` だけで違う JS に変換されることを確かめている。

```ts
// type: module   → export const x = 1;
// type: commonjs → exports.x = 1;（と、__esModule の印など）
```

ESM から CommonJS を import すると、`module.exports` が default export になる。Node は CommonJS のソースを静的に読んで（cjs-module-lexer）、named import もできるようにしている。

[src/09-modules-and-tsconfig/interop.ts](../src/09-modules-and-tsconfig/interop.ts):

```ts
import legacy, { add } from "./legacy.cjs";
```

逆向き（CommonJS から `require` で ESM を読む）は、長いあいだできなかった。ESM はトップレベル await を持てるので、同期の `require` では待てないからだ。Node 22.12 から、トップレベル await を使っていない ESM なら `require` できるようになった（require(esm)）。テストでは `createRequire` で `.ts` の ESM を `require` している。

### 型定義（.d.ts）と @types

[src/09-modules-and-tsconfig/legacy.cjs](../src/09-modules-and-tsconfig/legacy.cjs) は型のない JS なので、型は別のファイル [legacy.d.cts](../src/09-modules-and-tsconfig/legacy.d.cts) に書いた。

```ts
declare const legacy: {
  add(a: number, b: number): number;
  kind: "commonjs";
};

export = legacy;
```

- `.d.ts`（ここでは CommonJS 用の `.d.cts`）は**型だけ**のファイル。`declare` は「実装は別のところにある」という意味で、JS には何も出力されない
- `export =` は「`module.exports` そのものがこの型」という、CommonJS のための書き方。`erasableSyntaxOnly` は `.ts` の中の `export =` を禁じるが、`.d.ts` は型だけなので書ける
- TS は `./legacy.cjs` を import するとき、隣の `legacy.d.cts` を探して型を読む

npm のパッケージも同じで、自分で `.d.ts` を同梱しているもの（zod など）と、同梱していないものがある。同梱していないものの型は、有志が [DefinitelyTyped](https://github.com/DefinitelyTyped/DefinitelyTyped) というリポジトリで書き、`@types/<名前>` として npm に出している。このリポジトリの `@types/node` もその 1 つ。TS 7 では tsconfig の `types` の既定が `[]` になり、`@types/*` は書いたものしか読まれない。

`tsc --declaration` で `.d.ts` を作ると、型だけが残り実装が消えることもテストで確かめている。npm に出すパッケージは、普通 `.js` と `.d.ts` を並べて出す。

### package.json の exports と imports

pnpm workspace で 2 つの社内パッケージを作った。

```
src/09-modules-and-tsconfig/packages/
  textkit/  @ts-catchup/textkit  使われる側
  app/      @ts-catchup/app      使う側（"@ts-catchup/textkit": "workspace:*"）
```

[packages/textkit/package.json](../src/09-modules-and-tsconfig/packages/textkit/package.json):

```json
{
  "name": "@ts-catchup/textkit",
  "type": "module",
  "exports": {
    ".": "./src/index.ts",
    "./slug": "./src/slug.ts",
    "./package.json": "./package.json"
  },
  "imports": {
    "#internal/*": "./src/internal/*"
  }
}
```

- **`exports`** はパッケージの外に見せる入口の一覧。`import "@ts-catchup/textkit/slug"` は `./src/slug.ts` に対応する。書いていないパス（`@ts-catchup/textkit/src/internal/normalize.ts`）は、ファイルが存在しても `ERR_PACKAGE_PATH_NOT_EXPORTED` で拒否される。Go の `internal/` に近い役割を、ディレクトリ名ではなく package.json の一覧で果たす
- **`imports`** は `#` で始まる、パッケージの中だけで使える別名（サブパスインポート）。`import { normalize } from "#internal/normalize.ts"` は textkit の中ならどこからでも書ける。外のパッケージから `#internal/...` を書くと、そのパッケージ自身の `imports` を探しに行くので `ERR_PACKAGE_IMPORT_NOT_DEFINED` になる
- `exports` ができる前（`main` だけの時代）は、パッケージの中のファイルはどれでもパスを書けば読めた。利用者が内部のファイルに依存するので、作者は中身を動かせなかった。`exports` はそれを止めるために入った

使う側は [packages/app/src/main.ts](../src/09-modules-and-tsconfig/packages/app/src/main.ts):

```ts
import { wordCount } from "@ts-catchup/textkit";
import { slugify } from "@ts-catchup/textkit/slug";
```

`main.ts` の `if (import.meta.main)` は「このファイルが `node` に直接渡されたときだけ」を表す。Go の `package main` の `main()` にあたるものが JS にはないので、Python の `if __name__ == "__main__"` と同じ発想で判定する。`import.meta.main` は Node 24.2 で入ったので、それより前の 24 系では `undefined` になり何も出力しない。

`workspace:*` は「npm から取らず、ワークスペースの中のこのパッケージを使う」という意味で、pnpm は `packages/app/node_modules/@ts-catchup/textkit` に textkit へのシンボリックリンクを張る。Go で言えば、同じリポジトリの中の別モジュールを `replace` でローカルのディレクトリに向けるのに近い（`go.work` がこれにあたる）。

この章では textkit の `exports` が `.ts` を直接指している。ビルドせずに Node でそのまま動かせるのは、Node がシンボリックリンクをたどって実体のパス（`node_modules` の外）でファイルを扱うからだ。Node は **`node_modules` の中の `.ts` の型は消さない**（`ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING`）。npm に出すパッケージが TS のまま配られると、利用者の Node や TS のバージョン次第で動かなくなるので、ビルドした JS を配らせるための制限だ。テストでは `--preserve-symlinks`（リンクのパスのまま扱う）で実行すると、この理由で落ちることを確かめている。

### moduleResolution: 拡張子を書くか書かないか

`moduleResolution` は「`import "./x"` をどのファイルに解決するか」を TS がどの規則で真似るか、を決める。

| | `nodenext` | `bundler` |
| --- | --- | --- |
| 真似る相手 | Node の ESM の規則 | Vite や esbuild などのバンドラ |
| 相対 import の拡張子 | 必須 | なくてよい |
| `exports` / `imports` | 見る | 見る |
| 使う場面 | Node で動かすもの | バンドラを通してから動かすもの（フロントエンド） |

テストで確かめていること:

```ts
import { x } from "./x";
// nodenext: TS2835 Relative import paths need explicit file extensions ... Did you mean './x.js'?
// bundler:  エラーなし
```

Node の ESM は、ブラウザと同じく **import の文字列を URL として扱う**ので、拡張子を補ったり `index.js` を探したりしない（CommonJS の `require` は補っていた）。`nodenext` はそれに合わせて拡張子を要求する。

エラーメッセージが `./x.ts` ではなく `./x.js` を提案しているのに注意。TS は「`.ts` を `.js` に変換して出力するが、import の文字列は書き換えない」のが原則なので、**出力後に存在する `.js` のパス**を書かせてきた。このリポジトリは出力せず Node に `.ts` を直接実行させるので、`allowImportingTsExtensions` を有効にして `./x.ts` と書いている。

`bundler` はバンドラが拡張子を補う前提なので、書かなくてよい。フロントエンドのコードで拡張子を書かないのはこのため。同じ TS でも、どこで動くかで正しい import の書き方が変わる。

TS 7 では古い `moduleResolution: node10`（旧 `node`）は削除された（`TS5108 ... has been removed`）。

### tsconfig の主要な設定

テストは、一時ディレクトリに tsconfig と小さな `.ts` を書いて `tsc` を実行し、設定ごとの違いを確かめている（[modules.test.ts](../src/09-modules-and-tsconfig/modules.test.ts) の `tsc` 関数）。

| 設定 | 何を決めるか | テストで確かめたこと |
| --- | --- | --- |
| `module` | 出力するモジュールの形式と、その前提での検査。`nodenext` は package.json の `type` を見てファイルごとに ESM / CommonJS を決める | `type` だけで出力が `export` と `exports.x =` に分かれる |
| `moduleResolution` | import の解決の規則 | 上のとおり |
| `target` | **出力する JS の構文**。新しい構文を古い構文に書き換える | `es2019` だと `a ?? b` が `a !== null && a !== void 0 ? a : b` になる。`es2020` ならそのまま |
| `lib` | **使ってよい組み込み API の型**。実行時に何かを足すわけではない | `lib: ["es2022"]` だと `[].toSorted()` が `TS2550`（es2023 から） |
| `strict` | 検査の厳しさ。中身は `noImplicitAny`、`strictNullChecks`、`strictFunctionTypes` など 10 個ほどの束 | 既定（TS 7 では `true`）で暗黙の any（`TS7006`）と `null` の代入（`TS2322`）がエラー。`false` にすると両方通る |
| `declaration` | `.d.ts` を出すか | 型だけが残り、実装は消える |

`target` と `lib` は混同しやすい。`target` は**構文**（`??`、`class` のフィールドなど、書き換えられるもの）、`lib` は**API**（`Array.prototype.toSorted` など、書き換えられないもの）。TS は API のポリフィルを入れないので、`lib` を広げても古い実行環境で `toSorted` が生えるわけではない。実行環境に合わせて両方を選ぶ。

このリポジトリの [tsconfig.json](../tsconfig.json) は Node 24 で直接動かす前提なので、`target` / `lib` は `esnext`、`module` は `nodenext`。

### バージョンとロックファイル

npm の依存は `"^4.6.0"` のように**範囲**で書くのが普通で、範囲だけでは「どれを入れるか」が決まらない（ロックファイルなしで入れれば、その時点の範囲内の最新が選ばれる）。だから実際に選んだバージョンを `pnpm-lock.yaml` に記録し、以後の `pnpm install` はロックファイルどおりに入れる。CI の `pnpm install --frozen-lockfile` は、package.json とロックファイルが食い違っていたら黙って更新せずにエラーにする。また npm は同じパッケージの複数バージョンを同時に入れられる（依存ごとに別の `node_modules`）ので、Go のように「1 モジュール 1 バージョン」に絞らなくてもよい。

このリポジトリの package.json は範囲ではなく固定バージョンで書いているが、依存の依存は範囲で書かれているので、ロックファイルは要る。

## 違いと理由

| | Go | TS / Node |
| --- | --- | --- |
| import の単位 | パッケージ（ディレクトリ） | ファイル（パッケージ名 + `exports` のサブパス） |
| import の書き方 | モジュールパス + ディレクトリ | 相対パス（拡張子あり）か、パッケージ名 |
| 公開・非公開 | 大文字・小文字、`internal/` | `export` の有無、package.json の `exports` / `imports` |
| モジュール方式 | 1 つ | ESM と CommonJS が共存 |
| 型の情報 | ソースそのもの | JS と別に `.d.ts`。ない場合は `@types/*` |
| バージョン | 最小バージョン + MVS。`go.mod` だけで決まる | 範囲指定 + ロックファイル |
| 同じ依存の複数バージョン | メジャーが違えば別モジュールとして並ぶ | どのバージョンでも並べられる |
| 「どう解決するか」の設定 | ない（規則は 1 つ） | tsconfig の `module` / `moduleResolution`、バンドラの設定 |

なぜこうなっているか。

- **JS は言語にモジュールがない時代に広まった。** ブラウザでは `<script>` を並べ、Node は CommonJS を発明し、バンドラは両方を読んだ。そのあとで ESM が標準になったので、古い方式を捨てられない。tsconfig の設定が多いのは、TS が「どの実行環境・どの方式で動くコードか」を知らないと、import が正しいか判断できないから
- **TS は型を付けるだけで、実行もモジュール解決も他人がやる。** Go は `go` コマンドがビルドも解決も一手に握っているので、規則を 1 つに決められる。TS は Node・ブラウザ・各種バンドラの解決規則を「真似る」立場なので、どれを真似るかを設定で選ぶ
- **型を JS と別のファイルに分けたのも同じ理由。** 実行されるのは JS なので、TS で書かれていないライブラリにも後から型を付けられるよう、型だけのファイル（`.d.ts`）という仕組みがある
- **バージョンの決め方の違いは、エコシステムの文化の違い。** npm は「範囲で書いて新しいものを取り込む」文化で、互換性のない更新が混じる危険をロックファイルで抑える。Go は「明示的に上げるまで変えない」MVS を選び、ロックファイルを不要にした

## 読むファイル

- [src/09-modules-and-tsconfig/packages/textkit/package.json](../src/09-modules-and-tsconfig/packages/textkit/package.json) — `exports` と `imports`
- [src/09-modules-and-tsconfig/packages/textkit/src/](../src/09-modules-and-tsconfig/packages/textkit/src/index.ts) — 社内パッケージ
- [src/09-modules-and-tsconfig/packages/app/](../src/09-modules-and-tsconfig/packages/app/src/main.ts) — `workspace:*` で依存して使う側
- [pnpm-workspace.yaml](../pnpm-workspace.yaml)
- [src/09-modules-and-tsconfig/legacy.cjs](../src/09-modules-and-tsconfig/legacy.cjs)、[legacy.d.cts](../src/09-modules-and-tsconfig/legacy.d.cts)、[interop.ts](../src/09-modules-and-tsconfig/interop.ts) — CommonJS と型定義
- [src/09-modules-and-tsconfig/modules.test.ts](../src/09-modules-and-tsconfig/modules.test.ts) — Node の解決規則と tsconfig の設定
- [go/09-modules-and-tsconfig/textkit.go](../go/09-modules-and-tsconfig/textkit.go)、[internal/normalize](../go/09-modules-and-tsconfig/internal/normalize/normalize.go)、[app/main.go](../go/09-modules-and-tsconfig/app/main.go)
- [go/09-modules-and-tsconfig/textkit_test.go](../go/09-modules-and-tsconfig/textkit_test.go) — `internal/` の規則

参考:

- [Node.js: Modules: Packages](https://nodejs.org/docs/latest-v24.x/api/packages.html)（`type`、`exports`、`imports`）
- [Node.js: Modules: CommonJS — Loading ECMAScript modules using require()](https://nodejs.org/docs/latest-v24.x/api/modules.html#loading-ecmascript-modules-using-require)
- [Node.js: Modules: TypeScript — Type stripping in dependencies](https://nodejs.org/docs/latest-v24.x/api/typescript.html#type-stripping-in-dependencies)
- [TypeScript: Modules — Theory](https://www.typescriptlang.org/docs/handbook/modules/theory.html)、[Choosing compiler options](https://www.typescriptlang.org/docs/handbook/modules/guides/choosing-compiler-options.html)
- [TSConfig Reference](https://www.typescriptlang.org/tsconfig/)
- [pnpm: Workspace](https://pnpm.io/workspaces)
- [Go Modules Reference](https://go.dev/ref/mod)（MVS、`internal`、`go.sum`）
