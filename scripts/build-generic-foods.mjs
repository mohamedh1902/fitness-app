// Builds src/data/generic-foods.json: generic (unbranded) foods with nutrition per 100 g, from
//  - UK CoFID 2021 (McCance and Widdowson's Composition of Foods Integrated Dataset, Public Health England,
//    Open Government Licence v3.0), via a per-gram copy of its proximates for 1,359 foods; values checked
//    against the official dataset for a sample (e.g. chicken light meat raw 106 kcal, 24.0 g protein);
//  - USDA FoodData Central SR Legacy (public domain), via the tempo-food-db package (CC-BY-4.0, TempoLife),
//    only rows marked usda_sr_legacy, and only names that appear once (repeated names are ambiguous).
// Nothing is estimated or filled in: a value missing in the source stays missing.
// Usage: node scripts/build-generic-foods.mjs <cofid.json> <tempolife-foods.json>
import { readFileSync, writeFileSync } from 'node:fs'
const [cofidPath, tempoPath] = process.argv.slice(2)
const r1 = v => (v == null || Number.isNaN(v) ? null : Math.round(v * 10) / 10)
const out = []
const seen = new Set()
const key = n => n.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const cofid = JSON.parse(readFileSync(cofidPath, 'utf8'))
cofid.forEach((x, i) => {
  const name = x['Food Name'].trim()
  if (x.Calories == null) return
  seen.add(key(name))
  // per gram in the copy -> per 100 g
  out.push([name, 'c', r1(x.Calories * 100), r1(x.Protein * 100), r1(x.Carbohydrate * 100), r1(x.Fat * 100), r1(x.Fibre * 100), null, null, null, i])
})
const tempo = JSON.parse(readFileSync(tempoPath, 'utf8')).filter(x => x.source === 'usda_sr_legacy')
const counts = new Map(); for (const x of tempo) counts.set(x.name, (counts.get(x.name) ?? 0) + 1)
const tidy = n => n.replace(/, broilers or fryers/g, '').replace(/^Beverages, /, '').replace(/\s+/g, ' ').trim()
tempo.forEach((x, i) => {
  if (counts.get(x.name) !== 1 || x.kcal_per_100g == null) return
  const name = tidy(x.name)
  if (seen.has(key(name))) return
  seen.add(key(name))
  out.push([name, 'u', r1(x.kcal_per_100g), r1(x.protein_g), r1(x.carbs_g), r1(x.fat_g), r1(x.fiber_g), r1(x.sugar_g), r1(x.saturated_fat_g), x.salt_g == null ? null : Math.round(x.salt_g * 100) / 100, i])
})
writeFileSync(new URL('../src/data/generic-foods.json', import.meta.url), JSON.stringify({ v: 1, fields: ['name', 'src', 'kcal', 'protein', 'carbs', 'fat', 'fibre', 'sugar', 'satFat', 'salt', 'ref'], foods: out }))
console.log('foods', out.length, 'cofid', out.filter(f => f[1] === 'c').length, 'usda', out.filter(f => f[1] === 'u').length)
