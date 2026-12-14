package generics

// Topic はイベントの名前と、運ぶ値の型 T を結びつける。
type Topic[T any] struct {
	name string
}

// NewTopic は Topic を作る。
func NewTopic[T any](name string) Topic[T] {
	return Topic[T]{name: name}
}

// Bus はイベントを配る。
type Bus struct {
	nextID    int
	listeners map[string]map[int]func(any)
}

// NewBus は Bus を作る。
func NewBus() *Bus {
	return &Bus{listeners: make(map[string]map[int]func(any))}
}

// Subscribe は topic にリスナーを登録し、登録を外す関数を返す。
func (b *Bus) Subscribe[T any](topic Topic[T], f func(T)) func() {
	id := b.nextID
	b.nextID++
	if b.listeners[topic.name] == nil {
		b.listeners[topic.name] = make(map[int]func(any))
	}
	b.listeners[topic.name][id] = func(v any) { f(v.(T)) }
	return func() { delete(b.listeners[topic.name], id) }
}

// Publish は topic のリスナーに v を渡す。
func (b *Bus) Publish[T any](topic Topic[T], v T) {
	for _, f := range b.listeners[topic.name] {
		f(v)
	}
}
