# 08. 外から来るデータの検証: 型は実行時に消える

## やりたいこと

API のレスポンス、環境変数、ファイル、ユーザーの入力。プログラムの外から来るデータを、**型どおりの値だと確かめてから**使いたい。

00 章で見たとおり、TS の型は実行時には残らない。`const user: User = JSON.parse(text)` と書いても、`text` の中身は何も検査されない。型は「こうであってほしい」という宣言でしかなく、外から来たデータに対しては嘘をつける。だから、境界で実行時の検査を自分で書くか、スキーマライブラリに任せる必要がある。

## Go ではこう

Go は `json.Unmarshal` が構造体の型を見て読む。**型は検査するが、値は検査しない。**

[go/08-runtime-validation/validation_test.go](../go/08-runtime-validation/validation_test.go) で確かめていること:

| 入力 | `json.Unmarshal` の結果 |
| --- | --- |
| `"age":"sixteen"`（型が違う） | `*json.UnmarshalTypeError` |
| `age` がない | エラーなし。`Age` はゼロ値の `0`。`"age":0` と区別できない |
| `"age":-1`、`"name":""` | エラーなし。範囲は見ない |
| 知らないフィールド `"admin":true` | 黙って捨てる（`Decoder.DisallowUnknownFields` で拒否もできる） |
| `*int` のフィールドがない | `nil`。ないことを区別したいときはポインタにする |

値の検証は、標準ライブラリには仕組みがないので自分で書く。よくあるのは構造体に `Validate() error` を生やし、読んだ直後に呼ぶ形。

[go/08-runtime-validation/repo.go](../go/08-runtime-validation/repo.go) より:

```go
func (r Repo) Validate() error {
	var errs []error
	if r.StargazersCount < 0 {
		errs = append(errs, fmt.Errorf("stargazers_count: %d は負の数", r.StargazersCount))
	}
	if r.Topics == nil {
		errs = append(errs, errors.New("topics: ない"))
	}
	// ...
	return errors.Join(errs...)
}

func DecodeRepo(data []byte) (Repo, error) {
	var r Repo
	if err := json.Unmarshal(data, &r); err != nil {
		return Repo{}, fmt.Errorf("decode repo: %w", err)
	}
	if err := r.Validate(); err != nil {
		return Repo{}, fmt.Errorf("validate repo: %w", err)
	}
	return r, nil
}
```

`errors.Join` で問題をまとめて返すと、1 つ直してはまた落ちる、を繰り返さずに済む。`time.Time` のように `UnmarshalJSON` を持つ型は、読むときに自分で形式を検査する（`"yesterday"` は `*time.ParseError` になる）。

環境変数は全部文字列なので、`strconv.Atoi` や `strconv.ParseBool`、`url.Parse` で 1 つずつ変換する（[config.go](../go/08-runtime-validation/config.go)）。`os.LookupEnv` の形の関数を受け取るようにすると、テストで `map` から引ける。

実務では `github.com/go-playground/validator` のように struct タグ（`validate:"min=0"`）で書くライブラリもよく使われる。ここでは標準ライブラリだけにした。

## TS ではこう

### 型注釈は検証しない

[src/08-runtime-validation/user.ts](../src/08-runtime-validation/user.ts):

```ts
export function parseUserUnchecked(json: string): User {
  return JSON.parse(json);
}
```

`JSON.parse` の戻り値の型は `any`。`any` はどの型にも代入できるので、これは型エラーにならない。テストで確かめると、こうなる。

```ts
const user = parseUserUnchecked('{"name":"gopher","age":"sixteen"}');

expectTypeOf(user.age).toEqualTypeOf<number>(); // 型の上では number
expect(typeof user.age).toBe("string");         // 実際は string
```

Go なら `UnmarshalTypeError` になるところが、TS では素通りして、ずっと後で `user.age.toFixed()` のような所で落ちる。落ちる場所と原因の場所が離れるのが一番困る。

### `unknown` で受けて、絞り込む

`any` の代わりに `unknown` で受けると、検査するまで何もできなくなる。

```ts
export function parseJson(json: string): unknown {
  return JSON.parse(json);
}

export function isUser(value: unknown): value is User {
  return (
    typeof value === "object" &&
    value !== null &&
    "name" in value &&
    typeof value.name === "string" &&
    "age" in value &&
    typeof value.age === "number" &&
    Number.isInteger(value.age) &&
    value.age >= 0
  );
}
```

`value is User` は**型述語**（type predicate）で、「この関数が `true` を返したら `value` は `User` として扱ってよい」と TS に約束する。`typeof`・`!== null`・`in` で 1 段ずつ絞り込んでいるので、`as` は要らない。

ただしこの約束は TS が検査しない。`isUser` の中身が `return true` でも型エラーにはならない。検査の正しさは書いた人の責任で、フィールドが増えるたびに型と型ガードの両方を直す必要がある。これがスキーマライブラリを使う理由になる。

### Zod: スキーマを書き、型はスキーマから導出する

[src/08-runtime-validation/github.ts](../src/08-runtime-validation/github.ts):

```ts
import { z } from "zod";

export const RepoSchema = z.object({
  full_name: z.string().regex(/^[^/]+\/[^/]+$/),
  stargazers_count: z.number().int().nonnegative(),
  topics: z.array(z.string()),
  license: z.object({ spdx_id: z.string() }).nullable(),
  pushed_at: z.iso.datetime(),
});

export type Repo = z.infer<typeof RepoSchema>;
```

向きが Go と逆になっている。Go は**型（構造体）を書き、検証を後から足す**。Zod は**検証（スキーマ）を書き、型を後から導出する**。

- `RepoSchema` は実行時に存在する**値**（オブジェクト）。検査のロジックを持っている
- `z.infer<typeof RepoSchema>` は、その値の型から TS の型を計算する（型レベルプログラミングの章でやった conditional type と mapped type でできている）
- 型とスキーマを二重に書かないので、ずれない。型テストで `Repo` が期待どおりの形になっていることを確かめている

使う側:

```ts
const body: unknown = await res.json();
const parsed = RepoSchema.safeParse(body);
if (!parsed.success) {
  throw new RepoFetchError(`GET ${url}: unexpected response\n${z.prettifyError(parsed.error)}`, {
    cause: parsed.error,
  });
}
return parsed.data; // Repo
```

- `res.json()` の型は `Promise<any>`。`const body: unknown` と受けて、`any` が広がるのを止める
- `parse` は失敗すると例外を投げ、`safeParse` は `{ success: true, data } | { success: false, error }` の判別共用体を返す。エラー処理の章の Result 型と同じ形
- `parse` が返すのは**新しいオブジェクト**で、スキーマにないフィールド（テストの `description`）は落ちる。拒否したいなら `z.strictObject`。Go の `json.Unmarshal` が知らないフィールドを捨てるのと結果は似ているが、Zod は「入力をそのまま信じて型を付ける」のではなく「検査済みの値を組み立て直す」
- 失敗したときは `issues` に、どのパスで何が違ったかが全部入る。Go で `errors.Join` したのと同じく、最初の 1 つで止まらない

テストでは `fetch` を引数で差し替え、`Response.json(body)` で作ったレスポンスを返している。実際の GitHub API は叩かない。

### 環境変数: 入力の型と出力の型が違う

[src/08-runtime-validation/env.ts](../src/08-runtime-validation/env.ts):

```ts
export const ConfigSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  DEBUG: z.stringbool().default(false),
});
```

- `z.coerce.number()` は `Number(input)` で変換してから数値として検査する。Go の `strconv.Atoi` にあたるが、JS の `Number("")` は `0` なので、空文字は「数値でない」ではなく `0` になる（ここでは `min(1)` で弾かれる）
- `z.stringbool()` は `"true"` / `"1"` / `"yes"` / `"on"` などを `true` にする。Go の `strconv.ParseBool` と受け付ける文字列は少し違う（Go は `"yes"` を、Zod は `"t"` を受け付けない）
- `.default()` は値がないとき（`undefined`）に使う

スキーマには入力の型と出力の型がある。`z.infer`（= `z.output`）は出力の型、`z.input` は入力の型。

```ts
expectTypeOf<Config["PORT"]>().toEqualTypeOf<number>();
expectTypeOf<ConfigInput["PORT"]>().toEqualTypeOf<unknown>(); // coerce は何でも受け取る
expectTypeOf<ConfigInput["LOG_LEVEL"]>().toEqualTypeOf<
  "debug" | "info" | "warn" | "error" | undefined // default があるので省略できる
>();
```

Go では「環境変数の文字列」と「変換後の `Config`」は別の型として自分で書くが、Zod では 1 つのスキーマが両方の型を持っている。

`loadConfig` は `process.env` を直接読まず、引数で受け取る。Go で `lookup` 関数を受け取ったのと同じ理由で、テストで差し替えるため。

### Standard Schema: ライブラリをまたぐ共通の入口

TS にはスキーマライブラリがたくさんある（Zod、Valibot、ArkType など）。フォームライブラリや API フレームワークが「スキーマを受け取って検証する」機能を持つとき、ライブラリごとに対応を書くのは大変なので、**どのライブラリのスキーマも満たす最小のインターフェース**が決められた。これが Standard Schema。

中身は、`"~standard"` というプロパティに `version`・`vendor`・`validate` を持つことだけ。[src/08-runtime-validation/standard-schema.ts](../src/08-runtime-validation/standard-schema.ts) に型を写した（仕様が「依存を増やさないよう型をコピーしてよい」としている）。

```ts
export type StandardSchemaV1<Input = unknown, Output = Input> = {
  readonly "~standard": {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (value: unknown) => StandardResult<Output> | Promise<StandardResult<Output>>;
    readonly types?: { readonly input: Input; readonly output: Output } | undefined;
  };
};
```

この型だけに依存する `validate` 関数を書くと、Zod のスキーマも、手で書いたスキーマも同じように渡せる。

```ts
await validate(RepoSchema, value);       // Zod
await validate(nonEmptyString, value);   // 手書き。vendor は "ts-catchup"
await validate(z.array(z.number()), [1]); // 戻り値の value の型は number[]
```

Zod 側は何も import していないのに、`RepoSchema` は `StandardSchemaV1<unknown, Repo>` を満たす（型テストの `toExtend`）。構造的型付けなので、同じ形をしていれば満たす。Go の interface が「宣言しなくても、メソッドがそろえば満たす」のと同じ考え方で、Standard Schema はそれを「メソッド」ではなく「決まった名前のプロパティ」でやっている。

`~standard` という変な名前は、各ライブラリの既存の API とぶつからず、エディタの補完で下の方に並ぶように選ばれた。

## 違いと理由

| | Go | TS |
| --- | --- | --- |
| 読むときの型の検査 | `json.Unmarshal` が構造体の型で検査する | `JSON.parse` は `any` を返し、何も検査しない |
| 欠けたフィールド | ゼロ値（ポインタなら `nil`） | `undefined` のまま。型とずれる |
| 知らないフィールド | 捨てる（拒否もできる） | 残る。Zod の `parse` は落とす |
| 値の検証 | 自分で `Validate()` を書く | スキーマライブラリ（Zod など）か、型ガードを書く |
| 型と検証の関係 | 型が先、検証は後から足す | スキーマが先、型はスキーマから導出する |
| 問題をまとめて返す | `errors.Join` | Zod の `issues` |

なぜこうなっているか。

- **TS には実行時の型情報がないので、型から検査を作れない。** Go の `json.Unmarshal` は `reflect` で構造体のフィールドと型を実行時に調べて読む。TS の型は消えるので、`JSON.parse` が `User` を見て検査する方法がそもそもない。だから逆向きに、実行時に存在する値（スキーマ）を書いて、そこから型を作る。Zod の設計はこの制約から来ている
- **`JSON.parse` が `any` を返すのは歴史的な事情。** TS が最初に出た 2012 年には `unknown` がなかった（3.0 で追加）。いまさら `unknown` に変えると既存のコードが大量に壊れるので、標準の型定義は `any` のまま。だから境界では自分で `unknown` に受け直す
- **型ガードを TS が検査しないのも、型が消えるから。** `value is User` の正しさを確かめるには実行時の値が要る。コンパイラにはそれがないので、書いた人を信じるしかない
- **Go に Standard Schema にあたるものがないのは、必要が薄いから。** Go は検証の多くを型と `json.Unmarshal` が肩代わりし、残りは `Validate() error` という慣習で足りる。TS はスキーマライブラリが乱立し、それぞれが独自の API を持っていたので、共通の入口が必要になった

## 読むファイル

- [src/08-runtime-validation/user.ts](../src/08-runtime-validation/user.ts) — `JSON.parse` と型ガード
- [src/08-runtime-validation/github.ts](../src/08-runtime-validation/github.ts) — Zod で API のレスポンスを検証する
- [src/08-runtime-validation/env.ts](../src/08-runtime-validation/env.ts) — 環境変数を検証する
- [src/08-runtime-validation/standard-schema.ts](../src/08-runtime-validation/standard-schema.ts) — Standard Schema の型と、それを使う関数
- [src/08-runtime-validation/validation.test.ts](../src/08-runtime-validation/validation.test.ts)
- [go/08-runtime-validation/repo.go](../go/08-runtime-validation/repo.go) — `json.Unmarshal` と `Validate()`
- [go/08-runtime-validation/config.go](../go/08-runtime-validation/config.go) — 環境変数を検証する
- [go/08-runtime-validation/validation_test.go](../go/08-runtime-validation/validation_test.go) — `json.Unmarshal` が何を検査し、何を検査しないか

参考:

- [Zod](https://zod.dev/)（`z.infer`、`z.input`、`safeParse`、`z.coerce`、`z.stringbool`）
- [Standard Schema](https://standardschema.dev/)
- [TypeScript Handbook: Narrowing（型述語）](https://www.typescriptlang.org/docs/handbook/2/narrowing.html#using-type-predicates)
- [TypeScript 3.0: The `unknown` type](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-3-0.html#new-unknown-top-type)
- [Go: encoding/json](https://pkg.go.dev/encoding/json)
