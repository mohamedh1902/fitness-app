// Generic foods from USDA FoodData Central (public domain, CC0): Foundation Foods, SR Legacy and the
// survey database FNDDS (which has many cooked and prepared forms: "Chicken breast, grilled, skin not eaten").
// Values are copied per 100 g as published. Household portions ("1 cup, chopped", "1 breast") come with them.
import { readFileSync } from 'node:fs'
import { readCsv, r1, r2, checkNutrition } from './lib.mjs'

// FoodData Central nutrient ids (SR Legacy, Foundation) and the older nutrient numbers FNDDS files use
const N = {
  kcal: ['1008', '208'], kcalAtwaterGeneral: ['2047', '957'], kcalAtwaterSpecific: ['2048', '958'],
  protein: ['1003', '203'], fat: ['1004', '204'], fatNlea: ['1085', '298'], carbs: ['1005', '205'], carbsSum: ['1050', '205.2'],
  fibre: ['1079', '291'], sugar: ['2000', '269'], sugarNlea: ['1063', '269.3'], satFat: ['1258', '606'], sodium: ['1093', '307'], alcohol: ['1018', '221'],
}
const pick = (m, keys) => { for (const k of keys) if (m.has(k)) return m.get(k); return null }

// carbohydrate "by difference" can come out slightly below zero for meat and fish (measurement error);
// USDA shows these as 0, and so does this build. Anything more negative is rejected as bad data.
const clamp0 = v => (v != null && v < 0 && v >= -1 ? 0 : v)

function toRow(id, src, name, m, portions) {
  const n = {
    kcal: pick(m, N.kcal) ?? pick(m, N.kcalAtwaterSpecific) ?? pick(m, N.kcalAtwaterGeneral),
    protein: pick(m, N.protein), fat: pick(m, N.fat) ?? pick(m, N.fatNlea), carbs: clamp0(pick(m, N.carbs) ?? pick(m, N.carbsSum)),
    fibre: pick(m, N.fibre), alcohol: pick(m, N.alcohol),
  }
  const sodium = pick(m, N.sodium)
  return {
    row: {
      id, name, brand: null, src, kcal: n.kcal == null ? null : Math.round(n.kcal), protein: r1(n.protein), carbs: r1(n.carbs), fat: r1(n.fat),
      fibre: r1(n.fibre), sugar: r1(pick(m, N.sugar) ?? pick(m, N.sugarNlea)), satFat: r1(pick(m, N.satFat)),
      salt: sodium == null ? null : r2((sodium * 2.5) / 1000), servings: portions?.length ? portions : null, barcode: null, basis: 'g', scans: 0,
    },
    why: n.kcal == null ? 'no energy' : checkNutrition({ ...n, kcal: n.kcal }),
  }
}

const tidyPortion = s => s.replace(/\s*\([^)]*\)?$/, '').replace(/\s+/g, ' ').replace(/^(\d+(?:\.\d+)?) (\d+(?:\.\d+)?) /, '$1 ').trim()

/** Household portions from a food_portion.csv, by fdc_id. Skips "Quantity not specified" and zero weights. */
async function portionsCsv(path, units) {
  const out = new Map()
  for (const p of await readCsv(path)) {
    const g = +p.gram_weight
    if (!(g > 0) || g > 5000) continue
    let label = p.portion_description?.trim()
    if (!label || /quantity not specified|^guideline amount/i.test(label)) {
      const unit = units.get(p.measure_unit_id)
      const what = [unit && unit !== 'undetermined' ? unit : '', p.modifier && !/^\d+$/.test(p.modifier) ? p.modifier : ''].filter(Boolean).join(' ')
      if (!what) continue
      label = `${p.amount ? +p.amount : 1} ${what}`
    }
    if (/quantity not specified/i.test(label)) continue
    label = tidyPortion(label).slice(0, 48)
    const l = out.get(p.fdc_id) ?? []
    if (l.length < 6 && !l.some(x => x[0] === label)) l.push([label, Math.round(g * 10) / 10])
    out.set(p.fdc_id, l)
  }
  return out
}

async function nutrientsCsv(path) {
  const out = new Map()
  for (const r of await readCsv(path)) {
    if (r.amount === '' || r.amount == null) continue
    let m = out.get(r.fdc_id)
    if (!m) out.set(r.fdc_id, (m = new Map()))
    m.set(r.nutrient_id, +r.amount)
  }
  return out
}

async function units(dir) { return new Map((await readCsv(`${dir}/measure_unit.csv`)).map(u => [u.id, u.name])) }

/** SR Legacy or FNDDS from their CSV folders. */
// SR Legacy categories left out: infant foods, the regional "American Indian/Alaska Native" set and lab quality-control samples
const SKIP_CATEGORIES = new Set(['3', '24', '27'])

export async function readUsdaCsv(dir, src) {
  const [foods, nut, por] = [await readCsv(`${dir}/food.csv`), await nutrientsCsv(`${dir}/food_nutrient.csv`), await portionsCsv(`${dir}/food_portion.csv`, await units(dir))]
  const rows = [], rejected = {}
  for (const f of foods) {
    if (src === 'u' && SKIP_CATEGORIES.has(f.food_category_id)) { rejected['baby or regional food'] = (rejected['baby or regional food'] ?? 0) + 1; continue }
    const { row, why } = toRow(`${src === 'u' ? 'sr' : 'fndds'}-${f.fdc_id}`, src, f.description.trim(), nut.get(f.fdc_id) ?? new Map(), por.get(f.fdc_id))
    if (why) { rejected[why] = (rejected[why] ?? 0) + 1; continue }
    row.fdc = f.fdc_id
    rows.push(row)
  }
  return { rows, rejected }
}

/** Foundation Foods from the JSON download. */
export function readFoundationJson(path) {
  const data = JSON.parse(readFileSync(path, 'utf8')).FoundationFoods
  const rows = [], rejected = {}
  for (const f of data) {
    const m = new Map()
    for (const x of f.foodNutrients ?? []) if (x.amount != null && x.nutrient) { m.set(String(x.nutrient.id), x.amount); if (x.nutrient.number) m.set(String(x.nutrient.number), x.amount) }
    const portions = []
    for (const p of f.foodPortions ?? []) {
      const unit = p.measureUnit?.name
      if (!(p.gramWeight > 0) || unit === 'RACC' || unit === 'undetermined' && !p.modifier) continue
      const label = tidyPortion(`${p.value ?? p.amount ?? 1} ${unit && unit !== 'undetermined' ? unit : ''} ${p.modifier ?? ''}`).slice(0, 48)
      if (!portions.some(x => x[0] === label)) portions.push([label, Math.round(p.gramWeight * 10) / 10])
    }
    const { row, why } = toRow(`fdn-${f.fdcId}`, 'd', f.description.trim(), m, portions.slice(0, 6))
    if (why) { rejected[why] = (rejected[why] ?? 0) + 1; continue }
    row.fdc = String(f.fdcId)
    rows.push(row)
  }
  return { rows, rejected }
}
