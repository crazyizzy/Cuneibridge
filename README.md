<div align="center">
  <img src="assets/logo.svg" alt="Cuneibridge Logo" width="96" height="96" />
  <h1>Cuneibridge (<code>cuneibridge</code>)</h1>
  <p><strong>Bidirectional LLM Reasoning Codec</strong> — Compiles prompts and deterministically decompiles packed S-expression + Unicode math/logic ASTs into Markdown/LaTeX in real time.</p>
</div>

---

## Pipeline Architecture

```text
Human Prompt ─▶ [Input Compressor] ─▶ Dense Prompt ─▶ [LLM Thinking in S-Expr AST] ─▶ [Streaming Decompiler] ─▶ Clean Markdown/LaTeX + X-Ray HUD
```

- **`grammar/cuneibridge.gbnf`**: Formal GBNF constrained-decoding grammar for `llama.cpp`, `vLLM`, and `Outlines`.
- **`packages/core`**: Zero-dependency lexer, incremental streaming parser, unclosed-paren auto-repair, zero-retry capability router, and precedence-aware algebra decompiler.
- **`packages/cli-dsh`**: Unix pipe CLI (`encode`, `decode`, `inspect`) + OpenAI-compatible local streaming SSE proxy (`serve`).
- **`packages/mcp-server`**: Stdio MCP tool server exposing `cuneibridge_encode` and `cuneibridge_decode`.
- **`packages/extension`**: Manifest V3 browser extension with live X-Ray telemetry toggle.
- **`packages/benchmark`**: Multi-domain compression benchmark (`tiktoken` `o200k_base` & HuggingFace tokenizers).

---

## Multi-Domain Compression Benchmark

| Domain | Prose Chars | Cuneiform Chars | Char Saved |
| :--- | :---: | :---: | :---: |
| Algebra (Quadratic Roots) | 464 | 206 | **-55.6%** |
| Formal Logic (Contrapositive) | 453 | 191 | **-57.8%** |
| Calculus (Critical Points) | 436 | 203 | **-53.4%** |
| Code Analysis (Bounds & Loop) | 351 | 158 | **-55.0%** |
| Number Theory (Modular Inverse) | 341 | 145 | **-57.5%** |
| Linear Algebra (2x2 Determinant) | 272 | 127 | **-53.3%** |
| Probability (Bayes Update) | 347 | 164 | **-52.7%** |
| Graph Search (Shortest Path Guard) | 357 | 222 | **-37.8%** |
| **TOTAL / AVERAGE** | **3,021** | **1,416** | **-53.1%** |

---

## Quick Start

```bash
# Run unit tests & streaming proof demo
npm test
npm run demo

# Start the local OpenAI-compatible SSE proxy (defaults to Ollama on :11434)
npm run serve -- --port=8787 --upstream=http://127.0.0

# Bundle the Manifest V3 browser extension into packages/extension/dist
npm run build:ext
```

## License

MIT
