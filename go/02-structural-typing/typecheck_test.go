package structural

import (
	"go/ast"
	"go/parser"
	"go/token"
	"go/types"
	"strings"
	"testing"
)

const header = `package p

type Point struct{ X, Y float64 }
type Vec struct{ X, Y float64 }
type UserID string
type OrderID string
type Named interface{ Name() string }
type Gopher struct{ name string }
func (g Gopher) Name() string { return g.name }
`

// typecheck は header に body を続けたソースを型チェックし、エラーを返す。
// TS の @ts-expect-error の代わりに、コンパイルが通らないことをテストで確かめるために使う。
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

func TestCompiles(t *testing.T) {
	tests := []struct {
		name string
		body string
	}{
		{"named struct to conversion", `var _ = Point(Vec{X: 1})`},
		{"untyped constant to named string", `var _ UserID = "u_1"`},
		{"implicit interface implementation", `var _ Named = Gopher{}`},
		{"anonymous struct to named struct", `var _ Point = struct{ X, Y float64 }{1, 2}`},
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
		{"same fields, different names", `var _ Point = Vec{X: 1}`, "cannot use"},
		{"string variable to UserID", `var s string = "u_1"; var _ UserID = s`, "cannot use"},
		{"OrderID to UserID", `var o OrderID = "o_1"; var _ UserID = o`, "cannot use"},
		{"unknown field in literal", `var _ = Point{X: 1, Z: 2}`, "unknown field"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := typecheck(t, tt.body)
			if err == nil {
				t.Fatal("want a type error, got none")
			}
			if !strings.Contains(err.Error(), tt.wantErr) {
				t.Errorf("error = %v, want it to contain %q", err, tt.wantErr)
			}
		})
	}
}
