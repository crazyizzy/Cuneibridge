# Cuneibridge (`cuneibridge`)

Bidirectional LLM reasoning codec: compresses chain-of-thought into a formal S-expression + Unicode math/logic AST (`(OPCODE arg1 arg2 ...)`) and deterministically decodes it back into clean Markdown/LaTeX in real time.

## Quick Start

```bash
bun install
bun run demo
```

## Architecture
- `grammar/cuneibridge.gbnf`: Formal GBNF constrained-decoding grammar for `llama.cpp`, `vLLM`, and `Outlines`.
- `packages/core`: Zero-dependency lexer, incremental streaming parser, unclosed-paren auto-repair, capability router, and deterministic decompiler.
- `packages/benchmark`: HuggingFace & `tiktoken` (`o200k_base`) token compression benchmark.
- `packages/mcp-server`: Stdio MCP server exposing `cuneibridge_encode` and `cuneibridge_decode`.
- `packages/cli-dsh`: Standalone Unix pipe CLI (`encode`, `decode`, `inspect`).
- `packages/extension`: Manifest V3 browser extension with live X-Ray HUD overlay.
