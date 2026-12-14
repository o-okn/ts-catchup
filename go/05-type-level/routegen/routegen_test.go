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

func TestGenerateWithoutParams(t *testing.T) {
	src, err := Generate("p", []Route{{Name: "Health", Pattern: "/health"}})
	if err != nil {
		t.Fatal(err)
	}
	// パラメータがなければ fmt も net/url も使わないので import しない（しないとコンパイルできない）。
	if strings.Contains(string(src), "import") {
		t.Errorf("generated source should not import anything:\n%s", src)
	}
	if !strings.Contains(string(src), `return "/health"`) {
		t.Errorf("generated source does not return the pattern as is:\n%s", src)
	}
}

func TestGenerateRejectsEmptyParam(t *testing.T) {
	if _, err := Generate("p", []Route{{Name: "Bad", Pattern: "/users/:"}}); err == nil {
		t.Error("Generate() err = nil, want error")
	}
}
