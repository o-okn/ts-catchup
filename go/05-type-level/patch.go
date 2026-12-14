package typelevel

import "reflect"

// User は TS の章の User に当たる。
type User struct {
	ID    int
	Name  string
	Email string
}

// UserPatch は TS の Partial<User> に当たる。Go には型から型を作る仕組みがないので、
// 「ない」を表すためにポインタにしたフィールドを手で（またはコード生成で）書く。
type UserPatch struct {
	Name  *string
	Email *string
}

// Apply は nil でないフィールドだけを u に反映した新しい User を返す。
func (p UserPatch) Apply(u User) User {
	if p.Name != nil {
		u.Name = *p.Name
	}
	if p.Email != nil {
		u.Email = *p.Email
	}
	return u
}

// FieldNames は構造体のフィールド名を返す。TS の keyof に近いが、
// 型でなく実行時の値（reflect）として得られる。
func FieldNames(v any) []string {
	t := reflect.TypeOf(v)
	if t == nil || t.Kind() != reflect.Struct {
		return nil
	}
	names := make([]string, 0, t.NumField())
	for f := range t.Fields() {
		names = append(names, f.Name)
	}
	return names
}
