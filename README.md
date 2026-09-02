# Multi-LLM Orchestrator & Presentation Web App

Ask one question, get answers from **ChatGPT, Claude and Gemini in parallel**, then let
**Claude** reconcile them into a single master synthesis — and export that synthesis to
**PowerPoint** or **PDF**.

Built with React (Vite), Tailwind CSS and Framer Motion. 100% client-side.

## Quick start

```bash
npm install
npm run dev
```

Open http://localhost:5173. With no keys it runs in **mock mode** — the full UI, synthesis
view and exports work with placeholder text.

To get real answers, click **Settings** and paste API keys for any of OpenAI / Anthropic /
Google. Keys are stored in the browser's `localStorage` only.

## How it works

| Phase | Model | Fallback | Purpose |
|-------|-------|----------|---------|
| Parallel query | `gpt-5.4` / `claude-sonnet-5` / `gemini-3.5-flash` | `gpt-4o` / `claude-3-7-sonnet` / `gemini-1.5-pro` | Gather independent perspectives |
| Reconciliation | `claude-sonnet-5` | `claude-3-7-sonnet` | High-context factual synthesis |
| Presentation deck | `gpt-5.4` (OpenAI) | `gpt-4o` | Structured JSON slide schema → `pptxgenjs` |
| PDF export | — | — | `jspdf`, paginated from the master markdown |

- **Parallel execution** uses `Promise.allSettled`; each provider retries once with its
  fallback model id on any error.
- **Synthesis** feeds all three raw answers to Claude with instructions to cross-reference
  facts, flag discrepancies, and drop uncorroborated claims.
- **PPTX export** asks OpenAI for a strict JSON slide schema, then renders it client-side.

## Configuration

Model ids are resolved in this order: **Settings modal → `VITE_*` env var → built-in default**
(see `src/config/models.js`). Copy `.env.example` to `.env` to set build-time defaults.

> The default ids in the spec (`gpt-5.4`, `gemini-3.5-flash`, `claude-3-7-sonnet`) may not all
> be valid on your account. If a primary id 404s, the app automatically retries the fallback;
> you can also just type a known-good id in Settings.

## Security note

This app calls the OpenAI, Anthropic and Google APIs **directly from the browser**
(`anthropic-dangerous-direct-browser-access` is set for Anthropic). That means:

- Any key entered here is visible in that browser and sent over the network from the client.
- Build-time `VITE_*` keys are bundled into the shipped JS and visible to **all** users.

Fine for local/personal use. For anything shared or deployed, put a small backend proxy
in front of the provider APIs and move the keys there.

## Project structure

```
src/
├── components/
│   ├── InputPanel.jsx        prompt box + examples
│   ├── ModelGrid.jsx         3-column raw responses
│   ├── SynthesizedOutput.jsx highlighted synthesis banner + exports
│   ├── SettingsModal.jsx     key / model-id overrides
│   └── Markdown.jsx          shared markdown renderer
├── config/
│   └── models.js             MODEL_CONFIG + matrix
├── services/
│   ├── llmApi.js             provider calls + orchestration
│   └── exportService.js      PPTX (OpenAI schema) + PDF
├── App.jsx
└── main.jsx
```
