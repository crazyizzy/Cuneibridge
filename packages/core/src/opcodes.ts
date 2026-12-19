export const OPCODES = [
  "DEF",
  "LET",
  "REQ",
  "STEP",
  "IFF",
  "MAP",
  "CHK",
  "ALT",
  "LOOP",
  "ERR",
  "SYN",
  "RET",
] as const;

export type Opcode = (typeof OPCODES)[number];

export const OPCODE_SET = new Set<string>(OPCODES);

export interface OpcodeSpec {
  readonly code: Opcode;
  readonly label: string;
  readonly minArgs: number;
  readonly description: string;
}

export const OPCODE_SPECS: Record<Opcode, OpcodeSpec> = {
  DEF: { code: "DEF", label: "Declare", minArgs: 2, description: "Variable/type/domain declaration" },
  LET: { code: "LET", label: "Bind", minArgs: 2, description: "Binding or assignment" },
  REQ: { code: "REQ", label: "Guard", minArgs: 1, description: "Precondition or domain guard" },
  STEP: { code: "STEP", label: "Step", minArgs: 1, description: "Logical or algebraic transition" },
  IFF: { code: "IFF", label: "Equivalence", minArgs: 2, description: "Biconditional equivalence" },
  MAP: { code: "MAP", label: "Map", minArgs: 2, description: "Functional or array transformation" },
  CHK: { code: "CHK", label: "Verify", minArgs: 1, description: "Assertion or verification check" },
  ALT: { code: "ALT", label: "Branch", minArgs: 2, description: "Piecewise branch case" },
  LOOP: { code: "LOOP", label: "Iterate", minArgs: 4, description: "Iterative or recursive step" },
  ERR: { code: "ERR", label: "Violation", minArgs: 1, description: "Explicit contradiction or exception" },
  SYN: { code: "SYN", label: "Synthesis", minArgs: 1, description: "Intermediate synthesis or lemma" },
  RET: { code: "RET", label: "Result", minArgs: 1, description: "Final output value" },
};

export const INFIX_OPERATORS = new Set<string>([
  "∀",
  "∃",
  "⇒",
  "∴",
  "≡",
  ":=",
  "=",
  "!=",
  "<",
  ">",
  "<=",
  ">=",
  "+",
  "-",
  "*",
  "/",
  "^",
  "∈",
]);

export const DOMAIN_SYMBOLS: Record<string, string> = {
  "ℝ": "\\mathbb{R}",
  "ℤ": "\\mathbb{Z}",
  "ℕ": "\\mathbb{N}",
};

export function isOpcode(token: string): token is Opcode {
  return OPCODE_SET.has(token);
}
