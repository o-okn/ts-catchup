// Package readingtsgo は 12 章で使う。typescript-go の作りを小さく真似したコード。
package readingtsgo

import (
	"strings"
	"unicode"
	"unicode/utf8"
)

// Kind はトークンの種類。名前は typescript-go の ast.Kind（から "Kind" を除いたもの）にそろえる。
type Kind int16

// トークンの種類。typescript-go の internal/ast/kind_generated.go と同じく iota で並べる。
const (
	KindUnknown Kind = iota
	KindEndOfFile
	KindNumericLiteral
	KindStringLiteral
	KindIdentifier
	KindOpenBraceToken
	KindCloseBraceToken
	KindOpenParenToken
	KindCloseParenToken
	KindDotToken
	KindSemicolonToken
	KindCommaToken
	KindColonToken
	KindEqualsToken
	KindEqualsGreaterThanToken
	KindPlusToken
	KindMinusToken
	KindAsteriskToken
	KindConstKeyword
	KindExportKeyword
	KindFunctionKeyword
	KindLetKeyword
	KindReturnKeyword
	KindNumberKeyword
	KindStringKeyword
)

var kindNames = [...]string{
	KindUnknown:                "Unknown",
	KindEndOfFile:              "EndOfFile",
	KindNumericLiteral:         "NumericLiteral",
	KindStringLiteral:          "StringLiteral",
	KindIdentifier:             "Identifier",
	KindOpenBraceToken:         "OpenBraceToken",
	KindCloseBraceToken:        "CloseBraceToken",
	KindOpenParenToken:         "OpenParenToken",
	KindCloseParenToken:        "CloseParenToken",
	KindDotToken:               "DotToken",
	KindSemicolonToken:         "SemicolonToken",
	KindCommaToken:             "CommaToken",
	KindColonToken:             "ColonToken",
	KindEqualsToken:            "EqualsToken",
	KindEqualsGreaterThanToken: "EqualsGreaterThanToken",
	KindPlusToken:              "PlusToken",
	KindMinusToken:             "MinusToken",
	KindAsteriskToken:          "AsteriskToken",
	KindConstKeyword:           "ConstKeyword",
	KindExportKeyword:          "ExportKeyword",
	KindFunctionKeyword:        "FunctionKeyword",
	KindLetKeyword:             "LetKeyword",
	KindReturnKeyword:          "ReturnKeyword",
	KindNumberKeyword:          "NumberKeyword",
	KindStringKeyword:          "StringKeyword",
}

func (k Kind) String() string {
	if int(k) < len(kindNames) {
		return kindNames[k]
	}
	return "Kind(?)"
}

var keywords = map[string]Kind{
	"const":    KindConstKeyword,
	"export":   KindExportKeyword,
	"function": KindFunctionKeyword,
	"let":      KindLetKeyword,
	"return":   KindReturnKeyword,
	"number":   KindNumberKeyword,
	"string":   KindStringKeyword,
}

// TokenFlags はトークンに付く印。
type TokenFlags uint8

// トークンの印。
const (
	TokenFlagsPrecedingLineBreak TokenFlags = 1 << iota
	TokenFlagsUnterminated

	TokenFlagsNone TokenFlags = 0
)

// ScannerState は巻き戻しのために保存する状態。typescript-go と同じく Scanner に埋め込む。
type ScannerState struct {
	pos        int // 次に読むバイト位置（= 今のトークンの終わり）
	tokenStart int // 今のトークンの始まり（空白を除く）
	token      Kind
	tokenValue string
	tokenFlags TokenFlags
}

// Scanner はソースの文字列を 1 トークンずつ読む。位置は UTF-8 のバイト単位。
type Scanner struct {
	text string
	ScannerState
}

// NewScanner は text を読む Scanner を作る。
func NewScanner(text string) *Scanner {
	return &Scanner{text: text}
}

// Token は今のトークンの種類を返す。
func (s *Scanner) Token() Kind { return s.token }

// TokenStart は今のトークンの開始位置（バイト）を返す。
func (s *Scanner) TokenStart() int { return s.tokenStart }

// TokenEnd は今のトークンの終了位置（バイト）を返す。
func (s *Scanner) TokenEnd() int { return s.pos }

// TokenText は今のトークンのソース上の文字列を返す。
func (s *Scanner) TokenText() string { return s.text[s.tokenStart:s.pos] }

// TokenValue は識別子の名前や、エスケープを解いた文字列リテラルの中身を返す。
func (s *Scanner) TokenValue() string { return s.tokenValue }

// HasPrecedingLineBreak はトークンの前に改行があったかを返す。
func (s *Scanner) HasPrecedingLineBreak() bool {
	return s.tokenFlags&TokenFlagsPrecedingLineBreak != 0
}

// IsUnterminated は文字列リテラルが閉じていないかを返す。
func (s *Scanner) IsUnterminated() bool {
	return s.tokenFlags&TokenFlagsUnterminated != 0
}

// Mark は今の状態を値として返す。構造体の代入はコピーなので、これだけで保存になる。
func (s *Scanner) Mark() ScannerState { return s.ScannerState }

// Rewind は Mark で保存した状態に戻す。
func (s *Scanner) Rewind(state ScannerState) { s.ScannerState = state }

// LookAhead は fn を実行したあと、状態を元に戻す。
func (s *Scanner) LookAhead(fn func() bool) bool {
	state := s.Mark()
	defer s.Rewind(state)
	return fn()
}

func (s *Scanner) charAt(offset int) byte {
	if i := s.pos + offset; i < len(s.text) {
		return s.text[i]
	}
	return 0
}

// Scan は次のトークンを読み、その種類を返す。
func (s *Scanner) Scan() Kind {
	s.tokenFlags = TokenFlagsNone
	s.tokenValue = ""
	for {
		s.tokenStart = s.pos
		if s.pos >= len(s.text) {
			s.token = KindEndOfFile
			return s.token
		}
		ch := s.text[s.pos]
		switch ch {
		case ' ', '\t', '\r':
			s.pos++
			continue
		case '\n':
			s.tokenFlags |= TokenFlagsPrecedingLineBreak
			s.pos++
			continue
		case '/':
			if s.charAt(1) == '/' {
				for s.pos < len(s.text) && s.text[s.pos] != '\n' {
					s.pos++
				}
				continue
			}
			s.pos++
			s.token = KindUnknown
		case '"', '\'':
			s.tokenValue = s.scanString(ch)
			s.token = KindStringLiteral
		case '{':
			s.pos++
			s.token = KindOpenBraceToken
		case '}':
			s.pos++
			s.token = KindCloseBraceToken
		case '(':
			s.pos++
			s.token = KindOpenParenToken
		case ')':
			s.pos++
			s.token = KindCloseParenToken
		case '.':
			s.pos++
			s.token = KindDotToken
		case ';':
			s.pos++
			s.token = KindSemicolonToken
		case ',':
			s.pos++
			s.token = KindCommaToken
		case ':':
			s.pos++
			s.token = KindColonToken
		case '=':
			if s.charAt(1) == '>' {
				s.pos += 2
				s.token = KindEqualsGreaterThanToken
			} else {
				s.pos++
				s.token = KindEqualsToken
			}
		case '+':
			s.pos++
			s.token = KindPlusToken
		case '-':
			s.pos++
			s.token = KindMinusToken
		case '*':
			s.pos++
			s.token = KindAsteriskToken
		default:
			switch {
			case isDigit(ch):
				s.scanNumber()
				s.token = KindNumericLiteral
			case ch < utf8.RuneSelf:
				if isASCIIIdentifierStart(ch) {
					s.scanIdentifier()
				} else {
					s.pos++
					s.token = KindUnknown
				}
			default:
				r, size := utf8.DecodeRuneInString(s.text[s.pos:])
				if unicode.IsLetter(r) {
					s.scanIdentifier()
				} else {
					s.pos += size
					s.token = KindUnknown
				}
			}
		}
		return s.token
	}
}

func (s *Scanner) scanNumber() {
	for s.pos < len(s.text) && isDigit(s.text[s.pos]) {
		s.pos++
	}
	if s.charAt(0) == '.' && isDigit(s.charAt(1)) {
		s.pos++
		for s.pos < len(s.text) && isDigit(s.text[s.pos]) {
			s.pos++
		}
	}
	s.tokenValue = s.text[s.tokenStart:s.pos]
}

func (s *Scanner) scanIdentifier() {
	for s.pos < len(s.text) {
		ch := s.text[s.pos]
		if ch < utf8.RuneSelf {
			if !isASCIIIdentifierStart(ch) && !isDigit(ch) {
				break
			}
			s.pos++
			continue
		}
		r, size := utf8.DecodeRuneInString(s.text[s.pos:])
		if !unicode.IsLetter(r) && !unicode.IsDigit(r) {
			break
		}
		s.pos += size
	}
	s.tokenValue = s.text[s.tokenStart:s.pos]
	if kw, ok := keywords[s.tokenValue]; ok {
		s.token = kw
	} else {
		s.token = KindIdentifier
	}
}

func (s *Scanner) scanString(quote byte) string {
	s.pos++ // 開きの引用符
	var b strings.Builder
	for {
		if s.pos >= len(s.text) || s.text[s.pos] == '\n' {
			s.tokenFlags |= TokenFlagsUnterminated
			return b.String()
		}
		ch := s.text[s.pos]
		if ch == quote {
			s.pos++
			return b.String()
		}
		if ch == '\\' && s.pos+1 < len(s.text) {
			switch next := s.text[s.pos+1]; next {
			case 'n':
				b.WriteByte('\n')
			case 't':
				b.WriteByte('\t')
			default:
				b.WriteByte(next)
			}
			s.pos += 2
			continue
		}
		b.WriteByte(ch)
		s.pos++
	}
}

func isDigit(ch byte) bool { return '0' <= ch && ch <= '9' }

func isASCIIIdentifierStart(ch byte) bool {
	return 'a' <= ch && ch <= 'z' || 'A' <= ch && ch <= 'Z' || ch == '_' || ch == '$'
}

// TokenInfo は Tokenize が返す 1 トークン分の情報。
type TokenInfo struct {
	Kind  Kind
	Start int
	End   int
	Text  string
}

// Tokenize は text を最後まで読み、EndOfFile を除くトークンを返す。
func Tokenize(text string) []TokenInfo {
	s := NewScanner(text)
	var tokens []TokenInfo
	for s.Scan() != KindEndOfFile {
		tokens = append(tokens, TokenInfo{Kind: s.Token(), Start: s.TokenStart(), End: s.TokenEnd(), Text: s.TokenText()})
	}
	return tokens
}
