package basics

import "fmt"

// Greeter は名前を持ち、挨拶する。
type Greeter struct {
	Name string
}

// Greet は値レシーバのメソッド。
func (g Greeter) Greet() string {
	return fmt.Sprintf("hello, %s", g.Name)
}

// Rename はポインタレシーバのメソッド。
func (g *Greeter) Rename(name string) {
	g.Name = name
}

// GreetFunc はメソッド式で、レシーバを最初の引数として受け取る普通の関数。
var GreetFunc func(Greeter) string = Greeter.Greet
