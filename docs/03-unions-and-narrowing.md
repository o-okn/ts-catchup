# 03. union と絞り込み: 判別共用体と網羅性チェック

Go で「A か B か C のどれか」を表すには、interface を切って type switch で分ける。TS には **union 型**という専用の道具があり、さらにコンパイラが「全部の場合を扱ったか」まで確かめてくれる。この章は TS が Go より明確に強いところで、Go のバックエンドで書いてきた状態遷移やエラーの分類を TS でどう書くかの土台になる。

## 1. リテラル型と union

### やりたいこと

「北・東・南・西のどれか」のように、取りうる値が決まっているものを型で表す。

### Go ではこう

Go には enum がない。名前付きの型と `iota` の定数で表す。[go/03-unions-and-narrowing/state.go](../go/03-unions-and-narrowing/state.go):

```go
type Level int

const (
	LevelDebug Level = iota
	LevelInfo
	LevelWarn
	LevelError
)
```

`Level` の実体は `int` なので、`Level(99)` も `var l Level = 99` も通る（[typecheck_test.go](../go/03-unions-and-narrowing/typecheck_test.go) の `any int becomes a Level`）。「4 つのどれか」は型ではなく、定数を並べたという約束でしかない。

### TS ではこう

TS では、**値そのものを型として書ける**（リテラル型）。それを `|` でつなぐと「どれか 1 つ」の型になる。[literal.test.ts](../src/03-unions-and-narrowing/literal.test.ts):

```ts
type Direction = "north" | "east" | "south" | "west";
type DiceFace = 1 | 2 | 3 | 4 | 5 | 6;

const wrong: Direction = "up"; // エラー
const bad: DiceFace = 7;       // エラー
```

`Direction` は `string` の一部なので、`string` を受け取る関数に渡せる。逆に `string` は `Direction` に渡せない。

TS には `enum` もあるが、このリポジトリでは使わない（`tsconfig.json` の `erasableSyntaxOnly` で禁じている）。`enum` は「型を消すだけでは JS にならない」構文で、実行時のオブジェクトを生成するからだ（00 章）。代わりに `as const` のオブジェクトと、そこから取り出した union を使う。[src/03-unions-and-narrowing/narrowing.ts](../src/03-unions-and-narrowing/narrowing.ts):

```ts
export const Level = {
  Debug: "debug",
  Info: "info",
  Warn: "warn",
  Error: "error",
} as const;

export type Level = (typeof Level)[keyof typeof Level]; // "debug" | "info" | "warn" | "error"
```

値の `Level` と型の `Level` が同じ名前なのは、TS では値と型の名前空間が別だから。`Level.Warn` と書いても `"warn"` と書いても同じ値になる。

## 2. 絞り込み（narrowing）

### やりたいこと

`string | number | null` のような値を受け取り、場合ごとに別の処理をする。

### Go ではこう

`any`（や interface）に入った値は、**type switch** で具体的な型を取り出す。

```go
func FormatValue(v any) string {
	switch v := v.(type) {
	case nil:
		return "(なし)"
	case time.Time:
		return v.Format(time.DateOnly)
	case float64:
		return strconv.FormatFloat(v, 'f', 2, 64)
	...
	}
}
```

`case` の中では `v` が新しい型の変数として使える。Go は実行時に型の情報を持っているので、それを見て分岐する。

### TS ではこう

TS は実行時の型情報を持たないので、**普通の JS の条件式**を書く。コンパイラがその条件式を読み、各枝の中で変数の型を狭める。これを絞り込み（narrowing）と呼ぶ。

```ts
export function formatValue(value: Primitive | Date | null | undefined): string {
  if (value == null) return "(なし)";                           // null | undefined を除く
  if (value instanceof Date) return value.toISOString().slice(0, 10); // Date
  if (typeof value === "number") return value.toFixed(2);        // number
  if (typeof value === "boolean") return value ? "はい" : "いいえ"; // boolean
  return value;                                                   // 残りは string
}
```

最後の `return value` で `value` は `string` になっている。上の `if` で `return` したものが順に取り除かれたから。TS はこうした制御の流れを追って型を決める（control flow analysis）。

使える条件式:

| 書き方 | 何を見るか | 注意 |
| --- | --- | --- |
| `typeof x === "string"` | プリミティブの種類 | `typeof null` は `"object"`。`object` に絞ると `null` が残る |
| `x instanceof Date` | プロトタイプの鎖（01 章） | 実行時に存在するコンストラクタ（class や関数）にしか使えない。`type` や `interface` は実行時に存在しないので使えない |
| `"meow" in x` | プロパティがあるか | `Cat \| Dog` を、`meow` を持つほうに絞る |
| `x === null`、`x == null` | 値 | `== null` で `null` と `undefined` の両方 |
| `x.status === "loading"` | 判別プロパティ | 次の節 |

[narrowing.test.ts](../src/03-unions-and-narrowing/narrowing.test.ts) では、各枝で型が狭まっていることを `expectTypeOf` で確かめている。

#### ユーザー定義の型ガードと asserts

条件が複雑になったら、関数にまとめられる。ただし、ふつうの `boolean` を返す関数では、呼び出し側で型が狭まらない。戻り値の型を `value is User` と書くと、「`true` を返したら `value` は `User`」と TS に伝わる。

```ts
export function isUser(value: unknown): value is User {
  return (
    typeof value === "object" &&
    value !== null &&
    "id" in value &&
    typeof value.id === "string" &&
    "name" in value &&
    typeof value.name === "string"
  );
}

export function assertIsUser(value: unknown): asserts value is User {
  if (!isUser(value)) {
    throw new TypeError("not a user");
  }
}
```

- `value is User` を返す関数は `if` の条件に使う。`values.filter(isUser)` の結果も `User[]` になる
- `asserts value is User` の関数は、呼んだあとの行から `value` が `User` になる。通らなければ例外を投げる。Go の「`if err != nil { return }` のあとは正常な値」の流れを、型で表したものに近い
- TS 5.5 からは `values.filter((v) => v !== undefined)` のような単純な式なら、型ガードを書かなくても推論される

注意: **TS は型ガードの中身を検査しない**。`(value): value is User => typeof value === "object"` と嘘を書いても、TS はそれを信じる（テストの `lyingGuard`）。型ガードは「ここは自分が責任を持つ」という宣言で、`as` と同じくらい危険な場所。外から来るデータの検証を手で書かずにスキーマで行う理由はここにある（「外から来るデータの検証」の章、[08-runtime-validation.md](08-runtime-validation.md)）。

### 違いと理由

| | Go | TS |
| --- | --- | --- |
| 分岐の書き方 | type switch、`v, ok := x.(T)` | 普通の条件式（`typeof`、`in`、`instanceof`、`===`） |
| 何を見ているか | 実行時の型情報 | 実行時の値。型情報はないので、値の特徴で見分ける |
| 分岐の中の型 | `case` ごとに新しい変数 | 同じ変数の型が狭まる |
| 自前の判定関数 | `func(v any) (User, bool)` | `value is User`、`asserts value is User` |

TS が普通の条件式で絞り込むのは、型が実行時に残らないから。実行時に使えるのは JS の値と演算子だけなので、それを書けば型もついてくるように、コンパイラの側が条件式を読む。既存の JS のコード（`if (typeof x === "string")`）がそのまま型の上でも意味を持つ、という設計でもある。

## 3. 判別共用体でステートマシンを表す

### やりたいこと

通信の状態（待機中・読み込み中・成功・失敗）と、状態ごとに持つデータを表す。成功のときだけデータがあり、失敗のときだけエラーがある。

### Go ではこう

**sealed interface** のパターンを使う。非公開のメソッド `isState()` を持つ interface を作り、状態ごとの構造体に実装させる。メソッドが非公開なので、パッケージの外では新しい状態を足せない。

```go
type State interface {
	isState()
}

type Idle struct{}
type Loading struct{ StartedAt int64 }
type Success struct{ Data []User }
type Failed struct{ Err error }
```

遷移は type switch で書く。

```go
func Describe(s State) string {
	switch s := s.(type) {
	case Idle:
		return "待機中"
	case Loading:
		return fmt.Sprintf("読み込み中（%d から）", s.StartedAt)
	...
	default:
		panic(fmt.Sprintf("unexpected state: %T", s))
	}
}
```

interface の変数には `nil` も入るので、`default` は要る（`TestNilStatePanics`）。

### TS ではこう

共通のプロパティ（ここでは `status`）にリテラル型を入れたオブジェクト型を `|` でつなぐ。これを**判別共用体**（discriminated union）と呼ぶ。[src/03-unions-and-narrowing/fetch-state.ts](../src/03-unions-and-narrowing/fetch-state.ts):

```ts
export type FetchState =
  | { status: "idle" }
  | { status: "loading"; startedAt: number }
  | { status: "success"; data: User[] }
  | { status: "error"; error: Error };
```

`status` を調べると、その状態のプロパティだけが使えるようになる。

```ts
s.data; // エラー: status を見る前は、data があるか分からない

if (s.status === "loading") {
  s.startedAt; // OK。s は { status: "loading"; startedAt: number }
}

const impossible: FetchState = { status: "idle", data: users }; // エラー
```

「idle なのにデータを持つ」ような**ありえない状態を、型の上で作れない**。状態ごとのフラグ（`isLoading`、`error?`、`data?`）を 1 つのオブジェクトに並べると、`isLoading: true` と `error` が同時にある、といった組み合わせが生まれてしまう。判別共用体はそれを防ぐ。

遷移関数は、イベントも判別共用体にして `switch` で書く。

```ts
export function transition(state: FetchState, event: FetchEvent): FetchState {
  switch (event.type) {
    case "start":
      if (state.status === "loading") return state;
      return { status: "loading", startedAt: event.at };
    case "resolve":
      if (state.status !== "loading") return state;
      return { status: "success", data: event.data };
    ...
    default:
      return assertNever(event);
  }
}
```

[fetch-state.test.ts](../src/03-unions-and-narrowing/fetch-state.test.ts) で、`idle → loading → success`、失敗からの再試行、無視するイベントなどの遷移を確かめている。Go 側の [state_test.go](../go/03-unions-and-narrowing/state_test.go) も同じ遷移を確かめる。

## 4. never による網羅性チェック

### やりたいこと

状態を 1 つ足したとき、それを扱っていない `switch` をすべてコンパイラに教えてほしい。

### Go ではこう

**Go のコンパイラは網羅性を見ない。** type switch で `Failed` の `case` を書き忘れても、`Level` の `switch` で `LevelInfo` を書き忘れても、コンパイルは通る（[typecheck_test.go](../go/03-unions-and-narrowing/typecheck_test.go) の `TestCompilerDoesNotCheckExhaustiveness`）。

逆に、全部の `case` で `return` しても、Go はその `switch` が網羅的だと知らないので、関数の最後に `return` がないと「missing return」でエラーになる（`TestMissingReturnIsAnError`）。そのため `default: panic(...)` を書き、足し忘れは**実行時に**見つけることになる。網羅性を確かめたければ、標準ではない静的解析ツール（`exhaustive` など）を足す。

### TS ではこう

絞り込みで全部の場合を取り除くと、残りの型は `never`（値が 1 つもない型）になる。`never` 型の引数を取る関数を `default` で呼んでおけば、case を足し忘れたとき、そこに `never` でない値が渡されて**コンパイルエラー**になる。

```ts
export function assertNever(value: never): never {
  throw new Error(`unexpected value: ${JSON.stringify(value)}`);
}

switch (s.status) {
  case "idle": ...
  case "loading": ...
  case "success": ...
  default:
    return assertNever(s); // エラー: s は { status: "error"; ... } で、never ではない
}
```

もう 1 つのやり方は、戻り値の型を書いて `default` を書かないこと。全部の `case` で `return` していれば、TS は `switch` を抜ける道がないと分かるので何も言わない。1 つ足し忘れると「最後まで `return` しない道がある」（TS2366）でエラーになる。[narrowing.ts](../src/03-unions-and-narrowing/narrowing.ts) の `severity` はこの形。

`assertNever` が実行時にも例外を投げるのは、型を無視して入ってきた値（`JSON.parse` の結果など）に備えるため。テストでは `{"status":"cancelled"}` を渡して、`assertNever` で止まることを確かめている。

### 違いと理由

| | Go | TS |
| --- | --- | --- |
| 「どれか 1 つ」 | sealed interface、`iota` の定数 | union 型、判別共用体 |
| 取りうる値の集合 | 型に現れない（`Level(99)` も通る） | 型そのもの |
| 網羅性 | コンパイラは見ない。`default: panic` で実行時に | `never` で、コンパイル時に |
| 足し忘れに気づくのは | テストか本番 | `tsc` |

なぜ Go は網羅性を見ないのか。Go の interface は「開いている」のが基本で、どのパッケージからでも実装を足せる。sealed interface は非公開メソッドを使った慣用句で、言語としては「この interface の実装はこれで全部」という情報を持っていない。`iota` の定数も、ただの整数に名前を付けたもの。Go は言語を小さく保つことを選び、和型（sum type）を入れていない。

TS の union は、型を「値の集合」として扱う TS の考え方から自然に出てくる。`"idle" | "loading"` は 2 つの値からなる集合、`never` は空集合、絞り込みは集合から要素を取り除く操作。集合として持っているので、「全部取り除いたら空になるはず」をコンパイラが確かめられる。

## 読むファイル

- [src/03-unions-and-narrowing/literal.test.ts](../src/03-unions-and-narrowing/literal.test.ts) — リテラル型と union、`enum` の代わり
- [src/03-unions-and-narrowing/narrowing.ts](../src/03-unions-and-narrowing/narrowing.ts)、[narrowing.test.ts](../src/03-unions-and-narrowing/narrowing.test.ts) — `typeof` / `in` / `instanceof`、型ガード、`asserts`
- [src/03-unions-and-narrowing/fetch-state.ts](../src/03-unions-and-narrowing/fetch-state.ts)、[fetch-state.test.ts](../src/03-unions-and-narrowing/fetch-state.test.ts) — 判別共用体のステートマシン、`never` の網羅性チェック
- [go/03-unions-and-narrowing/state.go](../go/03-unions-and-narrowing/state.go)、[state_test.go](../go/03-unions-and-narrowing/state_test.go) — sealed interface、type switch、`iota`
- [go/03-unions-and-narrowing/typecheck_test.go](../go/03-unions-and-narrowing/typecheck_test.go) — 網羅していない switch もコンパイルが通ること

参考:

- [TypeScript Handbook: Narrowing](https://www.typescriptlang.org/docs/handbook/2/narrowing.html)
- [TypeScript 5.5: Inferred Type Predicates](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-5.html#inferred-type-predicates)
- [The Go Programming Language Specification: Type switches](https://go.dev/ref/spec#Type_switches)
- [The Go Programming Language Specification: Terminating statements](https://go.dev/ref/spec#Terminating_statements)
