package typelevel

import "github.com/o-okn/ts-catchup/go/05-type-level/routegen"

// Routes は routes_gen.go の元になる定義。変えたら go generate で作り直す。
var Routes = []routegen.Route{
	{Name: "User", Pattern: "/users/:id"},
	{Name: "UserPost", Pattern: "/users/:userId/posts/:postId"},
}
