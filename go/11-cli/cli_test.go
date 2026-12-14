package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
)

type fakeGitHub struct {
	pages [][]map[string]any
	delay time.Duration

	mu          sync.Mutex
	paths       []string
	auth        []string
	inFlight    int
	maxInFlight int
}

func issueJSON(number int, labels []string, pr bool) map[string]any {
	ls := []map[string]string{}
	for _, l := range labels {
		ls = append(ls, map[string]string{"name": l})
	}
	m := map[string]any{"number": number, "title": fmt.Sprintf("issue %d", number), "labels": ls}
	if pr {
		m["pull_request"] = map[string]any{}
	}
	return m
}

func (f *fakeGitHub) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	f.paths = append(f.paths, r.URL.Query().Get("page"))
	f.auth = append(f.auth, r.Header.Get("Authorization"))
	f.inFlight++
	f.maxInFlight = max(f.maxInFlight, f.inFlight)
	f.mu.Unlock()
	defer func() {
		f.mu.Lock()
		f.inFlight--
		f.mu.Unlock()
	}()

	select {
	case <-time.After(f.delay):
	case <-r.Context().Done():
		return
	}

	p, _ := strconv.Atoi(r.URL.Query().Get("page"))
	if p < 1 || p > len(f.pages) {
		http.NotFound(w, r)
		return
	}
	last := *r.URL
	q := last.Query()
	q.Set("page", strconv.Itoa(len(f.pages)))
	last.RawQuery = q.Encode()
	w.Header().Set("Link", fmt.Sprintf(`<http://%s%s>; rel="last"`, r.Host, last.String()))
	_ = json.NewEncoder(w).Encode(f.pages[p-1])
}

func defaultPages() [][]map[string]any {
	return [][]map[string]any{
		{issueJSON(1, []string{"bug"}, false), issueJSON(2, []string{"docs"}, false)},
		{issueJSON(3, []string{"bug"}, false), issueJSON(4, nil, true)},
		{issueJSON(5, nil, false)},
		{issueJSON(6, []string{"bug"}, false)},
	}
}

type result struct {
	code           int
	stdout, stderr string
}

func runWith(ctx context.Context, t *testing.T, h http.Handler, env map[string]string, args ...string) result {
	t.Helper()
	srv := httptest.NewServer(h)
	defer srv.Close()
	var stdout, stderr bytes.Buffer
	code := run(ctx, args, &stdout, &stderr, func(k string) string { return env[k] }, srv.Client(), srv.URL)
	return result{code, stdout.String(), stderr.String()}
}

func TestRunCountsLabelsWithLimitedConcurrency(t *testing.T) {
	gh := &fakeGitHub{pages: defaultPages(), delay: 5 * time.Millisecond}

	got := runWith(context.Background(), t, gh, nil, "-concurrency", "2", "o-okn/ts-catchup")

	if got.code != exitOK || got.stderr != "" {
		t.Fatalf("code = %d, stderr = %q", got.code, got.stderr)
	}
	want := "bug          3\n(ラベルなし)      1\ndocs         1\ntotal        5\n"
	if got.stdout != want {
		t.Errorf("stdout =\n%s\nwant\n%s", got.stdout, want)
	}
	if len(gh.paths) != 4 || gh.paths[0] != "1" {
		t.Errorf("pages = %v", gh.paths)
	}
	if gh.maxInFlight > 2 {
		t.Errorf("maxInFlight = %d, want <= 2", gh.maxInFlight)
	}
}

func TestRunSendsToken(t *testing.T) {
	gh := &fakeGitHub{pages: defaultPages()}

	runWith(context.Background(), t, gh, map[string]string{"GITHUB_TOKEN": "t0ken"}, "a/b")

	if gh.auth[0] != "Bearer t0ken" {
		t.Errorf("Authorization = %q", gh.auth[0])
	}
}

func TestRunMaxPages(t *testing.T) {
	gh := &fakeGitHub{pages: defaultPages()}

	got := runWith(context.Background(), t, gh, nil, "-max-pages", "2", "a/b")

	if got.code != exitOK || len(gh.paths) != 2 || !strings.Contains(got.stderr, "4 ページのうち 2 ページ") {
		t.Errorf("code = %d, pages = %v, stderr = %q", got.code, gh.paths, got.stderr)
	}
}

func TestRunUsageErrors(t *testing.T) {
	tests := map[string][]string{
		"引数なし":           {},
		"owner/repo でない": {"nope"},
		"state":          {"-state", "draft", "a/b"},
		"concurrency":    {"-concurrency", "0", "a/b"},
		"知らない flag":      {"-verbose", "a/b"},
		"flag が後ろ":       {"a/b", "-state", "all"},
	}
	for name, args := range tests {
		t.Run(name, func(t *testing.T) {
			got := runWith(context.Background(), t, &fakeGitHub{pages: defaultPages()}, nil, args...)
			if got.code != exitUsage || !strings.Contains(got.stderr, "使い方:") {
				t.Errorf("code = %d, stderr = %q", got.code, got.stderr)
			}
		})
	}
}

func TestRunHelp(t *testing.T) {
	got := runWith(context.Background(), t, &fakeGitHub{}, nil, "-h")
	if got.code != exitOK || !strings.Contains(got.stderr, "使い方:") {
		t.Errorf("code = %d, stderr = %q", got.code, got.stderr)
	}
}

func TestRunHTTPError(t *testing.T) {
	got := runWith(context.Background(), t, &fakeGitHub{}, nil, "a/b")
	if got.code != exitError || !strings.Contains(got.stderr, "404 Not Found") {
		t.Errorf("code = %d, stderr = %q", got.code, got.stderr)
	}
}

func TestRunValidatesResponse(t *testing.T) {
	h := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`[{"number":0,"title":"x"}]`))
	})
	got := runWith(context.Background(), t, h, nil, "a/b")
	if got.code != exitError || !strings.Contains(got.stderr, "unexpected response") {
		t.Errorf("code = %d, stderr = %q", got.code, got.stderr)
	}
}

func TestRunTimeout(t *testing.T) {
	gh := &fakeGitHub{pages: defaultPages(), delay: 10 * time.Second}

	start := time.Now()
	got := runWith(context.Background(), t, gh, nil, "-timeout", "50ms", "a/b")

	if got.code != exitError || !strings.Contains(got.stderr, "タイムアウトした（50ms）") {
		t.Errorf("code = %d, stderr = %q", got.code, got.stderr)
	}
	if d := time.Since(start); d > 2*time.Second {
		t.Errorf("took %s", d)
	}
}

func TestRunInterrupted(t *testing.T) {
	gh := &fakeGitHub{pages: defaultPages(), delay: 10 * time.Second}
	ctx, cancel := context.WithCancel(context.Background())
	time.AfterFunc(20*time.Millisecond, cancel)

	got := runWith(ctx, t, gh, nil, "a/b")

	if got.code != exitInterrupted || got.stderr != "中断した\n" {
		t.Errorf("code = %d, stderr = %q", got.code, got.stderr)
	}
}

func TestLastPageOf(t *testing.T) {
	link := `<https://api.github.com/repositories/1/issues?page=2>; rel="next", <https://api.github.com/repositories/1/issues?page=7>; rel="last"`
	if got := lastPageOf(link, 1); got != 7 {
		t.Errorf("lastPageOf = %d", got)
	}
	if got := lastPageOf("", 3); got != 3 {
		t.Errorf("lastPageOf(empty) = %d", got)
	}
}
