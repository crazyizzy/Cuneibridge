export type TokenKind =
  | "LPAREN"
  | "RPAREN"
  | "LBRACK"
  | "RBRACK"
  | "STRING"
  | "NUMBER"
  | "BOOLEAN"
  | "ATOM";

export interface Token {
  readonly kind: TokenKind;
  readonly value: string;
  readonly line: number;
  readonly column: number;
  readonly offset: number;
}

export class LexerError extends Error {
  readonly line: number;
  readonly column: number;
  constructor(message: string, line: number, column: number) {
    super(`${message} at ${line}:${column}`);
    this.name = "LexerError";
    this.line = line;
    this.column = column;
  }
}

export function tokenize(input: string, strictStrings = false): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  let line = 1;
  let column = 1;

  const advance = (): string => {
    const ch = input[i] ?? "";
    i += 1;
    if (ch === "\n") {
      line += 1;
      column = 1;
    } else {
      column += 1;
    }
    return ch;
  };

  while (i < input.length) {
    const ch = input[i]!;

    if (/\s/.test(ch)) {
      advance();
      continue;
    }

    if (ch === ";") {
      while (i < input.length && input[i] !== "\n") {
        advance();
      }
      continue;
    }

    const startLine = line;
    const startCol = column;
    const startOffset = i;

    if (ch === "(") {
      advance();
      tokens.push({ kind: "LPAREN", value: "(", line: startLine, column: startCol, offset: startOffset });
      continue;
    }
    if (ch === ")") {
      advance();
      tokens.push({ kind: "RPAREN", value: ")", line: startLine, column: startCol, offset: startOffset });
      continue;
    }
    if (ch === "[") {
      advance();
      tokens.push({ kind: "LBRACK", value: "[", line: startLine, column: startCol, offset: startOffset });
      continue;
    }
    if (ch === "]") {
      advance();
      tokens.push({ kind: "RBRACK", value: "]", line: startLine, column: startCol, offset: startOffset });
      continue;
    }

    if (ch === '"') {
      advance();
      let str = "";
      let closed = false;
      while (i < input.length) {
        const curr = advance();
        if (curr === '"') {
          closed = true;
          break;
        }
        if (curr === "\\") {
          if (i >= input.length) break;
          const esc = advance();
          if (esc === "n") str += "\n";
          else if (esc === "t") str += "\t";
          else if (esc === "r") str += "\r";
          else str += esc;
        } else {
          str += curr;
        }
      }
      if (!closed && strictStrings) {
        throw new LexerError("Unterminated string literal", startLine, startCol);
      }
      tokens.push({ kind: "STRING", value: str, line: startLine, column: startCol, offset: startOffset });
      continue;
    }

    let raw = "";
    while (i < input.length) {
      const c = input[i]!;
      if (/[\s()\[\]";]/.test(c)) break;
      raw += advance();
    }

    if (/^-?\d+(\.\d+)?$/.test(raw)) {
      tokens.push({ kind: "NUMBER", value: raw, line: startLine, column: startCol, offset: startOffset });
    } else if (raw === "TRUE" || raw === "FALSE") {
      tokens.push({ kind: "BOOLEAN", value: raw, line: startLine, column: startCol, offset: startOffset });
    } else {
      tokens.push({ kind: "ATOM", value: raw, line: startLine, column: startCol, offset: startOffset });
    }
  }

  return tokens;
}
