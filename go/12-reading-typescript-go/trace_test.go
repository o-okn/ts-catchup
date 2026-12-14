package readingtsgo

import (
	"maps"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"testing"
)

func loadFixture(t *testing.T) []TraceEvent {
	t.Helper()
	f, err := os.Open("testdata/trace.json")
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	events, err := ParseTrace(f)
	if err != nil {
		t.Fatal(err)
	}
	return events
}

func TestPhasesOfSample(t *testing.T) {
	got := PhasesOf(loadFixture(t), "/sample.ts")
	want := []string{"parse:createSourceFile", "bind:bindSourceFile", "check:checkSourceFile", "emit:emit"}
	if !slices.Equal(got, want) {
		t.Errorf("phases = %v, want %v", got, want)
	}
}

func TestCheckerOf(t *testing.T) {
	got := CheckerOf(loadFixture(t))
	want := map[string]int{
		"/lib/lib.es5.d.ts":         0,
		"/lib/lib.es2015.core.d.ts": 1,
		"/lib/lib.es2016.d.ts":      2,
		"/lib/lib.es2017.d.ts":      3,
		"/project/sample.ts":        2,
	}
	if !maps.Equal(got, want) {
		t.Errorf("CheckerOf = %v, want %v", got, want)
	}
}

func TestFilesPerChecker(t *testing.T) {
	got := FilesPerChecker(loadFixture(t))
	want := map[int]int{0: 1, 1: 1, 2: 2, 3: 1}
	if !maps.Equal(got, want) {
		t.Errorf("FilesPerChecker = %v, want %v", got, want)
	}
}

// TestRealTrace は、リポジトリの node_modules に TypeScript 7 が入っていれば、
// 本物の tsc で trace を取って読む。CI の Go のジョブは pnpm install しないので飛ばす。
func TestRealTrace(t *testing.T) {
	tsc, err := filepath.Abs("../../node_modules/typescript/bin/tsc")
	if err != nil {
		t.Fatal(err)
	}
	node, err := exec.LookPath("node")
	if _, statErr := os.Stat(tsc); statErr != nil || err != nil {
		t.Skip("node か node_modules/typescript がない（pnpm install すると動く）")
	}

	dir := t.TempDir()
	src := filepath.Join(dir, "sample.ts")
	if err := os.WriteFile(src, []byte(sample), 0o644); err != nil {
		t.Fatal(err)
	}
	traceDir := filepath.Join(dir, "trace")
	cmd := exec.Command(node, tsc, "--ignoreConfig", "--noEmit", "--strict", "--checkers", "2", "--generateTrace", traceDir, src)
	cmd.Dir = dir
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("tsc: %v\n%s", err, out)
	}

	f, err := os.Open(filepath.Join(traceDir, "trace.json"))
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	events, err := ParseTrace(f)
	if err != nil {
		t.Fatal(err)
	}

	if got := PhasesOf(events, "/sample.ts"); !slices.Equal(got, []string{"parse:createSourceFile", "bind:bindSourceFile", "check:checkSourceFile", "emit:emit"}) {
		t.Errorf("phases = %v", got)
	}
	ids := slices.Sorted(maps.Keys(FilesPerChecker(events)))
	if !slices.Equal(ids, []int{0, 1}) {
		t.Errorf("checker ids = %v, want [0 1] (--checkers 2)", ids)
	}
}
