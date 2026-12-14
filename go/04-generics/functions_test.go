package generics

import (
	"slices"
	"testing"
)

type User struct {
	ID   int
	Name string
	Team string
}

var users = []User{
	{ID: 1, Name: "gopher", Team: "api"},
	{ID: 2, Name: "ferris", Team: "web"},
	{ID: 3, Name: "duke", Team: "api"},
}

func TestFirst(t *testing.T) {
	if u, ok := First(users); !ok || u.Name != "gopher" {
		t.Errorf("First() = %v, %v", u, ok)
	}
	if _, ok := First([]string{}); ok {
		t.Error("First(empty) should be false")
	}
}

func TestGroupBy(t *testing.T) {
	byTeam := GroupBy(users, func(u User) string { return u.Team })
	ids := func(us []User) []int { return Map(us, func(u User) int { return u.ID }) }

	if got := ids(byTeam["api"]); !slices.Equal(got, []int{1, 3}) {
		t.Errorf("api = %v", got)
	}
	if got := ids(byTeam["web"]); !slices.Equal(got, []int{2}) {
		t.Errorf("web = %v", got)
	}
}

func TestStructKeysCompareByValue(t *testing.T) {
	type key struct{ Odd bool }
	byOdd := GroupBy([]int{1, 2, 3}, func(n int) key { return key{Odd: n%2 == 1} })

	if got := byOdd[key{Odd: true}]; !slices.Equal(got, []int{1, 3}) {
		t.Errorf("odd = %v（構造体のキーは中身で比べる）", got)
	}
}

type word string

func (w word) Len() int { return len(w) }

type list []int

func (l list) Len() int { return len(l) }

func TestLongest(t *testing.T) {
	if got := Longest(word("go"), word("rust")); got != "rust" {
		t.Errorf("Longest() = %q", got)
	}
	if got := Longest(list{1, 2, 3}, list{4}); len(got) != 3 {
		t.Errorf("Longest() = %v", got)
	}
}

type celsius float64

func TestSumWithTypeSet(t *testing.T) {
	if got := Sum([]int{1, 2, 3}); got != 6 {
		t.Errorf("Sum(int) = %d", got)
	}
	if got := Sum([]celsius{1.5, 2.5}); got != 4 {
		t.Errorf("Sum(celsius) = %v（~float64 なので名前付きの型も入る）", got)
	}
}

func TestEmptyNeedsExplicitTypeArgument(t *testing.T) {
	ns := Empty[int]()
	if len(ns) != 0 {
		t.Errorf("len = %d", len(ns))
	}
	var ss []string = Empty[string]()
	if ss == nil {
		t.Error("Empty should return a non-nil slice")
	}
}

func TestPartialTypeArguments(t *testing.T) {
	names := Map[User](users, func(u User) string { return u.Name })
	if !slices.Equal(names, []string{"gopher", "ferris", "duke"}) {
		t.Errorf("names = %v", names)
	}
}

func TestTypeArgumentsExistAtRuntime(t *testing.T) {
	if got := TypeName[User](); got != "generics.User" {
		t.Errorf("TypeName[User]() = %q", got)
	}
	if got := TypeName[[]int](); got != "[]int" {
		t.Errorf("TypeName[[]int]() = %q", got)
	}
	if got := Zero[User](); got != (User{}) {
		t.Errorf("Zero[User]() = %v", got)
	}
}

func TestResponse(t *testing.T) {
	r := Response[User]{OK: true, Data: users[0]}
	if !r.OK || r.Data.Name != "gopher" {
		t.Errorf("r = %+v", r)
	}
}
