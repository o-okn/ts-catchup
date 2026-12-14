package async

import (
	"context"
	"errors"
	"slices"
	"sync"
	"sync/atomic"
	"testing"
	"testing/synctest"
	"time"
)

// goroutine の実行順は決まっていない。決めたいときは channel や WaitGroup で待つ。
func TestOrderNeedsSynchronization(t *testing.T) {
	var mu sync.Mutex
	var log []string
	var wg sync.WaitGroup
	for _, s := range []string{"a", "b", "c"} {
		wg.Go(func() {
			mu.Lock()
			defer mu.Unlock()
			log = append(log, s)
		})
	}
	wg.Wait()
	slices.Sort(log) // 順番は毎回変わりうるので並べ替えてから比べる
	if !slices.Equal(log, []string{"a", "b", "c"}) {
		t.Errorf("log = %v", log)
	}
}

func TestSleepCancel(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		stop := errors.New("stop")
		ctx, cancel := context.WithCancelCause(t.Context())
		go func() {
			time.Sleep(100 * time.Millisecond)
			cancel(stop)
		}()
		start := time.Now()
		if err := Sleep(ctx, time.Second); !errors.Is(err, stop) {
			t.Errorf("Sleep() = %v, want stop", err)
		}
		if got := time.Since(start); got != 100*time.Millisecond {
			t.Errorf("elapsed = %v, want 100ms", got)
		}
	})
}

func TestSleepTimeout(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		ctx, cancel := context.WithTimeout(t.Context(), 10*time.Millisecond)
		defer cancel()
		if err := Sleep(ctx, time.Second); !errors.Is(err, context.DeadlineExceeded) {
			t.Errorf("Sleep() = %v, want DeadlineExceeded", err)
		}
	})
}

func TestMapWithConcurrencyLimit(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		var running, maxRunning atomic.Int32
		got, err := MapWithConcurrency(t.Context(), []int{300, 100, 200, 100, 50}, 2,
			func(ctx context.Context, ms int) (int, error) {
				n := running.Add(1)
				for {
					m := maxRunning.Load()
					if n <= m || maxRunning.CompareAndSwap(m, n) {
						break
					}
				}
				defer running.Add(-1)
				if err := Sleep(ctx, time.Duration(ms)*time.Millisecond); err != nil {
					return 0, err
				}
				return ms * 2, nil
			})
		if err != nil {
			t.Fatal(err)
		}
		if want := []int{600, 200, 400, 200, 100}; !slices.Equal(got, want) {
			t.Errorf("results = %v, want %v", got, want)
		}
		if maxRunning.Load() != 2 {
			t.Errorf("max running = %d, want 2", maxRunning.Load())
		}
	})
}

func TestMapWithConcurrencyCancelsOnError(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		failed := errors.New("2 failed")
		var started, aborted sync.Map
		start := time.Now()
		_, err := MapWithConcurrency(t.Context(), []int{1, 2, 3, 4}, 2,
			func(ctx context.Context, n int) (int, error) {
				started.Store(n, true)
				if n == 2 {
					time.Sleep(50 * time.Millisecond)
					return 0, failed
				}
				if err := Sleep(ctx, time.Second); err != nil {
					aborted.Store(n, true)
					return 0, err
				}
				return n, nil
			})
		if !errors.Is(err, failed) {
			t.Errorf("err = %v, want %v", err, failed)
		}
		if got := time.Since(start); got != 50*time.Millisecond {
			t.Errorf("elapsed = %v, want 50ms", got)
		}
		if _, ok := aborted.Load(1); !ok {
			t.Error("item 1 was not aborted")
		}
		for _, n := range []int{3, 4} {
			if _, ok := started.Load(n); ok {
				t.Errorf("item %d started after the failure", n)
			}
		}
	})
}

func TestTicker(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		ctx, cancel := context.WithCancel(t.Context())
		got := Take(Ticker(ctx, 100*time.Millisecond), 3)
		cancel()
		synctest.Wait() // Ticker の goroutine が終わるのを待つ（残っていれば synctest.Test が失敗する）
		if !slices.Equal(got, []int{1, 2, 3}) {
			t.Errorf("Take() = %v", got)
		}
		if got := Take(make(chan int), -1); len(got) != 0 {
			t.Errorf("Take(-1) = %v, want empty", got)
		}
	})
}

// goroutine は複数の OS スレッドで動き、ランタイムが途中で切り替える（非同期プリエンプション）ので、
// CPU を使い続ける goroutine があっても、他の goroutine のタイマーは遅れない。
func TestCPUBoundDoesNotBlockOthers(t *testing.T) {
	stop := make(chan struct{})
	defer close(stop)
	go func() {
		for {
			select {
			case <-stop:
				return
			default:
				Fib(20)
			}
		}
	}()

	start := time.Now()
	time.Sleep(5 * time.Millisecond)
	if elapsed := time.Since(start); elapsed > 100*time.Millisecond {
		t.Errorf("Sleep(5ms) took %v", elapsed)
	}
}

func TestFib(t *testing.T) {
	if got := Fib(25); got != 75025 {
		t.Errorf("Fib(25) = %d, want 75025", got)
	}
}
