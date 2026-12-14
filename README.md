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

雛形ができたら（issue #1）ここに書く。
