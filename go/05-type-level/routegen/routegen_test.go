package routegen

import (
	"strings"
	"testing"
)

func TestGenerate(t *testing.T) {
	src, err := Generate("p", []Route{{Name: "UserPost", Pattern: "/users/:userId/posts/:postId"}})
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{
		"type UserPostParams struct",
		"UserID string",
		"PostID string",
		`fmt.Sprintf("/users/%s/posts/%s"`,
	} {
		if !strings.Contains(string(src), want) {
			t.Errorf("generated source does not contain %q:\n%s", want, src)
		}
	}
}

func TestGenerateRejectsEmptyParam(t *testing.T) {
	if _, err := Generate("p", []Route{{Name: "Bad", Pattern: "/users/:"}}); err == nil {
		t.Error("Generate() err = nil, want error")
	}
}
