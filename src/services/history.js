// Keeps recent runs (prompt + columns + synthesis) in this browser only.
// Not synced between devices.
//
//   - the 6 most recent unstarred runs are kept
//   - starred runs are kept indefinitely (until unstarred or cleared)

const KEY = 'multi-agents.history'
const MAX_UNSTARRED = 6

export function loadHistory() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '[]') || []
  } catch {
    return []
  }
}

function prune(list) {
  const keep = new Set()
  let unstarred = 0
  for (const e of list) {
    if (e.starred) keep.add(e.id)
    else if (unstarred < MAX_UNSTARRED) {
      keep.add(e.id)
      unstarred += 1
    }
  }
  return list.filter((e) => keep.has(e.id))
}

function persist(list) {
  // On a quota error, drop the oldest unstarred entry (then oldest of any) and retry.
  while (list.length) {
    try {
      localStorage.setItem(KEY, JSON.stringify(list))
      break
    } catch {
      let idx = -1
      for (let i = list.length - 1; i >= 0; i--) {
        if (!list[i].starred) {
          idx = i
          break
        }
      }
      list = idx >= 0 ? list.filter((_, i) => i !== idx) : list.slice(0, -1)
    }
  }
  window.dispatchEvent(new Event('aivm-history'))
  return list
}

export function addHistory({ prompt, results, synthesis }) {
  const entry = {
    id: Date.now(),
    ts: Date.now(),
    starred: false,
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

  const list = prune([entry, ...loadHistory().filter((e) => e.id !== entry.id)])
  return persist(list)
}

export function toggleStar(id) {
  const list = loadHistory().map((e) => (e.id === id ? { ...e, starred: !e.starred } : e))
  return persist(prune(list))
}

// Clears everything except starred entries.
export function clearHistory() {
  const kept = loadHistory().filter((e) => e.starred)
  try {
    if (kept.length) localStorage.setItem(KEY, JSON.stringify(kept))
    else localStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event('aivm-history'))
}
