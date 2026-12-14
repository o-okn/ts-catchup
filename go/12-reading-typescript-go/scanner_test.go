package readingtsgo

import (
	"slices"
	"testing"
)

// sample は src/12-reading-typescript-go/sample.ts と同じ中身。
const sample = `export function add(a: number, b: number): number {
  return a + b;
}

export const total: number = add(1, 2);
`

func kinds(tokens []TokenInfo) []string {
	var names []string
	for _, tok := range tokens {
		names = append(names, tok.Kind.String())
	}
	return names
}

func TestTokenizeSample(t *testing.T) {
	got := kinds(Tokenize(sample))
	want := []string{
		"ExportKeyword", "FunctionKeyword", "Identifier", "OpenParenToken",
		"Identifier", "ColonToken", "NumberKeyword", "CommaToken",
		"Identifier", "ColonToken", "NumberKeyword", "CloseParenToken",
		"ColonToken", "NumberKeyword", "OpenBraceToken",
		"ReturnKeyword", "Identifier", "PlusToken", "Identifier", "SemicolonToken",
		"CloseBraceToken",
		"ExportKeyword", "ConstKeyword", "Identifier", "ColonToken", "NumberKeyword", "EqualsToken",
		"Identifier", "OpenParenToken", "NumericLiteral", "CommaToken", "NumericLiteral",
		"CloseParenToken", "SemicolonToken",
	}
	if !slices.Equal(got, want) {
		t.Errorf("kinds =\n%v\nwant\n%v", got, want)
	}
}

func TestPositionsAreUTF8Bytes(t *testing.T) {
	tokens := Tokenize("const あ = 1;")
	want := []TokenInfo{
		{KindConstKeyword, 0, 5, "const"},
		{KindIdentifier, 6, 9, "あ"}, // 「あ」は UTF-8 で 3 バイト
		{KindEqualsToken, 10, 11, "="},
		{KindNumericLiteral, 12, 13, "1"},
		{KindSemicolonToken, 13, 14, ";"},
	}
	if !slices.Equal(tokens, want) {
		t.Errorf("tokens =\n%v\nwant\n%v", tokens, want)
	}
}

func TestStringLiteralValue(t *testing.T) {
	s := NewScanner(`'it\'s' "a\nb"`)

	if s.Scan() != KindStringLiteral || s.TokenValue() != "it's" || s.TokenText() != `'it\'s'` {
		t.Errorf("1st: kind=%v value=%q text=%q", s.Token(), s.TokenValue(), s.TokenText())
	}
	if s.Scan() != KindStringLiteral || s.TokenValue() != "a\nb" {
		t.Errorf("2nd: kind=%v value=%q", s.Token(), s.TokenValue())
	}
	if s.Scan() != KindEndOfFile {
		t.Errorf("3rd: kind=%v, want EndOfFile", s.Token())
	}
}

func TestUnterminatedString(t *testing.T) {
	s := NewScanner("\"abc\nx")
	s.Scan()
	if !s.IsUnterminated() || s.TokenValue() != "abc" {
		t.Errorf("unterminated=%v value=%q", s.IsUnterminated(), s.TokenValue())
	}
	if s.Scan() != KindIdentifier || !s.HasPrecedingLineBreak() {
		t.Errorf("next: kind=%v lineBreak=%v", s.Token(), s.HasPrecedingLineBreak())
	}
}

func TestPrecedingLineBreak(t *testing.T) {
	s := NewScanner("return\nx // comment\ny")
	var got []bool
	for s.Scan() != KindEndOfFile {
		got = append(got, s.HasPrecedingLineBreak())
	}
	if want := []bool{false, true, true}; !slices.Equal(got, want) {
		t.Errorf("line breaks = %v, want %v", got, want)
	}
}

func TestLookAheadRestoresState(t *testing.T) {
	s := NewScanner("(a) => a")
	s.Scan() // (

	isArrow := s.LookAhead(func() bool {
		s.Scan() // a
		s.Scan() // )
		return s.Scan() == KindEqualsGreaterThanToken
	})

	if !isArrow {
		t.Error("LookAhead did not find =>")
	}
	if s.Token() != KindOpenParenToken || s.TokenEnd() != 1 {
		t.Errorf("after LookAhead: token=%v end=%d, want ( at 1", s.Token(), s.TokenEnd())
	}
	if s.Scan() != KindIdentifier || s.TokenValue() != "a" {
		t.Errorf("next token = %v %q", s.Token(), s.TokenValue())
	}
}

func TestMarkIsACopy(t *testing.T) {
	s := NewScanner("a b")
	s.Scan()
	state := s.Mark()
	s.Scan()
	if state.tokenValue != "a" {
		t.Errorf("saved state changed: %q", state.tokenValue)
	}
}
