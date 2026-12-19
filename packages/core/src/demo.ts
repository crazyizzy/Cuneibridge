import assert from "node:assert/strict";
import {
  compileRequest,
  decompileCuneiform,
  decompileNodes,
  resolveCapabilityProfile,
  StreamingParser,
  type ASTNode,
} from "./index.ts";

const rawUserPrompt =
  "Please could you solve step by step for all x in real numbers: find the positive root of x^2 - 5x + 6 = 0 and show all your work thank you.";

const compiled = compileRequest(rawUserPrompt, "structured_api");
const profile = resolveCapabilityProfile("https://anthropic.com");

console.log("=== 1. FRONTEND INPUT COMPRESSOR ===");
console.log("Routing Profile :", profile.mode, `(${profile.target})`);
console.log("Original Prompt :", rawUserPrompt);
console.log("Compressed      :", compiled.compressedUserPrompt);
console.log();

const packedProof = [
  '(DEF x ℝ)\n',
  '(LET f (+ (- (^ x 2) (* 5 x)) 6))\n',
  '(REQ (= f 0) "NON_ZERO_TARGET")\n',
  '(LET Δ (- (^ (- 5) 2) (* 4 (* 1 6))))\n',
  '(CHK (> Δ 0) TRUE)\n',
  '(SYN "Discriminant Δ = 1 > 0, yielding two distinct real roots")\n',
  '(STEP (= (+ (- (^ x 2) (* 5 x)) 6) 0) (= (* (- x 2) (- x 3)) 0))\n',
  '(IFF (= (* (- x 2) (- x 3)) 0) (ALT (= x 2) 2 3))\n',
  '(CHK (∈ 2 ℝ) TRUE)\n',
  '(RET 2)',
].join("");

const chunks: string[] = [];
for (let i = 0; i < packedProof.length; i += 7) {
  chunks.push(packedProof.slice(i, i + 7));
}

console.log("=== 2. INCREMENTAL STREAMING DECOMPILER ===");
const streamer = new StreamingParser();
const allNodes: ASTNode[] = [];

for (const chunk of chunks) {
  const ready = streamer.feed(chunk);
  for (const node of ready) {
    allNodes.push(node);
    const live = decompileNodes([node], "", false);
    console.log(live.decodedMarkdown);
  }
}
allNodes.push(...streamer.flush());

const telemetry = decompileNodes(allNodes, streamer.getRaw(), streamer.wasRepaired());

console.log("\n=== 3. X-RAY TELEMETRY STATS ===");
console.log(`AST Status      : ${telemetry.astStatus}`);
console.log(`Nodes Decoded   : ${telemetry.nodeCount}`);
console.log(`Raw Cuneiform   : ${telemetry.estimatedRawChars} chars`);
console.log(`Expanded Output : ${telemetry.estimatedExpandedChars} chars`);
console.log(`Compression     : -${telemetry.compressionRatioPercent}%`);

const truncated = '(DEF a ℝ) (LET b (/ 100 a)) (RET (+ b 5';
const repairedResult = decompileCuneiform(truncated);
assert.equal(repairedResult.astStatus, "REPAIRED");
assert.equal(telemetry.astStatus, "VALID");
assert.equal(telemetry.nodeCount, 10);

console.log("\n[PASS] Streaming parser, decompiler, and truncation auto-repair verified.");
