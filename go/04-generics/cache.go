package generics

import "time"

type entry[V any] struct {
	value     V
	expiresAt time.Time
}

// Cache は期限つきのキャッシュ。
type Cache[K comparable, V any] struct {
	entries map[K]entry[V]
	ttl     time.Duration
	now     func() time.Time
}

// NewCache は Cache を作る。now が nil なら time.Now を使う。
func NewCache[K comparable, V any](ttl time.Duration, now func() time.Time) *Cache[K, V] {
	if now == nil {
		now = time.Now
	}
	return &Cache[K, V]{entries: make(map[K]entry[V]), ttl: ttl, now: now}
}

// Get は値を返す。ないか期限切れなら false。
func (c *Cache[K, V]) Get(key K) (V, bool) {
	e, ok := c.entries[key]
	if !ok {
		var zero V
		return zero, false
	}
	if !c.now().Before(e.expiresAt) {
		delete(c.entries, key)
		var zero V
		return zero, false
	}
	return e.value, true
}

// Set は値を入れる。
func (c *Cache[K, V]) Set(key K, value V) {
	c.entries[key] = entry[V]{value: value, expiresAt: c.now().Add(c.ttl)}
}

// GetOrSet はないときだけ load を呼ぶ。
func (c *Cache[K, V]) GetOrSet(key K, load func(K) V) V {
	if v, ok := c.Get(key); ok {
		return v
	}
	v := load(key)
	c.Set(key, v)
	return v
}

// Len は入っている数を返す。
func (c *Cache[K, V]) Len() int {
	return len(c.entries)
}

// Map は値を変換した新しい Cache を返す。Go 1.27 からメソッドも自分の型パラメータ（U）を持てる。
func (c *Cache[K, V]) Map[U any](f func(V) U) *Cache[K, U] {
	out := NewCache[K, U](c.ttl, c.now)
	now := c.now()
	for k, e := range c.entries {
		if now.Before(e.expiresAt) {
			out.entries[k] = entry[U]{value: f(e.value), expiresAt: e.expiresAt}
		}
	}
	return out
}
