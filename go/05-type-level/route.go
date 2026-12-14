// Package typelevel は 05 章で使うコード。TS の型レベルの計算に当たることを、
// Go では実行時の処理とコード生成でどう書くかを示す。
package typelevel

//go:generate go run ./cmd/routegen

import (
	"fmt"
	"net/url"
	"strings"
)

// MatchRoute は "/users/:id" のようなパターンに path を当てはめ、
// パラメータ名から値への map を返す。合わなければ ok は false。
// パラメータのセグメントが空のとき、エスケープが不正なときも合わないとみなす。
func MatchRoute(pattern, path string) (params map[string]string, ok bool) {
	patternSegs := strings.Split(pattern, "/")
	pathSegs := strings.Split(path, "/")
	if len(patternSegs) != len(pathSegs) {
		return nil, false
	}

	params = map[string]string{}
	for i, seg := range patternSegs {
		actual := pathSegs[i]
		if name, isParam := strings.CutPrefix(seg, ":"); isParam {
			v, err := url.PathUnescape(actual)
			if err != nil || v == "" {
				return nil, false
			}
			params[name] = v
		} else if seg != actual {
			return nil, false
		}
	}
	return params, true
}

// BuildPath はパターンのパラメータを params の値で埋める。足りなければエラー。
func BuildPath(pattern string, params map[string]string) (string, error) {
	segs := strings.Split(pattern, "/")
	for i, seg := range segs {
		name, isParam := strings.CutPrefix(seg, ":")
		if !isParam {
			continue
		}
		v, ok := params[name]
		if !ok {
			return "", fmt.Errorf("missing param: %s", name)
		}
		segs[i] = url.PathEscape(v)
	}
	return strings.Join(segs, "/"), nil
}
