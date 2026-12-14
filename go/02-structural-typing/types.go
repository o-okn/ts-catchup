// Package structural は 02 章（型の基本と構造的型付け）と見比べる Go のコード。
package structural

import (
	"errors"
	"fmt"
	"math"
	"regexp"
	"strings"
)

// Point は 2 次元の点。
type Point struct {
	X, Y float64
}

// Vec は Point と同じフィールドを持つが、別の名前の型。
type Vec struct {
	X, Y float64
}

// Length は原点からの距離。
func Length(p Point) float64 {
	return math.Hypot(p.X, p.Y)
}

// Named は名前を返せるものなら何でも満たす interface。
type Named interface {
	Name() string
}

// Gopher は Named を満たす。implements の宣言はいらない。
type Gopher struct{ name string }

// Name は Gopher の名前を返す。
func (g Gopher) Name() string { return g.name }

// Ferris も Named を満たす。
type Ferris struct{ name string }

// Name は Ferris の名前を返す。
func (f Ferris) Name() string { return f.name }

// Label は Named を受け取る。
func Label(n Named) string {
	return fmt.Sprintf("<%s>", n.Name())
}

// UserID は string をもとにした別の型。
type UserID string

// OrderID も string をもとにした別の型。
type OrderID string

var (
	userIDPattern  = regexp.MustCompile(`^u_[0-9a-z]+$`)
	orderIDPattern = regexp.MustCompile(`^o_[0-9a-z]+$`)
)

// ErrInvalidID は ID の形が正しくないときのエラー。
var ErrInvalidID = errors.New("invalid id")

// ParseUserID は形を確かめてから UserID を返す。
func ParseUserID(s string) (UserID, error) {
	if !userIDPattern.MatchString(s) {
		return "", fmt.Errorf("user id %q: %w", s, ErrInvalidID)
	}
	return UserID(s), nil
}

// ParseOrderID は形を確かめてから OrderID を返す。
func ParseOrderID(s string) (OrderID, error) {
	if !orderIDPattern.MatchString(s) {
		return "", fmt.Errorf("order id %q: %w", s, ErrInvalidID)
	}
	return OrderID(s), nil
}

// FindOrders は UserID だけを受け取る。
func FindOrders(user UserID) []OrderID {
	return []OrderID{OrderID("o_" + strings.TrimPrefix(string(user), "u_") + "1")}
}

// Settings は外から書き換えられない設定。Go には readonly がないので、非公開のフィールドとメソッドで守る。
type Settings struct {
	level string
	tags  []string
}

// NewSettings は Settings を作る。tags はコピーして持つ。
func NewSettings(level string, tags []string) Settings {
	return Settings{level: level, tags: append([]string(nil), tags...)}
}

// Level は設定のレベルを返す。
func (s Settings) Level() string { return s.level }

// Tags はタグのコピーを返す。
func (s Settings) Tags() []string { return append([]string(nil), s.tags...) }

// WithTag はタグを足した新しい Settings を返す。
func (s Settings) WithTag(tag string) Settings {
	return NewSettings(s.level, append(s.Tags(), tag))
}

// Level の値として使える定数。
const (
	LevelDebug = "debug"
	LevelInfo  = "info"
	LevelWarn  = "warn"
	LevelError = "error"
)
