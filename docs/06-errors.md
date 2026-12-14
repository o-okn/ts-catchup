# 06. エラー処理: 例外と Result 型を Go の error と比べる

## やりたいこと

失敗する処理をどう書き、呼び出し側でどう見分けるか。Go では「`error` を値として返し、`if err != nil` で見る」の 1 本だが、TS（JS）は例外（`throw` / `try` / `catch`）が基本で、しかも `throw` には何でも渡せる。この章では次を確かめる。

- `catch (e)` の `e` がなぜ `unknown` なのか
- `Error` のサブクラス、`cause` によるラップ、`AggregateError` を、Go の `errors.Is` / `errors.As` / `%w` / `errors.Join` と並べる
- Result 型（判別共用体で成功・失敗を返す）を自前で書き、例外と使い分ける基準
- 非同期のエラー（拒否された Promise）の入口。詳しくは [07-async.md](07-async.md)

判別共用体と絞り込みそのものは [03-unions-and-narrowing.md](03-unions-and-narrowing.md) の題材。ここでは Result 型に使うだけ。

## Go ではこう

[go/06-errors/errors.go](../go/06-errors/errors.go):

```go
var ErrPermission = errors.New("permission denied") // 番兵エラー

type NotFoundError struct {
	Resource string
	ID       string
}

func (e *NotFoundError) Error() string { ... }

func LoadProfile(id string) (string, error) {
	name, err := FindUser(id)
	if err != nil {
		return "", fmt.Errorf("load profile %s: %w", id, err) // %w でラップ
	}
	return "profile of " + name, nil
}
```

呼び出し側（[errors_test.go](../go/06-errors/errors_test.go)）:

```go
_, err := LoadProfile("404")
err.Error() // "load profile 404: user 404 not found"

var nf *NotFoundError
errors.As(err, &nf)                       // ラップをたどって型で探す
nf2, ok := errors.AsType[*NotFoundError](err) // Go 1.26 からのジェネリクス版
errors.Is(wrapped, ErrPermission)        // ラップをたどって値で比べる

err := errors.Join(err1, err2)           // 複数のエラーを 1 つに
```

- `error` は `Error() string` を持つだけの interface。失敗は戻り値の 1 つで、関数のシグネチャを見れば失敗しうるかが分かる
- `%w` でラップすると `Unwrap()` で元のエラーにたどれ、`errors.Is` / `errors.As` がたどって探す。`errors.Join` は木にする
- `panic` / `recover` もあるが、「プログラムの誤り」（配列の範囲外、ありえない状態）や `Must` 系の関数にだけ使う。普通の失敗は `error` で返す

```go
func MustParseAge(input string) int {
	n, err := ParseAge(input)
	if err != nil {
		panic(err)
	}
	return n
}
```

`recover()` の戻り値は `any` で、`panic("just a string")` のように error 以外も渡せる。`Recover` 関数（下の TS の `tryCatch` に当たる）は、`r.(error)` で見て、違えば `fmt.Errorf` で包む。この「何が来るか分からない」が、TS ではいつも起きている。

## TS ではこう

### throw は何でも投げられる。だから catch の e は unknown

[src/06-errors/errors.test.ts](../src/06-errors/errors.test.ts):

```ts
throw "just a string"; // 通る
throw 42;              // 通る
throw undefined;       // 通る
```

JS の `throw` は値の種類を問わない。`Error` を投げるのは慣習にすぎない。そのうえ、呼び出した関数（その先のライブラリも含む）が何を投げるかは、関数の型に現れない。TS には Java の `throws` 宣言に当たるものがなく、型チェッカーは「この関数は何を投げうるか」を追っていない。

そのため `catch (e)` の `e` の型は `unknown` になる（`strict` に含まれる `useUnknownInCatchVariables`。TS 4.4 より前は `any` だった）。

```ts
try {
  throw new ValidationError("age", "must be positive");
} catch (e) {
  e.message;                  // 型エラー: e は unknown
  if (e instanceof ValidationError) {
    e.field;                  // ここでは ValidationError
  }
}
```

TS では `catch (e: ValidationError)` のように型を書くことはできない（書けるのは `unknown` か `any` だけ）。Go の `errors.As` のように、`instanceof` で絞り込んでから使う。

何が投げられても `Error` にそろえたいときは、境界で変換する。[src/06-errors/errors.ts](../src/06-errors/errors.ts):

```ts
export function toError(thrown: unknown): Error {
  if (Error.isError(thrown)) {
    return thrown;
  }
  return new Error(`non-error thrown: ${String(thrown)}`, { cause: thrown });
}
```

`Error.isError`（ES2026。Node 24 の V8 13.6 と TS 7 の `lib: esnext` で使える）は、`instanceof Error` と違って**別の realm**（iframe や `node:vm` のコンテキスト）で作られた `Error` も見分ける。realm ごとに `Error` コンストラクタが別物なので、`instanceof` は `false` になる（テストで `runInNewContext` を使って確かめている）。`{ name: "Error", message: "..." }` のような、形だけ似たオブジェクトは `false`。

### Error のサブクラスと cause

```ts
export class NotFoundError extends Error {
  override readonly name = "NotFoundError";
  readonly resource: string;
  readonly id: string;

  constructor(resource: string, id: string, options?: ErrorOptions) {
    super(`${resource} ${id} not found`, options);
    this.resource = resource;
    this.id = id;
  }
}
```

- `name` を上書きしておくと、`String(e)` やスタックトレースの先頭が `NotFoundError: user 404 not found` になる。上書きしないと `Error` のまま
- `override` は `noImplicitOverride` で必要になる。`Error` がすでに `name` を持っているので、上書きだと明示する
- `constructor(readonly id: string)` という引数プロパティの書き方は、`erasableSyntaxOnly` で禁じている（型を消すだけでは JS にならないため。[00-overview.md](00-overview.md) を参照）。フィールドを宣言して代入する

**ラップは `cause`**（ES2022）。`new Error(message, { cause })` で元のエラーを持たせる。Go の `%w` に当たる。

```ts
export function loadProfile(id: string): string {
  try {
    return `profile of ${findUser(id)}`;
  } catch (e) {
    throw new Error(`load profile ${id}`, { cause: e });
  }
}
```

ただし、JS には `errors.Is` / `errors.As` に当たる標準の関数がない。`cause` の型も `unknown`（何でも入れられる）。そこで、たどる関数を自分で書いた。

```ts
export function findError<T extends Error>(
  err: unknown,
  ctor: abstract new (...args: never[]) => T,
): T | undefined {
  if (err instanceof ctor) {
    return err;
  }
  if (err instanceof AggregateError) {
    for (const inner of err.errors) { ... } // 子をたどる
  }
  if (err instanceof Error && err.cause !== undefined) {
    return findError(err.cause, ctor);
  }
  return undefined;
}

findError(e, NotFoundError)?.id; // errors.As に当たる。型は NotFoundError | undefined
hasError(wrapped, ErrPermission); // errors.Is に当たる。=== で比べる
```

`ctor` を「コンストラクタの型」で受けると、`instanceof ctor` が `T` に絞り込むので `as` が要らない。

**`AggregateError`** は複数のエラーを `errors` に持つ。Go の `errors.Join` に当たる。`Promise.any` がすべて失敗したときにも使われる。

```ts
new AggregateError([new ValidationError("name", "required"), ...], "invalid user");
```

### Result 型

[src/06-errors/result.ts](../src/06-errors/result.ts):

```ts
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

export type AgeError =
  | { kind: "not-a-number"; input: string }
  | { kind: "out-of-range"; value: number };

export function parseAge(input: string): Result<number, AgeError> {
  ...
  if (n < 0 || n > 150) {
    return err({ kind: "out-of-range", value: n });
  }
  return ok(n);
}
```

`Number("0x10")` は 16、`Number("1e2")` は 100 になるので、`Number` に渡す前に 10 進の整数だけを正規表現で通している。Go の `strconv.Atoi` と同じ範囲の入力だけを受け付けるため（JS の `Number` と `parseInt` は、どちらも Go の `Atoi` より多くの形を受け付ける）。

呼び出し側は `ok` を見るまで `value` を読めない。

```ts
const r = parseAge("16");
r.value;          // 型エラー
if (r.ok) {
  r.value;        // number
} else {
  r.error;        // AgeError
}
```

Go の `(int, error)` に近いが、違いが 2 つある。

- **失敗の型が見える。** Go の戻り値は `error` という interface なので、どんな種類の失敗があるかはドキュメントや `errors.As` を読むまで分からない。`Result<number, AgeError>` は失敗の種類まで型に出るので、`switch (e.kind)` を網羅しているかを tsc が検査できる（`describeAgeError`）
- **成功と失敗が同時に存在しない。** Go の `(0, err)` は「値はゼロ値だが読めてしまう」。Result は判別共用体なので、失敗の側には `value` がそもそもない

例外を Result に変える `tryCatch` も書けるが、失敗の型は `unknown` にしかならない。何が投げられるかを型で知る方法がないからだ。

```ts
const r = tryCatch(() => JSON.parse("{"));
if (!r.ok) {
  r.error; // unknown（実際は SyntaxError）
}
```

### 例外と Result の使い分け

このリポジトリでは次を基準にする。

| | 例外（throw） | Result |
| --- | --- | --- |
| 使う場面 | 想定外の失敗。バグ、壊れた前提、続けられない状態 | 想定内の失敗。入力の検証、見つからない、などで呼び出し側が分岐する |
| Go で言うと | `panic`（ただし TS ではもっと普通に使う） | `(T, error)` |
| 呼び出し側 | 何もしなければ上に伝わる | 必ず `ok` を見る（見ないと値を読めない） |
| 失敗の型 | 型に出ない（`unknown`） | 型に出る |

ただし、JS の世界は例外が前提でできている。`JSON.parse`、`fetch`、`fs.readFile` など、標準ライブラリもライブラリもほとんどが失敗を例外で知らせる。Result だけで書こうとすると、あらゆる呼び出しを `tryCatch` で包むことになり、失敗の型は結局 `unknown` になる。なので「自分が書くドメインの処理で、呼び出し側に分岐させたい失敗」に Result を使い、それ以外は例外のまま、が無難。

### 非同期のエラー

[src/06-errors/async.ts](../src/06-errors/async.ts):

`async` 関数の中の `throw` は、例外としてではなく**拒否された（rejected）Promise** として呼び出し側に返る。`try` / `catch` で捕まえるには `await` が要る。

```ts
export async function withoutAwait(): Promise<string> {
  try {
    return failLater("not caught here"); // await していない
  } catch {
    return "caught";                     // ここには来ない
  }
}

export async function withAwait(): Promise<string> {
  try {
    return await failLater("caught here");
  } catch {
    return "caught";                     // ここに来る
  }
}
```

`return promise` だと、`try` を抜けたあとで Promise が拒否されるので、`catch` は何も見ない。`return await` にすると、`try` の中で拒否を待つので捕まえられる。

誰も受け取らない拒否（unhandled rejection）は、Node では既定でプロセスを落とす（`--unhandled-rejections=throw`。Node 15 から）。[src/06-errors/unhandled.ts](../src/06-errors/unhandled.ts) を `node` で実行すると、`setTimeout` を待たずに終了コード 1 で落ちる（テストで子プロセスとして実行して確かめている）。Go の goroutine の中の `panic` がプロセスを落とすのに近い。Promise とイベントループの仕組みは [07-async.md](07-async.md) で扱う。

## 違いと理由

| | Go | TS |
| --- | --- | --- |
| 失敗の伝え方 | `error` を戻り値で返す | 例外を投げる（拒否された Promise も含む） |
| 何が来るか | `error` interface を実装した値 | 何でも（`unknown`） |
| 失敗しうるか | シグネチャに出る | 型に出ない |
| ラップ | `fmt.Errorf("%w")` | `new Error(msg, { cause })` |
| ラップをたどる | `errors.Is` / `errors.As` / `errors.AsType` | 標準にはない。自分で書く（`findError` / `hasError`） |
| 複数のエラー | `errors.Join` | `AggregateError` |
| プロセスを落とす失敗 | `panic`（recover しなければ） | 捕まえない例外、受け取らない拒否 |

なぜこうなっているか。

- **JS は早くから例外の言語になった。** 最初の JS（1995）と ES1 には例外の構文がなく、Java に似た `try` / `catch` / `throw` は ES3（1999）で入った。一方、`Error` を投げるという規則はなく、ブラウザの初期のコードでは文字列を投げることも普通だった。後方互換を壊せないので、今も `throw` は何でも受け付ける
- **TS は JS の実行時の振る舞いを変えない。** [00-overview.md](00-overview.md) で見たように、TS は型を消せば JS になる。「この関数はこの型の例外しか投げない」を保証するには、呼ばれるすべての関数（型の付いていない JS も含む）を追う必要があり、現実的でない。TS チームは throws 宣言（checked exceptions）を入れない判断をしている。その結果、`catch` で受けた値は `unknown` として扱うしかない
- **Go は失敗を値にした。** Go は「例外は制御の流れを見えなくする」として例外を採らず、失敗を普通の戻り値にした。`if err != nil` が冗長になる代わりに、どこで失敗しうるかがコードに必ず書かれる。`errors.Is` / `errors.As` と `%w`（Go 1.13）が標準にあるのも、エラーが値で、値として比べたり型で調べたりするのが前提だから
- **`cause` と `AggregateError` は後から足された。** ES2021 で `AggregateError`、ES2022 で `cause` が入った。それまでは各ライブラリが独自のラップの仕方を持っていたので、今でも `cause` を使わないライブラリは多い。`findError` のような関数が標準にないのも、この歴史の結果

## 読むファイル

TS:

- [src/06-errors/errors.ts](../src/06-errors/errors.ts) — `Error` のサブクラス、`toError`、`findError` / `hasError`、`cause` でのラップ
- [src/06-errors/result.ts](../src/06-errors/result.ts) — Result 型、`parseAge`、`tryCatch`
- [src/06-errors/async.ts](../src/06-errors/async.ts) — `return` と `return await` の違い
- [src/06-errors/unhandled.ts](../src/06-errors/unhandled.ts) — `node` で実行すると落ちる
- [src/06-errors/errors.test.ts](../src/06-errors/errors.test.ts)

Go:

- [go/06-errors/errors.go](../go/06-errors/errors.go) — 番兵エラー、エラー型、`%w`、`errors.Join`、`panic` / `recover`
- [go/06-errors/errors_test.go](../go/06-errors/errors_test.go) — `errors.Is` / `errors.As` / `errors.AsType`

参考:

- [MDN: throw](https://developer.mozilla.org/ja/docs/Web/JavaScript/Reference/Statements/throw)、[Error: cause](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Error/cause)、[AggregateError](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/AggregateError)、[Error.isError()](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Error/isError)
- [TypeScript 4.4 リリースノート: useUnknownInCatchVariables](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-4-4.html)
- [Node.js CLI: --unhandled-rejections](https://nodejs.org/docs/latest-v24.x/api/cli.html#--unhandled-rejectionsmode)
- [Go: Working with Errors in Go 1.13](https://go.dev/blog/go1.13-errors)、[errors パッケージ](https://pkg.go.dev/errors)
