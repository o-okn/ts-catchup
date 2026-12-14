// Package textkit は 09 章（モジュール）の Go 側。TS の @ts-catchup/textkit と同じことをする。
package textkit

import (
	"strings"
	"unicode"

	"github.com/o-okn/ts-catchup/go/09-modules-and-tsconfig/internal/normalize"
)

// Slugify は文字と数字以外をハイフンにまとめる。
func Slugify(s string) string {
	words := strings.FieldsFunc(normalize.Normalize(s), func(r rune) bool {
		return !unicode.IsLetter(r) && !unicode.IsNumber(r)
	})
	return strings.Join(words, "-")
}

// WordCount は空白で区切った語の数を返す。
func WordCount(s string) int {
	return len(strings.Fields(normalize.Normalize(s)))
}
