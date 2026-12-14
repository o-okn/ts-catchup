package basics

import (
	"math"
	"testing"
)

func TestStructEqualityComparesFields(t *testing.T) {
	a := Point{X: 1}
	b := Point{X: 1}

	if a != b {
		t.Error("structs with the same fields should be equal")
	}
	if &a == &b {
		t.Error("pointers to different variables should differ")
	}
}

func TestNaNIsNotEqualToItself(t *testing.T) {
	n := math.NaN()
	if n == n {
		t.Error("NaN == NaN should be false")
	}
	if !math.IsNaN(n) {
		t.Error("math.IsNaN should be true")
	}
}

func TestZeroValues(t *testing.T) {
	var (
		i  int
		s  string
		b  bool
		p  *Point
		m  map[string]int
		sl []int
		pt Point
	)

	if i != 0 || s != "" || b || p != nil || m != nil || sl != nil || pt != (Point{}) {
		t.Error("unexpected zero values")
	}
	if m["missing"] != 0 {
		t.Error("reading a nil map returns the zero value")
	}
	if len(sl) != 0 {
		t.Error("len of a nil slice is 0")
	}
}

func TestMapCommaOk(t *testing.T) {
	m := map[string]int{"zero": 0}

	if v, ok := m["zero"]; v != 0 || !ok {
		t.Errorf("m[zero] = %d, %v", v, ok)
	}
	if v, ok := m["missing"]; v != 0 || ok {
		t.Errorf("m[missing] = %d, %v", v, ok)
	}
}

func TestPortDefaults(t *testing.T) {
	if got := PortOrDefault(0); got != 8080 {
		t.Errorf("PortOrDefault(0) = %d", got)
	}
	zero := 0
	if got := PortPtrOrDefault(&zero); got != 0 {
		t.Errorf("PortPtrOrDefault(&0) = %d", got)
	}
	if got := PortPtrOrDefault(nil); got != 8080 {
		t.Errorf("PortPtrOrDefault(nil) = %d", got)
	}
}

func TestPortOf(t *testing.T) {
	port := 3000
	tests := []struct {
		name   string
		config Config
		want   int
		wantOK bool
	}{
		{"empty", Config{}, 0, false},
		{"no port", Config{Server: &Server{}}, 0, false},
		{"port", Config{Server: &Server{Port: &port}}, 3000, true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, ok := PortOf(tt.config)
			if got != tt.want || ok != tt.wantOK {
				t.Errorf("PortOf() = %d, %v, want %d, %v", got, ok, tt.want, tt.wantOK)
			}
		})
	}
}

func TestNilPointerDereferencePanics(t *testing.T) {
	defer func() {
		if recover() == nil {
			t.Error("want panic")
		}
	}()
	var c Config
	_ = *c.Server.Port
}
