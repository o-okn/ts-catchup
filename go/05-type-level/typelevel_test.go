package typelevel

import (
	"os"
	"reflect"
	"testing"

	"github.com/o-okn/ts-catchup/go/05-type-level/routegen"
)

func TestMatchRoute(t *testing.T) {
	params, ok := MatchRoute("/users/:userId/posts/:postId", "/users/42/posts/7")
	if !ok {
		t.Fatal("MatchRoute() ok = false, want true")
	}
	want := map[string]string{"userId": "42", "postId": "7"}
	if !reflect.DeepEqual(params, want) {
		t.Errorf("MatchRoute() = %v, want %v", params, want)
	}

	// map なので、パターンにないキーを読んでもコンパイルは通り、ゼロ値が返る。
	if got := params["id"]; got != "" {
		t.Errorf(`params["id"] = %q, want ""`, got)
	}
}

func TestMatchRouteMismatch(t *testing.T) {
	for _, path := range []string{"/users", "/teams/1", "/users/", "/users/%zz"} {
		if _, ok := MatchRoute("/users/:id", path); ok {
			t.Errorf("MatchRoute(%q) ok = true, want false", path)
		}
	}
}

func TestBuildPath(t *testing.T) {
	got, err := BuildPath("/users/:id/posts/:postId", map[string]string{"id": "a b", "postId": "7"})
	if err != nil {
		t.Fatal(err)
	}
	if want := "/users/a%20b/posts/7"; got != want {
		t.Errorf("BuildPath() = %q, want %q", got, want)
	}

	// 足りないパラメータは、コンパイル時でなく実行時のエラーになる。
	if _, err := BuildPath("/users/:id/posts/:postId", map[string]string{"id": "1"}); err == nil {
		t.Error("BuildPath() err = nil, want missing param error")
	}
}

func TestGeneratedParams(t *testing.T) {
	// 生成した構造体なら、足りないフィールドはゼロ値になるが、存在しないフィールドはコンパイルエラー。
	p := UserPostParams{UserID: "a b", PostID: "7"}
	if got, want := p.Path(), "/users/a%20b/posts/7"; got != want {
		t.Errorf("Path() = %q, want %q", got, want)
	}
}

func TestGeneratedFileIsUpToDate(t *testing.T) {
	want, err := routegen.Generate("typelevel", Routes)
	if err != nil {
		t.Fatal(err)
	}
	got, err := os.ReadFile("routes_gen.go")
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != string(want) {
		t.Error("routes_gen.go が古い。go/05-type-level で go generate を実行する")
	}
}

func TestUserPatch(t *testing.T) {
	u := User{ID: 1, Name: "gopher", Email: "g@example.com"}
	name := "renamed"
	got := UserPatch{Name: &name}.Apply(u)
	want := User{ID: 1, Name: "renamed", Email: "g@example.com"}
	if got != want {
		t.Errorf("Apply() = %+v, want %+v", got, want)
	}

	// 空文字にしたいときもポインタなら区別できる。
	empty := ""
	if got := (UserPatch{Email: &empty}).Apply(u); got.Email != "" {
		t.Errorf("Email = %q, want empty", got.Email)
	}
}

func TestFieldNames(t *testing.T) {
	got := FieldNames(User{})
	want := []string{"ID", "Name", "Email"}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("FieldNames() = %v, want %v", got, want)
	}
	if got := FieldNames(42); got != nil {
		t.Errorf("FieldNames(42) = %v, want nil", got)
	}
	if got := FieldNames(nil); got != nil {
		t.Errorf("FieldNames(nil) = %v, want nil", got)
	}
}
