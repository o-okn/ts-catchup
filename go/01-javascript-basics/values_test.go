package basics

import "testing"

func TestAssignmentCopiesStruct(t *testing.T) {
	p := Point{X: 1, Y: 2}
	q := p
	q.X = 10

	if p.X != 1 {
		t.Errorf("p.X = %d, want 1（代入は構造体のコピー）", p.X)
	}
}

func TestPassByValue(t *testing.T) {
	p := Point{X: 1, Y: 2}
	moved := MoveBy(p, 5)

	if p != (Point{X: 1, Y: 2}) {
		t.Errorf("p = %+v, want unchanged", p)
	}
	if moved != (Point{X: 6, Y: 2}) {
		t.Errorf("moved = %+v, want {X:6 Y:2}", moved)
	}
}

func TestPassPointer(t *testing.T) {
	p := Point{X: 1, Y: 2}
	MoveByPtr(&p, 5)

	if p != (Point{X: 6, Y: 2}) {
		t.Errorf("p = %+v, want {X:6 Y:2}", p)
	}
}

func TestReassignPointerParam(t *testing.T) {
	p := &Point{X: 1, Y: 2}
	r := ResetLocal(p)

	if *p != (Point{X: 1, Y: 2}) {
		t.Errorf("*p = %+v, want unchanged", *p)
	}
	if *r != (Point{}) {
		t.Errorf("*r = %+v, want zero", *r)
	}
}

func TestSliceSharesBackingArray(t *testing.T) {
	a := []int{1, 2, 3}
	b := a
	b[0] = 100

	if a[0] != 100 {
		t.Errorf("a[0] = %d, want 100（スライスは配列への参照を持つ）", a[0])
	}
}

func TestMapIsReference(t *testing.T) {
	m := map[string]int{"a": 1}
	n := m
	n["a"] = 2

	if m["a"] != 2 {
		t.Errorf(`m["a"] = %d, want 2`, m["a"])
	}
}

func TestStringIsImmutableValue(t *testing.T) {
	a := "go"
	b := a
	b += "pher"

	if a != "go" || b != "gopher" {
		t.Errorf("a = %q, b = %q", a, b)
	}
}
