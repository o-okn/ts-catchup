package basics

// MakeCounter は呼ぶたびに 1 ずつ増える数を返す関数を作る。
func MakeCounter() func() int {
	count := 0
	return func() int {
		count++
		return count
	}
}

// CapturePerIteration は for の i を捕まえる。Go 1.22 からは周回ごとに別の i になる。
func CapturePerIteration(n int) []func() int {
	var fns []func() int
	for i := 0; i < n; i++ {
		fns = append(fns, func() int { return i })
	}
	return fns
}

// CaptureShared はループの外で宣言した i を捕まえる。全部が同じ i を見る。
func CaptureShared(n int) []func() int {
	var fns []func() int
	var i int
	for i = 0; i < n; i++ {
		fns = append(fns, func() int { return i })
	}
	return fns
}
