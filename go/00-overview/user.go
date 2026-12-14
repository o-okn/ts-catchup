// Package overview は 00 章で使う最小のコード。
package overview

import "fmt"

// User は名前と年齢を持つ。
type User struct {
	Name string `json:"name"`
	Age  int    `json:"age"`
}

// Greet は User を「名前 (年齢)」の形の文字列にする。
func Greet(u User) string {
	return fmt.Sprintf("%s (%d)", u.Name, u.Age)
}
