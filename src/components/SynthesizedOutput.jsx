import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import Markdown from './Markdown.jsx'
import { exportToPptx, exportToPdf, exportToXlsx, extractTables } from '../services/exportService.js'

export default function SynthesizedOutput({ synthesis, phase, prompt }) {
  const [busy, setBusy] = useState(null)
  const [err, setErr] = useState(null)
  const [okMsg, setOkMsg] = useState(null)

  // Clear any export message when a fresh synthesis arrives.
  useEffect(() => {
    setErr(null)
    setOkMsg(null)
  }, [synthesis])

  const tableCount = useMemo(
    () => (synthesis?.text ? extractTables(synthesis.text).length : 0),
    [synthesis],
  )

  const synthesizing = phase === 'synthesizing'
  if (!synthesis && !synthesizing) return null

  const run = async (kind) => {
    setErr(null)
    setOkMsg(null)
    setBusy(kind)
    try {
      if (kind === 'pptx') {
        const name = await exportToPptx(synthesis.text, prompt || 'Synthesis')
        setOkMsg(`Saved “${name}” to your Downloads folder.`)
      }
      if (kind === 'pdf') {
        const name = await exportToPdf(synthesis.text, prompt || 'Synthesis')
        setOkMsg(`Saved “${name}” to your Downloads folder.`)
      }
      if (kind === 'xlsx') {
        const name = await exportToXlsx(synthesis.text, prompt || 'Synthesis')
        setOkMsg(
          tableCount > 0
            ? `Saved “${name}” — ${tableCount} table${tableCount > 1 ? 's' : ''} to your Downloads folder.`
            : `Saved “${name}” to your Downloads folder. (No tables found — exported the text.)`,
        )
      }
      if (kind === 'copy') {
        await navigator.clipboard.writeText(synthesis.text)
        setOkMsg('Copied to clipboard.')
      }
    } catch (e) {
      setErr(String(e?.message || e))
    } finally {
      setBusy(null)
    }
  }

  const canExport = !!synthesis?.text && !busy

  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="overflow-hidden rounded-xl border border-indigo-500/40 bg-gradient-to-b from-indigo-500/10 to-transparent"
    >
      <div className="flex flex-wrap items-center gap-2 border-b border-indigo-500/30 px-4 py-3">
        <span className="text-sm font-bold text-indigo-200">✦ Synthesized Output</span>
        {synthesis?.modelUsed && (
          <span className="font-mono text-[11px] text-indigo-300/70">{synthesis.modelUsed}</span>
        )}
        {synthesis?.mock && (
          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">mock</span>
        )}
        {synthesis?.usedFallback && (
          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">fallback</span>
        )}
        <div className="ml-auto flex gap-2">
          <button className="btn-mini" disabled={!canExport} onClick={() => run('copy')}>
            {busy === 'copy' ? '…' : 'Copy'}
          </button>
          <button className="btn-mini" disabled={!canExport} onClick={() => run('pdf')}>
            {busy === 'pdf' ? 'Exporting…' : 'PDF'}
          </button>
          <button className="btn-mini" disabled={!canExport} onClick={() => run('pptx')}>
            {busy === 'pptx' ? 'Building…' : 'PPTX'}
          </button>
          <button
            className="btn-mini"
            disabled={!canExport}
            onClick={() => run('xlsx')}
            title={
              tableCount > 0
                ? `Export ${tableCount} table${tableCount > 1 ? 's' : ''} to Excel`
                : 'No tables detected — will export the text'
            }
          >
            {busy === 'xlsx' ? 'Building…' : tableCount > 0 ? `Excel (${tableCount})` : 'Excel'}
          </button>
        </div>
      </div>

      <div className="px-5 py-4">
        {synthesizing && !synthesis && (
          <p className="animate-pulse text-sm text-indigo-200/70">
            Claude is cross-referencing the three responses…
          </p>
        )}
        {synthesis?.error && <p className="text-sm text-red-300">{synthesis.error}</p>}
        {synthesis?.text && (
          <Markdown className="md text-sm text-slate-100">{synthesis.text}</Markdown>
        )}
        {okMsg && (
          <p className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">
            ✓ {okMsg}
          </p>
        )}
        {err && <p className="mt-3 text-sm text-red-300">{err}</p>}
      </div>
    </motion.section>
  )
}
