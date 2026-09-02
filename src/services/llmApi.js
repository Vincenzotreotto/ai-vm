// Provider calls + orchestration flow.
//
// Flow:
//   1. runOrchestration() fires OpenAI / Anthropic / Gemini in parallel
//      (Promise.allSettled). Each call retries once with its fallback model.
//   2. All outputs are fed to Claude for a unified master synthesis.
//   3. Providers with no configured key return deterministic mock text so the
//      UI and export pipeline are fully usable offline.

import { MODEL_CONFIG } from '../config/models.js'
import { recordSpend, recordSearch } from './spend.js'

const LS_KEY = 'multi-agents.settings'
const env = import.meta.env

// Every column and the synthesis grounds its answer with a live web search,
// so factual / current-events questions work like chatgpt.com and claude.ai
// rather than answering from training data alone.
const WEB_SEARCH = true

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
      // A stored Gemini 1.5 id can't do free web-search grounding — use the
      // current default instead so search works out of the box.
      model:
        s.geminiModel && !/gemini-1\.5/.test(s.geminiModel)
          ? s.geminiModel
          : MODEL_CONFIG.gemini.id,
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

// Web search runs through the Responses API + the built-in web_search tool.
async function openaiResponses(prompt, model, key, system, toolType) {
  const res = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      ...(system ? { instructions: system } : {}),
      input: prompt,
      tools: [{ type: toolType }],
    }),
  })
  if (!res.ok) throw new Error(`OpenAI ${res.status}: ${trim(await res.text())}`)
  const data = await res.json()
  const u = data.usage || {}
  recordSpend('openai', model, u.input_tokens, u.output_tokens)
  const searches = (data.output || []).filter((o) => o.type === 'web_search_call').length
  recordSearch('openai', searches || 1)

  let text = data.output_text
  if (!text) {
    text = (data.output || [])
      .filter((o) => o.type === 'message')
      .flatMap((m) => (m.content || []).filter((c) => c.type === 'output_text').map((c) => c.text))
      .join('\n')
  }
  return String(text || '').trim()
}

export async function callOpenAI(prompt, model, key, { system, search } = {}) {
  if (search) {
    try {
      return await openaiResponses(prompt, model, key, system, 'web_search')
    } catch (e) {
      // Older accounts expose the tool as "web_search_preview".
      if (/web_search|tool/i.test(String(e?.message || ''))) {
        return await openaiResponses(prompt, model, key, system, 'web_search_preview')
      }
      throw e
    }
  }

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

export async function callAnthropic(prompt, model, key, { system, search } = {}) {
  const headers = {
    'Content-Type': 'application/json',
    'x-api-key': key,
    'anthropic-version': '2023-06-01',
    'anthropic-dangerous-direct-browser-access': 'true',
  }
  const messages = [{ role: 'user', content: prompt }]
  const body = {
    model,
    max_tokens: 3000,
    ...(system ? { system } : {}),
    messages,
  }
  if (search) body.tools = [{ type: 'web_search_20250305', name: 'web_search', max_uses: 4 }]

  let data
  // Claude may `pause_turn` mid-search on longer lookups — continue the turn.
  for (let round = 0; round < 4; round++) {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    })
    if (!res.ok) throw new Error(`Anthropic ${res.status}: ${trim(await res.text())}`)
    data = await res.json()
    const u = data.usage || {}
    recordSpend(
      'anthropic',
      model,
      (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0),
      u.output_tokens,
    )
    recordSearch('anthropic', u.server_tool_use?.web_search_requests || 0)
    if (data.stop_reason !== 'pause_turn') break
    body.messages = [...body.messages, { role: 'assistant', content: data.content }]
  }

  return (data.content || [])
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('\n')
    .trim()
}

// Gemini model ids vary a lot by key/tier/date (1.5 models are retired for new
// keys). Ask the key which models it actually has, once, and cache it.
let _geminiModels
async function geminiPickModel(key, preferred) {
  if (_geminiModels === undefined) {
    try {
      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}&pageSize=200`,
      )
      const d = await r.json()
      _geminiModels = (d.models || [])
        .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map((m) => String(m.name).replace(/^models\//, ''))
    } catch {
      _geminiModels = []
    }
  }
  const list = _geminiModels
  if (!list.length || list.includes(preferred)) return preferred
  return (
    list.find((m) => /2\.5-flash$/.test(m)) ||
    list.find((m) => /2\.0-flash$/.test(m)) ||
    list.find((m) => /flash/.test(m) && !/1\.5/.test(m)) ||
    list.find((m) => /flash/.test(m)) ||
    list[0]
  )
}

export async function callGemini(prompt, model, key, { system, search } = {}) {
  const useModel = await geminiPickModel(key, model)
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${useModel}:generateContent?key=${encodeURIComponent(key)}`
  const base = {
    ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
  }
  // Try grounded first, then plain — some keys/tiers reject the search tool.
  const attempts =
    search && !/1\.5/.test(useModel)
      ? [{ ...base, tools: [{ google_search: {} }] }, base]
      : [base]

  let lastErr
  for (const body of attempts) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!res.ok) throw new Error(`Gemini ${res.status}: ${trim(await res.text())}`)
      const data = await res.json()
      const u = data.usageMetadata || {}
      recordSpend('gemini', useModel, u.promptTokenCount, u.candidatesTokenCount)
      if (body.tools && data.candidates?.[0]?.groundingMetadata) recordSearch('gemini', 1)
      return (data.candidates?.[0]?.content?.parts || [])
        .map((p) => p.text || '')
        .join('\n')
        .trim()
    } catch (e) {
      lastErr = e
    }
  }
  throw lastErr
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
    const text = await caller(prompt, provider.model, provider.key, { search: WEB_SEARCH })
    return { ...base, text, modelUsed: provider.model }
  } catch (primaryError) {
    try {
      // Fallback drops web search — more likely to succeed if search was the problem.
      const text = await caller(prompt, provider.fallback, provider.key, { search: false })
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
        primaryError: String(primaryError.message || primaryError),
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
    'You have a web search tool — use it to verify names, dates, numbers and any',
    'point where the three answers disagree.',
    '',
    'Produce a single unified master answer in clean Markdown:',
    '1. Start with a short **Executive summary** paragraph.',
    '2. Then a detailed synthesis that cross-references the three answers.',
    '3. Explicitly call out any factual discrepancies, say which is correct, and cite the source.',
    '4. Drop claims that only one model makes and that you cannot corroborate by search.',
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
    const text = await callAnthropic(synthPrompt, cfg.model, cfg.key, { search: WEB_SEARCH })
    return { text, modelUsed: cfg.model, mock: false, error: null }
  } catch (primaryError) {
    try {
      const text = await callAnthropic(synthPrompt, cfg.fallback, cfg.key, { search: false })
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
