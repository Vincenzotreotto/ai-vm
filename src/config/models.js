// Centralized model configuration with dynamic identifiers + automatic fallbacks.
// Override any id at build time with the matching VITE_* env var, or at runtime
// through the in-app Settings modal.

const env = import.meta.env

export const MODEL_CONFIG = {
  chatGpt: {
    id: env.VITE_OPENAI_MODEL || 'gpt-5.4',
    fallback: 'gpt-4o',
    name: 'ChatGPT (OpenAI)',
    provider: 'openai',
    accent: '#10a37f',
  },
  claude: {
    id: env.VITE_CLAUDE_MODEL || 'claude-sonnet-5',
    fallback: 'claude-3-7-sonnet-latest',
    name: 'Claude (Anthropic)',
    provider: 'anthropic',
    accent: '#d97757',
  },
  gemini: {
    // "-latest" is Google's alias that always points to the current flash model,
    // so it survives Google retiring specific versions.
    id: env.VITE_GEMINI_MODEL || 'gemini-flash-latest',
    fallback: 'gemini-flash-latest',
    name: 'Gemini (Google)',
    provider: 'gemini',
    accent: '#4285f4',
  },
}

// Model selection matrix
//   Parallel query   -> each provider's primary id, falling back per-provider
//   Reconciliation   -> Claude (high-context factual synthesis)
//   Presentation deck-> ChatGPT (structured JSON slide schema)
export const SYNTHESIS_MODEL = {
  id: env.VITE_CLAUDE_MODEL || 'claude-sonnet-5',
  fallback: 'claude-3-7-sonnet-latest',
}

export const DECK_MODEL = {
  id: env.VITE_OPENAI_MODEL || 'gpt-5.4',
  fallback: 'gpt-4o',
}
