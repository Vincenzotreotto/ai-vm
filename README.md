# AI-VM

Ask one question, get answers from **ChatGPT, Claude and Gemini in parallel**, then let
**Claude** reconcile them into a single master synthesis — and export that synthesis to
**PowerPoint** or **PDF**.

Built with React (Vite), Tailwind CSS and Framer Motion. 100% client-side.

**Live:** https://vincenzotreotto.github.io/ai-vm/

## Install as an app

The site is a PWA — no App Store needed.

- **iPhone / iPad (Safari):** open the live URL → Share → **Add to Home Screen**. Launches
  full-screen with its own icon.
- **Mac (Chrome / Edge):** open the URL → the **Install** icon in the address bar (or
  ⋮ menu → *Install AI-VM…*). It gets a Dock icon and its own window.
- **Mac (Safari):** File → **Add to Dock**.

Each device keeps its own API keys (browser `localStorage`) — set them once per device in
Settings.

## Quick start (local dev)

```bash
npm install
npm run dev
```

Open http://localhost:5173. With no keys it runs in **mock mode** — the full UI, synthesis
view and exports work with placeholder text.

To get real answers, click **Settings**. Each provider row has **Get API key** and
**Buy credits** links; paste a key and Save. Keys are stored in the browser's
`localStorage` only — never committed, never sent anywhere except that provider.

## Deployment

Pushing to `main` triggers `.github/workflows/deploy.yml`, which builds and publishes to
GitHub Pages. The production build uses `base: '/ai-vm/'` (set in `vite.config.js`); local
dev stays at `/`.

## How it works

| Phase | Model | Fallback | Purpose |
|-------|-------|----------|---------|
| Parallel query | `gpt-5.4` / `claude-sonnet-5` / `gemini-3.5-flash` | `gpt-4o` / `claude-3-7-sonnet` / `gemini-1.5-pro` | Gather independent perspectives |
| Reconciliation | `claude-sonnet-5` | `claude-3-7-sonnet` | High-context factual synthesis |
| Presentation deck | `gpt-5.4` (OpenAI) | `gpt-4o` | Structured JSON slide schema → `pptxgenjs` |
| PDF export | — | — | `jspdf`, paginated from the master markdown |
| Excel export | — | — | markdown tables in the synthesis → one sheet each (`write-excel-file`); numbers coerced to real numbers |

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

- A key entered in Settings lives in **that browser's `localStorage`** and is sent from the
  client straight to the provider. It is not in the deployed page and reaches no third party.
- **Never** create a `.env` with real `VITE_*` keys before building — those get bundled into
  the public JS. The deployed site is meant to ship with **no keys**; every visitor brings
  their own.
- The public URL exposes only the UI. A stranger who opens it can run it only with their
  own key, on their own bill.

For a multi-user product you'd move the keys behind a backend proxy instead.

**Set a spending cap** in each provider's billing dashboard as a backstop.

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
