"""
Cuneibridge v1 Token Compression Benchmark
Compares verbose Chain-of-Thought prose vs. packed Cuneibridge AST across:
  - tiktoken (o200k_base)
  - HuggingFace tokenizers (Qwen/Qwen2.5-7B-Instruct, meta-llama/Llama-3.1-8B-Instruct, deepseek-ai/DeepSeek-R1)
"""

SAMPLES = [
    {
        "name": "Quadratic Discriminant & Roots",
        "prose": (
            "First, let us declare x as a real number. Let f be defined as x squared minus 5 times x plus 6. "
            "We require that f equals 0, otherwise raise NON_ZERO_TARGET. Let the discriminant delta be "
            "negative 5 squared minus 4 times 1 times 6, which equals 1. Verify that delta is greater than 0, "
            "which is true. Synthesis: the discriminant is positive, so there are two distinct real roots. "
            "Step: x squared minus 5x plus 6 equals 0 implies (x - 2)(x - 3) equals 0. Therefore x equals 2 or 3. "
            "Final answer: [2, 3]."
        ),
        "cuneiform": (
            '(DEF x ℝ)(LET f (+ (- (^ x 2) (* 5 x)) 6))(REQ (= f 0) "NON_ZERO_TARGET")'
            '(LET Δ (- (^ (- 5) 2) (* 4 (* 1 6))))(CHK (> Δ 0) TRUE)'
            '(SYN "Δ > 0 -> 2 real roots")(STEP (= f 0) (= (* (- x 2) (- x 3)) 0))(RET [2 3])'
        ),
    }
]


def count_tiktoken(text: str) -> int | None:
    try:
        import tiktoken
        enc = tiktoken.get_encoding("o200k_base")
        return len(enc.encode(text))
    except Exception:
        return None


def count_hf(text: str, model_id: str) -> int | None:
    try:
        from transformers import AutoTokenizer
        tok = AutoTokenizer.from_pretrained(model_id, local_files_only=True)
        return len(tok.encode(text))
    except Exception:
        return None


def main() -> None:
    models = [
        ("tiktoken:o200k_base", lambda t: count_tiktoken(t)),
        ("Qwen2.5-7B (local)", lambda t: count_hf(t, "Qwen/Qwen2.5-7B-Instruct")),
        ("Llama-3.1-8B (local)", lambda t: count_hf(t, "meta-llama/Llama-3.1-8B-Instruct")),
        ("DeepSeek-R1 (local)", lambda t: count_hf(t, "deepseek-ai/DeepSeek-R1")),
    ]

    for sample in SAMPLES:
        print(f"=== Benchmark: {sample['name']} ===")
        prose, cuneiform = sample["prose"], sample["cuneiform"]
        char_pct = (1 - len(cuneiform) / len(prose)) * 100
        print(f"Chars: {len(prose)} -> {len(cuneiform)} (-{char_pct:.1f}%)")

        for label, fn in models:
            p_tok = fn(prose)
            c_tok = fn(cuneiform)
            if p_tok is not None and c_tok is not None:
                pct = (1 - c_tok / p_tok) * 100
                print(f"  {label:<22}: {p_tok:>3} -> {c_tok:>3} tokens (-{pct:.1f}%)")
            else:
                print(f"  {label:<22}: [skipped - tokenizer not cached locally]")


if __name__ == "__main__":
    main()
