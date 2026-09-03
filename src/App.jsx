import { useCallback, useState } from 'react'
import { AnimatePresence } from 'framer-motion'
import InputPanel from './components/InputPanel.jsx'
import ModelGrid from './components/ModelGrid.jsx'
import SynthesizedOutput from './components/SynthesizedOutput.jsx'
import SettingsModal from './components/SettingsModal.jsx'
import HistoryPanel from './components/HistoryPanel.jsx'
import { runOrchestration, getProviders } from './services/llmApi.js'
import { addHistory } from './services/history.js'

const PHASE_LABEL = {
  idle: 'Idle',
  querying: 'Searching the web + querying models…',
  synthesizing: 'Synthesizing with Claude…',
  done: 'Done',
  error: 'Error',
}

export default function App() {
  const [prompt, setPrompt] = useState('')
  const [phase, setPhase] = useState('idle')
  const [results, setResults] = useState([])
  const [synthesis, setSynthesis] = useState(null)
  const [error, setError] = useState(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [configVersion, setConfigVersion] = useState(0)

  const providers = getProviders()
  const anyKey = providers.some((p) => p.key)
  const running = phase === 'querying' || phase === 'synthesizing'

  const handleRun = useCallback(async (q) => {
    setPrompt(q)
    setError(null)
    setResults([])
    setSynthesis(null)
    setPhase('querying')
    try {
      const { results: finalResults, synthesis: finalSynthesis } = await runOrchestration(q, (u) => {
        setPhase(u.phase)
        if (u.results) setResults(u.results)
        if (u.synthesis) setSynthesis(u.synthesis)
      })
      setPhase('done')
      if (finalSynthesis?.text) {
        addHistory({ prompt: q, results: finalResults, synthesis: finalSynthesis })
      }
    } catch (e) {
      setError(String(e?.message || e))
      setPhase('error')
    }
  }, [])

  const restore = useCallback((entry) => {
    setPrompt(entry.prompt || '')
    setResults(entry.results || [])
    setSynthesis(entry.synthesis || null)
    setError(null)
    setPhase('done')
    setHistoryOpen(false)
  }, [])

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100" key={configVersion}>
      <header
        className="sticky top-0 z-10 border-b border-slate-800 bg-slate-950/90 backdrop-blur"
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
      >
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-4">
          <div>
            <h1 className="text-lg font-bold">AI-VM</h1>
            <p className="text-xs text-slate-400">
              Web-grounded parallel query · Claude synthesis · PPTX / PDF / Excel
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="mr-1 hidden text-xs text-slate-500 sm:inline">
              {PHASE_LABEL[phase]}
            </span>
            <button
              onClick={() => setHistoryOpen(true)}
              className="flex-1 rounded-lg border border-slate-700 px-4 py-2.5 text-sm hover:bg-slate-800 sm:flex-none sm:py-1.5"
            >
              History
            </button>
            <button
              onClick={() => setSettingsOpen(true)}
              className="flex-1 rounded-lg border border-slate-700 px-4 py-2.5 text-sm hover:bg-slate-800 sm:flex-none sm:py-1.5"
            >
              Settings
            </button>
          </div>
        </div>
      </header>

      <main
        className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6"
        style={{ paddingBottom: 'calc(1.5rem + env(safe-area-inset-bottom))' }}
      >
        {!anyKey && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
            No API keys configured — running in <strong>mock mode</strong>. Open{' '}
            <button className="underline" onClick={() => setSettingsOpen(true)}>
              Settings
            </button>{' '}
            to add keys (stored only in this browser).
          </div>
        )}

        <InputPanel value={prompt} onChange={setPrompt} onRun={handleRun} running={running} />

        <SynthesizedOutput synthesis={synthesis} phase={phase} prompt={prompt} />

        <ModelGrid results={results} providers={providers} phase={phase} />

        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}

        <footer className="pt-4 text-center text-[11px] text-slate-600">
          Client-side demo. Provider calls go straight from your browser — see README for the
          security tradeoffs.
        </footer>
      </main>

      <AnimatePresence>
        {settingsOpen && (
          <SettingsModal
            onClose={() => setSettingsOpen(false)}
            onSaved={() => setConfigVersion((v) => v + 1)}
          />
        )}
        {historyOpen && (
          <HistoryPanel onClose={() => setHistoryOpen(false)} onRestore={restore} />
        )}
      </AnimatePresence>
    </div>
  )
}
