import { type CapabilityMode, CAPABILITY_PROFILES } from "./capabilities.ts";

export interface CompiledPrompt {
  readonly systemHeader: string;
  readonly compressedUserPrompt: string;
  readonly mode: CapabilityMode;
  readonly originalLength: number;
  readonly compressedLength: number;
}

const FILLER_PHRASES: ReadonlyArray<RegExp> = [
  /\bplease\b/gi,
  /\bcould you\b/gi,
  /\bcan you\b/gi,
  /\bi would like you to\b/gi,
  /\bstep by step\b/gi,
  /\bexplain your reasoning in detail\b/gi,
  /\bshow all your work\b/gi,
  /\bthank you( in advance)?\b/gi,
];

export function compressInputPrompt(userPrompt: string): string {
  let out = userPrompt.trim();
  for (const pattern of FILLER_PHRASES) {
    out = out.replace(pattern, " ");
  }
  out = out
    .replace(/\bfor all\b/gi, "∀")
    .replace(/\bthere exists\b/gi, "∃")
    .replace(/\bimplies\b/gi, "⇒")
    .replace(/\btherefore\b/gi, "∴")
    .replace(/\bin real numbers\b/gi, "∈ ℝ")
    .replace(/\bin integers\b/gi, "∈ ℤ")
    .replace(/\s+/g, " ")
    .replace(/\b(and|or|also)\s*([?.!,;:])/gi, "$2")
    .replace(/\s+([?.!,;:])/g, "$1")
    .trim();
  return out;
}

export function buildSystemHeader(mode: CapabilityMode = "structured_api"): string {
  const profile = CAPABILITY_PROFILES[mode];
  if (profile.mode === "strict_gbnf") {
    return [
      "OUTPUT_CODEC: CUNEIBRIDGE_V1 (GBNF_ENFORCED)",
      "OPCODES: DEF LET REQ STEP IFF MAP CHK ALT LOOP ERR SYN RET",
      "OPS: ∀ ∃ ⇒ ∴ ≡ := = != < > <= >= + - * / ^ ∈ ℝ ℤ ℕ",
      "EMIT ONLY VALID S-EXPRESSIONS. NO PROSE. USE / * + - = (NOT DIV/==). NO $ ON VARS. EVALUATE ARITHMETIC STEP-BY-STEP BEFORE RET.",
      "EX: (DEF x ℝ) (STEP (= (+ (* 2 x) 3) 11) (= (* 2 x) 8)) (LET x (/ 8 2)) (STEP x 4) (CHK (= (+ (* 2 4) 3) 11) TRUE) (RET 4)",
    ].join("\n");
  }

  return [
    "Respond using Cuneibridge v1 S-expression AST blocks for all reasoning steps.",
    "Opcodes: (DEF var domain) | (LET var expr) | (REQ cond msg) | (STEP from to) | (IFF a b) | (MAP fn list) | (CHK expr bool) | (ALT cond then else) | (LOOP var start end body) | (ERR msg) | (SYN note) | (RET val)",
    "Use prefix math/logic operators: ∀ ∃ ⇒ ∴ ≡ := = != < > <= >= + - * / ^ ∈ ℝ ℤ ℕ.",
    "Example:",
    '(DEF x ℝ) (REQ (!= x 0) "DIV_ZERO") (LET y (/ 16 x)) (STEP (= x 4) (= y 4)) (CHK (= (* 4 4) 16) TRUE) (RET 4)',
  ].join("\n");
}

export function compileRequest(
  userPrompt: string,
  mode: CapabilityMode = "structured_api"
): CompiledPrompt {
  const compressed = compressInputPrompt(userPrompt);
  return {
    systemHeader: buildSystemHeader(mode),
    compressedUserPrompt: compressed,
    mode,
    originalLength: userPrompt.length,
    compressedLength: compressed.length,
  };
}
