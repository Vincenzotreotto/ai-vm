// Keeps the last few runs (prompt + columns + synthesis) in this browser only.
// Not synced between devices.

const KEY = 'multi-agents.history'
const MAX = 6

export function loadHistory() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '[]') || []
  } catch {
    return []
  }
}

export function addHistory({ prompt, results, synthesis }) {
  const entry = {
    id: Date.now(),
    ts: Date.now(),
    prompt: String(prompt || ''),
    synthesis: synthesis
      ? {
          text: synthesis.text || '',
          modelUsed: synthesis.modelUsed || null,
          mock: !!synthesis.mock,
          usedFallback: !!synthesis.usedFallback,
          error: synthesis.error || null,
        }
      : null,
    results: (results || []).map((r) => ({
      providerId: r.providerId,
      label: r.label,
      accent: r.accent,
      text: r.text || '',
      modelUsed: r.modelUsed || null,
      error: r.error || null,
      mock: !!r.mock,
      usedFallback: !!r.usedFallback,
    })),
  }

  let list = [entry, ...loadHistory().filter((e) => e.id !== entry.id)].slice(0, MAX)
  // If storage is full, drop the oldest entries until it fits.
  while (list.length) {
    try {
      localStorage.setItem(KEY, JSON.stringify(list))
      break
    } catch {
      list = list.slice(0, -1)
    }
  }
  window.dispatchEvent(new Event('aivm-history'))
  return list
}

export function clearHistory() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event('aivm-history'))
}
