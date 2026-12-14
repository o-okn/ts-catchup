package readingtsgo

import (
	"cmp"
	"encoding/json"
	"io"
	"slices"
	"strings"
)

// TraceEvent は tsc --generateTrace が書く trace.json の 1 イベント（Chrome の Trace Event Format）。
type TraceEvent struct {
	Name  string    `json:"name"`
	Cat   string    `json:"cat"`
	Phase string    `json:"ph"` // "B" 開始、"E" 終了、"X" 長さ付き、"M" メタデータ
	TS    float64   `json:"ts"` // マイクロ秒
	TID   int       `json:"tid"`
	Args  TraceArgs `json:"args"`
}

// TraceArgs は TraceEvent の args のうち、ここで使うもの。
type TraceArgs struct {
	Path      string `json:"path"`
	CheckerID *int   `json:"checkerId"` // ないこともあるのでポインタ
	Name      string `json:"name"`      // thread_name のメタデータで使う
}

// ParseTrace は trace.json を読む。
func ParseTrace(r io.Reader) ([]TraceEvent, error) {
	var events []TraceEvent
	if err := json.NewDecoder(r).Decode(&events); err != nil {
		return nil, err
	}
	return events, nil
}

// CheckerOf は、各ファイルをどの checker（checkerId）が型チェックしたかを返す。
func CheckerOf(events []TraceEvent) map[string]int {
	out := map[string]int{}
	for _, e := range events {
		if e.Name == "checkSourceFile" && e.Phase == "B" && e.Args.CheckerID != nil {
			out[e.Args.Path] = *e.Args.CheckerID
		}
	}
	return out
}

// FilesPerChecker は checkerId ごとのファイル数を返す。
func FilesPerChecker(events []TraceEvent) map[int]int {
	out := map[int]int{}
	for _, id := range CheckerOf(events) {
		out[id]++
	}
	return out
}

// PhasesOf は、パスが suffix で終わるファイルについて、開始したフェーズ（parse・bind・check など）を時刻順に返す。
func PhasesOf(events []TraceEvent, suffix string) []string {
	var matched []TraceEvent
	for _, e := range events {
		if e.Phase == "B" && strings.HasSuffix(e.Args.Path, suffix) {
			matched = append(matched, e)
		}
	}
	slices.SortStableFunc(matched, func(a, b TraceEvent) int { return cmp.Compare(a.TS, b.TS) })
	phases := make([]string, 0, len(matched))
	for _, e := range matched {
		phases = append(phases, e.Cat+":"+e.Name)
	}
	return phases
}
