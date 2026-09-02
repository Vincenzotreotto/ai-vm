// Estimated spend tracking.
//
// No provider exposes a real credit balance to a normal API key, so instead we
// read the token counts each API response returns, multiply by list prices, and
// keep a running total per provider in localStorage. It's an estimate — a few
// percent off the provider's real meter, and it only counts what THIS app spends.
//
// Prices are USD per 1,000,000 tokens as [input, output]. Adjust here if a
// provider changes pricing or you use a different model.

const SPEND_KEY = 'multi-agents.spend'
const SETTINGS_KEY = 'multi-agents.settings'

const PRICES = {
  // OpenAI
  'gpt-4o': [2.5, 10],
  'gpt-4o-mini': [0.15, 0.6],
  'gpt-4.1': [2, 8],
  'gpt-4.1-mini': [0.4, 1.6],
  'gpt-4.1-nano': [0.1, 0.4],
  'gpt-5.4': [2.5, 10], // placeholder — id may not exist; falls back on error anyway

  // Anthropic
  'claude-sonnet-5': [2, 10],
  'claude-3-7-sonnet-latest': [3, 15],
  'claude-3-5-sonnet-latest': [3, 15],
  'claude-3-5-haiku-latest': [0.8, 4],

  // Google
  'gemini-1.5-flash': [0.075, 0.3],
  'gemini-1.5-flash-8b': [0.0375, 0.15],
  'gemini-1.5-pro': [1.25, 5],
  'gemini-2.0-flash': [0.1, 0.4],
  'gemini-3.5-flash': [0.1, 0.4], // placeholder
}

const DEFAULTS = {
  openai: [2.5, 10],
  anthropic: [3, 15],
  gemini: [0.3, 1.2],
}

function price(provider, model) {
  return PRICES[model] || DEFAULTS[provider] || [1, 3]
}

export function loadSpend() {
  try {
    return JSON.parse(localStorage.getItem(SPEND_KEY) || '{}') || {}
  } catch {
    return {}
  }
}

function saveSpend(s) {
  localStorage.setItem(SPEND_KEY, JSON.stringify(s))
  window.dispatchEvent(new Event('aivm-spend'))
}

export function recordSpend(provider, model, inputTokens = 0, outputTokens = 0) {
  const [pin, pout] = price(provider, model)
  const cost = (Number(inputTokens) / 1e6) * pin + (Number(outputTokens) / 1e6) * pout
  if (!cost || !Number.isFinite(cost)) return
  const s = loadSpend()
  s[provider] = (s[provider] || 0) + cost
  saveSpend(s)
}

// Rough per-web-search surcharge (USD), on top of token cost.
const PER_SEARCH = { openai: 0.03, anthropic: 0.01, gemini: 0.035 }

export function recordSearch(provider, count = 1) {
  const n = Number(count) || 0
  if (n <= 0) return
  const s = loadSpend()
  s[provider] = (s[provider] || 0) + n * (PER_SEARCH[provider] || 0.02)
  saveSpend(s)
}

export function resetSpend(provider) {
  const s = loadSpend()
  if (provider) delete s[provider]
  else for (const k of Object.keys(s)) delete s[k]
  saveSpend(s)
}

export function loadedAmounts() {
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') || {}
    return {
      openai: parseFloat(s.openaiLoaded) || 0,
      anthropic: parseFloat(s.anthropicLoaded) || 0,
      gemini: parseFloat(s.geminiLoaded) || 0,
    }
  } catch {
    return { openai: 0, anthropic: 0, gemini: 0 }
  }
}

// "~$0.192 used" or, if a loaded amount is set, "~$4.81 left".
export function costLabel(provider) {
  const spent = loadSpend()[provider] || 0
  const loaded = loadedAmounts()[provider] || 0

  if (loaded > 0) {
    const left = loaded - spent
    return {
      text: `~$${Math.max(0, left).toFixed(2)} left`,
      low: left <= loaded * 0.1 || left <= 0,
    }
  }
  if (spent > 0) {
    return { text: `~$${spent < 1 ? spent.toFixed(3) : spent.toFixed(2)} used`, low: false }
  }
  return null
}
