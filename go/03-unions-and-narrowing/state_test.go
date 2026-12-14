package unions

import (
	"errors"
	"reflect"
	"testing"
	"time"
)

var users = []User{{ID: "u_1", Name: "gopher"}}

func run(events ...Event) State {
	var s State = Idle{}
	for _, e := range events {
		s = Transition(s, e)
	}
	return s
}

func TestTransition(t *testing.T) {
	timeout := errors.New("timeout")
	tests := []struct {
		name   string
		events []Event
		want   State
	}{
		{"start then resolve", []Event{Start{At: 100}, Resolve{Data: users}}, Success{Data: users}},
		{"start then reject", []Event{Start{At: 100}, Reject{Err: timeout}}, Failed{Err: timeout}},
		{"retry after error", []Event{Start{At: 100}, Reject{Err: timeout}, Start{At: 200}}, Loading{StartedAt: 200}},
		{"resolve while idle is ignored", []Event{Resolve{Data: users}}, Idle{}},
		{"start while loading is ignored", []Event{Start{At: 1}, Start{At: 2}}, Loading{StartedAt: 1}},
		{"reset", []Event{Start{At: 1}, Reset{}}, Idle{}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := run(tt.events...); !reflect.DeepEqual(got, tt.want) {
				t.Errorf("got %#v, want %#v", got, tt.want)
			}
		})
	}
}

func TestDescribe(t *testing.T) {
	tests := []struct {
		state State
		want  string
	}{
		{Idle{}, "待機中"},
		{Loading{StartedAt: 100}, "読み込み中（100 から）"},
		{Success{Data: users}, "1 件"},
		{Failed{Err: errors.New("timeout")}, "失敗: timeout"},
	}
	for _, tt := range tests {
		if got := Describe(tt.state); got != tt.want {
			t.Errorf("Describe(%#v) = %q, want %q", tt.state, got, tt.want)
		}
	}
}

func TestNilStatePanics(t *testing.T) {
	defer func() {
		if recover() == nil {
			t.Error("want panic for a nil State")
		}
	}()
	Describe(nil)
}

func TestFieldsNeedTypeSwitch(t *testing.T) {
	s := run(Start{At: 100})
	loading, ok := s.(Loading)
	if !ok {
		t.Fatalf("s = %#v, want Loading", s)
	}
	if loading.StartedAt != 100 {
		t.Errorf("StartedAt = %d", loading.StartedAt)
	}
}

func TestLevelIsJustAnInt(t *testing.T) {
	if got := LevelWarn.String(); got != "warn" {
		t.Errorf("String() = %q", got)
	}
	unknown := Level(99)
	if got := unknown.String(); got != "Level(99)" {
		t.Errorf("String() = %q", got)
	}
}

func TestFormatValue(t *testing.T) {
	tests := []struct {
		in   any
		want string
	}{
		{nil, "(なし)"},
		{time.Date(2026, 12, 14, 0, 0, 0, 0, time.UTC), "2026-12-14"},
		{1.5, "1.50"},
		{true, "はい"},
		{"go", "go"},
		{3, "3"},
	}
	for _, tt := range tests {
		if got := FormatValue(tt.in); got != tt.want {
			t.Errorf("FormatValue(%#v) = %q, want %q", tt.in, got, tt.want)
		}
	}
}
