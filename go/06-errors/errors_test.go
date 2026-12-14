package errs

import (
	"errors"
	"fmt"
	"strings"
	"testing"
)

func TestNotFoundError(t *testing.T) {
	_, err := FindUser("404")
	if err == nil {
		t.Fatal("FindUser() err = nil")
	}
	if got, want := err.Error(), "user 404 not found"; got != want {
		t.Errorf("Error() = %q, want %q", got, want)
	}
}

func TestWrapAndAs(t *testing.T) {
	_, err := LoadProfile("404")
	if got, want := err.Error(), "load profile 404: user 404 not found"; got != want {
		t.Errorf("Error() = %q, want %q", got, want)
	}

	var nf *NotFoundError
	if !errors.As(err, &nf) {
		t.Fatal("errors.As(*NotFoundError) = false")
	}
	if nf.ID != "404" {
		t.Errorf("ID = %q, want 404", nf.ID)
	}

	// Go 1.26 からはジェネリクス版の errors.AsType もある。
	if nf2, ok := errors.AsType[*NotFoundError](err); !ok || nf2 != nf {
		t.Errorf("errors.AsType = %v, %v", nf2, ok)
	}
	if _, ok := errors.AsType[*ValidationError](err); ok {
		t.Error("errors.AsType(*ValidationError) = true, want false")
	}
}

func TestSentinelAndIs(t *testing.T) {
	err := errors.Join(errors.New("other"), ErrPermission)
	wrapped := fmt.Errorf("delete user: %w", err)
	if !errors.Is(wrapped, ErrPermission) {
		t.Error("errors.Is(ErrPermission) = false")
	}
	if errors.Is(wrapped, errors.New("permission denied")) {
		t.Error("errors.Is compares by value, not by message")
	}
}

func TestJoin(t *testing.T) {
	err := ValidateUser("", -1)
	if got, want := err.Error(), "name: required\nage: must be positive"; got != want {
		t.Errorf("Error() = %q, want %q", got, want)
	}
	ve, ok := errors.AsType[*ValidationError](err)
	if !ok || ve.Field != "name" {
		t.Errorf("first ValidationError = %v, %v", ve, ok)
	}
	if err := ValidateUser("gopher", 16); err != nil {
		t.Errorf("ValidateUser() = %v, want nil", err)
	}
}

func TestParseAge(t *testing.T) {
	if n, err := ParseAge("16"); err != nil || n != 16 {
		t.Errorf("ParseAge(16) = %d, %v", n, err)
	}
	for input, kind := range map[string]AgeErrorKind{"abc": NotANumber, "": NotANumber, "1.5": NotANumber, "0x10": NotANumber, "1e2": NotANumber, "200": OutOfRange} {
		_, err := ParseAge(input)
		ae, ok := errors.AsType[*AgeError](err)
		if !ok || ae.Kind != kind {
			t.Errorf("ParseAge(%q) err = %v, want kind %d", input, err, kind)
		}
	}
}

func TestPanicAndRecover(t *testing.T) {
	err := Recover(func() { MustParseAge("abc") })
	if _, ok := errors.AsType[*AgeError](err); !ok {
		t.Errorf("Recover() = %v, want *AgeError", err)
	}

	err = Recover(func() { panic("just a string") })
	if err == nil || !strings.Contains(err.Error(), "just a string") {
		t.Errorf("Recover() = %v", err)
	}

	if err := Recover(func() {}); err != nil {
		t.Errorf("Recover() = %v, want nil", err)
	}
}
