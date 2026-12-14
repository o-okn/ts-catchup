package readingtsgo

import (
	"cmp"
	"slices"
	"sync"
)

// File は型チェックするファイル。Uses はそのファイルが使う型の名前。
type File struct {
	Name   string
	Weight int
	Uses   []string
}

// Checker は 1 つの型チェッカー。型のキャッシュを自分だけで持ち、ほかの Checker と共有しない。
type Checker struct {
	ID     int
	mu     sync.Mutex
	cache  map[string]string
	Misses int // キャッシュになく、型を作った回数
}

func (c *Checker) resolve(name string) string {
	if t, ok := c.cache[name]; ok {
		return t
	}
	c.Misses++
	t := "type " + name
	c.cache[name] = t
	return t
}

// Check は f を型チェックし、使った型を解決する。同じ Checker を同時に使わないよう、呼び出し側がロックを持つ。
func (c *Checker) Check(f File) []string {
	resolved := make([]string, 0, len(f.Uses))
	for _, name := range f.Uses {
		resolved = append(resolved, c.resolve(name))
	}
	return resolved
}

// Pool は typescript-go の compiler.checkerPool の真似。ファイルを決まった Checker に割り当てる。
type Pool struct {
	Checkers []*Checker
	assigned map[string]*Checker
	files    []File
}

// AssignFunc は、各ファイルを何番の Checker に割り当てるかを返す。
type AssignFunc func(files []File, n int) []int

// RoundRobin は i 番目のファイルを i % n 番の Checker に割り当てる（TypeScript 7.0.2 の割り当て方）。
func RoundRobin(files []File, n int) []int {
	out := make([]int, len(files))
	for i := range files {
		out[i] = i % n
	}
	return out
}

// LightestFirst は重いファイルから順に、そのときいちばん軽い Checker に割り当てる。
// 7.0.2 より後の版は、重さに加えて import のつながりも見て割り当てる。その簡略版。
func LightestFirst(files []File, n int) []int {
	order := make([]int, len(files))
	for i := range order {
		order[i] = i
	}
	slices.SortStableFunc(order, func(a, b int) int { return cmp.Compare(files[b].Weight, files[a].Weight) })

	out := make([]int, len(files))
	loads := make([]int, n)
	for _, i := range order {
		lightest := 0
		for j := range loads {
			if loads[j] < loads[lightest] {
				lightest = j
			}
		}
		loads[lightest] += files[i].Weight
		out[i] = lightest
	}
	return out
}

// NewPool は n 個の Checker を作り（ファイル数より多くは作らない）、assign で files を割り当てる。
func NewPool(files []File, n int, assign AssignFunc) *Pool {
	n = max(min(n, len(files)), 1)
	p := &Pool{assigned: make(map[string]*Checker, len(files)), files: files}
	for i := range n {
		p.Checkers = append(p.Checkers, &Checker{ID: i, cache: map[string]string{}})
	}
	for i, idx := range assign(files, n) {
		p.assigned[files[i].Name] = p.Checkers[idx]
	}
	return p
}

// CheckerFor は name のファイルを担当する Checker を返す。
func (p *Pool) CheckerFor(name string) *Checker { return p.assigned[name] }

// CheckAll は Checker ごとに 1 つの仕事を積み、担当するファイルを順にチェックする。
// 本物（forEachCheckerGroupDo）と同じく Checker の Mutex を取る。ここでは 1 Checker に 1 つの仕事しか積まないので
// ロックがなくても競合しないが、ほかの呼び出し（言語サービスなど）と同じ Checker を取り合う本物に合わせている。
// Checker の中身（cache）は、このロックで「同時に使うのは 1 goroutine だけ」が保証されるので、ロックなしで書ける。
func (p *Pool) CheckAll(wg WorkGroup) map[string][]string {
	results := make([][]string, len(p.files))
	for _, c := range p.Checkers {
		wg.Queue(func() {
			c.mu.Lock()
			defer c.mu.Unlock()
			for i, f := range p.files {
				if p.assigned[f.Name] == c {
					results[i] = c.Check(f)
				}
			}
		})
	}
	wg.RunAndWait()

	out := make(map[string][]string, len(p.files))
	for i, f := range p.files {
		out[f.Name] = results[i]
	}
	return out
}

// TotalMisses は全 Checker で型を作った回数の合計を返す。
func (p *Pool) TotalMisses() int {
	total := 0
	for _, c := range p.Checkers {
		total += c.Misses
	}
	return total
}
