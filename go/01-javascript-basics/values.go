// Package basics は 01 章（JavaScript の土台）と見比べる Go のコード。
package basics

// Point は 2 次元の点。
type Point struct {
	X, Y int
}

// MoveBy は値で受け取るので、呼び出し元の Point は変わらない。
func MoveBy(p Point, dx int) Point {
	p.X += dx
	return p
}

// MoveByPtr はポインタで受け取るので、呼び出し元の Point が変わる。
func MoveByPtr(p *Point, dx int) {
	p.X += dx
}

// ResetLocal は引数のポインタ変数に別のアドレスを入れ直す。呼び出し元のポインタは変わらない。
func ResetLocal(p *Point) *Point {
	p = &Point{}
	return p
}
