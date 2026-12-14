package overview

import (
	"encoding/json"
	"reflect"
	"testing"
)

func TestGreet(t *testing.T) {
	got := Greet(User{Name: "gopher", Age: 16})
	if want := "gopher (16)"; got != want {
		t.Errorf("Greet() = %q, want %q", got, want)
	}
}

func TestTypeIsKeptAtRuntime(t *testing.T) {
	typ := reflect.TypeOf(User{})
	if typ.Name() != "User" {
		t.Errorf("type name = %q, want %q", typ.Name(), "User")
	}
	if typ.NumField() != 2 {
		t.Errorf("NumField() = %d, want 2", typ.NumField())
	}

	var v any = User{Name: "gopher"}
	if _, ok := v.(User); !ok {
		t.Errorf("type assertion to User failed for %T", v)
	}
}

func TestMissingFieldBecomesZeroValue(t *testing.T) {
	var u User
	if err := json.Unmarshal([]byte(`{"name":"gopher"}`), &u); err != nil {
		t.Fatal(err)
	}
	if u.Age != 0 {
		t.Errorf("Age = %d, want 0", u.Age)
	}
	if got, want := Greet(u), "gopher (0)"; got != want {
		t.Errorf("Greet() = %q, want %q", got, want)
	}
}

func TestWrongJSONTypeIsAnError(t *testing.T) {
	var u User
	if err := json.Unmarshal([]byte(`{"name":"gopher","age":"sixteen"}`), &u); err == nil {
		t.Error("Unmarshal succeeded, want a type error")
	}
}
