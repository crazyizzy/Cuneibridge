# `@cuneibridge/core`

Zero-dependency bidirectional LLM reasoning codec: compresses chain-of-thought into a formal S-expression + Unicode math/logic AST (`(OPCODE arg1 arg2 ...)`) and deterministically decodes it into clean Markdown/LaTeX in real time.

## Install

```bash
npm install @cuneibridge/core
```

## Quick Example

```ts
import { compileRequest, decompileCuneiform, StreamingParser } from "@cuneibridge/core";

// 1. Compress user prompt & attach capability-matched codec header
const req = compileRequest("Please solve step by step for all x in real numbers: x^2 - 5x + 6 = 0");

// 2. Decode packed LLM AST output deterministically
const res = decompileCuneiform(
  '(DEF x ℝ)(LET f (+ (- (^ x 2) (* 5 x)) 6))(STEP (= f 0) (= (* (- x 2) (- x 3)) 0))(RET [2 3])'
);

console.log(res.decodedMarkdown);
console.log(`Saved ${res.compressionRatioPercent}% tokens (${res.estimatedRawTokens} vs ${res.estimatedExpandedTokens})`);
```
