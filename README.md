# ts-catchup

TypeScript（と、その土台の JavaScript）を Go と見比べながらキャッチアップするためのリポジトリ。フレームワークは使わない。

- 読む人は Go でバックエンドを書いてきたエンジニア。TS はフロントの改修で書いてきたが、言語の仕組みを本質から理解している実感はない
- 章ごとに、同じことをする TS のコードと Go のコードを並べ、違いとその理由を `docs/` に書く
- どちらもそれぞれの標準の書き方に従う。TS を Go っぽく、Go を TS っぽく書かない
- 「どう書くか」より「なぜそうなっているか」を重視する

## 構成

```
src/NN-<topic>/     TS のコードとテスト（Vitest）
go/NN-<topic>/      同じことをする Go のコードとテスト
docs/NN-<topic>.md  見比べノート
docs/README.md      目次と読む順番
docs/cheatsheet.md  Go ↔ TS の早見表
docs/pitfalls.md    Go を書く人が TS でつまずくところ
```

## 章

読む順番は [docs/README.md](docs/README.md) に書いた。「Go のあれは TS では何か」を引くときは [docs/cheatsheet.md](docs/cheatsheet.md)、つまずいたときは [docs/pitfalls.md](docs/pitfalls.md)。

| 章 | 主に学ぶこと |
| --- | --- |
| [00. 読み方と、TS が実行されるまで](docs/00-overview.md) | 道具と tsconfig、型テストの確かめ方、type stripping、型は実行時に残らない |
| [01. JavaScript の土台](docs/01-javascript-basics.md) | 値と参照、クロージャ、`this`、プロトタイプ、等価性、コピー（イベントループは 07 で扱う） |
| [02. 型の基本と構造的型付け](docs/02-structural-typing.md) | 型推論、object 型、interface と type、Go の interface との違い、ブランド型 |
| [03. union と絞り込み](docs/03-unions-and-narrowing.md) | リテラル型、判別共用体、網羅性チェック、Go の type switch との比較 |
| [04. ジェネリクス](docs/04-generics.md) | 型パラメータと制約、Go のジェネリクスとの比較、変性 |
| [05. 型レベルプログラミング](docs/05-type-level.md) | conditional / mapped / template literal 型、`infer`、`satisfies` |
| [06. エラー処理](docs/06-errors.md) | 例外、`unknown`、Result 型、Go の `error` との比較 |
| [07. 非同期](docs/07-async.md) | Promise、async/await、イベントループ、AbortController、goroutine・channel・context との比較 |
| [08. 外から来るデータの検証](docs/08-runtime-validation.md) | 型は実行時に消える。スキーマ（Zod）で検証する |
| [09. モジュールと tsconfig](docs/09-modules-and-tsconfig.md) | ESM、パッケージ、Go modules との比較 |
| [10. ランタイム](docs/10-runtimes.md) | Node・Deno・Bun の違い（Deno と Bun は docs のみで、実行は Node） |
| [11. 小さな CLI](docs/11-cli.md) | ここまでの総まとめ。同じ CLI を Go でも作る |
| [12. TypeScript 7 を読む](docs/12-reading-typescript-go.md) | Go で書き直されたコンパイラのソースを読む |

進め方は GitHub の issue を参照。

## 動かし方

必要なもの: Node 24 以上（09 章の `import.meta.main` は 24.2 から）、pnpm（版は `package.json` の `packageManager`）、Go（版は `go/go.mod`）。TypeScript は 7.0.2（Go で書き直されたネイティブ版）を devDependencies で入れる。

```sh
pnpm install

pnpm typecheck   # tsc --noEmit。テストの中の型テスト（expectTypeOf、@ts-expect-error）もここで検査する
pnpm lint        # Biome の lint と format の検査
pnpm format      # Biome で整形して書き込む
pnpm test        # Vitest（実行時の振る舞い。型は見ない）

node src/00-overview/hello.ts   # Node は .ts をそのまま実行できる（型は消すだけで検査しない）

cd go
gofmt -l .       # 出力が空なら整形済み
go vet ./...
go test ./...
```

CI（[.github/workflows/ci.yml](.github/workflows/ci.yml)）は、すべてのブランチへの push と pull request で上の検査を走らせる。

1 章だけ動かすときは `pnpm test src/07-async`、`cd go && go test ./07-async/...` のようにディレクトリで絞る。TS 側の道具と設定の理由は [docs/00-overview.md](docs/00-overview.md) に書いた。
