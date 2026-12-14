package basics

import "testing"

func TestMethodValueBindsReceiver(t *testing.T) {
	g := Greeter{Name: "gopher"}
	f := g.Greet

	if got := f(); got != "hello, gopher" {
		t.Errorf("f() = %q", got)
	}
}

func TestMethodValueCopiesValueReceiver(t *testing.T) {
	g := Greeter{Name: "gopher"}
	f := g.Greet
	g.Name = "ferris"

	if got := f(); got != "hello, gopher" {
		t.Errorf("f() = %q, want the receiver at the time f was made", got)
	}
}

func TestMethodValueWithPointerReceiver(t *testing.T) {
	g := &Greeter{Name: "gopher"}
	rename := g.Rename
	rename("ferris")

	if g.Name != "ferris" {
		t.Errorf("g.Name = %q, want ferris", g.Name)
	}
}

func TestMethodExpression(t *testing.T) {
	if got := GreetFunc(Greeter{Name: "gopher"}); got != "hello, gopher" {
		t.Errorf("GreetFunc() = %q", got)
	}
}

func TestMethodValueAsCallback(t *testing.T) {
	g := Greeter{Name: "gopher"}
	apply := func(f func() string) string { return f() }

	if got := apply(g.Greet); got != "hello, gopher" {
		t.Errorf("apply(g.Greet) = %q", got)
	}
}
