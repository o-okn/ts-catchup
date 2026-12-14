export const kinds = [
  "Unknown",
  "EndOfFile",
  "NumericLiteral",
  "StringLiteral",
  "Identifier",
  "OpenBraceToken",
  "CloseBraceToken",
  "OpenParenToken",
  "CloseParenToken",
  "DotToken",
  "SemicolonToken",
  "CommaToken",
  "ColonToken",
  "EqualsToken",
  "EqualsGreaterThanToken",
  "PlusToken",
  "MinusToken",
  "AsteriskToken",
  "ConstKeyword",
  "ExportKeyword",
  "FunctionKeyword",
  "LetKeyword",
  "ReturnKeyword",
  "NumberKeyword",
  "StringKeyword",
] as const;

export type Kind = (typeof kinds)[number];

const keywords: ReadonlyMap<string, Kind> = new Map([
  ["const", "ConstKeyword"],
  ["export", "ExportKeyword"],
  ["function", "FunctionKeyword"],
  ["let", "LetKeyword"],
  ["return", "ReturnKeyword"],
  ["number", "NumberKeyword"],
  ["string", "StringKeyword"],
]);

const punctuation: ReadonlyMap<string, Kind> = new Map([
  ["{", "OpenBraceToken"],
  ["}", "CloseBraceToken"],
  ["(", "OpenParenToken"],
  [")", "CloseParenToken"],
  [".", "DotToken"],
  [";", "SemicolonToken"],
  [",", "CommaToken"],
  [":", "ColonToken"],
  ["+", "PlusToken"],
  ["-", "MinusToken"],
  ["*", "AsteriskToken"],
]);

export type ScannerState = {
  pos: number;
  tokenStart: number;
  token: Kind;
  tokenValue: string;
  precedingLineBreak: boolean;
  unterminated: boolean;
};

export interface Scanner {
  scan(): Kind;
  getToken(): Kind;
  getTokenStart(): number;
  getTokenEnd(): number;
  getTokenText(): string;
  getTokenValue(): string;
  hasPrecedingLineBreak(): boolean;
  isUnterminated(): boolean;
  mark(): ScannerState;
  rewind(state: ScannerState): void;
  lookAhead<T>(callback: () => T): T;
}

const isDigit = (ch: string): boolean => ch >= "0" && ch <= "9";
const identifierStart = /[\p{L}_$]/u;
const identifierPart = /[\p{L}\p{Nd}_$]/u;

export function createScanner(text: string): Scanner {
  let state: ScannerState = {
    pos: 0,
    tokenStart: 0,
    token: "Unknown",
    tokenValue: "",
    precedingLineBreak: false,
    unterminated: false,
  };

  const charAt = (offset: number): string => text.charAt(state.pos + offset);

  function scanNumber(): void {
    while (isDigit(charAt(0))) state.pos++;
    if (charAt(0) === "." && isDigit(charAt(1))) {
      state.pos++;
      while (isDigit(charAt(0))) state.pos++;
    }
    state.tokenValue = text.slice(state.tokenStart, state.pos);
    state.token = "NumericLiteral";
  }

  function scanIdentifier(): void {
    while (state.pos < text.length) {
      const cp = text.codePointAt(state.pos);
      if (cp === undefined) break;
      const ch = String.fromCodePoint(cp);
      if (!identifierPart.test(ch)) break;
      state.pos += ch.length;
    }
    state.tokenValue = text.slice(state.tokenStart, state.pos);
    state.token = keywords.get(state.tokenValue) ?? "Identifier";
  }

  function scanString(quote: string): void {
    state.pos++;
    let value = "";
    for (;;) {
      const ch = charAt(0);
      if (ch === "" || ch === "\n") {
        state.unterminated = true;
        break;
      }
      if (ch === quote) {
        state.pos++;
        break;
      }
      if (ch === "\\" && state.pos + 1 < text.length) {
        const next = charAt(1);
        value += next === "n" ? "\n" : next === "t" ? "\t" : next;
        state.pos += 2;
        continue;
      }
      value += ch;
      state.pos++;
    }
    state.tokenValue = value;
    state.token = "StringLiteral";
  }

  function scan(): Kind {
    state.precedingLineBreak = false;
    state.unterminated = false;
    state.tokenValue = "";
    for (;;) {
      state.tokenStart = state.pos;
      if (state.pos >= text.length) {
        state.token = "EndOfFile";
        return state.token;
      }
      const ch = charAt(0);
      switch (ch) {
        case " ":
        case "\t":
        case "\r":
          state.pos++;
          continue;
        case "\n":
          state.precedingLineBreak = true;
          state.pos++;
          continue;
        case "/":
          if (charAt(1) === "/") {
            while (state.pos < text.length && charAt(0) !== "\n") state.pos++;
            continue;
          }
          state.pos++;
          state.token = "Unknown";
          return state.token;
        case '"':
        case "'":
          scanString(ch);
          return state.token;
        case "=":
          if (charAt(1) === ">") {
            state.pos += 2;
            state.token = "EqualsGreaterThanToken";
          } else {
            state.pos++;
            state.token = "EqualsToken";
          }
          return state.token;
      }
      const punct = punctuation.get(ch);
      if (punct !== undefined) {
        state.pos++;
        state.token = punct;
        return state.token;
      }
      if (isDigit(ch)) {
        scanNumber();
        return state.token;
      }
      const cp = text.codePointAt(state.pos) ?? 0;
      const full = String.fromCodePoint(cp);
      if (identifierStart.test(full)) {
        scanIdentifier();
        return state.token;
      }
      state.pos += full.length;
      state.token = "Unknown";
      return state.token;
    }
  }

  return {
    scan,
    getToken: () => state.token,
    getTokenStart: () => state.tokenStart,
    getTokenEnd: () => state.pos,
    getTokenText: () => text.slice(state.tokenStart, state.pos),
    getTokenValue: () => state.tokenValue,
    hasPrecedingLineBreak: () => state.precedingLineBreak,
    isUnterminated: () => state.unterminated,
    mark: () => ({ ...state }),
    rewind: (saved) => {
      state = { ...saved };
    },
    lookAhead(callback) {
      const saved = { ...state };
      try {
        return callback();
      } finally {
        state = saved;
      }
    },
  };
}

export type TokenInfo = {
  kind: Kind;
  start: number;
  end: number;
  text: string;
};

export function tokenize(text: string): TokenInfo[] {
  const scanner = createScanner(text);
  const tokens: TokenInfo[] = [];
  while (scanner.scan() !== "EndOfFile") {
    tokens.push({
      kind: scanner.getToken(),
      start: scanner.getTokenStart(),
      end: scanner.getTokenEnd(),
      text: scanner.getTokenText(),
    });
  }
  return tokens;
}
