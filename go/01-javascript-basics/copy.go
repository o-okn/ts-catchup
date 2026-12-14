package basics

import (
	"maps"
	"slices"
)

// Address は User の住所。
type Address struct {
	City string
}

// User は値、スライス、ポインタ、マップを持つ。
type User struct {
	Name    string
	Tags    []string
	Address *Address
	Meta    map[string]string
}

// Clone は User を深くコピーする。Go には汎用の深いコピーがないので、型ごとに書く。
func (u User) Clone() User {
	c := u
	c.Tags = slices.Clone(u.Tags)
	if u.Address != nil {
		a := *u.Address
		c.Address = &a
	}
	c.Meta = maps.Clone(u.Meta)
	return c
}
