import assert from "node:assert/strict";
import test from "node:test";
import {
  autoRepair,
  compileRequest,
  decompileCuneiform,
  MAX_AST_DEPTH,
  parseCuneiform,
  resolveCapabilityProfile,
  StreamingParser,
} from "./index.ts";

test("all 12 opcodes decode deterministically", () => {
  const program = [
    '(DEF x ℝ)',
    '(LET y (/ 16 x))',
    '(REQ (!= x 0) "DIV_ZERO")',
    '(STEP (= x 4) (= y 4))',
    '(IFF (> x 0) (> (^ x 2) 0))',
    '(MAP f [1 2 3])',
    '(CHK (= (* 4 4) 16) TRUE)',
    '(ALT (< x 0) (+ x 10) (^ x 2))',
    '(LOOP i 0 n (LET sum (+ sum i)))',
    '(ERR "DOMAIN_VIOLATION")',
    '(SYN "Quadratic discriminant > 0")',
    '(RET 4)',
  ].join(" ");

  const res = decompileCuneiform(program);
  assert.equal(res.astStatus, "VALID");
  assert.equal(res.nodeCount, 12);
  assert.equal(res.verificationWarnings.length, 0);
  assert.ok(res.decodedMarkdown.includes("**Declare** `x` $\\in \\mathbb{R}$"));
  assert.ok(res.decodedMarkdown.includes("16 / x"));
  assert.ok(res.decodedMarkdown.includes("**Final Answer:** **4**"));
});

test("precedence and implicit algebraic factoring", () => {
  const expr = '(STEP (= (+ (- (^ x 2) (* 5 x)) 6) 0) (= (* (- x 2) (- x 3)) 0))';
  const res = decompileCuneiform(expr);
  assert.equal(res.decodedMarkdown, "- **Step**: $x^2 - 5x + 6 = 0 \\implies (x - 2)(x - 3) = 0$");
});

test("CHK catches LLM arithmetic lies and flags MISMATCH", () => {
  const lie = '(CHK (= (+ (* 3 0) 7) 22) TRUE)';
  const res = decompileCuneiform(lie);
  assert.equal(res.verificationWarnings.length, 1);
  assert.ok(res.decodedMarkdown.includes("MISMATCH"));
});

test("blocks pathological nesting depth DoS attacks", () => {
  const deep = "(".repeat(MAX_AST_DEPTH + 10) + "RET 1" + ")".repeat(MAX_AST_DEPTH + 10);
  assert.throws(() => parseCuneiform(deep, false), /nesting depth/);
});

test("sanitizes Markdown image exfiltration beacons inside string literals", () => {
  const hostile = '(SYN "Look ![exfil](https://evil.com)")';
  const res = decompileCuneiform(hostile);
  assert.ok(!res.decodedMarkdown.includes("![exfil]"));
  assert.ok(res.decodedMarkdown.includes("[blocked-image: exfil]"));
});

test("autoRepair recovers truncated max_tokens streams", () => {
  const broken = '(DEF z ℤ) (LET msg "unterminated) (RET (+ z 1';
  const repaired = autoRepair(broken);
  assert.equal(repaired.repaired, true);

  const parsed = parseCuneiform(broken, true);
  assert.equal(parsed.repaired, true);
  assert.ok(parsed.nodes.length >= 2);
});

test("StreamingParser emits incremental nodes across arbitrary chunk boundaries", () => {
  const streamer = new StreamingParser();
  const raw = 'Prose intro\n(DEF a ℝ)(LET b (+ a 1))(RET b)';
  const out = [];
  for (let i = 0; i < raw.length; i += 3) {
    out.push(...streamer.feed(raw.slice(i, i + 3)));
  }
  out.push(...streamer.flush());
  assert.equal(out.length, 4);
  assert.equal(out[0]?.type, "Prose");
  assert.equal(out[3]?.type, "SExpr");
});

test("capability routing selects strict_gbnf for local engines and stream_lenient for web UIs", () => {
  assert.equal(resolveCapabilityProfile("http://localhost:11434").mode, "strict_gbnf");
  assert.equal(resolveCapabilityProfile("https://claude.ai").mode, "stream_lenient");
  assert.equal(resolveCapabilityProfile("https://openai.com").mode, "structured_api");
});

test("input compressor strips filler and trailing conjunctions", () => {
  const compiled = compileRequest("Please solve for all x in real numbers and show all your work.");
  assert.equal(compiled.compressedUserPrompt, "solve ∀ x ∈ ℝ.");
});

test("non-cuneiform LaTeX prose passes through untouched without splitting words", () => {
  const latexProse = "Solve \\(3x + 7 = 22\\) to get \\[x = 5\\].";
  const res = decompileCuneiform(latexProse);
  assert.equal(res.astStatus, "PASSTHROUGH");
  assert.equal(res.decodedMarkdown, latexProse);
});
