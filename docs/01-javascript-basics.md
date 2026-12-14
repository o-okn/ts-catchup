# 01. JavaScript の土台: 値と参照、クロージャ、this、プロトタイプ、等価性

TS の型は実行時には消える（[00 章](00-overview.md)）。実行されるのは JS なので、変数に何が入り、関数が何を捕まえ、`this` が何を指すかは、すべて JS の規則で決まる。型の話に入る前に、その規則を Go と並べて確かめる。

この章のコードは TS の型をほとんど使わない。テストの期待値が、そのまま「JS ではこう動く」の説明になっている。

## 1. 値と参照

### やりたいこと

関数に値を渡したとき、関数の中で書き換えたら呼び出し元に見えるのかを知る。

### Go ではこう

Go は**すべて値渡し**。構造体を代入したり関数に渡したりすると、フィールドごとコピーされる。呼び出し元を書き換えたければ、ポインタを渡すと**自分で**決める。

[go/01-javascript-basics/values.go](../go/01-javascript-basics/values.go):

```go
func MoveBy(p Point, dx int) Point { // コピーを受け取る
	p.X += dx
	return p
}

func MoveByPtr(p *Point, dx int) { // アドレスを受け取る
	p.X += dx
}
```

ただし、スライスとマップは「中身への参照を持つ小さな値」なので、代入しても中身は共有される（[values_test.go](../go/01-javascript-basics/values_test.go) の `TestSliceSharesBackingArray`、`TestMapIsReference`）。

### TS ではこう

JS の値は 2 種類しかない。

- **プリミティブ**: `string`、`number`、`bigint`、`boolean`、`undefined`、`null`、`symbol`。不変で、代入するとコピーされる（不変なので、コピーされたのか共有されたのかを区別する方法がない）
- **オブジェクト**: それ以外すべて（配列、関数、`Date`、`Map`、クラスのインスタンス）。変数に入っているのはオブジェクトへの参照で、代入しても関数に渡しても参照がコピーされるだけ

[src/01-javascript-basics/values.ts](../src/01-javascript-basics/values.ts):

```ts
export function moveBy(p: Point, dx: number): void {
  p.x += dx; // 呼び出し元のオブジェクトが変わる
}

export function resetLocal(p: Point): Point {
  let local = p;
  local = { x: 0, y: 0 }; // local が別のオブジェクトを指すようになるだけ
  return local;
}
```

[values.test.ts](../src/01-javascript-basics/values.test.ts) より:

```ts
const p: Point = { x: 1, y: 2 };
const q = p;
q.x = 10;
expect(p.x).toBe(10); // 同じオブジェクト

const p: Point = { x: 1, y: 2 };
p.y = 20; // const でも書き換えられる
```

`const` は「この変数に別のものを入れ直さない」という約束で、指している先のオブジェクトを不変にするものではない。オブジェクトを不変にする `Object.freeze` も 1 段目しか凍らせない（テストの最後）。

### 違いと理由

| | Go | JS / TS |
| --- | --- | --- |
| 構造体・オブジェクトの代入 | 中身ごとコピー | 参照のコピー（共有） |
| 呼び出し元を書き換えたい | ポインタを渡す | 何もしなくても書き換わる |
| 書き換えさせたくない | 値で渡す | コピーを渡す（下の「コピー」）か、`readonly` 型で防ぐ（02 章） |
| 選べるか | 値かポインタかを型で選ぶ | 選べない。オブジェクトは常に参照 |

JS は「値か参照か」を書き手に選ばせない。オブジェクトはヒープに置き、ガベージコレクタが管理する、という前提で作られた言語だからだ。Go は構造体をスタックに置いたりそのまま配列に並べたりできるように、値として扱うのを基本にし、共有したいときだけポインタを使わせる。

Go のプログラマが注意したいのは、**JS には「構造体をコピーして渡す」がない**こと。Go の感覚で `func f(p Point)` と同じつもりで `function f(p: Point)` を書くと、呼び出し元のオブジェクトを書き換えてしまう。

## 2. let / const / ブロックスコープとクロージャ

### やりたいこと

関数が外側の変数を捕まえたとき、捕まえているのは「値」なのか「変数」なのかを知る。特に、ループの中で作った関数がループ変数をどう見るか。

### Go ではこう

[go/01-javascript-basics/closures.go](../go/01-javascript-basics/closures.go):

```go
func CapturePerIteration(n int) []func() int {
	var fns []func() int
	for i := 0; i < n; i++ {
		fns = append(fns, func() int { return i })
	}
	return fns
}
```

Go 1.22 から、`for i := ...` の `i` は**周回ごとに新しい変数**になった。上の関数が返す関数を呼ぶと `0, 1, 2` が返る。1.21 までは `i` は 1 つで、全部が最後の値 `3` を返していた（`go.mod` の `go` の版で切り替わる。このリポジトリは 1.27）。ループの外で `var i int` と宣言すれば、今でも 1 つの変数を共有する（`CaptureShared`）。

### TS ではこう

[src/01-javascript-basics/closures.ts](../src/01-javascript-basics/closures.ts):

```ts
for (let i = 0; i < n; i++) {
  fns.push(() => i); // 0, 1, 2
}

for (var i = 0; i < n; i++) {
  fns.push(() => i); // 3, 3, 3
}
```

- `let` / `const` は**ブロックスコープ**。`for (let i ...)` は周回ごとに新しい `i` を作る（Go 1.22 以降と同じ）
- `var` は**関数スコープ**。ブロックの中で宣言しても関数全体で 1 つの変数になり、全部の関数が最後の値を見る（Go 1.21 までと同じ）
- `let` でもループの外で宣言すれば 1 つを共有する（`captureSharedLet`）

`let` には TDZ（Temporal Dead Zone）もある。宣言より前に読むと `ReferenceError` になる（[closures.test.ts](../src/01-javascript-basics/closures.test.ts) の最後）。Go では宣言より前の変数はコンパイルエラーなので、実行時に起きるのが JS らしいところ。

### 違いと理由

両方とも、クロージャは**値ではなく変数そのもの**を捕まえる。`makeCounter` が呼ぶたびに増えるのは、`count` という変数を共有しているからで、Go の `MakeCounter` も同じ。違うのは「ループ変数が 1 つか、周回ごとか」だけで、ここは両言語が同じ道をたどった。

- JS は最初 `var` しかなく、ループの中でコールバックを作ると全部が最後の値を見る、というバグが定番だった。ES2015 で `let` / `const` を足し、`for (let ...)` を周回ごとの束縛にした。`var` の意味は互換性のため変えられないので、両方が残っている
- Go も同じバグが定番で、goroutine にループ変数を渡すときに `i := i` と書くのが慣用句だった。Go 1.22 でループ変数の意味そのものを変え、`go.mod` の版で古い意味と切り替えられるようにした

今の TS では `var` は使わない（Biome の `noInnerDeclarations` も、ブロックの中の `var` を誤解を招くとして止める）。`const` を基本にし、再代入するものだけ `let` にする。

## 3. this の決まり方、アロー関数、class の正体

### やりたいこと

メソッドの中から自分自身（レシーバ）を参照する。

### Go ではこう

Go のレシーバは**メソッドの定義で決まる**。`g.Greet` と書いてメソッドを関数として取り出すと（メソッド値）、そのときの `g` が関数にくっついたままになる。

[go/01-javascript-basics/methods_test.go](../go/01-javascript-basics/methods_test.go):

```go
g := Greeter{Name: "gopher"}
f := g.Greet
g.Name = "ferris"
f() // "hello, gopher"（値レシーバなので、f を作った時点の g のコピー）
```

ポインタレシーバなら、取り出した関数は同じ `*Greeter` を指し続ける（`TestMethodValueWithPointerReceiver`）。`Greeter.Greet` と書けば、レシーバを第 1 引数に取る普通の関数になる（メソッド式）。どちらにしても、**呼び出し方によってレシーバが変わることはない**。

### TS ではこう

JS の `this` は**呼び出し方で決まる**。メソッドは「オブジェクトのプロパティに入っている関数」にすぎず、`obj.method()` と呼んだときに限り `this` が `obj` になる。

[src/01-javascript-basics/this.ts](../src/01-javascript-basics/this.ts):

```ts
export class Greeter {
  name: string;
  constructor(name: string) {
    this.name = name;
  }
  greet(): string {
    return `hello, ${this.name}`;
  }
  greetArrow = (): string => `hello, ${this.name}`;
}
```

[this.test.ts](../src/01-javascript-basics/this.test.ts) より:

```ts
const g = new Greeter("gopher");
g.greet(); // "hello, gopher"

const f = g.greet;
f(); // TypeError: this は undefined

const other = { name: "ferris", greet: g.greet };
other.greet(); // "hello, ferris"（this は other）

g.greet.bind(g)(); // "hello, gopher"（bind で固定）
["a"].map(g.greet); // TypeError（コールバックに渡すと this を失う）
```

`this` を固定する方法は 3 つ。

- `bind(obj)`: `this` を固定した新しい関数を作る
- アロー関数: アロー関数は自分の `this` を持たず、**定義した場所**の `this` を使う。クラスのフィールドに `greetArrow = () => ...` と書くと、コンストラクタの中で作られるので `this` はそのインスタンスに固定される。Go のメソッド値に一番近い
- 呼ぶ側で包む: `["a"].map(() => g.greet())`

関数の型に `this` を書くこともできる（`function nameOf(this: { name: string })`）。これは型注釈なので実行時には消え、TS に「`this` がこの形でない呼び方」をエラーにさせるためだけにある。

#### class の正体はプロトタイプ

`class` は ES2015 で入った構文で、中身は**コンストラクタ関数とプロトタイプ**。

```ts
typeof Greeter; // "function"
Object.getPrototypeOf(g) === Greeter.prototype; // true
Object.hasOwn(g, "greet"); // false。greet は Greeter.prototype にある
new Greeter("a").greet === new Greeter("b").greet; // true。全インスタンスで 1 つ
```

`g.greet` を読むと、JS はまず `g` 自身のプロパティを探し、なければ `g` のプロトタイプ（`Greeter.prototype`）、さらにその先（`Object.prototype`）と**鎖をたどって**探す。`g.toString` が使えるのは `Object.prototype` まで行って見つかるから。

一方、`greetArrow` のようなフィールドは**インスタンスごとに作られる**（`Object.hasOwn(a, "greetArrow")` が `true`、`a.greetArrow !== b.greetArrow`）。`this` が固定される代わりに、インスタンスの数だけ関数ができる。

### 違いと理由

| | Go | JS / TS |
| --- | --- | --- |
| レシーバ / this が決まるとき | メソッドを定義したとき | 呼び出したとき（`obj.f()` の `obj`） |
| メソッドを取り出すと | レシーバがくっついたまま（メソッド値） | `this` を失う。`bind` かアロー関数で固定する |
| メソッドのある場所 | 型に属する（型のメソッドセット） | プロトタイプというオブジェクトに属する |
| 継承 | ない（埋め込みで委譲） | プロトタイプの鎖をたどる |

なぜ JS の `this` は動的なのか。JS では関数は普通の値で、どのオブジェクトのプロパティにも入れられる。1 つの関数を複数のオブジェクトで共有し（プロトタイプ）、呼ばれたときにどのオブジェクトから呼ばれたかで振る舞いを変える、という作りにするには、`this` を呼び出し時に決めるしかない。クラスベースの言語にある「型に属するメソッド」はなく、`class` 構文もこの上にかぶせた見た目にすぎない。

ESM（このリポジトリの `.ts` はすべて ESM）とクラスの中は strict モードなので、`this` を失った関数では `this` が `undefined` になり、プロパティを読んだ時点で `TypeError` になる。strict でない古い JS では `this` がグローバルオブジェクトになり、エラーにならずに `window.name` を読む、という分かりにくいバグになっていた。

Go のメソッドは「レシーバを第 1 引数に取る関数」で、どの型のメソッドかはコンパイル時に決まる。動的にしたいところ（どの型か分からない値を扱う）は interface が受け持つ。

## 4. 等価性、null と undefined、truthy / falsy、?? と ?.

### やりたいこと

「値が同じか」「値が入っていないか」を判定する。

### Go ではこう

- `==` は型が同じものどうしでしか書けない。構造体はフィールドごとに比べ、ポインタはアドレスを比べる（[equality_test.go](../go/01-javascript-basics/equality_test.go) の `TestStructEqualityComparesFields`）。スライスやマップは `==` で比べられない（コンパイルエラー）
- 「値が入っていない」を表す特別な値はない。宣言した変数は必ず**ゼロ値**（`0`、`""`、`false`、`nil`）で始まる。`nil` はポインタ・スライス・マップ・チャネル・関数・interface にしかない
- 0 と「未指定」を区別したければ、ポインタにして `nil` を「未指定」にするか、`v, ok := m[k]` のように `ok` を返す

[go/01-javascript-basics/defaults.go](../go/01-javascript-basics/defaults.go):

```go
func PortOrDefault(port int) int { // 0 を「未指定」とみなす。0 番は指定できない
	if port == 0 {
		return 8080
	}
	return port
}

func PortOf(c Config) (int, bool) { // 途中が nil かどうかを 1 段ずつ確かめる
	if c.Server == nil || c.Server.Port == nil {
		return 0, false
	}
	return *c.Server.Port, true
}
```

### TS ではこう

[src/01-javascript-basics/equality.test.ts](../src/01-javascript-basics/equality.test.ts) で確かめていること:

**`==` と `===`**

```ts
0 == "";    // true（"" が数値 0 に変換される）
0 == "0";   // true
"" == "0";  // false（両方文字列なので変換せず比べる）。== は推移的ですらない
x == null;  // x が null か undefined なら true。== で唯一よく使われる形
{ x: 1 } === { x: 1 }; // false。オブジェクトは同じものかどうかを比べる
NaN === NaN; // false。Number.isNaN か Object.is で調べる
```

`===` は型が違えば変換せずに `false`。基本は `===` を使う（Biome の `noDoubleEquals` も `== null` 以外の `==` を止める）。なお TS は `0 === ""` のような**型が重ならない比較をコンパイルエラーにする**ので、テストでは `unknown` 型の変数を通して比べている。

**`null` と `undefined`**

JS には「値がない」が 2 つある。

- `undefined`: 代入していない変数、ないプロパティ、`return` のない関数の戻り値。言語が自動で入れる「まだない」
- `null`: プログラマが明示的に入れる「ない」

`typeof null` は `"object"`（初期の実装のバグがそのまま仕様になった）。`JSON.stringify` は `undefined` のプロパティを消し、`null` は残す。「プロパティがない」と「プロパティはあるが値が `undefined`」は `in` で区別できる。

**truthy / falsy**

`if (x)` や `!x` で偽として扱われるのは `false`、`0`、`-0`、`0n`、`""`、`null`、`undefined`、`NaN` の 8 つだけ。それ以外はすべて真で、空の配列 `[]`、空のオブジェクト `{}`、文字列の `"0"` や `"false"` も真になる。

**`??` と `?.`**

[src/01-javascript-basics/defaults.ts](../src/01-javascript-basics/defaults.ts):

```ts
export function portWithOr(port?: number): number {
  return port || 8080; // port が 0 でも 8080 になる
}

export function portWithNullish(port?: number): number {
  return port ?? 8080; // null / undefined のときだけ 8080
}

export function portOf(config: Config): number | undefined {
  return config.server?.port; // server がなければ undefined
}
```

`||` は左が falsy なら右を使うので、`0` や `""` を「未指定」と取り違える。`??` は `null` と `undefined` のときだけ右を使う。`?.` は途中が `null` / `undefined` ならそこで止まって `undefined` を返す。`?.` なしで `config.server.port` と書くと、`server` がないとき `TypeError` になる（TS は `strict` なので、これをコンパイルエラーにしてくれる）。

### 違いと理由

| | Go | JS / TS |
| --- | --- | --- |
| 比較 | `==` だけ。型が違えばコンパイルエラー | `==`（型変換あり）と `===`（なし） |
| 構造体 / オブジェクトの比較 | フィールドを比べる | 同じオブジェクトかどうか。中身の比較は自分で書く |
| 値がない | ない。ゼロ値で始まる | `undefined` と `null` |
| 0 と「未指定」を分ける | ポインタ、`ok`、`*int` | `undefined` を「未指定」にして `??` |
| 途中が nil かもしれない | `if x != nil` を重ねる | `?.` |
| 条件式 | `bool` だけ | 何でも書ける（truthy / falsy） |

なぜこうなっているか。

- **`==` の型変換**は、初期の JS が「HTML のフォームから来た文字列 `"1"` を数値の `1` と比べてもうまく動く」ことを優先したため。後から `===` を足したが、`==` の意味は互換性のため変えられない
- **`null` と `undefined` が 2 つある**のは、Java にならって `null` を入れたうえで、「変数を宣言しただけ」「プロパティがない」を表す値として `undefined` も作ったため。Go はゼロ値という考え方で「未初期化」そのものをなくした。JS には「すべての変数に型ごとのゼロ値を入れる」ための型の情報がない
- **`??` と `?.`**は ES2020 で入った。`||` で既定値を入れる書き方が広まり、`0` や `""` で誤動作するバグが多かったため

Go には `??` や `?.` に対応するものはない。Go では値がないことを型で表す（ポインタにする、`ok` を返す）ので、`nil` かどうかは `if` で明示的に確かめる。

## 5. 配列・オブジェクトのコピー

### やりたいこと

オブジェクトを複製して、元を変えずに書き換える。

### Go ではこう

構造体の代入はコピーだが**浅い**。値のフィールドはコピーされ、スライス・ポインタ・マップのフィールドは同じものを指す（[copy_test.go](../go/01-javascript-basics/copy_test.go) の `TestStructAssignmentIsShallow`）。汎用の深いコピーは標準ライブラリにないので、必要なら型ごとに書く。

[go/01-javascript-basics/copy.go](../go/01-javascript-basics/copy.go):

```go
func (u User) Clone() User {
	c := u
	c.Tags = slices.Clone(u.Tags)
	if u.Address != nil {
		a := *u.Address
		c.Address = &a
	}
	c.Meta = maps.Clone(u.Meta)
	return c
}
```

### TS ではこう

[src/01-javascript-basics/copy.test.ts](../src/01-javascript-basics/copy.test.ts) で確かめていること:

```ts
const c = { ...u };          // 浅いコピー。c.address は u.address と同じもの
const rows2 = [...rows];     // 配列も浅い。要素のオブジェクトは共有
const c2 = { ...u, address: { ...u.address, city: "Osaka" } }; // 変える段まで作り直す
const deep = structuredClone(u); // 深いコピー。Date、Map、循環参照も扱える
```

`structuredClone` は Node 17 から使えるグローバル関数で、もとはワーカーとの間でデータを受け渡すための「構造化複製」アルゴリズムを外に出したもの。そのため、受け渡せないものは扱えない。

- **関数はコピーできない**（`DataCloneError`）。アロー関数のフィールドを持つ `Greeter` のインスタンスもコピーできない
- **クラスのインスタンスはプロトタイプを失う**。`structuredClone(new Money(100))` は `{ amount: 100 }` というただのオブジェクトになり、`format` メソッドはなくなる

ここで型が嘘をつく。`structuredClone` の型は `<T>(value: T) => T` なので、戻り値は `Money` 型のまま（テストで `expectTypeOf(c).toEqualTypeOf<Money>()` を確かめている）。TS の型からは、実行時にプロトタイプが落ちることは分からない。

`JSON.parse(JSON.stringify(x))` でのコピーも昔から使われるが、`Date` は文字列に、`undefined` のプロパティは消え、`Map` は `{}` になる。今は `structuredClone` を使う。

### 違いと理由

| | Go | JS / TS |
| --- | --- | --- |
| 代入 | 浅いコピー | コピーしない（参照を共有） |
| 浅いコピー | 代入、`slices.Clone`、`maps.Clone` | スプレッド `{ ...o }`、`[...a]` |
| 深いコピー | 型ごとに書く | `structuredClone`（関数・プロトタイプは扱えない） |

Go は型の情報が実行時にもあるが、ポインタの循環や、コピーしてはいけないもの（`sync.Mutex` など）があるので、汎用の深いコピーを標準にしていない。JS の `structuredClone` は「データとして送れるもの」に限って深いコピーを提供する。どちらの言語でも、**何がコピーされ何が共有されるか**は自分で把握している必要がある。

## イベントループについて

README の章の表では、この章に「イベントループの入口」を挙げているが、Promise・async/await と一緒に非同期の章（07）で扱う。ここでは「JS は 1 本のスレッドで動き、テストのコードは上から順に同期的に実行される」とだけ押さえておけば十分。

## 読むファイル

- [src/01-javascript-basics/values.ts](../src/01-javascript-basics/values.ts)、[values.test.ts](../src/01-javascript-basics/values.test.ts) — 値と参照
- [src/01-javascript-basics/closures.ts](../src/01-javascript-basics/closures.ts)、[closures.test.ts](../src/01-javascript-basics/closures.test.ts) — クロージャとループ変数、TDZ
- [src/01-javascript-basics/this.ts](../src/01-javascript-basics/this.ts)、[this.test.ts](../src/01-javascript-basics/this.test.ts) — `this`、アロー関数、プロトタイプ
- [src/01-javascript-basics/defaults.ts](../src/01-javascript-basics/defaults.ts)、[equality.test.ts](../src/01-javascript-basics/equality.test.ts) — 等価性、`null` / `undefined`、truthy / falsy、`??` / `?.`
- [src/01-javascript-basics/copy.test.ts](../src/01-javascript-basics/copy.test.ts) — 浅いコピー、`structuredClone`
- [go/01-javascript-basics/](../go/01-javascript-basics/) — 同じ観点の Go（`values.go`、`closures.go`、`methods.go`、`defaults.go`、`copy.go` とそれぞれのテスト）

参考:

- [MDN: Closures](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Closures)
- [MDN: this](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/this)
- [MDN: Inheritance and the prototype chain](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Inheritance_and_the_prototype_chain)
- [MDN: Equality comparisons and sameness](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Equality_comparisons_and_sameness)
- [MDN: structuredClone()](https://developer.mozilla.org/en-US/docs/Web/API/Window/structuredClone)
- [Go blog: Fixing For Loops in Go 1.22](https://go.dev/blog/loopvar-preview)
- [The Go Programming Language Specification: Method values](https://go.dev/ref/spec#Method_values)
