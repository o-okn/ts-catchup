// Package runtimes は 10 章（ランタイム）の Go 側。TS の handler.ts と同じ HTTP の振る舞いを持つ。
package runtimes

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
)

// DefaultNotes は notes.md の中身。go build で実行ファイルに埋め込まれる。
//
//go:embed notes.md
var DefaultNotes string

// NewHandler は notes を返す HTTP ハンドラを作る。
func NewHandler(notes string) http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /{$}", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		fmt.Fprint(w, "ok\n")
	})

	mux.HandleFunc("GET /notes", func(w http.ResponseWriter, r *http.Request) {
		query := r.URL.Query().Get("q")
		lines := []string{}
		for line := range strings.Lines(notes) {
			line = strings.TrimSuffix(line, "\n")
			if line != "" && strings.Contains(line, query) {
				lines = append(lines, line)
			}
		}
		writeJSON(w, http.StatusOK, map[string]any{"query": query, "lines": lines})
	})

	mux.HandleFunc("POST /echo", func(w http.ResponseWriter, r *http.Request) {
		body, err := io.ReadAll(r.Body)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		_, _ = w.Write([]byte(strings.ToUpper(string(body))))
	})

	mux.HandleFunc("GET /count", func(w http.ResponseWriter, r *http.Request) {
		to := 3
		if v := r.URL.Query().Get("to"); v != "" {
			n, err := strconv.Atoi(v)
			if err != nil || n < 1 || n > 100 {
				writeJSON(w, http.StatusBadRequest, map[string]string{"error": "to は 1〜100 の整数"})
				return
			}
			to = n
		}
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		rc := http.NewResponseController(w)
		for i := 1; i <= to; i++ {
			fmt.Fprintf(w, "%d\n", i)
			_ = rc.Flush()
		}
	})

	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "not found"})
	})

	return mux
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
