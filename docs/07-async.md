# 07. 非同期: Promise とイベントループを goroutine・channel・context と比べる

## やりたいこと

JS がシングルスレッドのまま並行処理をする仕組みを理解する。Go では「重い処理や待ちは goroutine に分け、channel で受け渡し、context で止める」と考える。JS には goroutine もスレッドを分ける仕組みも（基本的には）なく、代わりに**イベントループ**と **Promise** がある。この章では次を確かめる。

- イベントループ、マクロタスクとマイクロタスク。実行順を当てる
- Promise の状態、`async` / `await` の正体
- `Promise.all` / `allSettled` / `race` / `any`
- キャンセル: `AbortController` / `AbortSignal` と Go の `context.Context`
- 並行数の制限（ワーカープール）を TS と Go の両方で書く
- 非同期イテレータ（`for await`）と Go の channel
- CPU を使う処理がイベントループを止めること、Worker Threads の入口

[06-errors.md](06-errors.md) の最後に出た「`await` しないと `catch` をすり抜ける」「受け取らない拒否でプロセスが落ちる」の続きでもある。

## Go ではこう

[go/07-async/async.go](../go/07-async/async.go):

```go
func Sleep(ctx context.Context, d time.Duration) error {
	timer := time.NewTimer(d)
	defer timer.Stop()
	select {
	case <-timer.C:
		return nil
	case <-ctx.Done():
		return context.Cause(ctx)
	}
}
```

- **goroutine** は Go のランタイムが複数の OS スレッドに割り振る軽いスレッド。`time.Sleep` も `http.Get` も**ブロックする**普通の関数として書き、並行にしたいところで `go` を付ける。関数の色（同期か非同期か）は分かれない
- **実行順は決まっていない。** goroutine どうしの順番は毎回変わりうるので、順番が必要なら channel や `sync.WaitGroup` で待つ（`TestOrderNeedsSynchronization`）
- **キャンセルは `context.Context`。** 関数の第 1 引数で受け、`ctx.Done()` を `select` で見る。`context.WithCancelCause` / `WithTimeout` で子を作り、親が止まれば子も止まる
- **CPU を使う処理も他を止めない。** ランタイムが goroutine を途中で切り替える（Go 1.14 からの非同期プリエンプション）ので、計算し続ける goroutine があっても他の goroutine のタイマーは遅れない（`TestCPUBoundDoesNotBlockOthers`）

並行数の制限は、ワーカーの goroutine を `limit` 個立て、channel で仕事を配る。

```go
func MapWithConcurrency[T, R any](ctx context.Context, items []T, limit int,
	fn func(context.Context, T) (R, error)) ([]R, error) {
	ctx, cancel := context.WithCancelCause(ctx)
	defer cancel(nil)
	indexes := make(chan int)
	for range min(limit, len(items)) {
		wg.Go(func() {
			for i := range indexes {
				r, err := fn(ctx, items[i])
				if err != nil {
					once.Do(func() { firstErr = err; cancel(err) }) // 1 つ失敗したら残りを止める
					continue
				}
				results[i] = r
			}
		})
	}
	...
}
```

実務では `golang.org/x/sync/errgroup` の `SetLimit` を使うことが多いが、このリポジトリは標準ライブラリだけなので `sync.WaitGroup`（Go 1.25 の `wg.Go`）と `context.WithCancelCause` で書いた。

値を順に受け取る側は channel で書く。

```go
func Ticker(ctx context.Context, interval time.Duration) <-chan int // 1, 2, 3, ... を送る
got := Take(Ticker(ctx, 100*time.Millisecond), 3)                  // [1 2 3]
```

テストの時間は `testing/synctest`（Go 1.25）で進める。`synctest.Test` の中では時計が仮想になり、すべての goroutine が待ちに入ると時間が一気に進む。`time.Since(start)` がちょうど `100ms` になることまで確かめられる（[async_test.go](../go/07-async/async_test.go)）。

## TS ではこう

### イベントループ: 実行順

JS のコードは 1 本のスレッドで動く。実行中の同期コードが終わるまで、ほかのコードは割り込まない。「あとで実行する」仕事は**キュー**に積まれ、イベントループが 1 つずつ取り出して実行する。キューには 2 種類ある。

- **マクロタスク（タスク）**: `setTimeout` / `setInterval` のコールバック、I/O の完了、イベント。1 回のループで 1 つ取り出す
- **マイクロタスク**: Promise の `then` / `catch` / `finally`、`await` の続き、`queueMicrotask`。**1 つのタスクが終わるたびに、空になるまで全部**実行する

[src/07-async/event-loop.ts](../src/07-async/event-loop.ts):

```ts
log.push("1 sync start");
setTimeout(() => log.push("5 setTimeout (macrotask)"), 0);
Promise.resolve().then(() => log.push("3 then (microtask)"));
queueMicrotask(() => log.push("4 queueMicrotask (microtask)"));
log.push("2 sync end");
```

結果は番号の順。`setTimeout(..., 0)` は「0 ミリ秒後」ではなく「次以降のマクロタスク」で、その前にマイクロタスクがすべて片付く。

Node 独自の `process.nextTick` はもう 1 段ややこしい。nextTick のキューは「マイクロタスクのキューを処理する直前」に空にされるので、**どこから呼んだか**で順番が変わる（テストで両方を確かめた）。

| 呼んだ場所 | 順番 |
| --- | --- |
| マクロタスク（`setTimeout` のコールバックなど）の中 | nextTick → Promise |
| マイクロタスクの中（`await` のあと、ESM のトップレベルなど） | Promise → nextTick |

ESM のモジュールの評価そのものが Promise の中で進むので、`.ts` / `.mjs` のトップレベルで試すと「nextTick が後」になる。Node のドキュメントも、新しいコードでは `queueMicrotask` を使うよう勧めている。

### Promise と async / await の正体

Promise は「あとで決まる値」を表すオブジェクトで、状態は `pending` → `fulfilled`（値）か `rejected`（理由）のどちらかに**一度だけ**変わる。Go で言えば、「値を変数に入れてから `close` する channel」に近い。`close` された channel は何人が何度受け取ってもすぐ返るので、全員が「決着した」ことを知り、値は変数から読む（`sync.Once` で一度だけ値を決めるのにも近い）。値を送るだけの channel は、一度受け取ると値が消えるので Promise とは違う。

- `new Promise((resolve, reject) => { ... })` に渡した関数は**その場で同期的に**実行される（`promiseExecutorIsSync`）。非同期になるのは `then` に渡したコールバックのほう
- `async` 関数は必ず Promise を返す。中の `throw` は拒否になる（[06-errors.md](06-errors.md)）
- `await x` は「`x` が決着したら、続きをマイクロタスクとして実行する」。それまで関数は**呼び出し元に処理を返す**。`x` が Promise でなくても（`await undefined`）一度処理を返す（`awaitYields`）

```ts
export async function awaitYields(log: string[]): Promise<void> {
  log.push("a: before await");
  await undefined;
  log.push("a: after await");
}

const done = awaitYields(log);
log.push("caller continues");
// ["a: before await", "caller continues", "a: after await"]
```

つまり `async` / `await` は、関数を `await` の位置で切り分け、続きを `then` のコールバックとして登録する書き方（構文糖）。スレッドは増えない。Go の goroutine は「ブロックしても他の goroutine が動く」だが、JS は「ブロックしない代わりに、待つ位置で関数を中断して、続きをキューに積む」。

その結果、**関数の色が分かれる**。`await` を使う関数は `async` にする必要があり、その戻り値は Promise なので、呼び出し側も `await` するか `then` でつなぐ。Go では同期の関数と待つ関数の区別がない。

### Promise.all / allSettled / race / any

[src/07-async/sleep.ts](../src/07-async/sleep.ts) の `delayed` / `failAfter` を使い、Vitest のフェイクタイマー（`vi.useFakeTimers()` と `vi.advanceTimersByTimeAsync`）で時間を進めて確かめる。

| | 成功するとき | 失敗するとき | Go で書くなら |
| --- | --- | --- | --- |
| `Promise.all` | 全部成功したら、値の配列 | 最初の失敗で即座に失敗 | `errgroup`（`Wait` が最初のエラー） |
| `Promise.allSettled` | 必ず全部待って `{status, value / reason}` の配列 | 失敗しない | `WaitGroup` + 結果をスライスに集める |
| `Promise.race` | 最初に決着したもの（成功でも失敗でも） | 同左 | `select` で最初の channel を受ける |
| `Promise.any` | 最初に成功したもの | 全部失敗したら `AggregateError` | 成功だけを channel に送り、最初の 1 つを受ける |

大事な違いが 1 つある。**`Promise.all` が失敗しても、残りの処理は止まらない。** テストでは、`failAfter(100)` で `all` が失敗したあとも、`delayed(300)` は 300ms まで動いて完了している。Promise は「結果を受け取る口」にすぎず、処理そのものを止める仕組みを持たない。止めたければ、次の `AbortSignal` を処理に渡す。Go の `errgroup.WithContext` が、最初のエラーで `ctx` をキャンセルするのと同じことを自分でやる必要がある。

### キャンセル: AbortController と context.Context

```ts
export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
```

| Go | TS |
| --- | --- |
| `ctx, cancel := context.WithCancelCause(parent)` | `const controller = new AbortController()` |
| `cancel(err)` | `controller.abort(err)` |
| `ctx.Done()` を `select` で見る | `signal.addEventListener("abort", ...)` / `signal.aborted` |
| `context.Cause(ctx)` | `signal.reason`（省略すると `AbortError` の `DOMException`） |
| `context.WithTimeout(ctx, d)` | `AbortSignal.timeout(ms)`（理由は `TimeoutError`） |
| 親が止まると子も止まる | `AbortSignal.any([parent, AbortSignal.timeout(ms)])` |
| 関数の第 1 引数で渡す慣習 | オプションの `signal` で渡す慣習（`fetch(url, { signal })` など） |

似ているが、違いもある。

- Go の `context` は**親から子へ**の木で、`WithCancel` で子を作る。`AbortSignal` には親子がなく、`AbortSignal.any` で「どれかが止まったら止まる signal」を合成する
- Go では `ctx.Done()` を見るのは受け取った関数の責任で、`select` に書く。TS でも同じく、`signal` を受け取った関数が `abort` イベントを聞いてタイマーを止めたり、`fetch` に渡したりしないと何も止まらない。`sleep` で `clearTimeout` しているのはそのため（テストで `vi.getTimerCount()` が 0 になることを確かめている）
- 止まったときの扱い: Go は `ctx.Err()` / `context.Cause(ctx)` を `error` として返す。TS は Promise を `signal.reason` で拒否する。`signal.throwIfAborted()` は「止まっていたら reason を投げる」

`AbortSignal.timeout` は Node の内部のタイマーを使うので、Vitest のフェイクタイマーでは進まない。この 2 つのテストだけは実時間（10ms）で動かしている。

### 並行数の制限

[src/07-async/pool.ts](../src/07-async/pool.ts):

```ts
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, signal: AbortSignal) => Promise<R>,
  signal?: AbortSignal,
): Promise<R[]> {
  ...
  const controller = new AbortController();
  const inner = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
  const results: R[] = new Array(items.length);
  const queue = items.entries();

  async function worker(): Promise<void> {
    for (const [index, item] of queue) {
      inner.throwIfAborted();
      results[index] = await fn(item, inner);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => worker());
  try {
    await Promise.all(workers);
  } catch (e) {
    controller.abort(e);            // 1 つ失敗したら残りを止める
    await Promise.allSettled(workers);
    throw e;
  }
  return results;
}
```

形は Go 版とほぼ同じ（ワーカーを `limit` 個立て、共有のキューから取る）だが、仕組みが違う。

- **キューは channel でなく、共有のイテレータ。** `items.entries()` が返すイテレータ 1 つを、全ワーカーの `for...of` が取り合う。JS はシングルスレッドで、`next()` の呼び出しが途中で割り込まれることはないので、ロックも channel もいらない。Go で同じことをすればデータ競合になる
- **「同時に動く」の意味が違う。** Go のワーカーは本当に並列に（別のスレッドで）動きうる。TS のワーカーは、`await` で待っている間に他のワーカーが進むだけで、同時に実行されるコードは常に 1 つ。並行数の制限が効くのは「同時に待っている I/O の数」
- **失敗したら残りを止める**のは自分で書く。`Promise.all` が拒否されても他のワーカーは動き続けるので、`controller.abort(e)` で止め、`allSettled` で全員が止まるのを待ってから投げる（待たないと、止まりきる前に呼び出し元に戻り、後片付けの拒否が誰にも受け取られない）

テストはフェイクタイマーで、「最初は 300 と 100 が始まる → 100ms で 100 が終わり 200 が始まる」「同時に動く数は最大 2」「結果は入力の順」「1 つ失敗すると、待っていた 1 は止まり、3 と 4 は始まらない」を確かめている。Go 版も同じ入力で同じことを `synctest` で確かめている。

### 非同期イテレータと channel

[src/07-async/iterate.ts](../src/07-async/iterate.ts):

```ts
export async function* ticker(intervalMs: number, signal: AbortSignal) {
  let n = 0;
  while (!signal.aborted) {
    await sleep(intervalMs, signal).catch(() => undefined);
    if (signal.aborted) return;
    n += 1;
    yield n;
  }
}

export async function take<T>(source: AsyncIterable<T>, n: number): Promise<T[]> {
  const out: T[] = [];
  for await (const v of source) {
    out.push(v);
    if (out.length >= n) break;
  }
  return out;
}
```

`async function*`（非同期ジェネレータ）は、`for await` で 1 つずつ読める値の列を作る。Go で `<-chan int` を返す関数を書き、`for v := range ch` で読むのに見た目は近いが、向きが逆になっている。

- **Go の channel は push 型。** 送る側の goroutine は読む側と独立に動き、バッファが埋まるか受け手がいなければブロックする。止めるには `ctx` を渡し、送る側が `select` で `ctx.Done()` も見る。止め忘れると goroutine がリークする（`synctest.Test` は終わらない goroutine が残ると失敗する）
- **非同期イテレータは pull 型。** 読む側が `next()` を呼んだときだけ、ジェネレータが次の `yield` まで進む。読む側が `break` すると、`for await` がジェネレータの `return()` を呼び、ジェネレータの `finally` が実行される（`fromArray` のテストで、`take(..., 2)` のあと 3 つ目は作られず、`"producer closed"` が記録されることを確かめている）。止め忘れのリークは起きにくい

### CPU を使う処理はイベントループを止める

[src/07-async/cpu.ts](../src/07-async/cpu.ts):

```ts
const fired = new Promise((resolve) => setTimeout(() => resolve(performance.now()), 0));
busyWait(50); // 50ms のあいだ同期のループで CPU を使い続ける
// setTimeout(0) が実行されるのは 50ms 以上あと
```

同期のコードが動いている間、イベントループは次のタスクを取り出せない。サーバーなら、その間ほかのリクエストに一切応答できない。Go のように「ランタイムが途中で切り替える」ことはない。JS が async / await で平気なのは、**待ち時間（I/O）が長く計算が短い**処理に限られる。

CPU を使う処理を逃がす先が **Worker Threads**（`node:worker_threads`）。別のスレッドで別の JS の実行環境（別のイベントループ、別のメモリ）を起動し、メッセージで値をやり取りする。

```ts
export function fibInWorker(n: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./fib-worker.ts", import.meta.url), { workerData: n });
    worker.once("message", (value: unknown) => { ... resolve(value) ... });
    worker.once("error", reject);
    ...
  });
}
```

Node 24 は Worker の中でも `.ts` を type stripping で実行できるので、[fib-worker.ts](../src/07-async/fib-worker.ts) をそのまま渡せる。goroutine と違ってメモリは共有せず（`SharedArrayBuffer` を除く）、値は構造化複製でコピーされる。起動も goroutine よりずっと重いので、「1 リクエストに 1 Worker」ではなく、少数の Worker をプールして使う。

## 違いと理由

| | Go | TS（Node） |
| --- | --- | --- |
| 並行の単位 | goroutine（複数の OS スレッドで並列に動く） | Promise（1 本のスレッドで、待ちの間に切り替わる） |
| 待つ書き方 | ブロックする普通の関数 | `async` / `await`（関数の色が分かれる） |
| 切り替わる場所 | どこでも（ランタイムが決める） | `await` の位置だけ |
| 共有データ | `sync.Mutex` / channel が要る | 同期コードの途中では割り込まれないので要らない |
| キャンセル | `context.Context` | `AbortSignal` |
| 値の列 | channel（push 型） | 非同期イテレータ（pull 型） |
| CPU を使う処理 | 他の goroutine は止まらない | イベントループが止まる。Worker Threads に逃がす |
| テストで時間を進める | `testing/synctest` | `vi.useFakeTimers()` |

なぜこうなっているか。

- **JS はブラウザの UI のための言語だった。** ブラウザでは、DOM を触るのは 1 本の UI スレッドだけという前提で作られていた。複数のスレッドから DOM を触れるようにすると、ロックが必要になり、Web ページの作者にそれを求めるのは現実的でなかった。そこで「1 本のスレッドで、イベントが来たらコールバックを呼ぶ」モデルになった。Node はこのモデルをサーバーに持ち込み、I/O をすべて非同期にすることで、スレッドを増やさずに多数の接続を捌けるようにした
- **コールバック → Promise → async / await と積み重なった。** 最初はコールバックで書き、入れ子が深くなる問題（コールバック地獄）を Promise（ES2015）が値として扱えるようにし、async / await（ES2017）が同期のように書けるようにした。どれも同じ 1 本のスレッドの上の書き方の違いで、モデルそのものは変わっていない。マイクロタスクが「タスクごとに全部」実行されるのは、Promise の続きをなるべく早く、ただし今の同期コードを割り込まずに実行するため
- **Go は最初から並行を言語に入れた。** Go は「サーバーを書く言語」として作られ、goroutine と channel（CSP）を言語の中心に置いた。ランタイムが軽いスレッドを OS スレッドに割り振り、ブロックする関数を書いても他が止まらないので、関数の色を分ける必要がない。代わりに、共有データには競合があり、`-race` や `sync` で守る必要がある
- **キャンセルは両方とも後から足された。** Go の `context` は Go 1.7（2016）で標準に入り、慣習として第 1 引数で渡すようになった。JS の `AbortController` はもともと `fetch` を止めるためにブラウザに入り（2017〜）、のちに Node にも入って、`signal` を渡す慣習が広がった。`AbortSignal.any` / `AbortSignal.timeout` が揃ったのはさらに後（Node 20 前後）で、Go の `context` に近いことがやっとできるようになった

## 読むファイル

TS:

- [src/07-async/event-loop.ts](../src/07-async/event-loop.ts) — 実行順、`await` が処理を返すこと、`process.nextTick`
- [src/07-async/sleep.ts](../src/07-async/sleep.ts) — `AbortSignal` で止まる `sleep`
- [src/07-async/pool.ts](../src/07-async/pool.ts) — 並行数の制限
- [src/07-async/iterate.ts](../src/07-async/iterate.ts) — 非同期ジェネレータと `for await`
- [src/07-async/cpu.ts](../src/07-async/cpu.ts)、[src/07-async/fib-worker.ts](../src/07-async/fib-worker.ts) — イベントループを止める処理と Worker Threads
- [src/07-async/async.test.ts](../src/07-async/async.test.ts) — フェイクタイマーで時間を進めるテスト

Go:

- [go/07-async/async.go](../go/07-async/async.go) — `Sleep`、`MapWithConcurrency`、`Ticker`
- [go/07-async/async_test.go](../go/07-async/async_test.go) — `testing/synctest` で時間を進めるテスト

参考:

- [MDN: Using promises](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Using_promises)、[In depth: Microtasks and the JavaScript runtime environment](https://developer.mozilla.org/en-US/docs/Web/API/HTML_DOM_API/Microtask_guide/In_depth)
- [MDN: AbortSignal](https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal)、[for await...of](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Statements/for-await...of)
- [Node.js: process.nextTick() と queueMicrotask()](https://nodejs.org/docs/latest-v24.x/api/process.html#when-to-use-queuemicrotask-vs-processnexttick)、[Worker threads](https://nodejs.org/docs/latest-v24.x/api/worker_threads.html)
- [Vitest: Fake timers](https://vitest.dev/guide/mocking/timers)
- [Go: context](https://pkg.go.dev/context)、[testing/synctest](https://pkg.go.dev/testing/synctest)
