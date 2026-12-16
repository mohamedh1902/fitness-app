// Builds the bundled food database served from public/fooddb/ and loaded by src/data/foodDb.ts.
//
//   bash scripts/fooddb/fetch.sh            # downloads the source files into data-sources/raw/ (not committed)
//   node scripts/fooddb/build.mjs           # converts, checks and de-duplicates them into public/fooddb/
//
// Sources (licences in docs/FOOD-DATABASE.md):
//   generic  - USDA FoodData Central Foundation Foods, SR Legacy and FNDDS (public domain), added to the
//              UK CoFID 2021 + SR Legacy foods already bundled in src/data/generic-foods.json
//   branded  - Open Food Facts products sold in the UK (ODbL)
// Every value is copied from its source. A food whose source lacks energy, protein, carbohydrate or fat, or
// whose energy disagrees with its macros, is left out (see lib.mjs checkNutrition), never patched.
// Re-running with newer downloads replaces the shards; ids are stable (source + source id), so foods
// people already logged keep their own saved copy either way.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { readUsdaCsv, readFoundationJson } from './usda.mjs'
import { readOff } from './off.mjs'
import { nameKey } from './lib.mjs'

const root = new URL('../../', import.meta.url).pathname
const raw = process.env.FOODDB_RAW ?? join(root, 'data-sources/raw')
const outDir = join(root, 'public/fooddb')
const find = (re) => { const f = readdirSync(raw, { recursive: true }).map(String).filter(p => re.test(p)).sort().pop(); if (!f) throw new Error(`missing ${re} in ${raw}: run scripts/fooddb/fetch.sh`); return join(raw, f) }
const dirOf = p => p.replace(/\/[^/]+$/, '')

// ---------- generic foods ----------
const existing = JSON.parse(readFileSync(join(root, 'src/data/generic-foods.json'), 'utf8')).foods
// the bundled SR Legacy names were tidied this way in scripts/build-generic-foods.mjs
const tidySr = n => n.replace(/, broilers or fryers/g, '').replace(/^Beverages, /, '').replace(/\s+/g, ' ').trim()
const have = new Map(existing.map(r => [nameKey(r[0]), `${r[1] === 'c' ? 'cofid' : 'usda'}-${r[10]}`]))

const tidyFndds = n => n.replace(/\bNS as to\b/g, 'not specified as to').replace(/\bNFS\b/g, 'not further specified').replace(/\s+/g, ' ').trim()
const stats = {}
const generic = []
const portions = {} // household portions for foods already bundled in generic-foods.json, by their id
const addGeneric = (rows, label, tidy = n => n) => {
  let added = 0, dup = 0, extraPortions = 0
  for (const r of rows) {
    r.name = tidy(r.name)
    const k = nameKey(r.name)
    const prior = have.get(k)
    if (prior) {
      dup++
      if (typeof prior === 'string' && r.servings && !portions[prior]) { portions[prior] = r.servings; extraPortions++ }
      continue
    }
    have.set(k, r)
    generic.push(r); added++
  }
  stats[label] = { added, duplicates: dup, portionsForBundled: extraPortions }
}
const sr = await readUsdaCsv(dirOf(find(/sr_legacy_food_csv.*\/food\.csv$/)), 'u')
const fndds = await readUsdaCsv(dirOf(find(/survey_food_csv.*\/food\.csv$/)), 'n')
const fdn = readFoundationJson(find(/foundation_food_json.*\.json$/))
// SR Legacy first so its portions reach the identical foods already bundled; then the newer Foundation
// analyses; then the survey foods (cooked and prepared forms)
addGeneric(sr.rows, 'USDA SR Legacy', tidySr)
addGeneric(fdn.rows, 'USDA Foundation', tidySr)
addGeneric(fndds.rows, 'USDA FNDDS', tidyFndds)
stats['USDA SR Legacy'].rejected = sr.rejected
stats['USDA Foundation'].rejected = fdn.rejected
stats['USDA FNDDS'].rejected = fndds.rejected

// ---------- UK branded products ----------
const off = await readOff(find(/openfoodfacts.*products\.csv\.gz$/))
// names in another language (the UK tag is also added to imported products): left out, they stay findable online
const FOREIGN = /\b(con|sin|avec|aux|und|mit|della|met|sans|sucre|azúcar|azucar|lait|leche|fromage|queso|pollo|poulet|jamón|jambon|zucker|ohne|vollmilch|käse|formaggio|naturel|sabor|gusto|avena|harina|aceite|huile|riz|arroz|pâtes|yaourt|yogur|joghurt|biologique|frutas|légumes|verduras|pour|aus|nach|für|sous|à|les|los|las|geschmack|getränk|erfrischungsgetränk|saucisses|viande|noix|confiture|jus|sirop|cerneaux|suc|chocolat|goût|gout|blé|complet|fraise|fraises|pomme|pommes|eau|saveur|céréales|cereales|et|du|des|aux|au|nata|crema|bevanda|latte di)\b/gi
const ENGLISH_PHRASES = /\b(con carne|chilli con|chili con|de luxe|pain au|pains au|au chocolat|au lait|cafe au|à la|a la)\b/gi
const isForeign = n => { const s = n.replace(ENGLISH_PHRASES, ' '); const m = s.match(FOREIGN)?.length ?? 0; return m >= 2 || (m >= 1 && /[^\x00-\x7F’£€½¼¾®™éèêç]/.test(s)) || (m >= 1 && /[äöüßñãõșțąę]/i.test(s)) }
const sentence = n => (/[a-z]/.test(n) ? n : n.charAt(0) + n.slice(1).toLowerCase())
let foreign = 0
const branded = []
for (const r of off.rows) {
  if (isForeign(r.name)) { foreign++; continue }
  r.name = sentence(r.name)
  if (r.brand && !/[a-z]/.test(r.brand) && r.brand.length > 4) r.brand = r.brand.replace(/\w\S*/g, w => w.charAt(0) + w.slice(1).toLowerCase())
  if (r.servings) r.servings = r.servings.map(([l, g]) => [/^[\w\s.,()/½¼¾&'-]{1,32}$/.test(l) ? l.replace(/(\d+)\.0\b/g, '$1') : `${g} ${r.basis}`, g])
  branded.push(r)
}
stats['Open Food Facts (UK)'] = { ...off.stats, foreignName: foreign, added: branded.length }
// products most scanned in the UK first, so the first shard to load holds the everyday ones
branded.sort((a, b) => (a.ukTop === b.ukTop ? 0 : a.ukTop - b.ukTop) || b.scans - a.scans || a.name.localeCompare(b.name))

// ---------- write ----------
const FIELDS = ['id', 'name', 'brand', 'src', 'kcal', 'protein', 'carbs', 'fat', 'fibre', 'sugar', 'satFat', 'salt', 'servings', 'barcode', 'basis', 'pop']
const clean = s => String(s).replace(/[\t\n\r]+/g, ' ')
// 0-4: how commonly the product is scanned in the UK (from Open Food Facts popularity tags), else overall
const pop = r => (r.ukTop <= 100 ? 4 : r.ukTop <= 1000 ? 3 : r.ukTop <= 10000 ? 2 : r.ukTop <= 100000 || r.scans >= 10 ? 1 : 0)
const line = r => [r.id, clean(r.name), r.brand ? clean(r.brand) : '', r.src, r.kcal, r.protein ?? '', r.carbs ?? '', r.fat ?? '', r.fibre ?? '', r.sugar ?? '', r.satFat ?? '', r.salt ?? '',
  r.servings ? r.servings.map(([l, g]) => `${clean(l).replace(/[~|]/g, ' ')}~${g}`).join('|') : '', r.barcode ?? '', r.basis === 'ml' ? 'ml' : '', pop(r)].join('\t')

mkdirSync(outDir, { recursive: true })
for (const f of readdirSync(outDir)) rmSync(join(outDir, f))
// file names carry a hash of their content, so a phone keeps a shard cached until it really changes
const write = (base, ext, text) => { const file = `${base}.${createHash('sha256').update(text).digest('hex').slice(0, 10)}.${ext}`; writeFileSync(join(outDir, file), text); return file }
const shards = []
const chunk = (rows, kind, source, n) => { const size = Math.ceil(rows.length / n); for (let i = 0; i < n; i++) { const part = rows.slice(i * size, (i + 1) * size); if (!part.length) continue; shards.push({ file: write(`${kind}-${i + 1}`, 'tsv', part.map(line).join('\n')), kind, count: part.length, source }) } }
chunk(generic, 'generic', 'USDA FoodData Central', 1)
chunk(branded, 'branded', 'Open Food Facts (UK)', 4)
const portionsFile = write('portions', 'json', JSON.stringify(portions))
const counts = {
  bundledGeneric: existing.length, bundledCofid: existing.filter(r => r[1] === 'c').length, bundledSr: existing.filter(r => r[1] === 'u').length,
  addedGeneric: generic.length, branded: branded.length,
}
counts.total = counts.bundledGeneric + counts.addedGeneric + counts.branded
const manifest = {
  version: createHash('sha256').update(shards.map(s => s.file).join() + portionsFile).digest('hex').slice(0, 10),
  built: new Date().toISOString().slice(0, 10), fields: FIELDS, shards, portions: portionsFile, counts,
}
writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 1))
writeFileSync(join(outDir, 'LICENSE.txt'), `Food database files in this folder (built ${manifest.built} by scripts/fooddb/build.mjs)

branded-*.tsv: products from Open Food Facts (https://world.openfoodfacts.org), (c) Open Food Facts
contributors. Made available under the Open Database License (ODbL) v1.0,
https://opendatacommons.org/licenses/odbl/1-0/ . Individual contents are under the Database Contents
License (DbCL) v1.0. This extract (UK products, quality-checked, de-duplicated) is a derivative database
and is offered under the same ODbL v1.0 licence.

generic-*.tsv and portions.*.json: USDA FoodData Central (Foundation Foods, SR Legacy, FNDDS),
U.S. Department of Agriculture, Agricultural Research Service, https://fdc.nal.usda.gov . Public domain
(CC0 1.0).

The UK CoFID 2021 foods bundled in the app code contain public sector information licensed under the
Open Government Licence v3.0.
`)
writeFileSync(join(root, 'docs/fooddb-build-report.json'), JSON.stringify({ built: manifest.built, counts, sources: stats }, null, 1))
console.log(JSON.stringify({ counts, stats }, null, 1))
