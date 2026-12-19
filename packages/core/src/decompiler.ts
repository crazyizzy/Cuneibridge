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
  readonly verificationWarnings: readonly string[];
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

const ALIAS_MAP: Record<string, string> = {
  DIV: "/",
  MUL: "*",
  ADD: "+",
  SUB: "-",
  "==": "=",
};

function stripInnerMath(s: string): string {
  return s.replace(/\$/g, "");
}

function sanitizeText(s: string): string {
  return s
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, "[blocked-image: $1]")
    .replace(/\$/g, "\\$");
}

export function estimateBpeTokens(text: string): number {
  if (!text) return 0;
  const chunks = text.match(/[\p{L}\p{N}]+|[^\s\p{L}\p{N}]|\s+/gu) ?? [];
  let tokens = 0;
  for (const chunk of chunks) {
    if (/^\s+$/.test(chunk)) {
      tokens += Math.ceil(chunk.length / 4);
    } else if (/^[\p{L}\p{N}]+$/u.test(chunk)) {
      tokens += Math.max(1, Math.ceil(chunk.length / 4));
    } else {
      tokens += chunk.charCodeAt(0) > 127 ? 2 : 1;
    }
  }
  return tokens;
}

export function evaluateGroundTruth(node: ASTNode): number | boolean | null {
  if (node.type === "Number") return Number.isFinite(node.value) ? node.value : null;
  if (node.type === "Boolean") return node.value;
  if (node.type !== "SExpr") return null;

  const op = ALIAS_MAP[node.opcode] ?? node.opcode;
  const vals = node.args.map(evaluateGroundTruth);
  if (vals.some((v) => v === null)) return null;

  const nums = vals as number[];
  switch (op) {
    case "+":
      return nums.length >= 2 ? nums.reduce((a, b) => a + b, 0) : null;
    case "-":
      if (nums.length === 1) return -nums[0]!;
      return nums.length >= 2 ? nums.slice(1).reduce((a, b) => a - b, nums[0]!) : null;
    case "*":
      return nums.length >= 2 ? nums.reduce((a, b) => a * b, 1) : null;
    case "/":
      if (nums.length !== 2 || nums[1] === 0) return null;
      return nums[0]! / nums[1]!;
    case "^":
      if (nums.length !== 2) return null;
      return Math.pow(nums[0]!, nums[1]!);
    case "=":
      return nums.length === 2 ? Math.abs(nums[0]! - nums[1]!) < 1e-9 : null;
    case "!=":
      return nums.length === 2 ? Math.abs(nums[0]! - nums[1]!) >= 1e-9 : null;
    case "<":
      return nums.length === 2 ? nums[0]! < nums[1]! : null;
    case ">":
      return nums.length === 2 ? nums[0]! > nums[1]! : null;
    case "<=":
      return nums.length === 2 ? nums[0]! <= nums[1]! : null;
    case ">=":
      return nums.length === 2 ? nums[0]! >= nums[1]! : null;
    default:
      return null;
  }
}

export function formatExpr(node: ASTNode, inMath = false, parentPrec = 0): string {
  switch (node.type) {
    case "String":
      return `"${sanitizeText(node.value)}"`;
    case "Number":
      return node.value < 0 && inMath && parentPrec >= 4 ? `(${node.raw})` : node.raw;
    case "Boolean":
      return node.value ? (inMath ? "\\text{true}" : "`true`") : (inMath ? "\\text{false}" : "`false`");
    case "Symbol": {
      const cleanName = node.name.replace(/^\$+/, "");
      const tex = DOMAIN_SYMBOLS[cleanName];
      if (!tex) return cleanName;
      return inMath ? tex : `$${tex}$`;
    }
    case "Prose":
      return sanitizeText(node.text);
    case "List":
      return `[${node.elements.map((el) => formatExpr(el, inMath, 0)).join(", ")}]`;
    case "SExpr": {
      const op = ALIAS_MAP[node.opcode] ?? node.opcode;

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

        if (op === "*" && node.args.length === 2) {
          const [left, right] = node.args;
          if (left?.type === "Number" && right?.type === "Symbol" && !DOMAIN_SYMBOLS[right.name]) {
            const term = `${left.raw}${right.name.replace(/^\$+/, "")}`;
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

export function renderNodeMarkdown(node: ASTNode, warnings?: string[]): string {
  if (node.type === "Prose") return sanitizeText(node.text);
  if (node.type !== "SExpr") return formatExpr(node, false, 0);

  const a = node.args;
  const f = (idx: number, inMath = true): string => (a[idx] ? formatExpr(a[idx]!, inMath, 0) : "?");

  switch (node.opcode) {
    case "DEF": {
      if (a.length > 2) {
        const rest = a.slice(1).map((x) => stripInnerMath(formatExpr(x, true, 0))).join(" ");
        return `- **Declare** \`${f(0, false)}\`: $${rest}$`;
      }
      return `- **Declare** \`${f(0, false)}\` $\\in ${stripInnerMath(f(1, true))}$`;
    }
    case "LET":
      return `- **Let** \`${f(0, false)}\` $= ${f(1, true)}$`;
    case "REQ":
      return `- **Guard**: require $${f(0, true)}$${a[1] ? ` (else \`${a[1].type === "String" ? sanitizeText(a[1].value) : f(1, false)}\`)` : ""}`;
    case "STEP":
      return a.length >= 2
        ? `- **Step**: $${f(0, true)} \\implies ${f(1, true)}$`
        : `- **Step**: $${f(0, true)}$`;
    case "IFF":
      return `- **Equivalence**: $${f(0, true)} \\iff ${f(1, true)}$`;
    case "MAP":
      return `- **Map** \`${f(0, false)}\` over ${f(1, false)}`;
    case "CHK": {
      const exprNode = a[0];
      const claimedNode = a[1];
      const truth = exprNode ? evaluateGroundTruth(exprNode) : null;
      const claimed = claimedNode ? evaluateGroundTruth(claimedNode) : null;

      if (truth !== null && claimed !== null && truth !== claimed) {
        const warn = `CHK arithmetic mismatch: ${f(0, false)} evaluated to ${String(truth)}, model claimed ${String(claimed)}`;
        warnings?.push(warn);
        return `- **Verify**: $${f(0, true)}$ → ✗ **MISMATCH** (actual: \`${String(truth)}\`, claimed: \`${String(claimed)}\`)`;
      }
      return `- **Verify**: $${f(0, true)}$ ${claimedNode ? `→ ${f(1, false)}` : "✓"}`;
    }
    case "ALT":
      return `- **Case**: if $${f(0, true)}$ then $${f(1, true)}$${a[2] ? ` else $${f(2, true)}$` : ""}`;
    case "LOOP":
      return `- **Loop** \`${f(0, false)}\` from $${f(1, true)}$ to $${f(2, true)}$: ${a.slice(3).map((x) => formatExpr(x, true, 0)).join("; ")}`;
    case "ERR":
      return `- **Error**: \`${a[0]?.type === "String" ? sanitizeText(a[0].value) : f(0, false)}\``;
    case "SYN":
      return `> **Synthesis:** ${a[0]?.type === "String" ? sanitizeText(a[0].value) : a.map((x) => formatExpr(x, false, 0)).join(" ")}`;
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
  const verificationWarnings: string[] = [];
  const decodedMarkdown = nodes.map((n) => renderNodeMarkdown(n, verificationWarnings)).join("\n").trim();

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
    verificationWarnings,
  };
}

export function decompileCuneiform(raw: string): XRayTelemetry {
  const { nodes, repaired } = parseCuneiform(raw, true);
  return decompileNodes(nodes, raw, repaired);
}
