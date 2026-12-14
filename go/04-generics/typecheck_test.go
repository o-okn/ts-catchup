package generics

import (
	"go/ast"
	"go/parser"
	"go/token"
	"go/types"
	"strings"
	"testing"
)

const header = `package p

type Animal interface{ Name() string }
type Cat struct{}
func (Cat) Name() string { return "tama" }

func Empty[T any]() []T { return nil }

type Box[T any] struct{ v T }
`

func typecheck(t *testing.T, body string) error {
	t.Helper()
	fset := token.NewFileSet()
	f, err := parser.ParseFile(fset, "p.go", header+body, 0)
	if err != nil {
		return err
	}
	var conf types.Config
	_, err = conf.Check("p", fset, []*ast.File{f}, nil)
	return err
}

func TestCompiles(t *testing.T) {
	tests := []struct {
		name string
		body string
	}{
		{"method with type parameters (Go 1.27)", `func (b Box[T]) Map[U any](f func(T) U) Box[U] { return Box[U]{f(b.v)} }`},
		{"explicit type argument", `var _ = Empty[int]()`},
		{"inferred from the assigned function type", `var _ func() []int = Empty`},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if err := typecheck(t, tt.body); err != nil {
				t.Errorf("want no error, got %v", err)
			}
		})
	}
}

func TestDoesNotCompile(t *testing.T) {
	tests := []struct {
		name    string
		body    string
		wantErr string
	}{
		{"cannot infer", `var _ = Empty()`, "cannot infer T"},
		{"interface method with type parameters", `type Mapper interface{ Map[U any](func(int) U) []U }`, "type parameters"},
		{"generic method does not implement an interface", `
type Getter interface{ Get() int }
type G struct{}
func (G) Get[T any]() int { return 0 }
var _ Getter = G{}`, "cannot use"},
		{"no default type arguments", `var _ Box`, "without instantiation"},
		{"[]Cat is not []Animal", `var cats []Cat; var _ []Animal = cats`, "cannot use"},
		{"func(Animal) is not func(Cat)", `var f func(Animal); var _ func(Cat) = f`, "cannot use"},
		{"Box[Cat] is not Box[Animal]", `var b Box[Cat]; var _ Box[Animal] = b`, "cannot use"},
		{"+ needs a type set", `func add[T any](a, b T) T { return a + b }`, "operator + not defined"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := typecheck(t, tt.body)
			if err == nil {
				t.Fatal("want an error, got none")
			}
			if !strings.Contains(err.Error(), tt.wantErr) {
				t.Errorf("error = %v, want it to contain %q", err, tt.wantErr)
			}
			if testing.Verbose() {
				t.Log(err)
			}
		})
	}
}
