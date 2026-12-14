package structural

import (
	"errors"
	"slices"
	"testing"
)

func TestLengthNeedsConversion(t *testing.T) {
	v := Vec{X: 3, Y: 4}
	if got := Length(Point(v)); got != 5 {
		t.Errorf("Length() = %v, want 5", got)
	}
}

func TestInterfaceIsSatisfiedImplicitly(t *testing.T) {
	for _, n := range []Named{Gopher{name: "gopher"}, Ferris{name: "ferris"}} {
		if got := Label(n); got != "<"+n.Name()+">" {
			t.Errorf("Label() = %q", got)
		}
	}
}

func TestDynamicTypeIsKept(t *testing.T) {
	var n Named = Gopher{name: "gopher"}
	if _, ok := n.(Ferris); ok {
		t.Error("a Gopher must not be a Ferris at runtime")
	}
}

func TestParseUserID(t *testing.T) {
	id, err := ParseUserID("u_42")
	if err != nil {
		t.Fatal(err)
	}
	if got := FindOrders(id); !slices.Equal(got, []OrderID{"o_421"}) {
		t.Errorf("FindOrders() = %v", got)
	}
	if _, err := ParseUserID("42"); !errors.Is(err, ErrInvalidID) {
		t.Errorf("err = %v, want ErrInvalidID", err)
	}
}

func TestUserIDIsStillAString(t *testing.T) {
	id, _ := ParseUserID("u_42")
	if len(id) != 4 || string(id) != "u_42" {
		t.Errorf("id = %q", id)
	}
	if _, err := ParseOrderID("u_42"); err == nil {
		t.Error("want error for a user id passed as an order id")
	}
}

func TestSettingsCannotBeChangedFromOutside(t *testing.T) {
	tags := []string{"a"}
	s := NewSettings(LevelInfo, tags)
	tags[0] = "changed"
	s.Tags()[0] = "changed"

	if got := s.Tags(); !slices.Equal(got, []string{"a"}) {
		t.Errorf("Tags() = %v, want [a]", got)
	}

	t2 := s.WithTag("b")
	if !slices.Equal(s.Tags(), []string{"a"}) || !slices.Equal(t2.Tags(), []string{"a", "b"}) {
		t.Errorf("s = %v, t2 = %v", s.Tags(), t2.Tags())
	}
	if t2.Level() != LevelInfo {
		t.Errorf("Level() = %q", t2.Level())
	}
}
