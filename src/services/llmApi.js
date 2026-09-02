// Provider calls + orchestration flow.
//
// Flow:
//   1. runOrchestration() fires OpenAI / Anthropic / Gemini in parallel
//      (Promise.allSettled). Each call retries once with its fallback model.
//   2. All outputs are fed to Claude for a unified master synthesis.
//   3. Providers with no configured key return deterministic mock text so the
//      UI and export pipeline are fully usable offline.

import { MODEL_CONFIG } from '../config/models.js'
import { recordSpend } from './spend.js'

const LS_KEY = 'multi-agents.settings'
const env = import.meta.env

export function loadSettings() {
  try {
    return JSON.parse(localStorage.getItem(LS_KEY) || '{}') || {}
  } catch {
    return {}
  }
}

export function saveSettings(next) {
  localStorage.setItem(LS_KEY, JSON.stringify(next || {}))
}

// Merge: runtime settings (localStorage) win over build-time env vars.
export function getConfig() {
  const s = loadSettings()
  return {
    openai: {
      key: s.openaiKey || env.VITE_OPENAI_API_KEY || '',
      model: s.openaiModel || MODEL_CONFIG.chatGpt.id,
      fallback: MODEL_CONFIG.chatGpt.fallback,
    },
    anthropic: {
      key: s.anthropicKey || env.VITE_ANTHROPIC_API_KEY || '',
      model: s.claudeModel || MODEL_CONFIG.claude.id,
      fallback: MODEL_CONFIG.claude.fallback,
    },
    gemini: {
      key: s.geminiKey || env.VITE_GEMINI_API_KEY || '',
      model: s.geminiModel || MODEL_CONFIG.gemini.id,
      fallback: MODEL_CONFIG.gemini.fallback,
    },
  }
}

export function getProviders() {
  const cfg = getConfig()
  return [
    { id: 'openai', label: MODEL_CONFIG.chatGpt.name, accent: MODEL_CONFIG.chatGpt.accent, ...cfg.openai },
    { id: 'anthropic', label: MODEL_CONFIG.claude.name, accent: MODEL_CONFIG.claude.accent, ...cfg.anthropic },
    { id: 'gemini', label: MODEL_CONFIG.gemini.name, accent: MODEL_CONFIG.gemini.accent, ...cfg.gemini },
  ]
}

// --------------------------------------------------------------------------
// Raw provider callers
// --------------------------------------------------------------------------

export async function callOpenAI(prompt, model, key, { system } = {}) {
  const messages = []
  if (system) messages.push({ role: 'system', content: system })
  messages.push({ role: 'user', content: prompt })

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, messages }),
  })
  if (!res.ok) throw new Error(`OpenAI ${res.status}: ${trim(await res.text())}`)
  const data = await res.json()
  const u = data.usage || {}
  recordSpend('openai', model, u.prompt_tokens, u.completion_tokens)
  return (data.choices?.[0]?.message?.content || '').trim()
}

export async function callAnthropic(prompt, model, key, { system } = {}) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      model,
      max_tokens: 3000,
      ...(system ? { system } : {}),
      messages: [{ role: 'user', content: prompt }],
    }),
  })
  if (!res.ok) throw new Error(`Anthropic ${res.status}: ${trim(await res.text())}`)
  const data = await res.json()
  const u = data.usage || {}
  recordSpend(
    'anthropic',
    model,
    (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0),
    u.output_tokens,
  )
  return (data.content || [])
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('\n')
    .trim()
}

export async function callGemini(prompt, model, key, { system } = {}) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
    }),
  })
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${trim(await res.text())}`)
  const data = await res.json()
  const u = data.usageMetadata || {}
  recordSpend('gemini', model, u.promptTokenCount, u.candidatesTokenCount)
  return (data.candidates?.[0]?.content?.parts || [])
    .map((p) => p.text || '')
    .join('\n')
    .trim()
}

const CALLERS = { openai: callOpenAI, anthropic: callAnthropic, gemini: callGemini }

function trim(s) {
  return String(s || '').replace(/\s+/g, ' ').slice(0, 240)
}

// --------------------------------------------------------------------------
// Mock data (used when a provider has no key)
// --------------------------------------------------------------------------

function mockResponse(label, prompt) {
  return [
    `_Mock response from **${label}** — no API key configured._`,
    '',
    `**Prompt:** ${prompt}`,
    '',
    '- This placeholder lets you build and test the UI, synthesis view and exports without spending tokens.',
    '- Add a key in **Settings** to get a real answer from this provider.',
    `- Each provider would normally answer independently, then Claude reconciles all three.`,
  ].join('\n')
}

// --------------------------------------------------------------------------
// Query one provider, with a single fallback retry
// --------------------------------------------------------------------------

async function queryOne(provider, prompt) {
  const base = {
    providerId: provider.id,
    label: provider.label,
    accent: provider.accent,
    usedFallback: false,
    mock: false,
    error: null,
  }

  if (!provider.key) {
    return { ...base, text: mockResponse(provider.label, prompt), modelUsed: 'mock', mock: true }
  }

  const caller = CALLERS[provider.id]
  try {
    const text = await caller(prompt, provider.model, provider.key)
    return { ...base, text, modelUsed: provider.model }
  } catch (primaryError) {
    try {
      const text = await caller(prompt, provider.fallback, provider.key)
      return {
        ...base,
        text,
        modelUsed: provider.fallback,
        usedFallback: true,
        primaryError: String(primaryError.message || primaryError),
      }
    } catch (fallbackError) {
      return {
        ...base,
        text: '',
        modelUsed: null,
        usedFallback: true,
        error: String(fallbackError.message || fallbackError),
      }
    }
  }
}

// --------------------------------------------------------------------------
// Synthesis (Claude)
// --------------------------------------------------------------------------

export async function synthesize(prompt, results) {
  const cfg = getConfig().anthropic

  const transcript = results
    .map((r) => `### ${r.label} — model: ${r.modelUsed || 'n/a'}\n${r.text || `[no answer: ${r.error}]`}`)
    .join('\n\n')

  const synthPrompt = [
    'You are the synthesis engine of a multi-LLM orchestrator.',
    '',
    `The user asked:\n"${prompt}"`,
    '',
    'Three assistants answered independently:',
    '',
    transcript,
    '',
    'Produce a single unified master answer in clean Markdown:',
    '1. Start with a short **Executive summary** paragraph.',
    '2. Then a detailed synthesis that cross-references the three answers.',
    '3. Explicitly call out any factual discrepancies and which position is best supported.',
    '4. Drop claims that only one model makes and cannot be corroborated, unless clearly labelled as such.',
  ].join('\n')

  if (!cfg.key) {
    return {
      text: [
        '_Mock synthesis — add an Anthropic API key in Settings for a real reconciliation._',
        '',
        '## Executive summary',
        'Claude would merge the three answers above into one reconciled, discrepancy-checked response here.',
        '',
        '## Source answers',
        transcript,
      ].join('\n'),
      modelUsed: 'mock',
      mock: true,
      error: null,
    }
  }

  try {
    const text = await callAnthropic(synthPrompt, cfg.model, cfg.key)
    return { text, modelUsed: cfg.model, mock: false, error: null }
  } catch (primaryError) {
    try {
      const text = await callAnthropic(synthPrompt, cfg.fallback, cfg.key)
      return { text, modelUsed: cfg.fallback, mock: false, error: null, usedFallback: true }
    } catch (fallbackError) {
      return {
        text: '',
        modelUsed: null,
        mock: false,
        error: String(fallbackError.message || fallbackError),
      }
    }
  }
}

// --------------------------------------------------------------------------
// Full orchestration
// --------------------------------------------------------------------------

export async function runOrchestration(prompt, onPhase) {
  const providers = getProviders()

  onPhase?.({ phase: 'querying' })

  const settled = await Promise.allSettled(providers.map((p) => queryOne(p, prompt)))
  const results = settled.map((s, i) =>
    s.status === 'fulfilled'
      ? s.value
      : {
          providerId: providers[i].id,
          label: providers[i].label,
          accent: providers[i].accent,
          text: '',
          modelUsed: null,
          usedFallback: false,
          mock: false,
          error: String(s.reason),
        },
  )

  onPhase?.({ phase: 'synthesizing', results })

  const synthesis = await synthesize(prompt, results)

  onPhase?.({ phase: 'done', results, synthesis })
  return { results, synthesis }
}
