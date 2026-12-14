# 12. TypeScript 7 を読む: Go で書かれたコンパイラのソース

TypeScript 7 のコンパイラ（`tsc`）は Go で書かれている。この章では、Go を書く人の目でその中を読む。

## 読む対象

- **版**: このリポジトリに入っている `typescript@7.0.2`。npm パッケージの `package.json` の `gitHead` は `2bd066d87f5bafd315be9f40889d0a60b9e58e0b` で、これは [microsoft/typescript-go](https://github.com/microsoft/typescript-go) のコミット（2026-07-08、`ts7-release` ブランチ）
- **リンク**: この章の GitHub へのリンクは、すべてこのコミットに固定したパーマリンク。行番号がずれない
- **リポジトリの今**: typescript-go は移植のための仮のリポジトリで、7.0 を出したあと 2026-08 にアーカイブされた。開発は [microsoft/TypeScript](https://github.com/microsoft/TypeScript) に戻り、Go のコードは `tsc/` 以下（`tsc/internal/checker/` など）にある。7.0.2 より後の変更を見たいときはそちらを読む
- ソースはこのリポジトリにコピーしていない。手元では、リポジトリの外に `git clone --depth 1 https://github.com/microsoft/typescript-go.git` してから、`git fetch --depth 1 origin 2bd066d87f5bafd315be9f40889d0a60b9e58e0b` で上のコミットを取り出して読んだ

## やりたいこと

1. リポジトリの構成と、**スキャナー → パーサー → バインダー → チェッカー → エミッター**の流れを知る
2. 小さな TS のコード（[sample.ts](../src/12-reading-typescript-go/sample.ts)）を入れたとき、型チェックがどの関数を通るかを追う
3. 並列化の工夫を知る（Go に移した理由の 1 つ）
4. このリポジトリの型チェックを JS 版の tsc とネイティブ版で走らせ、時間を比べる

```ts
// src/12-reading-typescript-go/sample.ts
export function add(a: number, b: number): number {
  return a + b;
}

export const total: number = add(1, 2);
```

## Go ではこう（typescript-go の中身）

### リポジトリの構成

Go のモジュールは `github.com/microsoft/typescript-go`。外から import されない前提なので、ほぼすべてが `internal/` の下にある。

| ディレクトリ | 役割 |
| --- | --- |
| [`cmd/tsgo/`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/cmd/tsgo/main.go#L17) | `main`。`--lsp`（エディタ用の言語サーバー）、`--api`（JS から呼ぶための API サーバー）、それ以外は `tsc` |
| `internal/execute/` | コマンドラインの `tsc` の本体。tsconfig を読み、Program を作り、診断を出す |
| `internal/tsoptions/` | tsconfig とコマンドライン引数の解釈 |
| `internal/compiler/` | Program（入力ファイルの集合）。ファイルの読み込み、モジュール解決、checker の割り当て、emit の指揮 |
| `internal/scanner/` | スキャナー（字句解析） |
| `internal/parser/` | パーサー（構文解析）。AST を作る |
| `internal/ast/` | AST のノード、Symbol、診断の型 |
| `internal/binder/` | バインダー。宣言から Symbol（名前の表）を作る |
| `internal/checker/` | チェッカー（型検査）。`checker.go` だけで 3 万行を超える |
| `internal/transformers/`・`internal/printer/` | エミッター。TS を JS に変換して文字列にする |
| `internal/ls/`・`internal/lsp/` | 言語サービス（補完、定義へ移動など）と LSP サーバー |
| `internal/core/` | 共通の部品。後で読む `WorkGroup` もここ |
| `_packages/native-preview/` | npm パッケージの JS 側（`bin/tsc`、unstable API、JS のスキャナーなど） |

### 入口から出口まで

`tsc --noEmit` と打ったときの呼び出しの流れ。

1. [`runMain`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/cmd/tsgo/main.go#L17) が `execute.CommandLine` を呼ぶ
2. [`performCompilation`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/execute/tsc.go#L333) が [`compiler.NewProgram`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/compiler/program.go#L274) で Program を作る。この中の [`processAllProgramFiles`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/compiler/fileloader.go#L122) が、ルートのファイルから import をたどってファイルを読み、**パースまで**済ませる
3. [`EmitFilesAndReportErrors`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/execute/tsc/emit.go#L73) が、構文エラー → バインドの診断 → 型の診断（[`GetSemanticDiagnostics`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/compiler/program.go#L659)）の順に集め、最後に [`Program.Emit`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/compiler/program.go#L1633) を呼ぶ
4. 終了コードは [`ExitStatus`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/execute/tsc/compile.go#L33)。エラーがあって出力しなかったら 1、エラーがあっても出力したら 2

`--generateTrace <dir>` を付けると、どのファイルがどの段階をいつ通ったかが Chrome の Trace Event Format の JSON に書き出される。この章のテストはそれを読んで流れを確かめている（後述）。

### スキャナー

[`internal/scanner/scanner.go`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/scanner/scanner.go#L469) の `Scan()` は、今の 1 文字を `switch` で振り分けて 1 トークン読む、素直な手書きの字句解析器。

```go
// internal/scanner/scanner.go（抜粋）
type ScannerState struct {
	pos                       int            // Current position in text (and ending position of current token)
	fullStartPos              int            // Starting position of current token including preceding whitespace
	tokenStart                int            // Starting position of non-whitespace part of current token
	token                     ast.Kind       // Kind of current token
	tokenValue                string         // Parsed value of current token
	tokenFlags                ast.TokenFlags // Flags for current token
	commentDirectives         []ast.CommentDirective
	skipJSDocLeadingAsterisks int
}

type Scanner struct {
	text            string
	end             int
	// ...
	ScannerState
	// ...
}

func (s *Scanner) Mark() ScannerState {
	return s.ScannerState
}

func (s *Scanner) Rewind(state ScannerState) {
	s.ScannerState = state
}
```

読みどころは 3 つ。

- **状態を埋め込みの構造体にまとめている**（[ScannerState](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/scanner/scanner.go#L192)）。パーサーは「先を読んでみて、違ったら戻る」をよくやる（`(a) => a` がアロー関数か括弧式か、など）。Go では構造体の代入がコピーなので、[`Mark`/`Rewind`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/scanner/scanner.go#L284) は代入 1 回で済む。パーサー側の [`mark`/`rewind`/`lookAhead`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/parser/parser.go#L351) もこれを使う
- **位置は UTF-8 のバイト単位**。Go の文字列はバイト列なので、[`charAndSize`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/scanner/scanner.go#L441) は ASCII なら 1 バイト進め、そうでなければ `utf8.DecodeRuneInString` で 1 文字分進む。JS の文字列は UTF-16 なので、JS 版の tsc の位置は UTF-16 のコード単位だった。外に出すときは変換する（API は [`UTF16ToUTF8`/`UTF8ToUTF16`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/ast/positionmap.go#L68)、LSP はクライアントが対応していれば [UTF-8 のまま](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/lsp/server.go#L1051)）
- **トークンの種類は `type Kind int16` と `iota`**（[kind_generated.go](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/ast/kind_generated.go#L5)）。`String()` は `stringer` で生成する。さらに npm パッケージの JS 側の `SyntaxKind` enum も、この Go のファイルから生成されている（`dist/enums/syntaxKind.js` の先頭に `Code generated by Herebyfile.mjs generate:enums from internal/ast/kind_generated.go` とある）。Go が正で、JS はその写し

このリポジトリでは、これを小さく真似した [scanner.go](../go/12-reading-typescript-go/scanner.go) を書いた。種類の名前は本物の `ast.Kind`（から `Kind` を除いたもの）にそろえ、`ScannerState` の埋め込みと `Mark`/`Rewind`/`LookAhead` も同じ形にしている。

```go
// go/12-reading-typescript-go/scanner.go（抜粋）
type Scanner struct {
	text string
	ScannerState
}

func (s *Scanner) Mark() ScannerState        { return s.ScannerState }
func (s *Scanner) Rewind(state ScannerState) { s.ScannerState = state }

func (s *Scanner) LookAhead(fn func() bool) bool {
	state := s.Mark()
	defer s.Rewind(state)
	return fn()
}
```

テスト（[scanner_test.go](../go/12-reading-typescript-go/scanner_test.go)）では、`const あ = 1;` の「あ」が 6〜9 バイト目（3 バイト）になることを確かめている。

### パーサー

[`ParseSourceFile`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/parser/parser.go#L137) は再帰下降のパーサー。sample.ts の 2 つの文は [`parseStatement`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/parser/parser.go#L1064) から [`parseFunctionDeclaration`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/parser/parser.go#L1716) と [`parseVariableStatement`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/parser/parser.go#L1546) に進む。

Go らしいところ:

- **パーサー自体を [`sync.Pool`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/parser/parser.go#L122) で使い回す**。ファイルを並列にパースするので、goroutine ごとにパーサーを取り出して返す。バインダーも同じ（[binderPool](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/binder/binder.go#L104)）
- **AST のノードは 1 つの構造体 + インターフェース**。[`ast.Node`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/ast/ast.go#L179) は `Kind`・`Flags`・`Loc`・`Parent` と、種類ごとの中身 `data nodeData`（[インターフェース](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/ast/ast.go#L1181)）を持つ。JS 版ではノードはただのオブジェクトで、種類ごとにプロパティが違っていた。Go には「プロパティが種類で変わるオブジェクト」がないので、共通部分を構造体に、違う部分をインターフェースの先に置いた。子から親へ（`Parent`）も親から子へもたどる木なので、ポインタで自由に循環できる GC 付きの言語が向いている

### バインダー

[`BindSourceFile`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/binder/binder.go#L96) は AST を 1 回なめて、宣言ごとに Symbol（「`add` という名前の関数がここで宣言された」という記録）を作り、スコープごとの名前の表に入れる。sample.ts では [`bindFunctionDeclaration`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/binder/binder.go#L1217) が `add` を、[`bindVariableDeclarationOrBindingElement`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/binder/binder.go#L1170) が `total` を、どちらも [`declareSymbol`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/binder/binder.go#L150) で登録する。`export` があるのでファイルはモジュール扱いになり、2 つは export の表に入る。

バインドはファイルの中だけで完結する（ほかのファイルの型を見ない）。だからファイルごとに並列にできる（[`Program.BindSourceFiles`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/compiler/program.go#L450)）。

### チェッカー: sample.ts の型チェックを追う

Program が型の診断を求めると、ファイルを担当する checker の [`getDiagnostics`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/checker/checker.go#L13883) が [`checkSourceFile`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/checker/checker.go#L2182) を呼ぶ。そこから先、sample.ts が通る主な関数を順に書く。

**1 つ目の文: `export function add(a: number, b: number): number { return a + b; }`**

1. [`checkSourceElementWorker`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/checker/checker.go#L2242) がノードの `Kind` で `switch` し、`KindFunctionDeclaration` → `checkFunctionDeclaration`
2. [`checkFunctionOrMethodDeclaration`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/checker/checker.go#L3396) が引数と戻り値の型注釈を見て、[本体を検査する](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/checker/checker.go#L3425)
3. 本体の `return a + b;` は [`checkReturnStatement`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/checker/checker.go#L4072)。式 `a + b` の型を求め、[戻り値の型 `number` に代入できるか](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/checker/checker.go#L4099)を確かめる
4. `a + b` は [`checkExpressionEx`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/checker/checker.go#L7534) → [`checkExpressionWorker`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/checker/checker.go#L7708)（ここも `Kind` で `switch`）→ [`checkBinaryLikeExpression`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/checker/checker.go#L12298)。`a` と `b` は [`checkIdentifier`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/checker/checker.go#L11014) でバインダーが作った Symbol を引き、引数の型 `number` を得る。[`+` の分岐](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/checker/checker.go#L12376)で、両辺が number なので結果は `number`

**2 つ目の文: `export const total: number = add(1, 2);`**

1. `KindVariableStatement` → [`checkVariableStatement`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/checker/checker.go#L5743) → [`checkVariableDeclaration`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/checker/checker.go#L5760) → [`checkVariableLikeDeclaration`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/checker/checker.go#L5769)
2. 宣言の型（注釈の `number`）を `getTypeOfSymbol` で求め、初期化式 `add(1, 2)` の型を求めて、[代入できるかを確かめる](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/checker/checker.go#L5878)
3. `add(1, 2)` は [`checkCallExpression`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/checker/checker.go#L8298) → [`resolveCallExpression`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/checker/checker.go#L8447)。`add` のシグネチャ（オーバーロードがあれば複数）から [`chooseOverload`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/checker/checker.go#L9001) が、[`isSignatureApplicable`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/checker/checker.go#L9232) で引数 `1`・`2` が `number` に代入できるものを選ぶ。戻り値の型 `number` が式の型になる
4. 「代入できるか」は最後に [`checkTypeAssignableToAndOptionallyElaborate`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/checker/relater.go#L426) → [`checkTypeRelatedTo`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/checker/relater.go#L352)（`relater.go`）に行き着く。構造的型付け（02 章）の判定はここ

`const s: string = 1 + 2;` のように合わないと、`checkTypeRelatedTo` が `error TS2322: Type 'number' is not assignable to type 'string'.` を出す。テスト（[tsc-trace.test.ts](../src/12-reading-typescript-go/tsc-trace.test.ts)）で本物の tsc を走らせて確かめている。

関数の名前は JS 版の `checker.ts` とほぼ同じ。移植は書き直しではなく、関数単位でそのまま Go に写したもので、JS 版を読んだことがあれば同じ場所に同じ関数がある。

**trace で見えること・見えないこと**

`--generateTrace` で見ると、sample.ts は `parse:createSourceFile` → `bind:bindSourceFile` → `check:checkSourceFile` → `emit:emit` の順に通る。`checkVariableDeclaration` や `checkExpression` にも trace の呼び出しが入っているが、これは[10ms の区切りをまたいだものだけを記録する](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/tracing/tracing.go#L94)サンプリング方式なので、sample.ts くらい小さいと出てこない。関数の道筋は上のようにソースで追い、trace ではファイル単位の段階と、どの checker が担当したかを見る。

### エミッター

[`Program.Emit`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/compiler/program.go#L1633) はファイルごとに `emitter` を作って並列に走らせる。`--noEmit` でもここには入り、trace に `emit:emit` が出る。実際の書き出しは [`emitJSFile`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/compiler/emitter.go#L172) の中で `NoEmit` を見てすぐ戻る。このリポジトリは `noEmit: true`（Node が `.ts` をそのまま実行する。00 章）なので、エミッターはほぼ素通り。

### 並列化

JS 版の tsc は 1 スレッドで、ファイルの読み込みもパースも型チェックも順番にやっていた。Go 版は 3 か所で並列にする。

**1. 仕事を積んで待つ `WorkGroup`**

[`core.WorkGroup`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/core/workgroup.go#L11) は `Queue(fn)` と `RunAndWait()` だけのインターフェース。並列版は `sync.WaitGroup.Go` で goroutine を起こし、1 スレッド版は積んだ関数を順に呼ぶ。`--singleThreaded` を付けると 1 スレッド版に差し替わる。どちらも、実行中の関数がさらに `Queue` してよい（ファイルを読んで import を見つけたら、その先を積む）。

**2. パースとバインド**

[`filesParser.start`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/compiler/filesparser.go#L245) が、ファイルごとに「読んでパースし、import を解決して、見つかったファイルをまた積む」仕事を `WorkGroup` に入れる。同じファイルを 2 回読まないよう、パスをキーにした並行用のマップ（`LoadOrStore`）とファイルごとの `Mutex` で守る。バインドはファイルの中で閉じているので、ファイルごとに 1 つの goroutine でよい。

**3. 型チェック: checker を複数作って分担する**

型チェックはファイルをまたぐ（`add` の型を知るには別ファイルを見る必要があるかもしれない）ので、ファイルごとに単純には分けられない。そこで tsc は **checker を丸ごと複数作る**。

- [`newCheckerPoolWithTracing`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/compiler/checkerpool.go#L41): 既定は **4 つ**。`--checkers N` で変えられ、`--singleThreaded` なら 1 つ
- [`createCheckers`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/compiler/checkerpool.go#L98): 7.0.2 では、i 番目のファイルを [`i % checkerCount`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/compiler/checkerpool.go#L116) 番の checker に割り当てる（ラウンドロビン）
- [`forEachCheckerGroupDo`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/compiler/checkerpool.go#L148): checker ごとに 1 つの仕事を積み、その checker の `Mutex` を取って、担当のファイルを順に検査する
- checker の中（型のキャッシュ、Symbol の解決結果など）は**ロックなし**で書かれている。1 つの checker を同時に使うのは 1 つの goroutine だけ、という約束で守る。その代わり、checker 同士はキャッシュを共有しないので、`Array` のような型は checker ごとに作り直される。ある checker で作った型を別の checker に持ち込むこともできない（[`GetTypeCheckerForFile` のコメント](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/compiler/program.go#L483)）
- 7.0.2 のあと、ラウンドロビンは「ファイルの重さと import のつながりを見て、関係の深いファイルを同じ checker に、重さは均等に」という割り当て（グラフ分割の FENNEL という手法）に置き換わった（typescript-go の最後のコミットの `internal/compiler/checkerpool.go`。今は microsoft/TypeScript の `tsc/internal/compiler/checkerpool.go`）。キャッシュの作り直しを減らすことと、1 つの checker に仕事が偏らないことの釣り合いを取っている

このリポジトリの [checkerpool.go](../go/12-reading-typescript-go/checkerpool.go) は、これを小さく真似したもの。

```go
// go/12-reading-typescript-go/checkerpool.go（抜粋）
func RoundRobin(files []File, n int) []int {
	out := make([]int, len(files))
	for i := range files {
		out[i] = i % n
	}
	return out
}

func (p *Pool) CheckAll(wg WorkGroup) map[string][]string {
	results := make([][]string, len(p.files))
	for _, c := range p.Checkers {
		wg.Queue(func() {
			c.mu.Lock()
			defer c.mu.Unlock()
			for i, f := range p.files {
				if p.assigned[f.Name] == c {
					results[i] = c.Check(f)
				}
			}
		})
	}
	wg.RunAndWait()
	// ...
}
```

テスト（[checkerpool_test.go](../go/12-reading-typescript-go/checkerpool_test.go)）で確かめていること:

- ラウンドロビンは重さを見ないので偏る（重さ 10・4・3・3・2 を 2 つに分けると 15 と 7）。重い順に軽い方へ入れる `LightestFirst` なら 12 と 10
- 並列でも 1 スレッドでも結果は同じ（`go test -race` でデータ競合がないことも確かめた）
- checker を 1 つから 4 つに増やすと、型を作る回数（キャッシュミス）の合計が増える

**trace で見る分担**

本物の tsc で `--generateTrace` を取ると、`checkSourceFile` のイベントに `checkerId` が付いている。lib の `.d.ts`（`lib.es5.d.ts` など。sample.ts 1 つでも `--listFiles` で 83 ファイルになる）も含めて 4 つの checker が分担しているのが見える。`--checkers 2` なら 0 と 1 だけ、`--singleThreaded` なら 0 だけになる（[tsc-trace.test.ts](../src/12-reading-typescript-go/tsc-trace.test.ts)）。

trace の `tid`（スレッド ID）にも Go らしさが出ている。Go は goroutine の ID をわざと取り出せないようにしているので、tsc は「checker の番号」や「ファイルのパス」から [`tid` を合成している](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/tracing/tracing.go#L325)。checker なら `tid` は 2〜5（`checker:0`〜`checker:3`）で、ファイルのパースはパスのハッシュ。

Go 側では [trace.go](../go/12-reading-typescript-go/trace.go) が trace.json を構造体へ `json.Decode` し、ファイルの段階と checker の分担を数える。CI でも動くよう、本物の出力を削った [testdata/trace.json](../go/12-reading-typescript-go/testdata/trace.json) で検査する。`node_modules` があれば本物の tsc で trace を取るテストも走る（CI の Go のジョブは `pnpm install` しないので飛ばす）。

## TS ではこう

### JS 版の tsc はどう書かれていたか

TypeScript 6.0 までの tsc は TypeScript で書かれ、JS にコンパイルされて Node で動いていた。

- **1 スレッド**。JS は 1 つの Isolate（V8 のヒープ）を 1 スレッドで動かす。`worker_threads` で別スレッドを起こせるが、ヒープは別で、オブジェクトは共有できない
- スキャナーは `createScanner()` という関数で、状態はクロージャの変数だった。JS ではクラスのプロパティよりクロージャの変数のほうが速かった時代の書き方
- `SyntaxKind` は `const enum`（コンパイル時に数値に置き換わる enum）

このリポジトリの TS 版の小さなスキャナー（[scanner.ts](../src/12-reading-typescript-go/scanner.ts)）は、Go 版と同じ仕様を、JS 版の tsc に近い形（`createScanner` がクロージャで状態を持つ）で書いた。

```ts
// src/12-reading-typescript-go/scanner.ts（抜粋）
export const kinds = ["Unknown", "EndOfFile", "NumericLiteral", /* ... */ "StringKeyword"] as const;
export type Kind = (typeof kinds)[number];

export function createScanner(text: string): Scanner {
  let state: ScannerState = { pos: 0, tokenStart: 0, token: "Unknown", /* ... */ };
  // ...
  return {
    scan,
    mark: () => ({ ...state }),
    rewind: (saved) => {
      state = { ...saved };
    },
    // ...
  };
}
```

- 種類は `enum` ではなく **文字列リテラルの union**。このリポジトリは `erasableSyntaxOnly`（00 章）で `enum` を禁じている。`enum` は型を消すだけでは JS にならない（実行時のオブジェクトを生成する）から
- 状態の保存は **スプレッドでコピー**（`{ ...state }`）。JS のオブジェクトは参照なので、`saved = state` では同じものを指すだけになる。Go の `s.ScannerState` の代入がそのままコピーになるのと対照的
- 位置は **UTF-16 のコード単位**。`const あ = 1;` の「あ」は 6〜7、`𠮷`（サロゲートペア）は 2 単位

### npm の typescript 7 の中身

`node_modules/typescript` は JS のパッケージだが、中身の本体は Go のバイナリ。

- `bin/tsc` は `lib/tsc.js` を読むだけで、`lib/getExePath.js` が OS と CPU に合った `@typescript/typescript-darwin-arm64` のようなパッケージ（`optionalDependencies`）からネイティブのバイナリを探して起動する
- `typescript/unstable/*` に JS から使う API がある。`unstable/sync` などは Go のプロセスを `--api` で起動して通信する。一方 `unstable/ast/scanner` は JS で書き直されたスキャナー（[`_packages/native-preview/src/ast/scanner.ts`](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/_packages/native-preview/src/ast/scanner.ts)）で、Go を呼ばない
- [scanner.test.ts](../src/12-reading-typescript-go/scanner.test.ts) では、小さなスキャナーの結果を `unstable/ast/scanner` と突き合わせ、sample.ts で種類と位置が一致することを確かめている。種類の名前で `SyntaxKind[t.kind]` と引けるのは、Go 版と同じ名前にそろえたから

### worker_threads はメモリを共有しない

[checker-pool.test.ts](../src/12-reading-typescript-go/checker-pool.test.ts) で、JS のスレッドに checker を渡せない理由を確かめている。

- `postMessage` で送ったオブジェクトはコピーされる（structured clone）。worker 側で書き換えても元には届かない
- クラスのインスタンスを送ると、データのプロパティだけが届き、プロトタイプ（メソッド）は落ちる。`#cache` のような private フィールドも届かない
- 関数は送れない（`DataCloneError`）

型チェッカーは、AST・Symbol・型が互いにポインタで指し合う巨大なグラフで、メソッドやクロージャも抱えている。これを worker に渡すにはシリアライズしてコピーするしかなく、コピーの手間で並列化の得がなくなる。`SharedArrayBuffer` で共有できるのはバイト列だけ。JS 版の tsc が 1 スレッドのままだった理由がここにある。

TS 版の [checker-pool.ts](../src/12-reading-typescript-go/checker-pool.ts) は、Go 版と同じ割り当て（`roundRobin`・`lightestFirst`）を持つが、`checkAll` は checker を順に回すだけ。並列にする手段がないので、そう書くしかない。

### TS から tsc を動かして trace を読む

[tsc-trace.ts](../src/12-reading-typescript-go/tsc-trace.ts) は、インストール済みの tsc を `spawnSync` で起動し、trace.json を読む。`JSON.parse` の結果は `any` なので、`unknown` で受けて型ガードで 1 つずつ確かめてから `TraceEvent` にする（08 章）。Go 版が `json.Decode` で構造体に直接入れるのと比べると手数が多い。Go は実行時に型があり、デコーダーが型を見て変換してくれるが、TS の型は実行時に消えるから（00 章）。

## 違いと理由

| | typescript-go（Go） | JS 版の tsc（TS） |
| --- | --- | --- |
| 並列 | goroutine と共有メモリ。パース・バインド・型チェック・emit を並列に | 1 スレッド。worker はメモリを共有できない |
| 状態の保存 | 埋め込み構造体を代入（値のコピー） | オブジェクトのスプレッド（参照なので明示的にコピー） |
| 位置 | UTF-8 のバイト | UTF-16 のコード単位 |
| トークンの種類 | `type Kind int16` + `iota` + `stringer` | `const enum SyntaxKind`（今は Go から生成した enum） |
| AST のノード | 共通の構造体 + 種類ごとのインターフェース | 種類ごとに形の違うオブジェクト |
| 使い回し | `sync.Pool` でパーサー・バインダーを再利用 | なし（1 スレッドなので 1 つで足りる） |

**なぜ Go なのか。** TypeScript チームの説明（[Why Go?](https://github.com/microsoft/typescript-go/discussions/411)）の要点は次のとおり。

- **書き直しではなく移植**にしたかった。JS 版と同じ型を推論し、同じエラーを出すことが最優先で、両方を長く保守する。だから既存のコードの構造を関数単位で写せる言語がよかった。Go の書き方は既存の TypeScript のコードの書き方によく似ている
- メモリの配置と確保を細かく制御でき、それでいて全部を手で管理しなくてよい（GC がある）。バッチのコンパイルはプロセスが終われば全部捨てるので、GC の弱みが出にくい
- 木とグラフの処理（上にも下にもたどる、ポリモーフィックなノード）が書きやすい
- 一方、JS と同じプロセスで動かす連携は弱い。そのため JS からは別プロセスの API（`--api`）で呼ぶ形になった

並列化は「Go を選んだ理由」そのものには挙がっていないが、速くなった理由の大きな部分を占める。下の比較で、ネイティブ版を 1 スレッドで動かしたときと並列のときを分けて測ったのはそのため。

**移植だから読みやすい。** 関数名が JS 版と同じなので、JS 版の解説や過去の issue がそのまま地図になる。逆に、Go として読むと「`switch node.Kind` が長い」「`*ast.Node` からの `AsVariableDeclaration()` のような変換が多い」と感じる。TS の判別共用体（03 章）の絞り込みを、Go では `Kind` を見てからメソッドで取り出す形に写しているからで、Go の type switch（インターフェースの型で分ける）ではない。ノードを 1 つの構造体にそろえたことで、type switch ではなく `Kind` の比較になっている。

## 時間の比較

### 比べ方

- **マシン**: Apple M3（8 コア）、メモリ 24GB、macOS 27.2.1、Node 24.17.0
- **版**: JS 版 `typescript@5.9.3` と `typescript@6.0.3`（JS 版の最後）、ネイティブ版 `typescript@7.0.2`（このリポジトリに入っているもの）
- JS 版は package.json に足さず、リポジトリの外の作業用ディレクトリに `npm i --prefix <dir> --no-save typescript@6.0.3` で一時的に入れた。`npx -p typescript@6.0.3 tsc --noEmit` でも同じものが動くが、npx 自体の起動時間が混ざるので、測るときは `node <dir>/node_modules/typescript/bin/tsc` を直接呼んだ
- 各コマンドを 1 回空打ちしてから **10 回**走らせ、壁時計時間（`process.hrtime` でプロセスの起動から終了まで）の中央値と、`--extendedDiagnostics` が出す `Total time`・`Check time` の中央値を取った
- 対象は 3 つ:
  1. **このリポジトリ**（このブランチの時点。00 章と 12 章。`@types/node` と Vitest の型を含めて 317 ファイル・約 12 万行。ほとんどが `.d.ts`）
  2. **生成した 500 モジュール**（`node src/12-reading-typescript-go/bench.ts <dir> 500`。lib を含めて 587 ファイル・約 3.3 万行）
  3. **生成した 3000 モジュール**（同じく 3000。3087 ファイル・約 13 万行）
- 生成するモジュールは [bench.ts](../src/12-reading-typescript-go/bench.ts)。判別共用体、ジェネリクス、conditional 型、mapped 型と template literal 型を少しずつ使い、1 つ前のモジュールを import する

### 結果

| 対象 | 版 | 壁時計（中央値） | Total time | Check time |
| --- | --- | --- | --- | --- |
| このリポジトリ | 5.9.3 | 438ms | 370ms | 110ms |
| | 6.0.3 | 445ms | 380ms | 110ms |
| | 7.0.2 | 128ms | 57ms | 14ms |
| | 7.0.2 `--singleThreaded` | 142ms | 89ms | 16ms |
| 500 モジュール | 5.9.3 | 473ms | 410ms | 260ms |
| | 6.0.3 | 489ms | 430ms | 270ms |
| | 7.0.2 | 101ms | 50ms | 26ms |
| | 7.0.2 `--checkers 1` | 140ms | 92ms | 71ms |
| | 7.0.2 `--singleThreaded` | 154ms | 108ms | 64ms |
| 3000 モジュール | 5.9.3 | 1723ms | 1630ms | 1100ms |
| | 6.0.3 | 2869ms | 2750ms | 1670ms |
| | 7.0.2 | 742ms | 512ms | 296ms |
| | 7.0.2 `--checkers 1` | 884ms | 719ms | 558ms |
| | 7.0.2 `--singleThreaded` | 1082ms | 897ms | 645ms |

**注意**: 測ったとき、同じマシンでほかの重い作業が並行して動いていた（ロードアベレージ 10〜15）。同じ条件でもう 1 回測った結果では、3000 モジュールの 6.0.3 が 1854ms、5.9.3 が 2441ms と順位が入れ替わるくらい揺れた。JS 版同士（5.9 と 6.0）の差は誤差の範囲と見てよい。ネイティブ版と JS 版の差（3〜4 倍）と、並列と 1 スレッドの差の向きは、どちらの回でも変わらなかった。

### 読み取れること

- **小さなプロジェクトでも 3〜4 倍速い。** このリポジトリの型チェックは JS 版で約 0.44 秒、ネイティブ版で約 0.13 秒。JS 版は Node の起動と、tsc 自体の JS（6.0.3 の `lib/_tsc.js` で約 6MB）の読み込みと JIT の立ち上がりに時間を使う。ネイティブ版は最初から機械語
- **1 スレッドにしても速い。** `--singleThreaded` でも JS 版より速い。並列化だけでなく、ネイティブコードであることと、メモリの配置（構造体にフィールドを詰める）が効いている
- **並列化の効き目は規模とともに出る。** 3000 モジュールでは、`Check time` が 1 checker（558ms）から 4 checker（296ms）でほぼ半分になった。4 倍にならないのは、checker ごとに lib の型を作り直す（上で見たキャッシュを共有しない代償）ことと、ファイルの割り当てがラウンドロビンで偏ることのため
- **小さいと並列化はほぼ効かない。** このリポジトリでは `Check time` が 14ms と 16ms で差がない。goroutine と checker を 4 つ作る手間に見合うほどの仕事がない

### 自分で測るには

```sh
# JS 版を一時的に入れる（リポジトリの外に）
npm i --prefix /tmp/ts6 --no-save typescript@6.0.3

# このリポジトリ
node /tmp/ts6/node_modules/typescript/bin/tsc --noEmit --extendedDiagnostics
node node_modules/typescript/bin/tsc --noEmit --extendedDiagnostics
node node_modules/typescript/bin/tsc --noEmit --extendedDiagnostics --singleThreaded

# 生成したプロジェクト
node src/12-reading-typescript-go/bench.ts /tmp/bench3000 3000
node /tmp/ts6/node_modules/typescript/bin/tsc -p /tmp/bench3000 --extendedDiagnostics
node node_modules/typescript/bin/tsc -p /tmp/bench3000 --extendedDiagnostics --checkers 1
```

## 読むファイル

このリポジトリ:

- [src/12-reading-typescript-go/sample.ts](../src/12-reading-typescript-go/sample.ts) — 型チェックを追う小さなコード
- [src/12-reading-typescript-go/scanner.ts](../src/12-reading-typescript-go/scanner.ts) / [scanner.test.ts](../src/12-reading-typescript-go/scanner.test.ts) — 小さなスキャナー（TS 版）と、本物の JS スキャナーとの突き合わせ
- [go/12-reading-typescript-go/scanner.go](../go/12-reading-typescript-go/scanner.go) / [scanner_test.go](../go/12-reading-typescript-go/scanner_test.go) — 同じスキャナーの Go 版
- [src/12-reading-typescript-go/checker-pool.ts](../src/12-reading-typescript-go/checker-pool.ts) / [checker-pool.test.ts](../src/12-reading-typescript-go/checker-pool.test.ts) — checker の割り当てと、worker がメモリを共有しないことの確認
- [go/12-reading-typescript-go/workgroup.go](../go/12-reading-typescript-go/workgroup.go) / [checkerpool.go](../go/12-reading-typescript-go/checkerpool.go) / [checkerpool_test.go](../go/12-reading-typescript-go/checkerpool_test.go) — `WorkGroup` と checker のプールの真似
- [src/12-reading-typescript-go/tsc-trace.ts](../src/12-reading-typescript-go/tsc-trace.ts) / [tsc-trace.test.ts](../src/12-reading-typescript-go/tsc-trace.test.ts) — 本物の tsc で trace を取って読む
- [go/12-reading-typescript-go/trace.go](../go/12-reading-typescript-go/trace.go) / [trace_test.go](../go/12-reading-typescript-go/trace_test.go) / [testdata/trace.json](../go/12-reading-typescript-go/testdata/trace.json) — 同じことを Go で
- [src/12-reading-typescript-go/bench.ts](../src/12-reading-typescript-go/bench.ts) / [bench.test.ts](../src/12-reading-typescript-go/bench.test.ts) — 時間比較用のプロジェクトを作る

typescript-go（7.0.2 のコミット）を読む順番のおすすめ:

1. [cmd/tsgo/main.go](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/cmd/tsgo/main.go) と [internal/execute/tsc.go](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/execute/tsc.go) — 入口
2. [internal/core/workgroup.go](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/core/workgroup.go) — 100 行ほど。並列化の部品
3. [internal/compiler/checkerpool.go](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/compiler/checkerpool.go) — 170 行ほど。checker の分担
4. [internal/scanner/scanner.go](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/scanner/scanner.go) の `Scan` — 字句解析
5. [internal/compiler/program.go](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/compiler/program.go) — Program と診断の集め方
6. [internal/checker/checker.go](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/checker/checker.go) の `checkSourceFile` から — 上の「sample.ts の型チェックを追う」の順に
7. [internal/checker/relater.go](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/checker/relater.go) — 代入できるかの判定（構造的型付けの本体）
