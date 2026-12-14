package readingtsgo

import "sync"

// WorkGroup は typescript-go の core.WorkGroup の真似。仕事を積んで、全部終わるまで待つ。
// 並列版と 1 スレッド版を同じインターフェースで差し替えられる。
type WorkGroup interface {
	Queue(fn func())
	RunAndWait()
}

// NewWorkGroup は singleThreaded が true なら順に実行する WorkGroup を、false なら goroutine で並列に実行する WorkGroup を返す。
func NewWorkGroup(singleThreaded bool) WorkGroup {
	if singleThreaded {
		return &singleThreadedWorkGroup{}
	}
	return &parallelWorkGroup{}
}

type parallelWorkGroup struct {
	wg sync.WaitGroup
}

func (w *parallelWorkGroup) Queue(fn func()) { w.wg.Go(fn) }
func (w *parallelWorkGroup) RunAndWait()     { w.wg.Wait() }

type singleThreadedWorkGroup struct {
	fns []func()
}

func (w *singleThreadedWorkGroup) Queue(fn func()) { w.fns = append(w.fns, fn) }

// RunAndWait は実行中に Queue された仕事も続けて実行する（ファイルを読んで import を見つけたら、その先を積む、という使い方のため）。
func (w *singleThreadedWorkGroup) RunAndWait() {
	for len(w.fns) > 0 {
		fn := w.fns[0]
		w.fns = w.fns[1:]
		fn()
	}
}
