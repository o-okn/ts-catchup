package unions

import (
	"go/ast"
	"go/parser"
	"go/token"
	"go/types"
	"testing"
)

const header = `package p

type State interface{ isState() }
type Idle struct{}
type Loading struct{}
type Failed struct{}
func (Idle) isState()    {}
func (Loading) isState() {}
func (Failed) isState()  {}

type Level int
const (
	LevelDebug Level = iota
	LevelInfo
)
`

func typecheck(t *testing.T, body string) error {
	t.Helper()
	fset := token.NewFileSet()
	f, err := parser.ParseFile(fset, "p.go", header+body, 0)
	if err != nil {
		t.Fatalf("parse: %v", err)
	}
	var conf types.Config
	_, err = conf.Check("p", fset, []*ast.File{f}, nil)
	return err
}

// Go のコンパイラは網羅性を見ないので、以下はどれもコンパイルが通る。
func TestCompilerDoesNotCheckExhaustiveness(t *testing.T) {
	tests := []struct {
		name string
		body string
	}{
		{"type switch without Failed", `
func describe(s State) string {
	switch s.(type) {
	case Idle:
		return "idle"
	case Loading:
		return "loading"
	}
	return ""
}`},
		{"switch on Level without LevelInfo", `
func name(l Level) string {
	switch l {
	case LevelDebug:
		return "debug"
	}
	return ""
}`},
		{"any int becomes a Level", `var _ Level = 99`},
		{"nil is a State", `var _ State = nil`},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if err := typecheck(t, tt.body); err != nil {
				t.Errorf("want no error, got %v", err)
			}
		})
	}
}

func TestMissingReturnIsAnError(t *testing.T) {
	err := typecheck(t, `
func describe(s State) string {
	switch s.(type) {
	case Idle:
		return "idle"
	case Loading:
		return "loading"
	case Failed:
		return "failed"
	}
}`)
	if err == nil {
		t.Error("want missing return error: Go does not know the switch is exhaustive")
	}
}
