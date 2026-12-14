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
```

## 章

| 章 | 主に学ぶこと |
| --- | --- |
| JavaScript の土台 | 値と参照、クロージャ、`this`、プロトタイプ、等価性、イベントループの入口 |
| 型の基本と構造的型付け | 型推論、object 型、interface と type、Go の interface との違い |
| union と絞り込み | リテラル型、判別共用体、網羅性チェック、Go の type switch との比較 |
| ジェネリクス | 型パラメータと制約、Go のジェネリクスとの比較 |
| 型レベルプログラミング | conditional / mapped / template literal 型、`infer`、`satisfies` |
| エラー処理 | 例外、`unknown`、Result 型、Go の `error` との比較 |
| 非同期 | Promise、async/await、イベントループ、AbortController、goroutine・channel・context との比較 |
| 外から来るデータの検証 | 型は実行時に消える。スキーマで検証する |
| モジュールと tsconfig | ESM、パッケージ、Go modules との比較 |
| ランタイム | Node・Deno・Bun の違い |
| 小さな CLI | ここまでの総まとめ。Go 版も作る |
| TypeScript 7 を読む | Go で書き直されたコンパイラのソースを読む |

進め方は GitHub の issue を参照。

## 動かし方

必要なもの: Node 24 以上、pnpm（版は `package.json` の `packageManager`）、Go（版は `go/go.mod`）。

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

CI（`.github/workflows/ci.yml`）は、すべてのブランチへの push と pull request で上の検査を走らせる。

TS 側の道具と設定の理由は [docs/00-overview.md](docs/00-overview.md) に書いた。
