export type CapabilityMode = "strict_gbnf" | "structured_api" | "stream_lenient";

export interface CapabilityProfile {
  readonly mode: CapabilityMode;
  readonly target: string;
  readonly supportsGrammarConstrainedDecoding: boolean;
  readonly requiresAutoRepair: boolean;
  readonly allowMixedProse: boolean;
  readonly maxPrimerTokens: number;
}

export const CAPABILITY_PROFILES: Record<CapabilityMode, CapabilityProfile> = {
  strict_gbnf: {
    mode: "strict_gbnf",
    target: "llama.cpp / vLLM / Ollama",
    supportsGrammarConstrainedDecoding: true,
    requiresAutoRepair: false,
    allowMixedProse: false,
    maxPrimerTokens: 90,
  },
  structured_api: {
    mode: "structured_api",
    target: "Anthropic / OpenAI / OpenRouter APIs",
    supportsGrammarConstrainedDecoding: false,
    requiresAutoRepair: true,
    allowMixedProse: false,
    maxPrimerTokens: 160,
  },
  stream_lenient: {
    mode: "stream_lenient",
    target: "Web UIs (claude.ai, chatgpt.com, google.com)",
    supportsGrammarConstrainedDecoding: false,
    requiresAutoRepair: true,
    allowMixedProse: true,
    maxPrimerTokens: 120,
  },
};

export function resolveCapabilityProfile(endpointOrHost: string): CapabilityProfile {
  const normalized = endpointOrHost.toLowerCase();
  if (
    normalized.includes("localhost") ||
    normalized.includes("127.0.0.1") ||
    normalized.includes("ollama") ||
    normalized.includes("vllm") ||
    normalized.includes("llama")
  ) {
    return CAPABILITY_PROFILES.strict_gbnf;
  }
  if (
    normalized.includes("claude.ai") ||
    normalized.includes("chatgpt.com") ||
    normalized.includes("google.com") ||
    normalized.includes("browser")
  ) {
    return CAPABILITY_PROFILES.stream_lenient;
  }
  return CAPABILITY_PROFILES.structured_api;
}
