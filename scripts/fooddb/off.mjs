// UK products from the Open Food Facts data export (ODbL; see docs/FOOD-DATABASE.md).
// Streams the tab-separated export and keeps products that are sold in the UK, have a usable name and a
// complete, self-consistent nutrition panel per 100 g / 100 ml. Nothing is estimated: a product without
// protein, carbohydrate and fat on its label is left out rather than filled in.
import { lines, r1, r2, nameKey, checkNutrition } from './lib.mjs'

const tidy = s => (s ?? '').replace(/\s+/g, ' ').trim()
const num = s => (s === '' || s == null ? null : Number.isFinite(+s) ? +s : null)

/** @returns {Promise<{ rows: object[], stats: Record<string, number> }>} */
export async function readOff(path, { country = 'en:united-kingdom' } = {}) {
  const stats = { lines: 0, inCountry: 0, noName: 0, noNutrition: 0, rejected: 0, duplicates: 0, kept: 0 }
  const reasons = {}
  let H = null
  const byCode = new Map()
  for await (const l of lines(path)) {
    if (!H) { H = Object.fromEntries(l.split('\t').map((h, i) => [h, i])); continue }
    stats.lines++
    // cheap test before splitting the whole line
    if (!l.includes(country)) continue
    const c = l.split('\t')
    if (!(c[H.countries_tags] ?? '').split(',').includes(country)) continue
    stats.inCountry++
    let name = tidy(c[H.product_name]) || tidy(c[H.abbreviated_product_name])
    const code = (c[H.code] ?? '').replace(/^0+/, '')
    if (!/^\d{6,14}$/.test(code)) { stats.noName++; continue }
    if (!name || name.length < 3 || !/[a-z]{3}/i.test(name) || /^\d+$/.test(name)) { stats.noName++; continue }
    if (name.length > 110) name = name.slice(0, 110).replace(/\s\S*$/, '')
    const kj = num(c[H['energy-kj_100g']]), kcalRaw = num(c[H['energy-kcal_100g']])
    // labels give energy in kJ and kcal; where only kJ is present it is converted (1 kcal = 4.184 kJ)
    const kcal = kcalRaw ?? (kj != null ? kj / 4.184 : null)
    const n = {
      kcal, protein: num(c[H.proteins_100g]), carbs: num(c[H.carbohydrates_100g]), fat: num(c[H.fat_100g]),
      fibre: num(c[H.fiber_100g]), alcohol: num(c[H.alcohol_100g]), polyols: num(c[H.polyols_100g]),
    }
    if (n.kcal == null || n.protein == null || n.carbs == null || n.fat == null) { stats.noNutrition++; continue }
    const why = checkNutrition(n)
    if (why) { stats.rejected++; reasons[why] = (reasons[why] ?? 0) + 1; continue }
    const sugar = num(c[H.sugars_100g]), sat = num(c[H['saturated-fat_100g']]), salt = num(c[H.salt_100g])
    const brand = tidy((c[H.brands] ?? '').split(',')[0]) || null
    const qty = c[H.quantity] ?? ''
    const basis = /\d\s*(ml|cl|l|litre|liter|litres|liters)\b/i.test(qty) ? 'ml' : 'g'
    const sq = num(c[H.serving_quantity]), sl = tidy(c[H.serving_size])
    const servings = sq && sq > 0 && sq <= 2000 && sl ? [[sl.length > 40 ? `${Math.round(sq)} ${basis}` : sl, Math.round(sq * 10) / 10]] : null
    const scans = num(c[H.unique_scans_n]) ?? 0
    // how popular it is in the UK lately: Open Food Facts tags products "top-1000-gb-scans-2025" etc.
    let ukTop = Infinity
    for (const m of (c[H.popularity_tags] ?? '').matchAll(/top-(\d+)-gb-scans-(\d{4})/g)) if (+m[2] >= 2022) ukTop = Math.min(ukTop, +m[1])
    const row = {
      id: `off-${code}`, name, brand, src: 'o', kcal: Math.round(n.kcal), protein: r1(n.protein), carbs: r1(n.carbs), fat: r1(n.fat),
      fibre: r1(n.fibre), sugar: r1(sugar != null && sugar <= n.carbs + 0.5 ? sugar : null), satFat: r1(sat != null && sat <= n.fat + 0.5 ? sat : null),
      salt: r2(salt != null && salt <= 100 ? salt : null), servings, barcode: code, basis, scans, ukTop,
    }
    const prev = byCode.get(code)
    if (prev) { stats.duplicates++; if (prev.scans >= scans) continue }
    byCode.set(code, row)
  }
  // the same product listed under several barcodes (multipacks, relabels): keep the most scanned one
  const byName = new Map()
  for (const r of byCode.values()) {
    const k = `${nameKey(`${r.brand ?? ''} ${r.name}`)}|${r.kcal}|${r.basis}`
    const prev = byName.get(k)
    if (prev) { stats.duplicates++; if (prev.scans >= r.scans) continue }
    byName.set(k, r)
  }
  const rows = [...byName.values()]
  stats.kept = rows.length
  return { rows, stats: { ...stats, ...Object.fromEntries(Object.entries(reasons).map(([k, v]) => [`rejected: ${k}`, v])) } }
}
