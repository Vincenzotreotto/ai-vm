import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import Markdown from './Markdown.jsx'
import { costLabel } from '../services/spend.js'

function useSpendTick() {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const h = () => setTick((t) => t + 1)
    window.addEventListener('aivm-spend', h)
    window.addEventListener('storage', h)
    return () => {
      window.removeEventListener('aivm-spend', h)
      window.removeEventListener('storage', h)
    }
  }, [])
  return tick
}

const TONES = {
  slate: 'bg-slate-800 text-slate-300',
  amber: 'bg-amber-500/20 text-amber-300',
  red: 'bg-red-500/20 text-red-300',
  green: 'bg-emerald-500/20 text-emerald-300',
}

function Badge({ children, tone = 'slate' }) {
  return <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${TONES[tone]}`}>{children}</span>
}

function Shimmer() {
  return (
    <div className="space-y-2">
      {[...Array(5)].map((_, i) => (
        <div
          key={i}
          className="h-3 animate-pulse rounded bg-slate-800"
          style={{ width: `${65 + (i % 3) * 12}%` }}
        />
      ))}
    </div>
  )
}

export default function ModelGrid({ results, providers, phase }) {
  useSpendTick()
  const byId = Object.fromEntries(results.map((r) => [r.providerId, r]))
  const querying = phase === 'querying'

  return (
    <div className="grid gap-4 md:grid-cols-3">
      {providers.map((p) => {
        const r = byId[p.id]
        const cost = costLabel(p.id)
        return (
          <motion.div
            key={p.id}
            layout
            className="flex flex-col rounded-xl border border-slate-800 bg-slate-900/50"
          >
            <div className="flex items-center gap-2 border-b border-slate-800 px-4 py-2.5">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: p.accent }} />
              <span className="text-sm font-semibold">{p.label}</span>
              <div className="ml-auto flex gap-1">
                {r?.mock && <Badge tone="amber">mock</Badge>}
                {r?.usedFallback && !r?.error && <Badge tone="amber">fallback</Badge>}
                {r?.error && <Badge tone="red">error</Badge>}
                {r && !r.error && !r.mock && <Badge tone="green">ok</Badge>}
              </div>
            </div>

            <div className="flex items-center gap-2 px-4 py-2 text-xs text-slate-400">
              <span className="truncate font-mono">{r?.modelUsed || p.model}</span>
              {!p.key && <span className="shrink-0 text-slate-600">· no key</span>}
              {r?.primaryError && (
                <span className="truncate text-slate-600" title={r.primaryError}>
                  · primary failed
                </span>
              )}
              {cost && (
                <span
                  className={`ml-auto shrink-0 ${cost.low ? 'text-amber-400' : 'text-slate-500'}`}
                  title="Estimated from token usage × list prices — the provider dashboard is authoritative"
                >
                  {cost.text}
                </span>
              )}
            </div>

            <div className="max-h-[420px] flex-1 overflow-y-auto px-4 pb-4">
              {!r && querying && <Shimmer />}
              {!r && !querying && <p className="text-sm text-slate-600">Waiting for a prompt…</p>}
              {r?.error && <p className="text-sm text-red-300">{r.error}</p>}
              {r?.text && <Markdown className="md text-sm text-slate-200">{r.text}</Markdown>}
            </div>
          </motion.div>
        )
      })}
    </div>
  )
}
