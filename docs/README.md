# docs の目次

TypeScript を Go と見比べるノート。章ごとに `docs/NN-<topic>.md`（この目次の隣）、TS のコード `src/NN-<topic>/`、Go のコード `go/NN-<topic>/` が対になっている。

章をまたいで引くための 2 つのページもある。

- [cheatsheet.md](cheatsheet.md) — Go ↔ TS の早見表。「Go のあれは TS では何か」を引き、該当する章へ飛ぶ
- [pitfalls.md](pitfalls.md) — Go を書く人が TS でつまずくところ。このリポジトリを書いていて実際に出会った例だけを集めた

## 章の一覧

| 章 | 主に学ぶこと | TS | Go |
| --- | --- | --- | --- |
| [00. このリポジトリの読み方と、TS が実行されるまで](00-overview.md) | 道具と tsconfig、型テストの確かめ方、type stripping、型は実行時に残らない | [src/00-overview](../src/00-overview/) | [go/00-overview](../go/00-overview/) |
| [01. JavaScript の土台](01-javascript-basics.md) | 値と参照、クロージャ、`this`、プロトタイプ、等価性、`null` / `undefined`、コピー | [src/01-javascript-basics](../src/01-javascript-basics/) | [go/01-javascript-basics](../go/01-javascript-basics/) |
| [02. 型の基本と構造的型付け](02-structural-typing.md) | 型推論、object 型、interface と type、構造的型付け、ブランド型、`readonly` と `as const` | [src/02-structural-typing](../src/02-structural-typing/) | [go/02-structural-typing](../go/02-structural-typing/) |
| [03. union と絞り込み](03-unions-and-narrowing.md) | リテラル型、絞り込み、型ガード、判別共用体、`never` による網羅性チェック | [src/03-unions-and-narrowing](../src/03-unions-and-narrowing/) | [go/03-unions-and-narrowing](../go/03-unions-and-narrowing/) |
| [04. ジェネリクス](04-generics.md) | 型パラメータと制約、推論、`const` 型パラメータ、実行時の型情報がないこと、変性 | [src/04-generics](../src/04-generics/) | [go/04-generics](../go/04-generics/) |
| [05. 型レベルプログラミング](05-type-level.md) | `keyof`、mapped 型、conditional 型と `infer`、template literal 型、`satisfies`、やりすぎの線引き | [src/05-type-level](../src/05-type-level/) | [go/05-type-level](../go/05-type-level/) |
| [06. エラー処理](06-errors.md) | `throw` と `unknown`、`cause`、`AggregateError`、Result 型、非同期のエラー | [src/06-errors](../src/06-errors/) | [go/06-errors](../go/06-errors/) |
| [07. 非同期](07-async.md) | イベントループ、Promise と async / await、`AbortSignal`、並行数の制限、Worker Threads | [src/07-async](../src/07-async/) | [go/07-async](../go/07-async/) |
| [08. 外から来るデータの検証](08-runtime-validation.md) | 型注釈は検証しない、`unknown` と型ガード、Zod、環境変数、Standard Schema | [src/08-runtime-validation](../src/08-runtime-validation/) | [go/08-runtime-validation](../go/08-runtime-validation/) |
| [09. モジュールと tsconfig](09-modules-and-tsconfig.md) | ESM と CommonJS、`.d.ts`、`exports` / `imports`、`moduleResolution`、tsconfig、ロックファイル | [src/09-modules-and-tsconfig](../src/09-modules-and-tsconfig/) | [go/09-modules-and-tsconfig](../go/09-modules-and-tsconfig/) |
| [10. ランタイム](10-runtimes.md) | Web 標準の `Request` / `Response`、TS をそのまま実行する仕組み、権限、Node・Deno・Bun | [src/10-runtimes](../src/10-runtimes/) | [go/10-runtimes](../go/10-runtimes/) |
| [11. 総まとめ: 小さな CLI](11-cli.md) | `parseArgs`・Zod・`AbortSignal` で作る CLI と、`flag`・`context` の Go 版。実行ファイルの作り方 | [src/11-cli](../src/11-cli/) | [go/11-cli](../go/11-cli/) |
| [12. TypeScript 7 を読む](12-reading-typescript-go.md) | Go で書かれたコンパイラ（typescript-go）の流れ、並列化、JS 版との時間比較 | [src/12-reading-typescript-go](../src/12-reading-typescript-go/) | [go/12-reading-typescript-go](../go/12-reading-typescript-go/) |

各章は「やりたいこと → Go ではこう → TS ではこう → 違いと理由 → 読むファイル」の順に書いてある。話題が多い章（01〜04）は、話題ごとにこの順を繰り返す。

## 読む順番

基本は番号順。後ろの章の話が先に出てくるところ（「詳しくは 08 章」など）は、その場では読み飛ばしてよい。最初に [00](00-overview.md) を読む。ここで「TS の型は実行時に消える」ことを押さえておくと、以降の章の「なぜ」のほとんどがそこから説明できる。

そのあとは、大きく 4 つの流れに分かれている。流れの中は前から順に読む。流れどうしはおおむね独立しているが、流れをまたぐ前提が 3 つある。05 は 02〜04 を、11 は 07（並行数の制限とキャンセル）を、12 は 02・03（構造的型付け、判別共用体）を読んでいると楽。

```
00 ─┬─ 01 → 02 → 03 → 04       言語の土台と型（値と参照 → 構造的型付け → union → ジェネリクス）
    ├─ 05 → 06 → 07            型の計算、エラー、非同期
    ├─ 08 → 09 → 10 → 11       実務の境界（検証 → モジュール → ランタイム → 総まとめの CLI）
    └─ 12                      TypeScript 7 のコンパイラを読む
```

- **言語の土台と型（01〜04）**: TS を書く前提になる JS の規則（01）から、TS の型の考え方（02・03）、ジェネリクス（04）へ進む。Go を書く人が最初につまずくのは 01 の「オブジェクトは常に参照」と「`this`」なので、TS を改修で書いてきた人でも 01 から読むのがよい
- **型の計算、エラー、非同期（05〜07）**: 05 は型の章（02〜04）の続き。06 の最後の「非同期のエラー」が 07 への入口になっている
- **実務の境界（08〜11）**: 外から来るデータ、モジュール、ランタイムと、プログラムの「外」とつながる部分。11 はここまでの全部（とくに 07 の並行数の制限とキャンセル、08 の検証）を 1 つの CLI にまとめた章なので、最後に読む
- **12**: Go で書かれたコンパイラのソースを読む章。00 と、02・03（構造的型付け、判別共用体）を読んでいればついていける。Go を書く人にとっては一番読みやすい章かもしれない

急いで要点だけ知りたいときは、00 → 01 → 08 → 07 → 06 の順で読み、残りは [cheatsheet.md](cheatsheet.md) から引く。

## 動かし方

コマンドはリポジトリの [README](../README.md#動かし方) にまとめてある。1 章だけ動かすときは、次のようにディレクトリで絞る。

```sh
pnpm test src/07-async          # その章の TS のテストだけ
pnpm typecheck                  # 型テストはプロジェクト全体でしか検査できない
cd go && go test ./07-async/... # その章の Go のテストだけ
```
