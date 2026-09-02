// Task-based export routing.
//   PPTX -> ask ChatGPT for a strict JSON slide schema, then render with pptxgenjs.
//   PDF  -> render the master markdown to a paginated PDF with jsPDF.

import { callOpenAI, getConfig } from './llmApi.js'

// pptxgenjs (~800 KB) and jspdf (~350 KB) are loaded on demand the first time
// the user exports, keeping the initial bundle small.

// --------------------------------------------------------------------------
// helpers
// --------------------------------------------------------------------------

function slug(s) {
  return (
    String(s || 'synthesis')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'synthesis'
  )
}

function stamp() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`
}

// Every export is prefixed "AI-VM - " so the files group together and are easy
// to spot / move into a dedicated folder. Browsers can't pick the sub-folder
// themselves.
function filename(topic, ext) {
  return `AI-VM - ${slug(topic)} - ${stamp()}.${ext}`
}

function mdToPlain(md) {
  return String(md || '')
    .replace(/```[\s\S]*?```/g, (m) => m.replace(/```(\w+)?/g, ''))
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^\s{0,3}>\s?/gm, '')
}

function parseJsonLoose(raw) {
  if (!raw) throw new Error('Empty slide-schema response')
  let s = String(raw).trim()
  s = s.replace(/^```(json)?/i, '').replace(/```$/, '').trim()
  const start = s.indexOf('{')
  const end = s.lastIndexOf('}')
  if (start >= 0 && end > start) s = s.slice(start, end + 1)
  return JSON.parse(s)
}

// --------------------------------------------------------------------------
// PPTX
// --------------------------------------------------------------------------

function mockSchema(markdown, topic) {
  const chunks = mdToPlain(markdown)
    .split('\n')
    .map((l) => l.replace(/^#+\s*/, '').replace(/^[-*]\s*/, '').trim())
    .filter(Boolean)
  return {
    title: topic || 'Synthesis Deck',
    subtitle: 'Mock deck — add an OpenAI key for a model-generated schema',
    slides: [
      { heading: 'Overview', bullets: chunks.slice(0, 5), notes: '' },
      { heading: 'Details', bullets: chunks.slice(5, 11), notes: '' },
      { heading: 'Takeaways', bullets: chunks.slice(11, 16), notes: '' },
    ].filter((s) => s.bullets.length),
  }
}

export async function buildSlideSchema(markdown, topic) {
  const cfg = getConfig().openai
  const instruction = [
    'Convert the following content into a JSON slide deck.',
    'Respond with ONLY valid JSON — no code fences, no commentary.',
    'Schema:',
    '{"title": string, "subtitle": string, "slides": [{"heading": string, "bullets": string[], "notes": string}]}',
    'Target 5-9 slides, 3-6 short bullets per slide. "notes" is optional speaker notes.',
    '',
    'CONTENT:',
    mdToPlain(markdown),
  ].join('\n')

  if (!cfg.key) return mockSchema(markdown, topic)

  let raw
  try {
    raw = await callOpenAI(instruction, cfg.model, cfg.key)
  } catch {
    raw = await callOpenAI(instruction, cfg.fallback, cfg.key)
  }
  try {
    return parseJsonLoose(raw)
  } catch {
    return mockSchema(markdown, topic)
  }
}

export async function exportToPptx(markdown, topic = 'Synthesis') {
  const schema = await buildSlideSchema(markdown, topic)

  const { default: pptxgen } = await import('pptxgenjs')
  const pptx = new pptxgen()
  pptx.layout = 'LAYOUT_WIDE'
  pptx.author = 'Multi-LLM Orchestrator'
  pptx.title = schema.title || topic

  const cover = pptx.addSlide()
  cover.background = { color: '0F172A' }
  cover.addText(schema.title || topic, {
    x: 0.6, y: 2.0, w: 12.1, h: 1.7, fontSize: 40, bold: true, color: 'FFFFFF',
  })
  if (schema.subtitle) {
    cover.addText(String(schema.subtitle), {
      x: 0.6, y: 3.7, w: 12.1, h: 0.9, fontSize: 18, color: '94A3B8',
    })
  }

  for (const s of schema.slides || []) {
    const slide = pptx.addSlide()
    slide.addText(String(s.heading || ''), {
      x: 0.6, y: 0.4, w: 12.1, h: 0.9, fontSize: 26, bold: true, color: '1E293B',
    })
    const bullets = (s.bullets || []).map((b) => ({
      text: String(b),
      options: { bullet: true, fontSize: 16, breakLine: true, color: '334155', paraSpaceAfter: 6 },
    }))
    if (bullets.length) {
      slide.addText(bullets, { x: 0.8, y: 1.5, w: 11.6, h: 5.3, valign: 'top' })
    }
    if (s.notes) slide.addNotes(String(s.notes))
  }

  const name = filename(schema.title || topic, 'pptx')
  await pptx.writeFile({ fileName: name })
  return name
}

// --------------------------------------------------------------------------
// PDF
// --------------------------------------------------------------------------

// --------------------------------------------------------------------------
// XLSX
// --------------------------------------------------------------------------

// Pull GFM markdown tables out of text: [{ title, rows: string[][] }].
export function extractTables(markdown) {
  const lines = String(markdown || '').split('\n')
  const isRow = (l) => /^\s*\|.*\|\s*$/.test(l || '')
  const isSep = (l) => isRow(l) && /^[\s:|-]+$/.test(l.replace(/\|/g, '')) && l.includes('-')
  const cells = (l) =>
    l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim())

  const tables = []
  let heading = ''
  for (let i = 0; i < lines.length; i++) {
    const h = lines[i].match(/^#{1,6}\s+(.*)/)
    if (h) {
      heading = h[1].trim()
      continue
    }
    if (isRow(lines[i]) && isSep(lines[i + 1])) {
      const rows = [cells(lines[i])]
      i += 1
      while (isRow(lines[i + 1]) && !isSep(lines[i + 1])) {
        i += 1
        rows.push(cells(lines[i]))
      }
      tables.push({ title: heading || `Table ${tables.length + 1}`, rows })
    }
  }
  return tables
}

function looksNumeric(s) {
  const t = String(s).replace(/[$€£,%\s]/g, '')
  return t !== '' && Number.isFinite(Number(t))
}

function sheetName(name, index, taken) {
  let n = String(name || `Sheet ${index + 1}`)
    .replace(/[[\]:*?/\\]/g, ' ')
    .trim()
    .slice(0, 28) || `Sheet ${index + 1}`
  let candidate = n
  let k = 2
  while (taken.has(candidate.toLowerCase())) candidate = `${n} ${k++}`.slice(0, 31)
  taken.add(candidate.toLowerCase())
  return candidate
}

export async function exportToXlsx(markdown, topic = 'synthesis') {
  const { default: writeXlsxFile } = await import('write-excel-file/browser')

  let tables = extractTables(markdown)
  if (!tables.length) {
    const rows = mdToPlain(markdown)
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
    tables = [{ title: 'Synthesis', rows: [['Synthesis'], ...rows.map((l) => [l])] }]
  }

  const taken = new Set()
  const sheets = []
  const sheetsData = tables.map((t, ti) => {
    const width = Math.max(...t.rows.map((r) => r.length), 1)
    sheets.push(sheetName(t.title, ti, taken))
    return t.rows.map((row, ri) => {
      const padded = Array.from({ length: width }, (_, ci) => row[ci] ?? '')
      return padded.map((cell) => {
        if (ri === 0) return { value: String(cell), fontWeight: 'bold' }
        if (looksNumeric(cell)) {
          return { value: Number(String(cell).replace(/[$€£,%\s]/g, '')), type: Number }
        }
        return { value: String(cell), type: String }
      })
    })
  })

  const name = filename(topic, 'xlsx')
  await writeXlsxFile(sheetsData, { sheets, fileName: name })
  return name
}

export async function exportToPdf(markdown, topic = 'synthesis') {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'pt', format: 'letter' })
  const M = 56
  const pageW = doc.internal.pageSize.getWidth()
  const pageH = doc.internal.pageSize.getHeight()
  const W = pageW - M * 2
  let y = M

  const write = (str, { size = 11, bold = false, gap = 6, indent = 0 } = {}) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal')
    doc.setFontSize(size)
    const lines = doc.splitTextToSize(str, W - indent)
    for (const ln of lines) {
      if (y + size + 3 > pageH - M) {
        doc.addPage()
        y = M
      }
      doc.text(ln, M + indent, y)
      y += size + 3
    }
    y += gap
  }

  write(topic, { size: 18, bold: true, gap: 14 })

  for (const rawLine of mdToPlain(markdown).split('\n')) {
    const line = rawLine.replace(/\s+$/, '')
    if (!line.trim()) {
      y += 4
      continue
    }
    const h = line.match(/^(#{1,3})\s+(.*)/)
    if (h) {
      write(h[2], { size: h[1].length === 1 ? 15 : 13, bold: true, gap: 6 })
      continue
    }
    const bullet = line.match(/^\s*[-*]\s+(.*)/)
    if (bullet) {
      write('•  ' + bullet[1], { indent: 14, gap: 3 })
      continue
    }
    const num = line.match(/^\s*(\d+)\.\s+(.*)/)
    if (num) {
      write(num[1] + '.  ' + num[2], { indent: 14, gap: 3 })
      continue
    }
    write(line, { gap: 6 })
  }

  const name = filename(topic, 'pdf')
  doc.save(name)
  return name
}
