# 04. ジェネリクス: 型パラメータと制約を Go と比べる

Go も TS も型パラメータを持つ。書き方はよく似ているが、**制約の書き方**（Go は型の集合とメソッド、TS は形）、**推論の強さ**、**実行時に型引数が残るか**が違う。最後に、TS の型の互換性の話（02 章）と型パラメータが組み合わさったときの「変性」の入口を見る。

## 1. 関数・型・クラスの型パラメータ

### やりたいこと

要素の型によらない `first` や `groupBy`、値の型を選べるキャッシュを書く。

### Go ではこう

[go/04-generics/functions.go](../go/04-generics/functions.go):

```go
func First[T any](xs []T) (T, bool) {
	if len(xs) == 0 {
		var zero T
		return zero, false
	}
	return xs[0], true
}

func GroupBy[T any, K comparable](xs []T, keyOf func(T) K) map[K][]T { ... }
```

型（構造体）にも型パラメータを付けられる（[cache.go](../go/04-generics/cache.go) の `Cache[K comparable, V any]`）。マップのキーにする型は `comparable`（`==` で比べられる型）で制約する必要がある。

### TS ではこう

[src/04-generics/functions.ts](../src/04-generics/functions.ts):

```ts
export function first<T>(xs: readonly T[]): T | undefined {
  return xs[0];
}

export function groupBy<T, K>(xs: readonly T[], keyOf: (x: T) => K): Map<K, T[]> { ... }
```

`<T>` を名前のあとに書く。Go の `[T any]` の `any` にあたる制約は、書かなければ「何でもよい」（`unknown`）。

`groupBy` の `K` には制約がない。JS の `Map` はどんな値でもキーにでき、`===`（正確には SameValueZero）で比べるからだ。そのため、**オブジェクトをキーにすると中身ではなく同一性で比べる**（[functions.test.ts](../src/04-generics/functions.test.ts) の「Map のキーは === で比べる」）。Go は構造体のキーをフィールドの値で比べる（[functions_test.go](../go/04-generics/functions_test.go) の `TestStructKeysCompareByValue`）。TS には `comparable` にあたる制約がなく、「中身で比べられるキー」を型で要求する方法もない。

なお ES2024 から `Object.groupBy` が標準にある。こちらはキーを文字列（プロパティ名）にして、ふつうのオブジェクトで返す。

クラスにも型パラメータを付けられる。[src/04-generics/cache.ts](../src/04-generics/cache.ts):

```ts
export class TtlCache<K, V> {
  readonly #entries = new Map<K, Entry<V>>();
  ...
  get(key: K): V | undefined { ... }
  map<U>(f: (value: V) => U): TtlCache<K, U> { ... }
}
```

`map<U>` のように、**メソッドが自分の型パラメータを持つ**こともできる。

#### Go 1.27 のメソッドの型パラメータ

issue を書いた時点の前提は「Go にはメソッドの型パラメータがない」だったが、**Go 1.27 でメソッドも型パラメータを持てるようになった**（リリースノート: "Go 1.27 now supports generic methods: a method declaration may declare its own type parameters."）。このリポジトリの `go.mod` は `go 1.27` なので使える。

```go
func (c *Cache[K, V]) Map[U any](f func(V) U) *Cache[K, U] { ... }
```

1.26 までは、これを `func MapCache[K comparable, V, U any](c *Cache[K, V], f func(V) U) *Cache[K, U]` のようなパッケージ関数として書くしかなかった。

ただし制限がある（[typecheck_test.go](../go/04-generics/typecheck_test.go) で確かめている）。

- **interface のメソッドには型パラメータを書けない**（`interface method must have no type parameters`）
- **型パラメータを持つメソッドは、interface のメソッドを実装しない**

Go の interface は実行時のメソッド表（動的ディスパッチ）で動くので、呼び出し時に型引数が決まるメソッドを表に載せられないからだ。TS では interface に `on<E extends keyof Events>(...)` のような型パラメータ付きのメソッドを書け、クラスはそれを満たす（[emitter.test.ts](../src/04-generics/emitter.test.ts) の最後）。TS の interface は型チェックのためだけのもので、実行時の表を持たない。

## 2. extends による制約

### やりたいこと

型パラメータに「こういう操作ができるもの」という条件を付ける。

### Go ではこう

Go の制約は interface で書き、中身は 2 種類。

- **メソッド**: `interface{ Len() int }`。そのメソッドを持つ型だけ
- **型の集合**: `interface{ ~int | ~int64 | ~float64 }`。列挙した型（`~` はそれを元にした名前付きの型も含む）だけ。集合のどの型でも使える演算子（`+` など）が使えるようになる

```go
type Number interface {
	~int | ~int64 | ~float64
}

func Sum[T Number](xs []T) T {
	var total T
	for _, x := range xs {
		total += x // T の集合のどれでも + が使える
	}
	return total
}
```

**フィールドで制約することはできない**。「`Len` というフィールドを持つ構造体」は書けないので、メソッドを用意する（[functions_test.go](../go/04-generics/functions_test.go) の `word` と `list`）。

### TS ではこう

TS の制約は `extends` のあとに**型（形）**を書く。

```ts
export function longest<T extends { length: number }>(a: T, b: T): T { ... }
longest("go", "rust");        // string には length がある
longest([1, 2, 3], [4]);      // 配列にもある
longest(1, 2);                // エラー: number には length がない

export function pluck<T, K extends keyof T>(xs: readonly T[], key: K): T[K][] { ... }
pluck(users, "name");         // string[]
pluck(users, "email");        // エラー: email は User のキーではない
```

- 形で制約するので、プロパティ（フィールド）で制約できる。02 章の構造的型付けがそのまま使われている
- `K extends keyof T` のように、**ほかの型パラメータを使って制約**できる。`T[K]` は「`T` の `K` プロパティの型」。Go にはキーの名前を型で扱う方法がない

一方、**演算子は制約から使えるようにならない**。

```ts
const sum = <T extends number | bigint>(a: T, b: T) => a + b; // エラー
```

`T` が `number` か `bigint` かは呼ばれるまで決まらず、JS では `1 + 1n` が `TypeError` になるので、TS は `+` を許さない。`typeof` で絞り込めば使える（テストの `add`）。Go の型の集合は「`T` は集合のどれか 1 つに決まる（混ざらない）」ことを前提にしているので、演算子を許せる。

### 違いと理由

| | Go | TS |
| --- | --- | --- |
| 制約の中身 | メソッド、型の集合 | 形（プロパティ、メソッド、ほかの型パラメータ） |
| フィールドで制約 | できない | できる |
| 演算子 | 型の集合で使える | 使えない（絞り込みが要る） |
| キーの名前を扱う | できない | `keyof T`、`T[K]` |
| `==` で比べられる | `comparable` | 制約はない。オブジェクトは同一性で比べる |

## 3. 推論が効く場面と効かない場面

### やりたいこと

呼ぶ側で型引数を書かずに済ませる。

### Go ではこう

Go は関数の引数から型引数を推論する。引数に出てこない型パラメータは推論できず、**コンパイルエラー**になる（`cannot infer T`）。

```go
Empty()        // エラー: cannot infer T
Empty[int]()   // OK
Map[User](users, func(u User) string { return u.Name }) // 一部だけ書いて、残りを推論させられる
```

型にデフォルトの型引数はない（`var _ Box` は `cannot use generic type Box[T any] without instantiation`）。

### TS ではこう

TS も引数から推論するが、推論できなかったときの振る舞いが違う。

```ts
const xs = empty();           // エラーにならず unknown[]
const ns = empty<number>();   // number[]
const ns2: number[] = empty(); // 代入先の型から推論して number[]
```

推論できない型パラメータは**制約（なければ `unknown`）になる**だけで、エラーにはならない。`unknown[]` の値は使おうとした時点でエラーになるので安全側ではあるが、エラーの場所が離れる。

**型引数を書くなら、デフォルト型のないものは全部書く**。`pluck<User>(users, "name")` は「型引数が 2 つ要るのに 1 つ」でエラーになる。後ろの型パラメータにデフォルト型があれば省けるが、省いたものは**デフォルト型で埋まるだけで、推論はされない**。Go は先頭から一部だけ書いて、残りを引数から推論させられる。

**デフォルト型**は書ける。

```ts
export type ApiResponse<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: string };

const r: ApiResponse = ...; // ApiResponse<unknown>
```

#### const 型パラメータ

TS 5.0 から、型パラメータに `const` を付けると、引数を `as const` を付けたように推論する。

```ts
export function routes<const T extends readonly string[]>(paths: T): T { return paths; }

routes(["/users", "/teams"]);             // readonly ["/users", "/teams"]
routesWithoutConst(["/users", "/teams"]); // string[]
```

呼ぶ側に `as const` を書かせずに、リテラル型のまま受け取れる。ルーティングの定義やイベント名の一覧のように、「渡された値そのものを型にしたい」ライブラリで使う。Go の型パラメータは型を受け取るもので、値を型にする仕組み（リテラル型）がそもそもない。

### 違いと理由

| | Go | TS |
| --- | --- | --- |
| 推論できないとき | コンパイルエラー | 制約か `unknown` になる |
| 型引数を一部だけ書く | できる。残りは推論 | デフォルト型のあるものだけ省ける。推論はしない |
| デフォルト型 | ない | ある |
| リテラルのまま推論 | ない | `const` 型パラメータ |

TS が推論に失敗してもエラーにしないのは、JS のコードに後から型を付ける言語として、「型を書かなくても動く」ことを優先しているから。Go は「推論できないなら書け」と明示を求める。

## 4. 例: 型安全なイベントエミッター

### やりたいこと

イベント名ごとに、リスナーが受け取る引数の型を決める。`emit("logout", "u_1", "kicked")` のように型の合わない値を渡したらコンパイルエラーにする。

### TS ではこう

イベント名と引数の型の対応を 1 つの型で書き、`keyof` とインデックスアクセス型で引く。[src/04-generics/emitter.ts](../src/04-generics/emitter.ts):

```ts
export class TypedEmitter<Events extends Record<string, unknown[]>> {
  on<E extends keyof Events>(event: E, listener: (...args: Events[E]) => void): () => void { ... }
  emit<E extends keyof Events>(event: E, ...args: Events[E]): void { ... }
}

type Events = {
  login: [userId: string];
  logout: [userId: string, reason: "timeout" | "manual"];
  tick: [];
};

em.emit("logout", "u_1", "kicked"); // エラー
em.emit("login");                    // エラー: 引数が足りない
em.on("signup", () => {});           // エラー: そんなイベントはない
```

`emit("login", ...)` と呼ぶと `E` が `"login"` に推論され、`...args` の型が `Events["login"]`（`[userId: string]`）に決まる。引数の型を**イベント名という値から**引いている。

### Go ではこう

Go には「文字列の値から型を引く」仕組みがない。代わりに、**型パラメータを持つ値（`Topic[T]`）をイベントの名前として使う**。[go/04-generics/bus.go](../go/04-generics/bus.go):

```go
type Topic[T any] struct{ name string }

func (b *Bus) Subscribe[T any](topic Topic[T], f func(T)) func() {
	...
	b.listeners[topic.name][id] = func(v any) { f(v.(T)) }
	...
}

var loginTopic = NewTopic[string]("login")
b.Publish(loginTopic, "u_1")
```

`Topic[string]` を渡せば `T` が `string` に決まり、リスナーの型も決まる。ただし、中で型の違うリスナーを 1 つのマップに入れるために `func(any)` に包み、呼ぶときに型アサーション（`v.(T)`）で戻している。同じ名前で型の違う `Topic` を作ると、ここで panic する（`TestSameNameDifferentTypePanics`）。TS では `Events` の型 1 つでイベント名と型の対応を決めるので、この食い違いは起きない。

## 5. TS には実行時の型情報がない

### やりたいこと

型引数を使って、実行時に何かをする（型の名前を得る、値を作る）。

### Go ではこう

Go の型引数は実行時にも分かる。

```go
func TypeName[T any]() string { return reflect.TypeFor[T]().String() }
func Zero[T any]() T { var zero T; return zero }

TypeName[User]() // "generics.User"
```

Go のコンパイラは、型引数の「形」（ポインタか、どの大きさか、など）ごとにコードを生成し、型の情報を辞書として関数に渡す。そのため、関数の中から型引数の情報に触れる。

### TS ではこう

TS の型引数は、ほかの型と同じく**実行時には消える**（00 章）。`first<number>` と `first<string>` は同じ 1 つの関数で（`forNumbers === forStrings`）、関数の中から `T` が何だったかを知る方法はない。`new T()` も `typeof T` も書けない。

実行時に型ごとの何かが要るなら、**値として渡す**。

```ts
export function create<T>(ctor: new () => T): T {
  return new ctor();
}

create(Counter); // Counter のインスタンス
```

クラスは実行時にも存在する値（コンストラクタ関数）なので、それを引数で渡し、`T` はそこから推論させる。外から来るデータを型で検証したいときに、型ではなく**スキーマという値**を渡すのも同じ理由（「外から来るデータの検証」の章、[08-runtime-validation.md](08-runtime-validation.md)）。

## 6. 変性（共変・反変）と in / out の入口

### やりたいこと

`Cat` が `Animal` の一種のとき、`Cat[]` を `Animal[]` として、`(a: Animal) => void` を `(c: Cat) => void` として使えるかを知る。

### Go ではこう

**Go の型パラメータを持つ型には、型どうしの互換性が一切ない**（不変）。`Cat` が `Animal` interface を満たしていても、`[]Cat` は `[]Animal` に、`Box[Cat]` は `Box[Animal]` に、`func(Animal)` は `func(Cat)` に代入できない（[typecheck_test.go](../go/04-generics/typecheck_test.go)）。必要なら要素ごとに詰め替える。

### TS ではこう

TS は型どうしに「部分型」（`Cat` は `Animal` の部分型）の関係があり、型パラメータを持つ型の互換性もそこから決まる。[src/04-generics/variance.test.ts](../src/04-generics/variance.test.ts):

- **共変**（covariant）: 「出てくる」位置。`Cat` を返す関数は `Animal` を返す関数として使える
- **反変**（contravariant）: 「入っていく」位置。`Animal` を受け取る関数は `Cat` を受け取る関数として使える。逆はエラー（`strictFunctionTypes`、`strict` に含まれる）

```ts
const greetCat: (c: Cat) => string = greetAnimal; // OK
const speak: (a: Animal) => string = meow;        // エラー: Dog を渡されたら meow できない
```

ただし、TS はここで**健全性を一部あきらめている**。

```ts
const cats: Cat[] = [tama];
const animals: Animal[] = cats; // 通る（配列は共変として扱う）
animals.push(pochi);            // Dog が cats に入る
cats[1]?.meow();                // TypeError
```

配列は読むだけなら共変で安全だが、`push` があるので本当は不変であるべき。TS は「`Cat[]` を `Animal[]` を受け取る関数に渡す」という JS で頻繁に書かれるコードを通すために、これを許している。`readonly Cat[]` にすれば `push` がないので安全になる。

同じ理由で、**メソッド記法**（`{ handle(a: Animal): string }`）で書いた型の引数は、`strictFunctionTypes` でも反変の検査をしない（双変、bivariant）。プロパティ記法（`{ handle: (a: Animal) => string }`）なら検査する。

TS 4.7 から、型パラメータに `in` / `out` を付けて変性を明示できる。

```ts
interface Producer<out T> { get(): T }          // T は出てくるだけ（共変）
interface Consumer<in T> { accept(value: T): string } // T は入っていくだけ（反変）
```

ふだんは TS が使われ方から変性を推定するので書かなくてよい。書くと、宣言と使われ方が食い違ったときにエラーにしてくれるのと、大きな型で推定を省けるので型チェックが速くなる。

### 違いと理由

| | Go | TS |
| --- | --- | --- |
| `[]Cat` → `[]Animal` | できない | できる（健全でない） |
| 関数の引数 | 完全一致 | 反変（メソッド記法は双変） |
| 変性の宣言 | ない（常に不変） | `in` / `out` |

Go は「型パラメータを持つ型はすべて不変」と決めて、変性の問題そのものをなくした。Go の interface への代入は実行時に値を包み直す（型情報とメソッド表を付ける）ので、`[]Cat` をそのまま `[]Animal` として見ることはメモリ上もできない。TS は実行時に何も変わらない（型が消えるだけ）ので、互換性を広く取ることができ、実際の JS のコードに合わせて広めに取っている。

## 読むファイル

- [src/04-generics/functions.ts](../src/04-generics/functions.ts)、[functions.test.ts](../src/04-generics/functions.test.ts) — 関数の型パラメータ、制約、推論、`const` 型パラメータ、デフォルト型、実行時に型がないこと
- [src/04-generics/cache.ts](../src/04-generics/cache.ts)、[cache.test.ts](../src/04-generics/cache.test.ts) — クラスの型パラメータとメソッドの型パラメータ
- [src/04-generics/emitter.ts](../src/04-generics/emitter.ts)、[emitter.test.ts](../src/04-generics/emitter.test.ts) — 型安全なイベントエミッター
- [src/04-generics/variance.test.ts](../src/04-generics/variance.test.ts) — 共変・反変、`in` / `out`
- [go/04-generics/functions.go](../go/04-generics/functions.go)、[functions_test.go](../go/04-generics/functions_test.go) — `comparable`、型の集合、メソッドの制約、`reflect.TypeFor`
- [go/04-generics/cache.go](../go/04-generics/cache.go)、[cache_test.go](../go/04-generics/cache_test.go) — 型パラメータを持つ型、Go 1.27 のメソッドの型パラメータ
- [go/04-generics/bus.go](../go/04-generics/bus.go)、[bus_test.go](../go/04-generics/bus_test.go) — `Topic[T]` で型を結びつけるイベントバス
- [go/04-generics/typecheck_test.go](../go/04-generics/typecheck_test.go) — 推論できない、interface のメソッドに型パラメータは書けない、不変であること

参考:

- [TypeScript Handbook: Generics](https://www.typescriptlang.org/docs/handbook/2/generics.html)
- [TypeScript 4.7: Optional Variance Annotations for Type Parameters](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-4-7.html#optional-variance-annotations-for-type-parameters)
- [TypeScript 5.0: const Type Parameters](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-0.html#const-type-parameters)
- [TSConfig: strictFunctionTypes](https://www.typescriptlang.org/tsconfig/#strictFunctionTypes)
- [Go 1.27 Release Notes](https://go.dev/doc/go1.27)
- [Go: Tutorial: Getting started with generics](https://go.dev/doc/tutorial/generics)
- [The Go Programming Language Specification: Type parameter declarations](https://go.dev/ref/spec#Type_parameter_declarations)
