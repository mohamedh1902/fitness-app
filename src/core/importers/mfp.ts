// MyFitnessPal "Download Your Data" export (myfitnesspal.com on a computer: Settings → Download your data;
// the email links a ZIP of CSV files). File names and columns vary by export version, so files are
// recognised by their header row, not their name:
//  - Nutrition Summary: one row per day and meal with that meal's totals (no individual foods)
//  - food-level diary files (some newer exports): one row per food
//  - Measurement Summary: Date, Weight and any other measurements tracked
//  - Exercise Summary: Date, Exercise, Type, Exercise Calories, Exercise Minutes, …
// Vitamins and minerals given as % of daily value are not converted, because the reference amounts
// MyFitnessPal used aren't in the file.
import { unzipSync, strFromU8 } from 'fflate'
import { col, num, parseCsv } from '../csv'
import type { MealSlot, Nutrients } from '../types'

export type MfpFileKind = 'nutrition' | 'foods' | 'measurements' | 'exercise' | 'unknown'
export interface MfpFood { date: string; mealName: string; slot: MealSlot; name: string; kind: 'meal-total' | 'food'; nutrients: Nutrients; quantity?: string; note?: string }
export interface MfpMeasure { date: string; site: string; value: number }
export interface MfpExercise { date: string; name: string; type: string; kcal?: number; minutes?: number; steps?: number; strengthDetail?: string }
export interface MfpParse {
  files: { name: string; kind: MfpFileKind; rows: number }[]
  foods: MfpFood[]
  weights: { date: string; value: number }[] // in the export's unit (chosen in the preview)
  measurements: MfpMeasure[] // in the export's length unit
  exercises: MfpExercise[]
  notImported: string[]
  issues: string[]
}

const pad = (n: number) => String(n).padStart(2, '0')
/** MFP writes ISO dates; tolerate dd/mm/yyyy and m/d/yyyy too. */
export function mfpDate(v: string): string | undefined {
  const t = (v ?? '').trim()
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (m) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`
  m = t.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})/)
  if (!m) return undefined
  const a = +m[1], b = +m[2]
  const [d, mo] = b > 12 ? [b, a] : [a, b]
  return mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? `${m[3]}-${pad(mo)}-${pad(d)}` : undefined
}

export function slotFor(meal: string): MealSlot {
  const m = meal.toLowerCase()
  if (/breakfast/.test(m)) return 'breakfast'
  if (/lunch/.test(m)) return 'lunch'
  if (/dinner|tea|supper/.test(m)) return 'dinner'
  if (/drink/.test(m)) return 'drinks'
  return 'snacks'
}

export function classify(headers: string[]): MfpFileKind {
  const has = (...n: string[]) => !!col(headers, ...n)
  if (!has('Date')) return 'unknown'
  if (has('Exercise') && (has('Exercise Calories') || has('Exercise Minutes'))) return 'exercise'
  if (has('Meal') && has('Calories')) return has('Food Name', 'Food', 'Description', 'Name') ? 'foods' : 'nutrition'
  if (has('Weight') || has('Body Fat %', 'Body Fat') || has('Waist', 'Neck', 'Hips')) return 'measurements'
  return 'unknown'
}

function nutrientsOf(r: Record<string, string>, headers: string[]): Nutrients {
  const g = (...n: string[]) => { const c = col(headers, ...n); return c ? num(r[c]) : undefined }
  const sodium = g('Sodium (mg)', 'Sodium')
  const n: Nutrients = {
    kcal: g('Calories', 'Energy (kcal)') ?? 0, protein: g('Protein (g)', 'Protein') ?? 0, carbs: g('Carbohydrates (g)', 'Carbohydrates', 'Carbs') ?? 0, fat: g('Fat (g)', 'Fat', 'Total Fat') ?? 0,
    fibre: g('Fiber', 'Fibre', 'Fiber (g)'), sugar: g('Sugar', 'Sugars', 'Sugar (g)'), satFat: g('Saturated Fat', 'Saturated Fat (g)'), sodium, salt: sodium != null ? Math.round(sodium * 2.5) / 1000 : undefined,
  }
  const micros: Record<string, number> = {}
  for (const [k, names] of [['cholesterol', ['Cholesterol', 'Cholesterol (mg)']], ['potassium', ['Potassium', 'Potassium (mg)']]] as const) { const v = g(...names); if (v != null) micros[k] = v }
  if (Object.keys(micros).length) n.micros = micros
  for (const k of Object.keys(n) as (keyof Nutrients)[]) if (n[k] === undefined) delete n[k]
  return n
}

const DV_COLS = ['Vitamin A', 'Vitamin C', 'Calcium', 'Iron']
const MEASURE_SKIP = /^(date|weight|body fat ?%?|note)$/i

export function parseMfpCsv(name: string, text: string, out: MfpParse) {
  const { headers, rows } = parseCsv(text)
  const kind = classify(headers)
  out.files.push({ name, kind, rows: rows.length })
  const dateC = col(headers, 'Date')!
  let bad = 0
  if (kind === 'nutrition' || kind === 'foods') {
    const mealC = col(headers, 'Meal')!, nameC = col(headers, 'Food Name', 'Food', 'Description', 'Name'), qtyC = col(headers, 'Quantity', 'Serving', 'Servings', 'Amount'), noteC = col(headers, 'Note', 'Notes')
    const dv = DV_COLS.filter(c => col(headers, c))
    if (dv.length) out.notImported.push(`${dv.join(', ')} (given as % of daily value, not amounts)`)
    for (const r of rows) {
      const date = mfpDate(r[dateC]); const meal = (r[mealC] ?? '').trim()
      if (!date || !meal) { bad++; continue }
      const n = nutrientsOf(r, headers)
      if (!n.kcal && !n.protein && !n.carbs && !n.fat) continue
      out.foods.push({ date, mealName: meal, slot: slotFor(meal), kind: kind === 'foods' ? 'food' : 'meal-total', name: kind === 'foods' && nameC && r[nameC] ? r[nameC].trim() : `${meal} (MyFitnessPal total)`, nutrients: n, quantity: qtyC ? r[qtyC] || undefined : undefined, note: noteC ? r[noteC] || undefined : undefined })
    }
  } else if (kind === 'measurements') {
    const wC = col(headers, 'Weight')
    for (const r of rows) {
      const date = mfpDate(r[dateC]); if (!date) { bad++; continue }
      const w = wC ? num(r[wC]) : undefined
      if (w && w > 0) out.weights.push({ date, value: w })
      for (const h of headers) if (!MEASURE_SKIP.test(h)) { const v = num(r[h]); if (v && v > 0) out.measurements.push({ date, site: h.replace(/\s*\(.*\)$/, ''), value: v }) }
    }
    const bf = col(headers, 'Body Fat %', 'Body Fat')
    if (bf) out.notImported.push('Body fat %')
  } else if (kind === 'exercise') {
    const exC = col(headers, 'Exercise')!, typeC = col(headers, 'Type'), kC = col(headers, 'Exercise Calories', 'Calories'), mC = col(headers, 'Exercise Minutes', 'Minutes'), sC = col(headers, 'Steps')
    const setsC = col(headers, 'Sets'), repsC = col(headers, 'Reps Per Set'), lbC = col(headers, 'Pounds')
    for (const r of rows) {
      const date = mfpDate(r[dateC]); const ex = (r[exC] ?? '').trim()
      if (!date || !ex) { bad++; continue }
      const strength = setsC && num(r[setsC]) ? `${r[setsC]} sets × ${r[repsC ?? ''] || '?'} reps${lbC && num(r[lbC]) ? ` at ${r[lbC]} lb` : ''}` : undefined
      out.exercises.push({ date, name: ex, type: typeC ? r[typeC] : '', kcal: kC ? num(r[kC]) : undefined, minutes: mC ? num(r[mC]) : undefined, steps: sC ? num(r[sC]) : undefined, strengthDetail: strength })
    }
  }
  if (bad) out.issues.push(`${name}: ${bad} rows had no readable date and were skipped.`)
}

/** Accepts the export ZIP and/or any of its CSV files. */
export function parseMfp(files: { name: string; data: Uint8Array }[]): MfpParse {
  const out: MfpParse = { files: [], foods: [], weights: [], measurements: [], exercises: [], notImported: [], issues: [] }
  for (const f of files) {
    if (/\.zip$/i.test(f.name) || (f.data[0] === 0x50 && f.data[1] === 0x4b)) {
      let entries: Record<string, Uint8Array>
      try { entries = unzipSync(f.data, { filter: e => /\.csv$/i.test(e.name) && !e.name.startsWith('__MACOSX') }) } catch { out.issues.push(`${f.name} couldn't be opened as a ZIP file.`); continue }
      if (!Object.keys(entries).length) out.issues.push(`${f.name} has no CSV files in it.`)
      for (const [n, d] of Object.entries(entries)) parseMfpCsv(n.split('/').pop()!, strFromU8(d), out)
    } else parseMfpCsv(f.name, strFromU8(f.data), out)
  }
  // Several weigh-ins on one day: keep the last one listed.
  const w = new Map(out.weights.map(x => [x.date, x])); out.weights = [...w.values()].sort((a, b) => (a.date < b.date ? -1 : 1))
  const m = new Map(out.measurements.map(x => [`${x.date}|${x.site}`, x])); out.measurements = [...m.values()]
  out.notImported = [...new Set(out.notImported)]
  if (out.files.every(f => f.kind === 'unknown')) out.issues.unshift('None of these files look like a MyFitnessPal export. Use the ZIP from Settings → Download your data on myfitnesspal.com.')
  else for (const f of out.files) if (f.kind === 'unknown') out.issues.push(`${f.name} wasn't recognised and will be ignored.`)
  return out
}

/** Weight unit guess for the preview; the person confirms it. */
export function guessWeightUnit(values: number[]): 'kg' | 'lb' {
  if (!values.length) return 'kg'
  const s = [...values].sort((a, b) => a - b), med = s[Math.floor(s.length / 2)]
  return med > 140 ? 'lb' : 'kg'
}
