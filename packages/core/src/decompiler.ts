import { DOMAIN_SYMBOLS, INFIX_OPERATORS } from "./opcodes.ts";
import { type ASTNode, parseCuneiform } from "./parser.ts";

export type ASTStatus = "VALID" | "REPAIRED" | "PASSTHROUGH";

export interface XRayTelemetry {
  readonly rawCuneiform: string;
  readonly decodedMarkdown: string;
  readonly estimatedRawChars: number;
  readonly estimatedExpandedChars: number;
  readonly estimatedRawTokens: number;
  readonly estimatedExpandedTokens: number;
  readonly compressionRatioPercent: number;
  readonly astStatus: ASTStatus;
  readonly nodeCount: number;
}

const PRECEDENCE: Record<string, number> = {
  "≡": 1,
  "⇒": 1,
  "∴": 1,
  ":=": 2,
  "=": 2,
  "!=": 2,
  "<": 2,
  ">": 2,
  "<=": 2,
  ">=": 2,
  "∈": 2,
  "+": 3,
  "-": 3,
  "*": 4,
  "/": 4,
  "^": 5,
};

function stripInnerMath(s: string): string {
  return s.replace(/\$/g, "");
}

export function estimateBpeTokens(text: string): number {
  if (!text) return 0;
  // Heuristic calibrated against o200k_base / Llama-3 BPE splits
  const chunks = text.match(/[\p{L}\p{N}]+|[^\s\p{L}\p{N}]|\s+/gu) ?? [];
  let tokens = 0;
  for (const chunk of chunks) {
    if (/^\s+$/.test(chunk)) {
      tokens += Math.ceil(chunk.length / 4);
    } else if (/^[\p{L}\p{N}]+$/u.test(chunk)) {
      tokens += Math.max(1, Math.ceil(chunk.length / 4));
    } else {
      // Non-ASCII math symbols typically encode as 1-2 tokens
      tokens += chunk.charCodeAt(0) > 127 ? 2 : 1;
    }
  }
  return tokens;
}

export function formatExpr(node: ASTNode, inMath = false, parentPrec = 0): string {
  switch (node.type) {
    case "String":
      return `"${node.value}"`;
    case "Number":
      return node.value < 0 && inMath && parentPrec >= 4 ? `(${node.raw})` : node.raw;
    case "Boolean":
      return node.value ? (inMath ? "\\text{true}" : "`true`") : (inMath ? "\\text{false}" : "`false`");
    case "Symbol": {
      const tex = DOMAIN_SYMBOLS[node.name];
      if (!tex) return node.name;
      return inMath ? tex : `$${tex}$`;
    }
    case "Prose":
      return node.text;
    case "List":
      return `[${node.elements.map((el) => formatExpr(el, inMath, 0)).join(", ")}]`;
    case "SExpr": {
      const op = node.opcode;

      if ((op === "∀" || op === "∃") && node.args.length >= 2) {
        const first = formatExpr(node.args[0]!, true, 0);
        const rest = node.args.slice(1).map((a) => formatExpr(a, true, 0)).join(" ");
        return `${op}${first}: ${rest}`;
      }

      if (op === "-" && node.args.length === 1) {
        const inner = formatExpr(node.args[0]!, true, 5);
        const res = `-${inner}`;
        return parentPrec > 4 ? `(${res})` : res;
      }

      if (INFIX_OPERATORS.has(op) && node.args.length >= 2) {
        const myPrec = PRECEDENCE[op] ?? 3;
        const texOp =
          op === "∈"
            ? "\\in"
            : op === "!="
            ? "\\neq"
            : op === "<="
            ? "\\le"
            : op === ">="
            ? "\\ge"
            : op;

        // Implicit algebraic multiplication: (* 5 x) -> 5x, (* (- x 2) (- x 3)) -> (x - 2)(x - 3)
        if (op === "*" && node.args.length === 2) {
          const [left, right] = node.args;
          if (left?.type === "Number" && right?.type === "Symbol" && !DOMAIN_SYMBOLS[right.name]) {
            const term = `${left.raw}${right.name}`;
            return myPrec < parentPrec ? `(${term})` : term;
          }
          if (left?.type === "SExpr" && right?.type === "SExpr") {
            const lStr = formatExpr(left, true, myPrec + 1);
            const rStr = formatExpr(right, true, myPrec + 1);
            if (lStr.startsWith("(") && rStr.startsWith("(")) {
              const term = `${lStr}${rStr}`;
              return myPrec < parentPrec ? `(${term})` : term;
            }
          }
        }

        const renderedArgs = node.args.map((arg, idx) => {
          // Right-associative / non-associative right child needs +1 precedence guard
          const childPrec = idx > 0 && (op === "-" || op === "/" || op === "^") ? myPrec + 1 : myPrec;
          return formatExpr(arg, true, childPrec);
        });

        const joined = op === "^" ? renderedArgs.join("^") : renderedArgs.join(` ${texOp} `);
        return myPrec < parentPrec ? `(${joined})` : joined;
      }

      const flatArgs = node.args.map((arg) => formatExpr(arg, true, 0));
      if (op === "ALT" && flatArgs.length >= 2) {
        return flatArgs[2]
          ? `\\text{if } ${flatArgs[0]} \\text{ then } ${flatArgs[1]} \\text{ else } ${flatArgs[2]}`
          : `\\text{if } ${flatArgs[0]} \\text{ then } ${flatArgs[1]}`;
      }

      return `${op}(${flatArgs.join(", ")})`;
    }
  }
}

export function renderNodeMarkdown(node: ASTNode): string {
  if (node.type === "Prose") return node.text;
  if (node.type !== "SExpr") return formatExpr(node, false, 0);

  const a = node.args;
  const f = (idx: number, inMath = true): string => (a[idx] ? formatExpr(a[idx]!, inMath, 0) : "?");

  switch (node.opcode) {
    case "DEF":
      return `- **Declare** \`${f(0, false)}\` $\\in ${stripInnerMath(f(1, true))}$`;
    case "LET":
      return `- **Let** \`${f(0, false)}\` $= ${f(1, true)}$`;
    case "REQ":
      return `- **Guard**: require $${f(0, true)}$${a[1] ? ` (else \`${a[1].type === "String" ? a[1].value : f(1, false)}\`)` : ""}`;
    case "STEP":
      return a.length >= 2
        ? `- **Step**: $${f(0, true)} \\implies ${f(1, true)}$`
        : `- **Step**: $${f(0, true)}$`;
    case "IFF":
      return `- **Equivalence**: $${f(0, true)} \\iff ${f(1, true)}$`;
    case "MAP":
      return `- **Map** \`${f(0, false)}\` over ${f(1, false)}`;
    case "CHK":
      return `- **Verify**: $${f(0, true)}$ ${a[1] ? `→ ${f(1, false)}` : "✓"}`;
    case "ALT":
      return `- **Case**: if $${f(0, true)}$ then $${f(1, true)}$${a[2] ? ` else $${f(2, true)}$` : ""}`;
    case "LOOP":
      return `- **Loop** \`${f(0, false)}\` from $${f(1, true)}$ to $${f(2, true)}$: ${a.slice(3).map((x) => formatExpr(x, true, 0)).join("; ")}`;
    case "ERR":
      return `- **Error**: \`${a[0]?.type === "String" ? a[0].value : f(0, false)}\``;
    case "SYN":
      return `> **Synthesis:** ${a[0]?.type === "String" ? a[0].value : a.map((x) => formatExpr(x, false, 0)).join(" ")}`;
    case "RET":
      return `\n**Final Answer:** **${f(0, false)}**`;
    default:
      return `${node.opcode}(${a.map((x) => formatExpr(x, false, 0)).join(", ")})`;
  }
}

export function decompileNodes(
  nodes: readonly ASTNode[],
  rawCuneiform: string,
  repaired = false
): XRayTelemetry {
  const hasSExpr = nodes.some((n) => n.type === "SExpr");
  const decodedMarkdown = nodes.map(renderNodeMarkdown).join("\n").trim();

  const estimatedRawChars = rawCuneiform.length;
  const estimatedExpandedChars = Math.max(estimatedRawChars, decodedMarkdown.length);
  const estimatedRawTokens = estimateBpeTokens(rawCuneiform);
  const estimatedExpandedTokens = Math.max(estimatedRawTokens, estimateBpeTokens(decodedMarkdown));

  const compressionRatioPercent =
    estimatedExpandedTokens > 0
      ? Math.max(0, Math.round(((estimatedExpandedTokens - estimatedRawTokens) / estimatedExpandedTokens) * 100))
      : 0;

  let astStatus: ASTStatus = "PASSTHROUGH";
  if (hasSExpr) {
    astStatus = repaired ? "REPAIRED" : "VALID";
  }

  return {
    rawCuneiform,
    decodedMarkdown,
    estimatedRawChars,
    estimatedExpandedChars,
    estimatedRawTokens,
    estimatedExpandedTokens,
    compressionRatioPercent,
    astStatus,
    nodeCount: nodes.length,
  };
}

export function decompileCuneiform(raw: string): XRayTelemetry {
  const { nodes, repaired } = parseCuneiform(raw, true);
  return decompileNodes(nodes, raw, repaired);
}
