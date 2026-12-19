import { tokenize } from "./lexer.ts";
import { isOpcode, type Opcode } from "./opcodes.ts";

export const MAX_AST_DEPTH = 32;
export const MAX_STREAM_BUFFER_BYTES = 65536;

export type ASTNode =

  | { readonly type: "SExpr"; readonly opcode: Opcode | string; readonly args: readonly ASTNode[]; readonly isKnownOpcode: boolean }
  | { readonly type: "List"; readonly elements: readonly ASTNode[] }
  | { readonly type: "String"; readonly value: string }
  | { readonly type: "Number"; readonly value: number; readonly raw: string }
  | { readonly type: "Boolean"; readonly value: boolean }
  | { readonly type: "Symbol"; readonly name: string }
  | { readonly type: "Prose"; readonly text: string };

export interface ParseResult {
  readonly nodes: ASTNode[];
  readonly repaired: boolean;
}

const CUNEIFORM_OPCODE_RE = /\((DEF|LET|REQ|STEP|IFF|MAP|CHK|ALT|LOOP|ERR|SYN|RET)\b/;

export function autoRepair(raw: string): { text: string; repaired: boolean } {
  let repaired = false;
  let inString = false;
  let escaped = false;
  const stack: Array<"(" | "["> = [];

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]!;
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === "\\" && inString) {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;

    if (ch === "(" || ch === "[") {
      if (stack.length >= MAX_AST_DEPTH) {
        repaired = true;
        break;
      }
      stack.push(ch);
    } else if (ch === ")") {
      if (stack[stack.length - 1] === "(") {
        stack.pop();
      } else {
        repaired = true;
      }
    } else if (ch === "]") {
      if (stack[stack.length - 1] === "[") {
        stack.pop();
      } else {
        repaired = true;
      }
    }
  }

  let fixed = raw;
  if (inString) {
    fixed += '"';
    repaired = true;
  }

  while (stack.length > 0) {
    const open = stack.pop();
    fixed += open === "(" ? ")" : "]";
    repaired = true;
  }

  return { text: fixed, repaired };
}

export function parseCuneiform(raw: string, allowRepair = true): ParseResult {
  if (!CUNEIFORM_OPCODE_RE.test(raw)) {
    return { nodes: raw.trim() ? [{ type: "Prose", text: raw }] : [], repaired: false };
  }

  const { text, repaired } = allowRepair ? autoRepair(raw) : { text: raw, repaired: false };
  const tokens = tokenize(text, !allowRepair);
  let pos = 0;

  const parseExpr = (depth: number): ASTNode | null => {
    if (depth > MAX_AST_DEPTH) {
      throw new RangeError(`AST nesting depth exceeded maximum of ${MAX_AST_DEPTH}`);
    }

    const tok = tokens[pos];
    if (!tok) return null;

    if (tok.kind === "LPAREN") {
      pos += 1;
      const head = tokens[pos];
      if (!head || head.kind === "RPAREN") {
        if (head?.kind === "RPAREN") pos += 1;
        return null;
      }
      if (head.kind === "LPAREN") {
        // Nested opening paren inside head position still counts toward recursion depth
        const inner = parseExpr(depth + 1);
        while (pos < tokens.length && tokens[pos]?.kind !== "RPAREN") {
          parseExpr(depth + 1);
        }
        if (tokens[pos]?.kind === "RPAREN") pos += 1;
        return inner;
      }
      pos += 1;
      const opName = head.value;
      const args: ASTNode[] = [];
      while (pos < tokens.length && tokens[pos]?.kind !== "RPAREN") {
        const arg = parseExpr(depth + 1);
        if (arg) args.push(arg);
      }
      if (tokens[pos]?.kind === "RPAREN") {
        pos += 1;
      }
      return {
        type: "SExpr",
        opcode: opName,
        args,
        isKnownOpcode: isOpcode(opName),
      };
    }

    if (tok.kind === "LBRACK") {
      pos += 1;
      const elements: ASTNode[] = [];
      while (pos < tokens.length && tokens[pos]?.kind !== "RBRACK") {
        const el = parseExpr(depth + 1);
        if (el) elements.push(el);
      }
      if (tokens[pos]?.kind === "RBRACK") {
        pos += 1;
      }
      return { type: "List", elements };
    }

    pos += 1;
    if (tok.kind === "STRING") return { type: "String", value: tok.value };
    if (tok.kind === "NUMBER") return { type: "Number", value: Number(tok.value), raw: tok.value };
    if (tok.kind === "BOOLEAN") return { type: "Boolean", value: tok.value === "TRUE" };
    if (tok.kind === "RPAREN" || tok.kind === "RBRACK") return null;
    return { type: "Symbol", name: tok.value };
  };

  const nodes: ASTNode[] = [];
  while (pos < tokens.length) {
    const node = parseExpr(0);
    if (node) nodes.push(node);
  }

  return { nodes, repaired };
}

export class StreamingParser {
  private buffer = "";
  private rawHistory = "";
  private hadRepair = false;

  public feed(chunk: string): ASTNode[] {
    this.buffer += chunk;
    if (this.rawHistory.length < MAX_STREAM_BUFFER_BYTES * 4) {
      this.rawHistory += chunk;
    }

    if (this.buffer.length > MAX_STREAM_BUFFER_BYTES) {
      return this.flush();
    }

    const emitted: ASTNode[] = [];

    while (this.buffer.length > 0) {
      const leadingWs = this.buffer.match(/^\s+/);
      if (leadingWs) {
        this.buffer = this.buffer.slice(leadingWs[0].length);
      }
      if (this.buffer.length === 0) break;

      if (this.buffer[0] !== "(") {
        const nextOpen = this.buffer.indexOf("(");
        if (nextOpen === -1) {
          const nl = this.buffer.indexOf("\n");
          if (nl !== -1) {
            const line = this.buffer.slice(0, nl).trim();
            this.buffer = this.buffer.slice(nl + 1);
            if (line.length > 0) emitted.push({ type: "Prose", text: line });
            continue;
          }
          break;
        } else {
          const prose = this.buffer.slice(0, nextOpen).trim();
          this.buffer = this.buffer.slice(nextOpen);
          if (prose.length > 0) emitted.push({ type: "Prose", text: prose });
          continue;
        }
      }

      const endIdx = this.findBalancedEnd(this.buffer);
      if (endIdx === -1) {
        break;
      }

      const slice = this.buffer.slice(0, endIdx + 1);
      this.buffer = this.buffer.slice(endIdx + 1);
      const parsed = parseCuneiform(slice, false);
      emitted.push(...parsed.nodes);
    }

    return emitted;
  }

  public flush(): ASTNode[] {
    const remaining = this.buffer.trim();
    this.buffer = "";
    if (!remaining) return [];

    if (!CUNEIFORM_OPCODE_RE.test(remaining)) {
      return [{ type: "Prose", text: remaining }];
    }

    const parsed = parseCuneiform(remaining, true);
    if (parsed.repaired) this.hadRepair = true;
    return parsed.nodes;
  }

  public getRaw(): string {
    return this.rawHistory;
  }

  public wasRepaired(): boolean {
    return this.hadRepair;
  }

  private findBalancedEnd(src: string): number {
    let depth = 0;
    let inString = false;
    let escaped = false;

    for (let i = 0; i < src.length; i++) {
      const ch = src[i]!;
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === "\\" && inString) {
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inString = !inString;
        continue;
      }
      if (inString) continue;

      if (ch === "(") {
        depth += 1;
        if (depth > MAX_AST_DEPTH) return i;
      } else if (ch === ")") {
        depth -= 1;
        if (depth === 0) return i;
      }
    }
    return -1;
  }
}
