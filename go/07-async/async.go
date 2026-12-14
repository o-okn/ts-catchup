// Package async は 07 章で使うコード。TS の Promise・AbortController・非同期イテレータに
// 当たることを、goroutine・channel・context で書く。
package async

import (
	"context"
	"errors"
	"sync"
	"time"
)

// Sleep は d だけ待つ。ctx が先に終われば ctx の原因（context.Cause）を返す。
// TS の sleep(ms, signal) に当たる。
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

// MapWithConcurrency は items の各要素に fn を適用する。同時に動く fn は limit 個まで。
// 結果は入力の順。1 つでも失敗したら残りをキャンセルし、最初のエラーを返す。
// TS の mapWithConcurrency に当たる。
func MapWithConcurrency[T, R any](ctx context.Context, items []T, limit int, fn func(context.Context, T) (R, error)) ([]R, error) {
	if limit < 1 {
		return nil, errors.New("limit must be positive")
	}
	if err := context.Cause(ctx); err != nil {
		return nil, err
	}

	ctx, cancel := context.WithCancelCause(ctx)
	defer cancel(nil)

	results := make([]R, len(items))
	indexes := make(chan int)
	var wg sync.WaitGroup
	var once sync.Once
	var firstErr error

	for range min(limit, len(items)) {
		wg.Go(func() {
			for i := range indexes {
				if ctx.Err() != nil {
					continue
				}
				r, err := fn(ctx, items[i])
				if err != nil {
					once.Do(func() {
						firstErr = err
						cancel(err)
					})
					continue
				}
				results[i] = r
			}
		})
	}

feed:
	for i := range items {
		select {
		case indexes <- i:
		case <-ctx.Done():
			break feed
		}
	}
	close(indexes)
	wg.Wait()

	if firstErr != nil {
		return nil, firstErr
	}
	if err := context.Cause(ctx); err != nil {
		return nil, err
	}
	return results, nil
}

// Ticker は interval ごとに 1, 2, 3, ... を送る channel を返す。ctx が終わると閉じる。
// TS の ticker（async generator）に当たる。
func Ticker(ctx context.Context, interval time.Duration) <-chan int {
	ch := make(chan int)
	go func() {
		defer close(ch)
		for n := 1; ; n++ {
			if err := Sleep(ctx, interval); err != nil {
				return
			}
			select {
			case ch <- n:
			case <-ctx.Done():
				return
			}
		}
	}()
	return ch
}

// Take は ch から n 個読む。
func Take[T any](ch <-chan T, n int) []T {
	out := make([]T, 0, n)
	if n <= 0 {
		return out
	}
	for v := range ch {
		out = append(out, v)
		if len(out) >= n {
			break
		}
	}
	return out
}

// Fib は CPU を使う処理の例。
func Fib(n int) int {
	if n < 2 {
		return n
	}
	return Fib(n-1) + Fib(n-2)
}
