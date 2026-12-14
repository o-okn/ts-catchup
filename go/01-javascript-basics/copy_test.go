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
	full := make([]string, 1, 1)
	grown := append(full, "rust")
	grown[0] = "changed"
	if full[0] != "" {
		t.Errorf("full[0] = %q, want \"\"（cap が足りないと append は新しい配列を作る）", full[0])
	}

	roomy := make([]string, 1, 2)
	shared := append(roomy, "rust")
	shared[0] = "changed"
	if roomy[0] != "changed" {
		t.Errorf("roomy[0] = %q, want \"changed\"（cap に余裕があると同じ配列に書く）", roomy[0])
	}
	if len(roomy) != 1 {
		t.Errorf("len(roomy) = %d, want 1（長さはスライスごとに持つ）", len(roomy))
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
