package basics

import "testing"

func newUser() User {
	return User{
		Name:    "gopher",
		Tags:    []string{"go"},
		Address: &Address{City: "Tokyo"},
		Meta:    map[string]string{"lang": "go"},
	}
}

func TestStructAssignmentIsShallow(t *testing.T) {
	u := newUser()
	c := u
	c.Name = "ferris"
	c.Tags[0] = "rust"
	c.Address.City = "Osaka"
	c.Meta["lang"] = "rust"

	if u.Name != "gopher" {
		t.Errorf("u.Name = %q（値のフィールドはコピーされる）", u.Name)
	}
	if u.Tags[0] != "rust" || u.Address.City != "Osaka" || u.Meta["lang"] != "rust" {
		t.Errorf("u = %+v（スライス・ポインタ・マップは共有される）", u)
	}
}

func TestAppendMayOrMayNotShare(t *testing.T) {
	u := newUser()
	c := u
	c.Tags = append(c.Tags, "rust")

	if len(u.Tags) != 1 {
		t.Errorf("len(u.Tags) = %d, want 1（長さはスライスごとに持つ）", len(u.Tags))
	}
}

func TestClone(t *testing.T) {
	u := newUser()
	c := u.Clone()
	c.Tags[0] = "rust"
	c.Address.City = "Osaka"
	c.Meta["lang"] = "rust"

	if u.Tags[0] != "go" || u.Address.City != "Tokyo" || u.Meta["lang"] != "go" {
		t.Errorf("u = %+v, want unchanged", u)
	}
}
