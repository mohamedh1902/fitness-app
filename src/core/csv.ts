// Small RFC 4180 CSV reader: quoted fields, embedded newlines and quotes, BOM, and ',' ';' or tab
// delimiters (detected from the header line, since some locales export with semicolons).

export interface Csv { headers: string[]; rows: Record<string, string>[]; delimiter: string }

export function detectDelimiter(text: string): string {
  const first = text.replace(/^﻿/, '').split(/\r?\n/, 1)[0] ?? ''
  const count = (d: string) => { let n = 0, q = false; for (const c of first) { if (c === '"') q = !q; else if (!q && c === d) n++ } return n }
  return [',', ';', '\t'].sort((a, b) => count(b) - count(a))[0]
}

export function parseCsvRows(text: string, delimiter = detectDelimiter(text)): string[][] {
  const s = text.replace(/^﻿/, '')
  const rows: string[][] = []
  let row: string[] = [], field = '', q = false
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { field += '"'; i++ } else q = false }
      else field += c
    } else if (c === '"' && field === '') q = true
    else if (c === delimiter) { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++
      row.push(field); field = ''
      if (row.length > 1 || row[0] !== '') rows.push(row)
      row = []
    } else field += c
  }
  if (field !== '' || row.length) { row.push(field); if (row.length > 1 || row[0] !== '') rows.push(row) }
  return rows
}

export function parseCsv(text: string): Csv {
  const delimiter = detectDelimiter(text)
  const [head = [], ...body] = parseCsvRows(text, delimiter)
  const headers = head.map(h => h.trim())
  return { headers, delimiter, rows: body.map(r => Object.fromEntries(headers.map((h, i) => [h, (r[i] ?? '').trim()]))) }
}

/** Find a column by any of several names, ignoring case, spaces and punctuation. */
export function col(headers: string[], ...names: string[]): string | undefined {
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9%]/g, '')
  const wanted = names.map(norm)
  return headers.find(h => wanted.includes(norm(h)))
}

/** Numbers as exported in either '1234.5' or European '1234,5' style. Empty → undefined. */
export function num(v: string | undefined): number | undefined {
  if (v == null) return undefined
  const t = v.trim().replace(/\s/g, '')
  if (!t) return undefined
  const n = Number(/^-?\d+,\d+$/.test(t) ? t.replace(',', '.') : t.replace(/,/g, ''))
  return Number.isFinite(n) ? n : undefined
}
