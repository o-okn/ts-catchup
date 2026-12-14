// Package generics は 04 章（ジェネリクス）と見比べる Go のコード。
package generics

import "reflect"

// First は先頭の要素を返す。空なら false。
func First[T any](xs []T) (T, bool) {
	if len(xs) == 0 {
		var zero T
		return zero, false
	}
	return xs[0], true
}

// GroupBy は keyOf の結果ごとにまとめる。マップのキーにするので K は comparable。
func GroupBy[T any, K comparable](xs []T, keyOf func(T) K) map[K][]T {
	groups := make(map[K][]T)
	for _, x := range xs {
		k := keyOf(x)
		groups[k] = append(groups[k], x)
	}
	return groups
}

// Lengther は長さを返せるもの。Go の制約はメソッドか型の集合で書き、フィールドは書けない。
type Lengther interface {
	Len() int
}

// Longest は長いほうを返す。
func Longest[T Lengther](a, b T) T {
	if b.Len() > a.Len() {
		return b
	}
	return a
}

// Number は + が使える数値の型の集合。~ は「それを元にした名前付きの型も含む」。
type Number interface {
	~int | ~int64 | ~float64
}

// Sum は合計を返す。型の集合で制約すると、T どうしで + が使える。
func Sum[T Number](xs []T) T {
	var total T
	for _, x := range xs {
		total += x
	}
	return total
}

// Map は各要素に f をかけた結果を返す。
func Map[T, U any](xs []T, f func(T) U) []U {
	out := make([]U, 0, len(xs))
	for _, x := range xs {
		out = append(out, f(x))
	}
	return out
}

// Empty は空のスライスを返す。T は引数から推論できないので、呼ぶ側が書く。
func Empty[T any]() []T {
	return []T{}
}

// TypeName は T の名前を返す。Go では型引数が実行時にも分かる。
func TypeName[T any]() string {
	return reflect.TypeFor[T]().String()
}

// Zero は T のゼロ値を返す。
func Zero[T any]() T {
	var zero T
	return zero
}

// Response は型引数を省けないので、デフォルト型はない。
type Response[T any] struct {
	OK    bool
	Data  T
	Error string
}
