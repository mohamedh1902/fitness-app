// Shared helpers for the food database build (scripts/fooddb/build.mjs).
import { createReadStream } from 'node:fs'
import { createInterface } from 'node:readline'
import { createGunzip } from 'node:zlib'

/** One decimal place (grams), or null when the source has no value. Never fills a gap. */
export const r1 = v => (v == null || v === '' || Number.isNaN(+v) ? null : Math.round(+v * 10) / 10)
/** Two decimals (salt). */
export const r2 = v => (v == null || v === '' || Number.isNaN(+v) ? null : Math.round(+v * 100) / 100)

/** Lines of a (optionally gzipped) text file. */
export function lines(path) {
  const input = path.endsWith('.gz') ? createReadStream(path).pipe(createGunzip()) : createReadStream(path)
  return createInterface({ input, crlfDelay: Infinity })
}

/** Parse one line of a quoted, comma-separated USDA CSV. */
export function csvRow(line) {
  const out = []
  let i = 0, cur = '', q = false
  for (; i < line.length; i++) {
    const c = line[i]
    if (q) {
      if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++ } else q = false }
      else cur += c
    } else if (c === '"') q = true
    else if (c === ',') { out.push(cur); cur = '' }
    else cur += c
  }
  out.push(cur)
  return out
}

/** Read a whole USDA CSV into objects keyed by its header. */
export async function readCsv(path) {
  const rows = []
  let head = null
  for await (const l of lines(path)) {
    if (!l) continue
    const r = csvRow(l)
    if (!head) { head = r; continue }
    const o = {}
    head.forEach((h, i) => { o[h] = r[i] })
    rows.push(o)
  }
  return rows
}

/** A name's comparison key: lower case, letters and digits only. */
export const nameKey = n => n.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim()

/**
 * Basic sanity checks on per-100 g values: every macro between 0 and 100 g, their total no more than 100 g,
 * energy no more than 900 kcal, and the energy roughly agreeing with the macros (4/4/9 kcal per gram, with
 * room for fibre, alcohol, polyols and rounding on labels). Returns the reason a row fails, or '' when it passes.
 */
export function checkNutrition({ kcal, protein, carbs, fat, fibre, alcohol, polyols }) {
  if (kcal == null || protein == null || carbs == null || fat == null) return 'missing macros'
  for (const v of [kcal, protein, carbs, fat]) if (!(v >= 0)) return 'negative'
  if (protein > 100 || carbs > 100 || fat > 100) return 'over 100 g'
  if (protein + carbs + fat > 102) return 'macros over 100 g'
  if (kcal > 900) return 'energy over 900 kcal'
  const est = 4 * protein + 4 * carbs + 9 * fat + 7 * (alcohol ?? 0)
  const low = est - 2.4 * (polyols ?? 0) - 2 * (fibre ?? 0) // polyols count ~2.4 kcal/g, not 4; fibre may sit inside carbs
  const hi = est + 2 * (fibre ?? 0) + 7 * (alcohol ?? 0)
  if (kcal < low * 0.8 - 12 || kcal > hi * 1.2 + 12) return 'energy does not match macros'
  return ''
}
