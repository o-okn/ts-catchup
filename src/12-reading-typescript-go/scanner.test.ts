import { readFileSync } from "node:fs";
import { SyntaxKind } from "typescript/unstable/ast";
import { createScanner as createOfficialScanner } from "typescript/unstable/ast/scanner";
import { describe, expect, expectTypeOf, test } from "vitest";
import { createScanner, type Kind, tokenize } from "./scanner.ts";

const sample = readFileSync(new URL("./sample.ts", import.meta.url), "utf8");

function officialTokens(text: string): { kind: number; start: number; end: number }[] {
  const scanner = createOfficialScanner(true, undefined, text);
  const tokens: { kind: number; start: number; end: number }[] = [];
  for (let kind = scanner.scan(); kind !== SyntaxKind.EndOfFile; kind = scanner.scan()) {
    tokens.push({ kind, start: scanner.getTokenStart(), end: scanner.getTokenEnd() });
  }
  return tokens;
}

describe("小さなスキャナー", () => {
  test("sample.ts をトークンに分ける", () => {
    expect(tokenize(sample).map((t) => t.kind)).toEqual([
      "ExportKeyword",
      "FunctionKeyword",
      "Identifier",
      "OpenParenToken",
      "Identifier",
      "ColonToken",
      "NumberKeyword",
      "CommaToken",
      "Identifier",
      "ColonToken",
      "NumberKeyword",
      "CloseParenToken",
      "ColonToken",
      "NumberKeyword",
      "OpenBraceToken",
      "ReturnKeyword",
      "Identifier",
      "PlusToken",
      "Identifier",
      "SemicolonToken",
      "CloseBraceToken",
      "ExportKeyword",
      "ConstKeyword",
      "Identifier",
      "ColonToken",
      "NumberKeyword",
      "EqualsToken",
      "Identifier",
      "OpenParenToken",
      "NumericLiteral",
      "CommaToken",
      "NumericLiteral",
      "CloseParenToken",
      "SemicolonToken",
    ]);
  });

  test("位置は UTF-16 のコード単位（Go 版は UTF-8 のバイト）", () => {
    expect(tokenize("const あ = 1;")).toEqual([
      { kind: "ConstKeyword", start: 0, end: 5, text: "const" },
      { kind: "Identifier", start: 6, end: 7, text: "あ" },
      { kind: "EqualsToken", start: 8, end: 9, text: "=" },
      { kind: "NumericLiteral", start: 10, end: 11, text: "1" },
      { kind: "SemicolonToken", start: 11, end: 12, text: ";" },
    ]);
  });

  test("サロゲートペアの文字は 2 単位を占める", () => {
    const [token] = tokenize("𠮷野家");
    expect(token).toEqual({ kind: "Identifier", start: 0, end: 4, text: "𠮷野家" });
  });

  test("文字列リテラルの値はエスケープを解く", () => {
    const scanner = createScanner(`'it\\'s' "a\\nb"`);

    expect(scanner.scan()).toBe("StringLiteral");
    expect(scanner.getTokenValue()).toBe("it's");
    expect(scanner.getTokenText()).toBe(`'it\\'s'`);
    expect(scanner.scan()).toBe("StringLiteral");
    expect(scanner.getTokenValue()).toBe("a\nb");
    expect(scanner.scan()).toBe("EndOfFile");
  });

  test("閉じていない文字列", () => {
    const scanner = createScanner('"abc\nx');
    scanner.scan();

    expect(scanner.isUnterminated()).toBe(true);
    expect(scanner.getTokenValue()).toBe("abc");
    expect(scanner.scan()).toBe("Identifier");
    expect(scanner.hasPrecedingLineBreak()).toBe(true);
  });

  test("前に改行があったかを覚える（ASI で使う）", () => {
    const scanner = createScanner("return\nx // comment\ny");
    const lineBreaks: boolean[] = [];
    while (scanner.scan() !== "EndOfFile") lineBreaks.push(scanner.hasPrecedingLineBreak());

    expect(lineBreaks).toEqual([false, true, true]);
  });

  test("lookAhead は先読みしたあと状態を戻す", () => {
    const scanner = createScanner("(a) => a");
    scanner.scan();

    const isArrow = scanner.lookAhead(() => {
      scanner.scan();
      scanner.scan();
      return scanner.scan() === "EqualsGreaterThanToken";
    });

    expect(isArrow).toBe(true);
    expect(scanner.getToken()).toBe("OpenParenToken");
    expect(scanner.getTokenEnd()).toBe(1);
    expect(scanner.scan()).toBe("Identifier");
  });

  test("mark はコピーを返す（オブジェクトは参照なので、スプレッドで写す）", () => {
    const scanner = createScanner("a b");
    scanner.scan();
    const saved = scanner.mark();
    scanner.scan();

    expect(saved.tokenValue).toBe("a");
  });
});

describe("本物のスキャナー（typescript/unstable/ast/scanner）と見比べる", () => {
  test("sample.ts で、種類と位置が一致する", () => {
    const mine = tokenize(sample).map((t) => ({
      kind: SyntaxKind[t.kind],
      start: t.start,
      end: t.end,
    }));

    expect(mine).toEqual(officialTokens(sample));
  });

  test("本物も位置は UTF-16 で返す（Go の中ではバイトで持ち、JS に渡すときに変換する）", () => {
    expect(officialTokens("const あ = 1;")[1]).toEqual({
      kind: SyntaxKind.Identifier,
      start: 6,
      end: 7,
    });
  });

  test("SyntaxKind は Go の ast.Kind から生成された enum で、名前で引ける", () => {
    expect(SyntaxKind.ConstKeyword).toBeTypeOf("number");
    expect(SyntaxKind[SyntaxKind.ConstKeyword]).toBe("ConstKeyword");
  });
});

describe("型テスト", () => {
  test("Kind は文字列リテラルの union", () => {
    expectTypeOf<"Identifier">().toExtend<Kind>();
    // @ts-expect-error 定義していない種類は入らない
    const bad: Kind = "ClassKeyword";
    expect(bad).toBe("ClassKeyword");
  });
});
