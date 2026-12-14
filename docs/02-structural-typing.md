# 02. 型の基本と構造的型付け

Go の型は**名前**で区別される。`type UserID string` と `type OrderID string` は中身が同じでも別の型で、混ぜればコンパイルエラーになる。TS の型は**形**で区別される。中身が同じなら、名前が違っても同じ型として扱う。この章では、この違いがどこに現れ、どこで困り、どう補うかを見る。

## 1. 型推論と、型注釈を書く場所

### やりたいこと

型注釈をどこまで書くか決める。

### Go ではこう

Go は `:=` で変数の型を推論するが、**関数の引数と戻り値には必ず型を書く**。推論は「右辺の型をそのまま使う」だけで、使い方から逆に型を決めることはない。

```go
n := 3            // int
s := "info"       // string
const c = "info"  // 型なしの定数。使う場所で型が決まる
```

### TS ではこう

TS も変数の型は右辺から推論するが、推論の結果が「どれくらい広い型か」に規則がある。[src/02-structural-typing/inference.test.ts](../src/02-structural-typing/inference.test.ts):

```ts
const fixed = "info";   // 型は "info"（リテラル型）。再代入できないので値は 1 つに決まる
let changing = "info";  // 型は string。あとで別の文字列を入れるかもしれない

const o = { level: "info", retries: 3 };          // { level: string; retries: number }
const c = { level: "info", retries: 3 } as const; // { readonly level: "info"; readonly retries: 3 }
```

オブジェクトのプロパティは後から書き換えられるので、`const` の変数に入れても広い型（`string`）になる。`as const` は「書き換えないので、いちばん狭い型にして」という指示で、`readonly` も付く。

関数では、戻り値の型は本体から推論される。引数の型は、**渡す先が決まっていれば文脈から推論される**（`points.map((p) => length(p))` の `p` は `Point`）。Go にはない、使われ方から型を決める推論。

書く場所と書かない場所の目安:

- **書く**: 関数の引数（推論しようがない。書かないと `strict` の `noImplicitAny` でエラー）、export する関数の戻り値（実装を変えたときに戻り値の型が勝手に変わるのを防ぐ。このリポジトリのコードはそうしている）、空の配列や `null` で始める変数
- **書かない**: ローカル変数、コールバックの引数。推論に任せたほうが読みやすく、型を書き間違える余地もない

### 違いと理由

Go の型なしの定数（`const c = "info"`）と TS のリテラル型は似ている。どちらも「値が 1 つに決まっているので、使う場所に合わせられる」。違うのは、TS のリテラル型は**型として名前を付けて使える**こと。`"debug" | "info"` のような union を作れるのはこのため（03 章）。

TS が「使われ方から型を決める」推論を持つのは、JS ではコールバックを渡す書き方があふれていて、毎回引数の型を書かせると型注釈だらけになるから。

## 2. object 型、interface と type

### やりたいこと

オブジェクトの形に名前を付ける。

### Go ではこう

Go では `type Point struct { X, Y float64 }` で**新しい型**を作る。interface はメソッドの集まりを表し、構造体の形は表さない。

### TS ではこう

TS ではオブジェクトの形に名前を付ける方法が 2 つある。[src/02-structural-typing/shapes.ts](../src/02-structural-typing/shapes.ts):

```ts
export interface Point {
  x: number;
  y: number;
}

export type Vec = {
  x: number;
  y: number;
};
```

`Point` と `Vec` は**同じ型**（`expectTypeOf<Point>().toEqualTypeOf<Vec>()` が通る）。`type` は新しい型を作るのではなく、型に別名を付けるだけ。`interface` も同じで、Go の `type Point struct` と違って新しい型を作らない。

違いは次のところに出る（[interface-and-type.test.ts](../src/02-structural-typing/interface-and-type.test.ts)）。

| | `interface` | `type` |
| --- | --- | --- |
| 表せるもの | オブジェクトの形だけ | 何でも（union、タプル、関数、`string` の別名、mapped type など） |
| 同じ名前で 2 回宣言 | 合体する（宣言のマージ） | エラー |
| 拡張 | `extends`。プロパティの型がぶつかると**宣言の時点でエラー** | `&`（交差型）。ぶつかったプロパティは黙って `never` になる |

```ts
interface Box { width: number }
interface Box { height: number } // Box は { width; height } になる

interface Conflicting extends Base { id: number } // Base の id は string なのでエラー
type Intersected = { id: string } & { id: number }; // エラーにならず、id が never
```

宣言のマージは、ライブラリの型を外から足すためにある（`Window` にプロパティを足す、など）。自分のコードで意図せず同じ名前を 2 回使うと、黙って合体してしまう。

使い分け: TypeScript Handbook は「`type` の機能が要るまでは `interface`」を勧めている。`extends` の衝突を宣言時に教えてくれること、エラーメッセージに名前で出ること、型チェッカーが `interface` の関係をキャッシュできて速いことが理由。一方で、union を書くために `type` は必ず要るので、「オブジェクトの形は `interface`、それ以外は `type`」と分けるか、`type` にそろえるかはチームの好みで分かれる。このリポジトリでは両方を使う。

## 3. 構造的型付け: 名前ではなく形で互換性が決まる

### やりたいこと

ある型を期待する関数に、別の型の値を渡せるかどうかを知る。

### Go ではこう

Go は 2 つの規則を使い分けている。

- **構造体などの名前付きの型は、名前で区別する（nominal）。** `Point` と `Vec` は同じフィールドでも別の型で、`Length(v)` はコンパイルエラー。`Point(v)` と明示的に変換すれば渡せる
- **interface は形（メソッドの集まり）で満たす（structural）。** `Gopher` に `Name() string` があれば、`implements` と書かなくても `Named` を満たす

[go/02-structural-typing/types_test.go](../go/02-structural-typing/types_test.go):

```go
v := Vec{X: 3, Y: 4}
Length(Point(v)) // 変換が要る

for _, n := range []Named{Gopher{name: "gopher"}, Ferris{name: "ferris"}} {
	Label(n) // implements の宣言なしで Named として渡せる
}
```

コンパイルが通らないことは、普通のテストでは確かめられない。そこで [typecheck_test.go](../go/02-structural-typing/typecheck_test.go) では、標準ライブラリの `go/types`（`go vet` などが使う型チェッカー）にソースの文字列を渡して、エラーになることを確かめている。TS の `@ts-expect-error` の代わり。

```go
{"same fields, different names", `var _ Point = Vec{X: 1}`, "cannot use"},
{"OrderID to UserID", `var o OrderID = "o_1"; var _ UserID = o`, "cannot use"},
```

### TS ではこう

TS は**すべての型を形で比べる**。Go の interface の規則を、構造体にも、プリミティブの別名にも、クラスにも当てはめるイメージ。[structural.test.ts](../src/02-structural-typing/structural.test.ts):

```ts
const v: Vec = { x: 3, y: 4 };
length(v); // Point を期待する関数に Vec を渡せる。変換はいらない

const user = { name: "gopher", age: 16 };
label(user); // Named は { name: string }。余分な age があってもよい

const f: Ferris = new Gopher("gopher"); // 別のクラスでも、形が同じなら入る
f instanceof Ferris; // false。実行時にはもちろん Gopher のまま
```

関数の型も形で比べる。引数の少ない関数は、引数の多い関数の型に代入できる（`(value) => ...` を `(value, index) => ...` として使える）。JS では余分な引数を渡しても無視されるので、安全だからだ。Go の関数型は引数の数と型が完全に一致しないと代入できない。

例外が 1 つある。**`#` で始まる private フィールド（や `private` 修飾子）を持つクラスは、同じ宣言から来たものとしか互換にならない**。`Money` と `Points` は形が同じでも、`#brand` が別物なので代入できない。

### 違いと理由

| | Go | TS |
| --- | --- | --- |
| 構造体 / オブジェクト型 | 名前で区別。変換が要る | 形で比べる |
| interface | 形（メソッド）で満たす | 形（プロパティとメソッド）で満たす |
| `type X Y` / `type X = Y` | 新しい型を作る | 別名を付けるだけ |
| 実行時の型 | 残る（`n.(Ferris)` で調べられる） | 残らない。`instanceof` はプロトタイプを見るだけ |

なぜ TS は形で比べるのか。

- **JS のコードがもともと形で動いている。** JS ではオブジェクトリテラル `{ x: 1, y: 2 }` をその場で作って渡すのが普通で、どのクラスから作ったかを気にしない（ダックタイピング）。既存の JS に型を付けるには、名前でなく形で比べるしかない
- **型が実行時に残らない。** 名前で区別しても、実行時に名前を確かめる手段がない。Go は実行時にも型の名前を持っていて（00 章の `reflect`）、名前で区別する意味がある

Go が構造体を名前で区別するのは、`type Celsius float64` と `type Fahrenheit float64` を混ぜないように、**同じ表現でも意味が違うもの**を型で分けたいから。TS ではこの守りがなくなるので、必要なら次の「ブランド型」で作る。

## 4. 余分なプロパティのチェック

### やりたいこと

`{ verbose: true }` を `{ verbos: true }` と打ち間違えたら、コンパイラに気づいてほしい。

### Go ではこう

Go の構造体リテラルに存在しないフィールドを書くと、どこで書いても必ずコンパイルエラー（`unknown field`）。型が名前で決まっているので、「余分なフィールドを持つ別の型」を代入する場面そのものがない。

### TS ではこう

構造的型付けでは「プロパティが多い分には代入できる」ので、打ち間違えたプロパティは「余分なプロパティ」として通ってしまうはず。そこで TS は、**オブジェクトリテラルをその場で渡したときだけ**、余分なプロパティをエラーにする（excess property check）。

```ts
label({ name: "gopher", age: 16 });  // エラー: age は Named にない

const user = { name: "gopher", age: 16 };
label(user);                         // 通る
```

その場で書いたリテラルは、ほかのどこからも参照されていない。だから余分なプロパティは**確実に捨てられる**ことが分かり、打ち間違いの可能性が高い。一方、変数に入れた値はほかの場所で `age` を使っているかもしれないので、構造的型付けの規則どおりに通す。これが「一部の場面でだけ効く」理由。

もう 1 つ、**全部のプロパティが省略可能な型**（weak type）には、共通のプロパティが 1 つもない値は変数経由でも入らない。

```ts
type Options = { verbose?: boolean; retries?: number };

const typo = { verbos: true };
const opts: Options = typo;           // エラー: 共通のプロパティがない

const typo2 = { retries: 3, verbos: true };
const opts2: Options = typo2;         // 通る。verbos は見逃される
```

全部が省略可能な型は、何もしなければ「どんなオブジェクトでも入る」型になってしまうので、この規則で守っている。

### 違いと理由

TS の excess property check は、構造的型付けの「多い分にはよい」規則への**後付けの例外**で、規則として一貫しているわけではない。打ち間違いを捕まえる実用のために、「その場のリテラル」という確実に安全な場面に絞って入れた。Go はそもそも名前で型を比べるので、この問題が起きない。

## 5. ブランド型

### やりたいこと

`UserID` と `OrderID` を、どちらも文字列のまま、混ぜたらコンパイルエラーにしたい。

### Go ではこう

`type UserID string` と書くだけでよい。名前付きの型なので、`OrderID` や `string` の変数は入らない（[typecheck_test.go](../go/02-structural-typing/typecheck_test.go)）。ただし、**型なしの定数**は入る（`var _ UserID = "u_1"` は通る）。

[go/02-structural-typing/types.go](../go/02-structural-typing/types.go):

```go
type UserID string

func ParseUserID(s string) (UserID, error) {
	if !userIDPattern.MatchString(s) {
		return "", fmt.Errorf("user id %q: %w", s, ErrInvalidID)
	}
	return UserID(s), nil
}
```

### TS ではこう

`type UserID = string` は別名にすぎず、`string` と区別されない。そこで、**実行時には存在しない目印のプロパティ**を型にだけ足して、形を変える。[src/02-structural-typing/brand.ts](../src/02-structural-typing/brand.ts):

```ts
declare const userIdBrand: unique symbol;
export type UserID = string & { readonly [userIdBrand]: true };

function isUserID(s: string): s is UserID {
  return /^u_[0-9a-z]+$/.test(s);
}

export function parseUserID(s: string): UserID {
  if (!isUserID(s)) {
    throw new Error(`invalid user id: ${s}`);
  }
  return s; // isUserID で UserID に絞り込まれている
}
```

- `unique symbol` は「この宣言だけの、ほかと重ならない symbol 型」。`declare const` なので値は作られず、型の世界にしかない
- `string & { [userIdBrand]: true }` は「文字列で、かつ目印を持つもの」。ふつうの `string` は目印を持たないので入らない。`OrderID` は別の目印なので入らない
- `UserID` は `string` としてそのまま使える（`id.toUpperCase()`）

ブランド型の値を作るには「この `string` は `UserID` だ」とコンパイラに伝える必要がある。よく見る書き方は `s as UserID` だが、このリポジトリでは `as` を使わない。代わりに**ユーザー定義の型ガード**（`s is UserID` を返す関数、03 章で詳しく）で検査し、検査を通った値だけが `UserID` に絞り込まれるようにした。こうすると「`UserID` を作るには検査を通るしかない」ことが型で保証され、Go の `ParseUserID` と同じ形になる。

[brand.test.ts](../src/02-structural-typing/brand.test.ts) で確かめていること:

```ts
findOrders("u_42");          // エラー: string は UserID ではない
findOrders(parseOrderID("o_1")); // エラー: OrderID は UserID ではない
typeof parseUserID("u_42");  // "string"。実行時はただの文字列
```

Go と違って、リテラル `"u_42"` も直接は渡せない。必ず `parseUserID` を通す。

### 違いと理由

| | Go | TS |
| --- | --- | --- |
| 書き方 | `type UserID string` | `string & { readonly [brand]: true }` |
| 値の作り方 | `UserID(s)` で変換 | 型ガードか `as` |
| リテラルを直接入れる | 型なしの定数なら入る | 入らない |
| 実行時 | 別の型として残る（`%T` で `UserID`） | ただの `string` |

TS のブランド型は、構造的型付けの上で名前による区別を**まねる**ための慣用句で、言語の機能ではない。型が実行時に残らないので、目印も実行時には何もない。Go では名前による区別が言語の基本で、何もしなくても手に入る。

## 6. readonly と as const

### やりたいこと

設定オブジェクトを、作ったあとに書き換えられないようにする。

### Go ではこう

Go には `readonly` も `const` な構造体もない。`const` は数値・文字列・真偽値の定数にしか使えない。書き換えさせたくないものは、**フィールドを非公開にしてメソッド経由でしか読めないようにし、スライスはコピーを返す**。

```go
type Settings struct {
	level string
	tags  []string
}

func (s Settings) Tags() []string { return append([]string(nil), s.tags...) }
```

列挙の代わりには定数を並べる（`LevelDebug = "debug"` など）。値の集合を型で表す方法は Go にはない。

### TS ではこう

[src/02-structural-typing/config.ts](../src/02-structural-typing/config.ts):

```ts
export const levels = ["debug", "info", "warn", "error"] as const;
export type Level = (typeof levels)[number]; // "debug" | "info" | "warn" | "error"

export type Settings = {
  readonly level: Level;
  readonly tags: readonly string[];
};
```

- `readonly` のプロパティに代入すると型エラー。`readonly string[]` には `push` がない
- `as const` は配列を `readonly ["debug", "info", "warn", "error"]` というタプル型にする。`(typeof levels)[number]` で要素の union を取り出せるので、**値の一覧と型を 1 か所で書ける**
- 変えたいときは `{ ...s, tags: [...s.tags, tag] }` で新しいオブジェクトを作る

[readonly.test.ts](../src/02-structural-typing/readonly.test.ts) では、`readonly` の限界も確かめている。

```ts
// @ts-expect-error level は readonly
s.level = "debug";
expect(s.level).toBe("debug"); // 型エラーでも実行すれば書き換わる

const frozen: { readonly x: number } = { x: 1 };
const mutable: { x: number } = frozen; // エラーにならない
mutable.x = 2;
expect(frozen.x).toBe(2);

Object.isFrozen(levels); // false。as const は実行時に何もしない
```

### 違いと理由

| | Go | TS |
| --- | --- | --- |
| 書き換えを防ぐ | 非公開フィールド + メソッド + コピー | `readonly`（型だけ）、`Object.freeze`（実行時、浅い） |
| 値の一覧を型にする | できない。定数を並べる | `as const` + `(typeof xs)[number]` |
| 守りの強さ | 実行時も守られる | コンパイル時だけ。抜け道がある |

`readonly` は型の注釈なので、実行時には消える。さらに、`readonly` なプロパティを持つ型は `readonly` でない型に**代入できてしまう**（配列は `readonly string[]` → `string[]` を止めるが、プロパティは止めない）。これは TS が健全性（soundness）より既存コードとの互換性を選んだ結果で、`readonly` を厳密にすると、`readonly` を付けていない大量の既存の型と組み合わせられなくなる。

Go は可視性（大文字・小文字）で守るので、パッケージの外からはどうやっても書き換えられない。その代わり、毎回コピーを返すコストを払う。TS の `readonly` は「うっかり書き換える」のを防ぐ道具で、悪意や型の抜け道まで防ぐものではない。

## 読むファイル

- [src/02-structural-typing/inference.test.ts](../src/02-structural-typing/inference.test.ts) — 型推論
- [src/02-structural-typing/shapes.ts](../src/02-structural-typing/shapes.ts)、[interface-and-type.test.ts](../src/02-structural-typing/interface-and-type.test.ts) — `interface` と `type`
- [src/02-structural-typing/structural.test.ts](../src/02-structural-typing/structural.test.ts) — 構造的型付け、余分なプロパティのチェック
- [src/02-structural-typing/brand.ts](../src/02-structural-typing/brand.ts)、[brand.test.ts](../src/02-structural-typing/brand.test.ts) — ブランド型
- [src/02-structural-typing/config.ts](../src/02-structural-typing/config.ts)、[readonly.test.ts](../src/02-structural-typing/readonly.test.ts) — `readonly`、`as const`
- [go/02-structural-typing/types.go](../go/02-structural-typing/types.go)、[types_test.go](../go/02-structural-typing/types_test.go) — 名前付きの型、暗黙の interface、`type UserID string`、非公開フィールドで守る
- [go/02-structural-typing/typecheck_test.go](../go/02-structural-typing/typecheck_test.go) — `go/types` でコンパイルエラーになることを確かめる

参考:

- [TypeScript Handbook: Object Types](https://www.typescriptlang.org/docs/handbook/2/objects.html)
- [TypeScript Handbook: Everyday Types（Differences Between Type Aliases and Interfaces）](https://www.typescriptlang.org/docs/handbook/2/everyday-types.html#differences-between-type-aliases-and-interfaces)
- [TypeScript Handbook: Type Compatibility](https://www.typescriptlang.org/docs/handbook/type-compatibility.html)
- [The Go Programming Language Specification: Assignability](https://go.dev/ref/spec#Assignability)
- [Go: go/types](https://pkg.go.dev/go/types)
