// Package unions は 03 章（union と絞り込み）と見比べる Go のコード。
package unions

import (
	"fmt"
	"strconv"
	"time"
)

// User は取得するデータ。
type User struct {
	ID   string
	Name string
}

// State は通信の状態。isState が非公開なので、このパッケージの外では実装を増やせない（sealed interface）。
type State interface {
	isState()
}

// Idle はまだ何もしていない状態。
type Idle struct{}

// Loading は読み込み中の状態。
type Loading struct {
	StartedAt int64
}

// Success は読み込みが終わった状態。
type Success struct {
	Data []User
}

// Failed は読み込みに失敗した状態。
type Failed struct {
	Err error
}

func (Idle) isState()    {}
func (Loading) isState() {}
func (Success) isState() {}
func (Failed) isState()  {}

// Event は状態を変えるきっかけ。
type Event interface {
	isEvent()
}

// Start は読み込みを始める。
type Start struct {
	At int64
}

// Resolve は読み込みが成功した。
type Resolve struct {
	Data []User
}

// Reject は読み込みが失敗した。
type Reject struct {
	Err error
}

// Reset は最初の状態に戻す。
type Reset struct{}

func (Start) isEvent()   {}
func (Resolve) isEvent() {}
func (Reject) isEvent()  {}
func (Reset) isEvent()   {}

// Transition は状態とイベントから次の状態を返す。
func Transition(s State, e Event) State {
	_, loading := s.(Loading)
	switch e := e.(type) {
	case Start:
		if loading {
			return s
		}
		return Loading{StartedAt: e.At}
	case Resolve:
		if !loading {
			return s
		}
		return Success{Data: e.Data}
	case Reject:
		if !loading {
			return s
		}
		return Failed{Err: e.Err}
	case Reset:
		return Idle{}
	default:
		panic(fmt.Sprintf("unexpected event: %T", e))
	}
}

// Describe は状態を人が読める文字列にする。
func Describe(s State) string {
	switch s := s.(type) {
	case Idle:
		return "待機中"
	case Loading:
		return fmt.Sprintf("読み込み中（%d から）", s.StartedAt)
	case Success:
		return fmt.Sprintf("%d 件", len(s.Data))
	case Failed:
		return "失敗: " + s.Err.Error()
	default:
		panic(fmt.Sprintf("unexpected state: %T", s))
	}
}

// Level はログのレベル。Go には enum がないので、名前付きの整数型と定数で表す。
type Level int

// Level の値。
const (
	LevelDebug Level = iota
	LevelInfo
	LevelWarn
	LevelError
)

// String は fmt.Stringer を満たす。
func (l Level) String() string {
	switch l {
	case LevelDebug:
		return "debug"
	case LevelInfo:
		return "info"
	case LevelWarn:
		return "warn"
	case LevelError:
		return "error"
	default:
		return "Level(" + strconv.Itoa(int(l)) + ")"
	}
}

// FormatValue は any を type switch で絞り込む（TS の typeof / instanceof にあたる）。
func FormatValue(v any) string {
	switch v := v.(type) {
	case nil:
		return "(なし)"
	case time.Time:
		return v.Format(time.DateOnly)
	case float64:
		return strconv.FormatFloat(v, 'f', 2, 64)
	case bool:
		if v {
			return "はい"
		}
		return "いいえ"
	case string:
		return v
	default:
		return fmt.Sprintf("%v", v)
	}
}
