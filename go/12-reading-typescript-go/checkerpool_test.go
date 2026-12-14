package readingtsgo

import (
	"maps"
	"slices"
	"sync/atomic"
	"testing"
)

var poolFiles = []File{
	{Name: "lib.d.ts", Weight: 10, Uses: []string{"Array", "String"}},
	{Name: "a.ts", Weight: 4, Uses: []string{"Array", "User"}},
	{Name: "b.ts", Weight: 3, Uses: []string{"Array", "User"}},
	{Name: "c.ts", Weight: 3, Uses: []string{"String"}},
	{Name: "d.ts", Weight: 2, Uses: []string{"Array"}},
}

func assignment(p *Pool) map[string]int {
	got := map[string]int{}
	for _, f := range poolFiles {
		got[f.Name] = p.CheckerFor(f.Name).ID
	}
	return got
}

func loads(p *Pool) []int {
	out := make([]int, len(p.Checkers))
	for _, f := range poolFiles {
		out[p.CheckerFor(f.Name).ID] += f.Weight
	}
	return out
}

func TestRoundRobin(t *testing.T) {
	p := NewPool(poolFiles, 2, RoundRobin)
	want := map[string]int{"lib.d.ts": 0, "a.ts": 1, "b.ts": 0, "c.ts": 1, "d.ts": 0}
	if got := assignment(p); !maps.Equal(got, want) {
		t.Errorf("assignment = %v, want %v", got, want)
	}
	// 重さを見ないので偏る
	if got := loads(p); !slices.Equal(got, []int{15, 7}) {
		t.Errorf("loads = %v, want [15 7]", got)
	}
}

func TestLightestFirst(t *testing.T) {
	p := NewPool(poolFiles, 2, LightestFirst)
	// 重い順に、そのとき軽い方へ: lib(10)→0, a(4)→1, b(3)→1, c(3)→1, d(2)→0
	want := map[string]int{"lib.d.ts": 0, "a.ts": 1, "b.ts": 1, "c.ts": 1, "d.ts": 0}
	if got := assignment(p); !maps.Equal(got, want) {
		t.Errorf("assignment = %v, want %v", got, want)
	}
	if got := loads(p); !slices.Equal(got, []int{12, 10}) {
		t.Errorf("loads = %v, want [12 10]", got)
	}
}

func TestNewPoolClampsCheckerCount(t *testing.T) {
	if n := len(NewPool(poolFiles, 100, RoundRobin).Checkers); n != len(poolFiles) {
		t.Errorf("checkers = %d, want %d (ファイル数より多くは作らない)", n, len(poolFiles))
	}
	if n := len(NewPool(poolFiles, 0, RoundRobin).Checkers); n != 1 {
		t.Errorf("checkers = %d, want 1", n)
	}
}

func TestCheckAllSameResultParallelOrNot(t *testing.T) {
	single := NewPool(poolFiles, 4, RoundRobin).CheckAll(NewWorkGroup(true))
	parallel := NewPool(poolFiles, 4, RoundRobin).CheckAll(NewWorkGroup(false))
	if !maps.EqualFunc(single, parallel, slices.Equal) {
		t.Errorf("single = %v\nparallel = %v", single, parallel)
	}
	if got := single["a.ts"]; !slices.Equal(got, []string{"type Array", "type User"}) {
		t.Errorf("a.ts = %v", got)
	}
}

func TestCheckersDoNotShareCache(t *testing.T) {
	one := NewPool(poolFiles, 1, RoundRobin)
	one.CheckAll(NewWorkGroup(false))
	// Array, String, User を 1 回ずつ
	if got := one.TotalMisses(); got != 3 {
		t.Errorf("1 checker: misses = %d, want 3", got)
	}

	four := NewPool(poolFiles, 4, RoundRobin)
	four.CheckAll(NewWorkGroup(false))
	// 各 checker が自分のキャッシュで同じ型を作り直すので、合計は増える
	if got := four.TotalMisses(); got <= 3 {
		t.Errorf("4 checkers: misses = %d, want > 3", got)
	}
}

func TestWorkGroupRunsQueuedDuringRun(t *testing.T) {
	for _, singleThreaded := range []bool{true, false} {
		wg := NewWorkGroup(singleThreaded)
		var count atomic.Int32
		wg.Queue(func() {
			count.Add(1)
			// 実行中に見つけた仕事を積む（import をたどるのと同じ形）
			wg.Queue(func() { count.Add(1) })
		})
		wg.RunAndWait()
		if got := count.Load(); got != 2 {
			t.Errorf("singleThreaded=%v: count = %d, want 2", singleThreaded, got)
		}
	}
}
