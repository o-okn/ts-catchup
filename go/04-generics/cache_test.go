package generics

import (
	"slices"
	"strconv"
	"testing"
	"time"
)

type fakeClock struct{ t time.Time }

func (c *fakeClock) now() time.Time          { return c.t }
func (c *fakeClock) advance(d time.Duration) { c.t = c.t.Add(d) }

func TestCacheExpires(t *testing.T) {
	clock := &fakeClock{t: time.Unix(0, 0)}
	c := NewCache[string, int](time.Second, clock.now)
	c.Set("a", 1)

	clock.advance(999 * time.Millisecond)
	if v, ok := c.Get("a"); !ok || v != 1 {
		t.Errorf("Get() = %d, %v", v, ok)
	}
	clock.advance(time.Millisecond)
	if _, ok := c.Get("a"); ok {
		t.Error("want expired")
	}
	if c.Len() != 0 {
		t.Errorf("Len() = %d", c.Len())
	}
}

func TestCacheGetOrSet(t *testing.T) {
	c := NewCache[int, string](time.Second, (&fakeClock{}).now)
	var calls []int
	load := func(id int) string {
		calls = append(calls, id)
		return "user-" + strconv.Itoa(id)
	}

	c.GetOrSet(1, load)
	if got := c.GetOrSet(1, load); got != "user-1" {
		t.Errorf("GetOrSet() = %q", got)
	}
	if !slices.Equal(calls, []int{1}) {
		t.Errorf("calls = %v", calls)
	}
}

func TestMapCache(t *testing.T) {
	c := NewCache[string, int](time.Second, (&fakeClock{}).now)
	c.Set("a", 1)
	labels := c.Map(func(n int) string { return "#" + strconv.Itoa(n) })

	if v, ok := labels.Get("a"); !ok || v != "#1" {
		t.Errorf("Get() = %q, %v", v, ok)
	}
}
