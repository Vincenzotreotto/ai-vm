import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { loadHistory, clearHistory } from '../services/history.js'

function when(ts) {
  const s = Math.floor((Date.now() - ts) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  return new Date(ts).toLocaleString()
}

function firstLine(md) {
  const l = String(md || '')
    .split('\n')
    .map((x) => x.replace(/[#*_>`-]/g, '').trim())
    .find(Boolean)
  return l ? (l.length > 120 ? l.slice(0, 120) + '…' : l) : ''
}

export default function HistoryPanel({ onClose, onRestore }) {
  const [items, setItems] = useState(() => loadHistory())

  useEffect(() => {
    const h = () => setItems(loadHistory())
    window.addEventListener('aivm-history', h)
    return () => window.removeEventListener('aivm-history', h)
  }, [])

  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 pt-16"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        className="max-h-[80vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-6"
        initial={{ scale: 0.96, y: 10 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.96, opacity: 0 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">History</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-200">
            ✕
          </button>
        </div>
        <p className="mt-1 text-xs text-slate-400">
          Last {6} runs, saved in this browser only.
        </p>

        {items.length === 0 ? (
          <p className="mt-6 text-sm text-slate-500">Nothing yet — run an orchestration.</p>
        ) : (
          <div className="mt-4 space-y-2">
            {items.map((e) => (
              <button
                key={e.id}
                onClick={() => onRestore(e)}
                className="block w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2.5 text-left hover:border-slate-600"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-sm font-medium text-slate-100">{e.prompt}</span>
                  <span className="shrink-0 text-[11px] text-slate-500">{when(e.ts)}</span>
                </div>
                {e.synthesis?.text && (
                  <p className="mt-1 line-clamp-2 text-xs text-slate-400">
                    {firstLine(e.synthesis.text)}
                  </p>
                )}
              </button>
            ))}
          </div>
        )}

        {items.length > 0 && (
          <div className="mt-5 flex justify-end">
            <button
              onClick={() => clearHistory()}
              className="text-xs text-slate-400 hover:text-red-300"
            >
              Clear history
            </button>
          </div>
        )}
      </motion.div>
    </motion.div>
  )
}
