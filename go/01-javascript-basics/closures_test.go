package basics

import (
	"slices"
	"testing"
)

func call(fns []func() int) []int {
	var got []int
	for _, f := range fns {
		got = append(got, f())
	}
	return got
}

func TestCounterCapturesVariable(t *testing.T) {
	next := MakeCounter()
	next()
	next()

	if got := next(); got != 3 {
		t.Errorf("next() = %d, want 3", got)
	}

	other := MakeCounter()
	if got := other(); got != 1 {
		t.Errorf("other() = %d, want 1", got)
	}
}

func TestLoopVariablePerIteration(t *testing.T) {
	if got, want := call(CapturePerIteration(3)), []int{0, 1, 2}; !slices.Equal(got, want) {
		t.Errorf("got %v, want %v", got, want)
	}
}

func TestLoopVariableShared(t *testing.T) {
	if got, want := call(CaptureShared(3)), []int{3, 3, 3}; !slices.Equal(got, want) {
		t.Errorf("got %v, want %v", got, want)
	}
}
