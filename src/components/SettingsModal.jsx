import { useState } from 'react'
import { motion } from 'framer-motion'
import { loadSettings, saveSettings } from '../services/llmApi.js'
import { loadSpend, resetSpend } from '../services/spend.js'
import { MODEL_CONFIG } from '../config/models.js'

const FIELDS = [
  {
    id: 'openai',
    label: 'OpenAI',
    keyField: 'openaiKey',
    modelField: 'openaiModel',
    loadedField: 'openaiLoaded',
    placeholder: MODEL_CONFIG.chatGpt.id,
    fallback: MODEL_CONFIG.chatGpt.fallback,
    keysUrl: 'https://platform.openai.com/api-keys',
    billingUrl: 'https://platform.openai.com/settings/organization/billing/overview',
  },
  {
    id: 'anthropic',
    label: 'Anthropic (Claude)',
    keyField: 'anthropicKey',
    modelField: 'claudeModel',
    loadedField: 'anthropicLoaded',
    placeholder: MODEL_CONFIG.claude.id,
    fallback: MODEL_CONFIG.claude.fallback,
    keysUrl: 'https://console.anthropic.com/settings/keys',
    billingUrl: 'https://console.anthropic.com/settings/billing',
  },
  {
    id: 'gemini',
    label: 'Google (Gemini)',
    keyField: 'geminiKey',
    modelField: 'geminiModel',
    loadedField: 'geminiLoaded',
    placeholder: MODEL_CONFIG.gemini.id,
    fallback: MODEL_CONFIG.gemini.fallback,
    keysUrl: 'https://aistudio.google.com/app/apikey',
    billingUrl: 'https://aistudio.google.com/app/plan_information',
  },
]

export default function SettingsModal({ onClose, onSaved }) {
  const [form, setForm] = useState(() => loadSettings())
  const [spend, setSpendView] = useState(() => loadSpend())
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const save = () => {
    saveSettings(form)
    onSaved?.()
    onClose()
  }

  const clearAll = () => {
    saveSettings({})
    resetSpend()
    setForm({})
    setSpendView(loadSpend())
    onSaved?.()
  }

  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-6"
        initial={{ scale: 0.96, y: 10 }}
        animate={{ scale: 1, y: 0 }}
        exit={{ scale: 0.96, opacity: 0 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Settings</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-200">
            ✕
          </button>
        </div>
        <p className="mt-1 text-xs text-slate-400">
          Keys live in this browser's <code>localStorage</code> and are sent directly from your
          browser to each provider. Leave a key blank to run that provider in mock mode. Don't use
          this on a shared machine.
        </p>

        <div className="mt-4 space-y-5">
          {FIELDS.map((f) => (
            <div key={f.keyField}>
              <div className="flex items-baseline justify-between gap-3">
                <label className="text-sm font-medium">{f.label}</label>
                <span className="flex gap-3 text-[11px]">
                  <a
                    href={f.keysUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="text-indigo-400 hover:text-indigo-300"
                  >
                    Get API key ↗
                  </a>
                  <a
                    href={f.billingUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="text-indigo-400 hover:text-indigo-300"
                  >
                    Buy credits ↗
                  </a>
                </span>
              </div>
              <input
                type="password"
                autoComplete="off"
                value={form[f.keyField] || ''}
                onChange={(e) => set(f.keyField, e.target.value)}
                placeholder="API key (blank = mock mode)"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm outline-none focus:border-slate-500"
              />
              <input
                type="text"
                value={form[f.modelField] || ''}
                onChange={(e) => set(f.modelField, e.target.value)}
                placeholder={`model id — default ${f.placeholder}, fallback ${f.fallback}`}
                className="mt-2 w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 font-mono text-xs outline-none focus:border-slate-500"
              />
              <div className="mt-2 flex items-center gap-2">
                <span className="text-[11px] text-slate-500">$</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  inputMode="decimal"
                  value={form[f.loadedField] || ''}
                  onChange={(e) => set(f.loadedField, e.target.value)}
                  placeholder="credit loaded — optional, enables the “$ left” estimate"
                  className="w-full rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-xs outline-none focus:border-slate-500"
                />
              </div>
              <p className="mt-1 text-[11px] text-slate-500">
                Estimated spent so far: ~${(spend[f.id] || 0).toFixed(3)}
                {(spend[f.id] || 0) > 0 && (
                  <>
                    {' · '}
                    <button
                      type="button"
                      className="underline hover:text-slate-300"
                      onClick={() => {
                        resetSpend(f.id)
                        setSpendView(loadSpend())
                      }}
                    >
                      reset
                    </button>
                  </>
                )}
              </p>
            </div>
          ))}
        </div>

        <p className="mt-4 text-[11px] text-slate-500">
          “Spent” is estimated from the token counts each response returns × list prices — it only
          counts this app and can be a few % off. Your provider dashboard is authoritative.
        </p>

        <div className="mt-6 flex items-center justify-between">
          <button onClick={clearAll} className="text-xs text-slate-400 hover:text-red-300">
            Clear all
          </button>
          <div className="flex gap-2">
            <button
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              onClick={save}
              className="rounded-lg bg-indigo-600 px-4 py-1.5 text-sm font-medium hover:bg-indigo-500"
            >
              Save
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  )
}
