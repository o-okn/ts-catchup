package validation

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestUnmarshalChecksTypesButNotValues(t *testing.T) {
	type User struct {
		Name string `json:"name"`
		Age  int    `json:"age"`
	}

	t.Run("型が違えばエラー", func(t *testing.T) {
		var u User
		err := json.Unmarshal([]byte(`{"name":"gopher","age":"sixteen"}`), &u)
		var typeErr *json.UnmarshalTypeError
		if !errors.As(err, &typeErr) {
			t.Fatalf("err = %v, want *json.UnmarshalTypeError", err)
		}
	})

	t.Run("足りないフィールドはゼロ値。ないのか 0 なのか区別できない", func(t *testing.T) {
		var missing, zero User
		if err := json.Unmarshal([]byte(`{"name":"gopher"}`), &missing); err != nil {
			t.Fatal(err)
		}
		if err := json.Unmarshal([]byte(`{"name":"gopher","age":0}`), &zero); err != nil {
			t.Fatal(err)
		}
		if missing != zero {
			t.Errorf("missing = %+v, zero = %+v", missing, zero)
		}
	})

	t.Run("値の範囲は見ない", func(t *testing.T) {
		var u User
		if err := json.Unmarshal([]byte(`{"name":"","age":-1}`), &u); err != nil {
			t.Fatalf("err = %v, want nil", err)
		}
	})

	t.Run("知らないフィールドは黙って捨てる", func(t *testing.T) {
		var u User
		if err := json.Unmarshal([]byte(`{"name":"gopher","age":16,"admin":true}`), &u); err != nil {
			t.Fatal(err)
		}
	})

	t.Run("ポインタにすれば、ないことが nil で分かる", func(t *testing.T) {
		var u struct {
			Age *int `json:"age"`
		}
		if err := json.Unmarshal([]byte(`{}`), &u); err != nil {
			t.Fatal(err)
		}
		if u.Age != nil {
			t.Errorf("Age = %v, want nil", *u.Age)
		}
	})
}

const repoJSON = `{
  "full_name": "o-okn/ts-catchup",
  "stargazers_count": 3,
  "topics": ["typescript", "go"],
  "license": null,
  "pushed_at": "2026-12-01T09:00:00Z",
  "description": "スキーマにないフィールド"
}`

func TestDecodeRepo(t *testing.T) {
	r, err := DecodeRepo([]byte(repoJSON))
	if err != nil {
		t.Fatal(err)
	}
	if r.FullName != "o-okn/ts-catchup" || len(r.Topics) != 2 || r.License != nil {
		t.Errorf("r = %+v", r)
	}
}

func TestDecodeRepoReportsAllProblems(t *testing.T) {
	_, err := DecodeRepo([]byte(`{"full_name":"no-slash","stargazers_count":-1}`))
	if err == nil {
		t.Fatal("err = nil")
	}
	for _, want := range []string{"full_name", "stargazers_count", "topics", "pushed_at"} {
		if !strings.Contains(err.Error(), want) {
			t.Errorf("err = %q, want to contain %q", err, want)
		}
	}
}

func TestDecodeRepoTimeIsParsedByType(t *testing.T) {
	_, err := DecodeRepo([]byte(strings.Replace(repoJSON, "2026-12-01T09:00:00Z", "yesterday", 1)))
	var parseErr *time.ParseError
	if !errors.As(err, &parseErr) {
		t.Errorf("err = %v", err)
	}
}

func TestFetchRepo(t *testing.T) {
	var gotPath string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotPath = r.URL.Path
		switch r.URL.Path {
		case "/repos/o-okn/ts-catchup":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(repoJSON))
		case "/repos/o-okn/broken":
			_, _ = w.Write([]byte(`{"full_name":"o-okn/broken","stargazers_count":"many"}`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()
	ctx := context.Background()

	r, err := FetchRepo(ctx, srv.Client(), srv.URL, "o-okn", "ts-catchup")
	if err != nil {
		t.Fatal(err)
	}
	if gotPath != "/repos/o-okn/ts-catchup" || r.StargazersCount != 3 {
		t.Errorf("path = %q, r = %+v", gotPath, r)
	}

	if _, err := FetchRepo(ctx, srv.Client(), srv.URL, "o-okn", "broken"); err == nil {
		t.Error("broken: err = nil")
	}
	if _, err := FetchRepo(ctx, srv.Client(), srv.URL, "o-okn", "nope"); err == nil || !strings.Contains(err.Error(), "404") {
		t.Errorf("nope: err = %v", err)
	}
}

func lookupFrom(env map[string]string) func(string) (string, bool) {
	return func(key string) (string, bool) {
		v, ok := env[key]
		return v, ok
	}
}

func TestLoadConfig(t *testing.T) {
	cfg, err := LoadConfig(lookupFrom(map[string]string{
		"DATABASE_URL": "postgres://localhost/app",
		"PORT":         "8080",
	}))
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Port != 8080 || cfg.LogLevel != "info" || cfg.Debug || cfg.DatabaseURL.Host != "localhost" {
		t.Errorf("cfg = %+v", cfg)
	}
}

func TestLoadConfigReportsAllProblems(t *testing.T) {
	_, err := LoadConfig(lookupFrom(map[string]string{
		"PORT":         "http",
		"DATABASE_URL": "mysql://x",
		"DEBUG":        "maybe",
	}))
	if err == nil {
		t.Fatal("err = nil")
	}
	for _, want := range []string{"PORT", "DATABASE_URL", "DEBUG"} {
		if !strings.Contains(err.Error(), want) {
			t.Errorf("err = %q, want to contain %q", err, want)
		}
	}
}
