// Package normalize は textkit の中だけで使う。internal の下にあるので、
// go/09-modules-and-tsconfig の外からは import できない。
package normalize

import "strings"

// Normalize は前後の空白を落として小文字にする。
func Normalize(s string) string {
	return strings.ToLower(strings.TrimSpace(s))
}
