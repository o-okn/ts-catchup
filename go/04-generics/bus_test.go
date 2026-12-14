package generics

import (
	"slices"
	"testing"
)

type logout struct {
	UserID string
	Reason string
}

var (
	loginTopic  = NewTopic[string]("login")
	logoutTopic = NewTopic[logout]("logout")
)

func TestBus(t *testing.T) {
	b := NewBus()
	var log []string
	b.Subscribe(loginTopic, func(id string) { log = append(log, "in:"+id) })
	b.Subscribe(logoutTopic, func(e logout) { log = append(log, "out:"+e.UserID+":"+e.Reason) })

	b.Publish(loginTopic, "u_1")
	b.Publish(logoutTopic, logout{UserID: "u_1", Reason: "timeout"})

	if want := []string{"in:u_1", "out:u_1:timeout"}; !slices.Equal(log, want) {
		t.Errorf("log = %v, want %v", log, want)
	}
}

func TestUnsubscribe(t *testing.T) {
	b := NewBus()
	count := 0
	off := b.Subscribe(loginTopic, func(string) { count++ })

	b.Publish(loginTopic, "u_1")
	off()
	b.Publish(loginTopic, "u_1")

	if count != 1 {
		t.Errorf("count = %d, want 1", count)
	}
}

func TestSameNameDifferentTypePanics(t *testing.T) {
	b := NewBus()
	b.Subscribe(loginTopic, func(string) {})
	clash := NewTopic[int]("login")

	defer func() {
		if recover() == nil {
			t.Error("want panic: the type assertion inside the bus fails")
		}
	}()
	b.Publish(clash, 1)
}
