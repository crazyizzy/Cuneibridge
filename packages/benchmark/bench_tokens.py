"""
Cuneibridge v1 Multi-Domain Token & Character Compression Benchmark
Evaluates verbose Chain-of-Thought prose vs. packed Cuneibridge AST across 8 reasoning tasks.
Supports tiktoken (o200k_base) and locally cached HuggingFace tokenizers (Qwen, Llama, DeepSeek).
"""

SAMPLES = [
    {
        "domain": "Algebra (Quadratic Roots)",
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
    },
    {
        "domain": "Formal Logic (Contrapositive)",
        "prose": (
            "Declare n as an integer. We want to prove the biconditional equivalence: n squared is even if and only if "
            "n is even. Assume n is odd, so let n equal 2k plus 1 for some integer k. Transition step: n squared "
            "equals (2k + 1) squared, which expands to 4k squared plus 4k plus 1, which equals 2(2k squared + 2k) + 1. "
            "Verify that n squared is odd, which is true. By contrapositive synthesis, if n squared is even then n is even. "
            "Final answer: TRUE."
        ),
        "cuneiform": (
            '(DEF n ℤ)(DEF k ℤ)(IFF (= (% (^ n 2) 2) 0) (= (% n 2) 0))'
            '(LET n (+ (* 2 k) 1))(STEP (^ n 2) (+ (* 2 (+ (* 2 (^ k 2)) (* 2 k))) 1))'
            '(CHK (= (% (^ n 2) 2) 1) TRUE)(SYN "Contrapositive holds")(RET TRUE)'
        ),
    },
    {
        "domain": "Calculus (Critical Points)",
        "prose": (
            "Declare x in the real numbers. Define the function f(x) as x cubed minus 3 times x plus 2. "
            "Take the first derivative f_prime equal to 3 times x squared minus 3. Require f_prime equals 0 "
            "to locate stationary points. Step: 3x squared minus 3 equals 0 implies x squared equals 1, so x equals "
            "1 or negative 1. Evaluate second derivative f_double_prime equal to 6x. At x equals 1, 6(1) > 0 so local minimum. "
            "Final answer: [1, -1]."
        ),
        "cuneiform": (
            '(DEF x ℝ)(LET f (+ (- (^ x 3) (* 3 x)) 2))(LET df (- (* 3 (^ x 2)) 3))'
            '(REQ (= df 0) "STATIONARY")(STEP (= df 0) (= (^ x 2) 1))'
            '(ALT (> (* 6 x) 0) "LOCAL_MIN" "LOCAL_MAX")(RET [1 -1])'
        ),
    },
    {
        "domain": "Code Analysis (Bounds & Loop)",
        "prose": (
            "Declare array arr of integers and n as a natural number representing the length of arr. "
            "Guard precondition: require n greater than 0, otherwise throw EMPTY_ARRAY. Initialize sum to 0. "
            "Iterate variable i from 0 to n minus 1: bind sum to sum plus arr[i]. Verify postcondition that "
            "iteration count equals n is true. Return sum."
        ),
        "cuneiform": (
            '(DEF arr [ℤ])(DEF n ℕ)(REQ (> n 0) "EMPTY_ARRAY")(LET sum 0)'
            '(LOOP i 0 (- n 1) (LET sum (+ sum (GET arr i))))(CHK (= count n) TRUE)(RET sum)'
        ),
    },
    {
        "domain": "Number Theory (Modular Inverse)",
        "prose": (
            "Declare a and m as integers, with a equal to 3 and m equal to 11. Check precondition that gcd(3, 11) "
            "equals 1, otherwise raise NO_INVERSE. Test candidate x equal to 4: compute 3 times 4 which is 12. "
            "Step: 12 modulo 11 is congruent to 1 modulo 11. Verify that (3 * 4) % 11 equals 1 is true. Return 4."
        ),
        "cuneiform": (
            '(DEF a ℤ)(DEF m ℤ)(LET a 3)(LET m 11)(REQ (= (GCD a m) 1) "NO_INVERSE")'
            '(LET x 4)(STEP (* a x) 12)(CHK (= (% 12 11) 1) TRUE)(RET 4)'
        ),
    },
    {
        "domain": "Linear Algebra (2x2 Determinant)",
        "prose": (
            "Declare matrix M as [[4, 7], [2, 6]]. Let determinant det be defined as 4 times 6 minus 7 times 2, "
            "which simplifies to 24 minus 14, equal to 10. Guard: require det not equal to 0, else SINGULAR_MATRIX. "
            "Synthesis: M is invertible over the real numbers. Return 10."
        ),
        "cuneiform": (
            '(DEF M [[4 7] [2 6]])(LET det (- (* 4 6) (* 7 2)))(STEP det 10)'
            '(REQ (!= det 0) "SINGULAR_MATRIX")(SYN "Invertible over ℝ")(RET 10)'
        ),
    },
    {
        "domain": "Probability (Bayes Update)",
        "prose": (
            "Declare prior probability P_H equal to 0.01, sensitivity P_E_H equal to 0.99, and false positive rate "
            "P_E_notH equal to 0.05. Guard that probabilities lie in. Compute marginal likelihood P_E equal to "
            "0.01 * 0.99 + 0.99 * 0.05 which is 0.0594. Step: posterior equals (0.01 * 0.99) / 0.0594, approximately 0.1667. "
            "Return 0.1667."
        ),
        "cuneiform": (
            '(DEF P_H ℝ)(LET P_H 0.01)(LET P_E_H 0.99)(LET P_E_notH 0.05)'
            '(LET P_E (+ (* P_H P_E_H) (* (- 1 P_H) P_E_notH)))'
            '(STEP (/ (* P_H P_E_H) P_E) 0.1667)(RET 0.1667)'
        ),
    },
    {
        "domain": "Graph Search (Shortest Path Guard)",
        "prose": (
            "Declare graph G and weights w. Require for all edges e that weight w(e) is greater than or equal to 0, "
            "otherwise raise NEGATIVE_WEIGHT_ERR. Map relaxation step over neighbors of node u: if dist[u] + w(u,v) < dist[v] "
            "then update dist[v] to dist[u] + w(u,v). Synthesis: Dijkstra invariant preserved. Return dist."
        ),
        "cuneiform": (
            '(DEF G GRAPH)(REQ (∀ e (>= (w e) 0)) "NEGATIVE_WEIGHT_ERR")'
            '(MAP (ALT (< (+ (GET dist u) (w u v)) (GET dist v)) (LET (GET dist v) (+ (GET dist u) (w u v))) FALSE) (NEIGHBORS G u))'
            '(SYN "Dijkstra invariant preserved")(RET dist)'
        ),
    },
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
    print("| Domain | Prose Chars | Cuneiform Chars | Char Saved | o200k Tokens (Prose → AST) | Token Saved |")
    print("| :--- | :---: | :---: | :---: | :---: | :---: |")

    tot_p_chars = 0
    tot_c_chars = 0
    tot_p_toks = 0
    tot_c_toks = 0
    has_tiktoken = False

    for s in SAMPLES:
        p, c = s["prose"], s["cuneiform"]
        tot_p_chars += len(p)
        tot_c_chars += len(c)
        c_pct = (1.0 - len(c) / len(p)) * 100.0

        pt = count_tiktoken(p)
        ct = count_tiktoken(c)
        if pt is not None and ct is not None:
            has_tiktoken = True
            tot_p_toks += pt
            tot_c_toks += ct
            t_pct = (1.0 - ct / pt) * 100.0
            tok_col = f"{pt} → {ct}"
            pct_col = f"**-{t_pct:.1f}%**"
        else:
            tok_col = "N/A (install `tiktoken`)"
            pct_col = "—"

        print(f"| {s['domain']} | {len(p)} | {len(c)} | **-{c_pct:.1f}%** | {tok_col} | {pct_col} |")

    avg_c = (1.0 - tot_c_chars / tot_p_chars) * 100.0
    if has_tiktoken and tot_p_toks > 0:
        avg_t = (1.0 - tot_c_toks / tot_p_toks) * 100.0
        print(f"| **TOTAL / AVERAGE** | **{tot_p_chars}** | **{tot_c_chars}** | **-{avg_c:.1f}%** | **{tot_p_toks} → {tot_c_toks}** | **-{avg_t:.1f}%** |")
    else:
        print(f"| **TOTAL / AVERAGE** | **{tot_p_chars}** | **{tot_c_chars}** | **-{avg_c:.1f}%** | *Run `pip install tiktoken` for BPE counts* | — |")

    # Check locally cached HuggingFace tokenizers
    hf_models = [
        ("Qwen2.5-7B", "Qwen/Qwen2.5-7B-Instruct"),
        ("Llama-3.1-8B", "meta-llama/Llama-3.1-8B-Instruct"),
        ("DeepSeek-R1", "deepseek-ai/DeepSeek-R1"),
    ]
    print("\n### Local HuggingFace Tokenizer Checks")
    for label, mid in hf_models:
        p0 = count_hf(SAMPLES[0]["prose"], mid)
        c0 = count_hf(SAMPLES[0]["cuneiform"], mid)
        if p0 is not None and c0 is not None:
            print(f"- **{label}**: {p0} → {c0} tokens (-{(1 - c0 / p0) * 100:.1f}%)")
        else:
            print(f"- **{label}**: not cached locally")

if __name__ == "__main__":
    main()
