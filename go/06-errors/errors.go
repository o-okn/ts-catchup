// Package errs は 06 章で使うコード。Go の error を値として返す書き方を、
// TS の例外と Result 型に並べて見る。
package errs

import (
	"errors"
	"fmt"
	"strconv"
	"strings"
)

// ErrPermission は番兵（sentinel）エラー。errors.Is で同じ値かを比べる。
var ErrPermission = errors.New("permission denied")

// NotFoundError は TS の NotFoundError に当たる。errors.As / errors.AsType で取り出す。
type NotFoundError struct {
	Resource string
	ID       string
}

func (e *NotFoundError) Error() string {
	return fmt.Sprintf("%s %s not found", e.Resource, e.ID)
}

// ValidationError は入力の 1 つのフィールドの誤り。
type ValidationError struct {
	Field   string
	Message string
}

func (e *ValidationError) Error() string {
	return e.Field + ": " + e.Message
}

var users = map[string]string{"1": "gopher"}

// FindUser は id のユーザー名を返す。いなければ *NotFoundError。
func FindUser(id string) (string, error) {
	name, ok := users[id]
	if !ok {
		return "", &NotFoundError{Resource: "user", ID: id}
	}
	return name, nil
}

// LoadProfile は FindUser のエラーを %w でラップして返す。
func LoadProfile(id string) (string, error) {
	name, err := FindUser(id)
	if err != nil {
		return "", fmt.Errorf("load profile %s: %w", id, err)
	}
	return "profile of " + name, nil
}

// ValidateUser は見つかった誤りを errors.Join でまとめて返す（TS の AggregateError に当たる）。
func ValidateUser(name string, age int) error {
	var errs []error
	if name == "" {
		errs = append(errs, &ValidationError{Field: "name", Message: "required"})
	}
	if age < 0 {
		errs = append(errs, &ValidationError{Field: "age", Message: "must be positive"})
	}
	return errors.Join(errs...)
}

// AgeErrorKind は ParseAge の失敗の種類。
type AgeErrorKind int

const (
	NotANumber AgeErrorKind = iota + 1
	OutOfRange
)

// AgeError は ParseAge の失敗。
type AgeError struct {
	Kind  AgeErrorKind
	Input string
}

func (e *AgeError) Error() string {
	switch e.Kind {
	case NotANumber:
		return strconv.Quote(e.Input) + " is not an integer"
	case OutOfRange:
		return e.Input + " is out of range"
	default:
		return "invalid age " + strconv.Quote(e.Input)
	}
}

// ParseAge は TS の parseAge と同じ。Go では (値, error) の 2 つを返すのが Result 型に当たる。
func ParseAge(input string) (int, error) {
	n, err := strconv.Atoi(strings.TrimSpace(input))
	if err != nil {
		return 0, &AgeError{Kind: NotANumber, Input: input}
	}
	if n < 0 || n > 150 {
		return 0, &AgeError{Kind: OutOfRange, Input: input}
	}
	return n, nil
}

// MustParseAge は失敗したら panic する。panic は TS の throw に近いが、
// Go では「プログラムの誤り」にだけ使う。
func MustParseAge(input string) int {
	n, err := ParseAge(input)
	if err != nil {
		panic(err)
	}
	return n
}

// Recover は f の panic を error に変える（TS の tryCatch に当たる）。
// panic には error 以外の値も渡せるので、TS の catch (e: unknown) と同じ問題がある。
func Recover(f func()) (err error) {
	defer func() {
		r := recover()
		if r == nil {
			return
		}
		if e, ok := r.(error); ok {
			err = e
			return
		}
		err = fmt.Errorf("non-error panic: %v", r)
	}()
	f()
	return nil
}
