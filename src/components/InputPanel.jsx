import { useState } from 'react'

const EXAMPLES = [
  'Explain the tradeoffs between REST and GraphQL for a mobile backend.',
  'What are the leading approaches to long-term memory in LLM agents?',
  'Draft a go-to-market plan for a developer-tools startup.',
]

export default function InputPanel({ onRun, running }) {
  const [value, setValue] = useState('')

  const submit = (e) => {
    e?.preventDefault()
    const q = value.trim()
    if (!q || running) return
    onRun(q)
  }

  return (
    <form onSubmit={submit} className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
      <textarea
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') submit(e)
        }}
        rows={3}
        placeholder="Ask something — ChatGPT, Claude and Gemini each search the web, then Claude reconciles…"
        className="w-full resize-y rounded-lg border border-slate-800 bg-slate-950 p-3 text-sm outline-none focus:border-slate-600"
      />
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => setValue(ex)}
              className="rounded-full border border-slate-700 px-2.5 py-1 text-xs text-slate-400 hover:bg-slate-800"
            >
              {ex.length > 44 ? ex.slice(0, 44) + '…' : ex}
            </button>
          ))}
        </div>
        <button
          type="submit"
          disabled={running || !value.trim()}
          className="shrink-0 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium hover:bg-indigo-500 disabled:opacity-40"
        >
          {running ? 'Running…' : 'Run orchestration'}
        </button>
      </div>
      <p className="mt-2 text-[11px] text-slate-500">⌘ / Ctrl + Enter to run</p>
    </form>
  )
}
