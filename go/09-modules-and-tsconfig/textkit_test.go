package textkit

import (
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func TestSlugify(t *testing.T) {
	tests := map[string]string{
		"Hello TypeScript World": "hello-typescript-world",
		"  Go と TypeScript  ":    "go-と-typescript",
		"a--b__c":                "a-b-c",
	}
	for in, want := range tests {
		if got := Slugify(in); got != want {
			t.Errorf("Slugify(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestWordCount(t *testing.T) {
	if got := WordCount(" Go と  TypeScript "); got != 3 {
		t.Errorf("WordCount = %d, want 3", got)
	}
}

// buildWithOverlay は、ディスクに書かずに dir/main.go があることにして go build する。
// dir はまだなくてもよい。
func buildWithOverlay(t *testing.T, dir, source string) (string, error) {
	t.Helper()
	gobin, err := exec.LookPath("go")
	if err != nil {
		t.Skip("go コマンドが見つからない")
	}
	src := filepath.Join(t.TempDir(), "main.go")
	if err := os.WriteFile(src, []byte(source), 0o600); err != nil {
		t.Fatal(err)
	}
	abs, err := filepath.Abs(dir)
	if err != nil {
		t.Fatal(err)
	}
	overlay, err := json.Marshal(map[string]map[string]string{
		"Replace": {filepath.Join(abs, "main.go"): src},
	})
	if err != nil {
		t.Fatal(err)
	}
	overlayPath := filepath.Join(t.TempDir(), "overlay.json")
	if err := os.WriteFile(overlayPath, overlay, 0o600); err != nil {
		t.Fatal(err)
	}
	cmd := exec.Command(gobin, "build", "-overlay", overlayPath, "-o", os.DevNull, abs)
	out, err := cmd.CombinedOutput()
	return string(out), err
}

const useInternal = `package main

import "github.com/o-okn/ts-catchup/go/09-modules-and-tsconfig/internal/normalize"

func main() { println(normalize.Normalize(" Go ")) }
`

func TestInternalIsVisibleInsideTheParent(t *testing.T) {
	if out, err := buildWithOverlay(t, "app", useInternal); err != nil {
		t.Errorf("app/ から internal を使えるはず: %v\n%s", err, out)
	}
}

func TestInternalIsHiddenOutsideTheParent(t *testing.T) {
	out, err := buildWithOverlay(t, filepath.Join("..", "09-modules-outsider"), useInternal)
	if err == nil {
		t.Fatal("09-modules-and-tsconfig の外から internal を import できてしまった")
	}
	if !strings.Contains(out, "use of internal package") {
		t.Errorf("out = %s", out)
	}
}
