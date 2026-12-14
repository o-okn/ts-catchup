package runtimes

import (
	"bufio"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestHandlerWithoutServer(t *testing.T) {
	h := NewHandler(DefaultNotes)
	rec := httptest.NewRecorder()

	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/notes?q=Go", nil))

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d", rec.Code)
	}
	var got struct {
		Query string   `json:"query"`
		Lines []string `json:"lines"`
	}
	if err := json.NewDecoder(rec.Body).Decode(&got); err != nil {
		t.Fatal(err)
	}
	want := "- Go は net/http がサーバーもクライアントも持っている"
	if got.Query != "Go" || len(got.Lines) != 1 || got.Lines[0] != want {
		t.Errorf("got = %+v", got)
	}
}

func TestDefaultNotesIsEmbedded(t *testing.T) {
	if !strings.HasPrefix(DefaultNotes, "# メモ") {
		t.Errorf("DefaultNotes = %q", DefaultNotes)
	}
}

func TestHandlerOverHTTP(t *testing.T) {
	srv := httptest.NewServer(NewHandler(DefaultNotes))
	defer srv.Close()

	t.Run("本文を受け取る", func(t *testing.T) {
		res, err := srv.Client().Post(srv.URL+"/echo", "text/plain", strings.NewReader("gopher"))
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		b, _ := io.ReadAll(res.Body)
		if string(b) != "GOPHER" {
			t.Errorf("body = %q", b)
		}
	})

	t.Run("少しずつ書いた本文を、行ごとに読む", func(t *testing.T) {
		res, err := srv.Client().Get(srv.URL + "/count?to=5")
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		var lines []string
		sc := bufio.NewScanner(res.Body)
		for sc.Scan() {
			lines = append(lines, sc.Text())
		}
		if strings.Join(lines, ",") != "1,2,3,4,5" {
			t.Errorf("lines = %v", lines)
		}
	})

	for path, want := range map[string]int{
		"/":             http.StatusOK,
		"/count?to=abc": http.StatusBadRequest,
		"/nope":         http.StatusNotFound,
	} {
		t.Run(path, func(t *testing.T) {
			res, err := srv.Client().Get(srv.URL + path)
			if err != nil {
				t.Fatal(err)
			}
			res.Body.Close()
			if res.StatusCode != want {
				t.Errorf("status = %d, want %d", res.StatusCode, want)
			}
		})
	}
}
