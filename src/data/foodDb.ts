// The bundled food database: generic reference foods (UK CoFID 2021, USDA FoodData Central) and UK branded
// products (Open Food Facts), listed in public/fooddb/manifest.json and built by scripts/fooddb/build.mjs.
// Everything is searched on the device: no network per keystroke and no limit on how many results can be shown.
//
// Loading is in two steps so search is usable straight away: the generic foods (small) are indexed first and
// loadFoodDb() resolves; the branded shards (about 145,000 products) then download and are indexed in small
// batches in the background, without freezing the screen. onFoodDbChange() tells the search to refresh.
//
// Foods are kept as their compact source line and only turned into objects when they are shown or matched,
// and search uses an index of name/brand words so a query only scores foods that can match it.
// Ranking itself is core/foodSearch.ts (scoreFood).
import type { FoodItem, FoodSource, Serving } from '../core/types'
import { loadGenericFoods } from './genericFoods'
import { scoreFood, searchWords, synonymsOf, type ParsedQuery } from '../core/foodSearch'

export interface Shard { file: string; kind: 'generic' | 'branded'; count: number; source: string }
export interface Manifest { version: string; built: string; fields: string[]; shards: Shard[]; portions?: string; counts?: Record<string, number> }

/** Where each bundled source came from, shown on every food. */
export const SOURCE_NAMES: Record<string, { label: string; source: FoodSource }> = {
  c: { label: 'UK CoFID 2021', source: 'cofid' },
  u: { label: 'USDA SR Legacy (US)', source: 'usda' },
  n: { label: 'USDA FNDDS (US)', source: 'usda' },
  d: { label: 'USDA Foundation (US)', source: 'usda' },
  o: { label: 'Open Food Facts', source: 'off' },
}

export interface DbFood extends FoodItem { db: { kind: 'generic' | 'branded'; srcLabel: string; pop: number } }

export interface FoodIndex {
  /** a generic FoodItem (from generic-foods.json) or one tab-separated shard line, per food */
  raw: (FoodItem | string)[]
  names: string[]
  brands: (string | undefined)[]
  generic: boolean[]
  pops: number[]
  tokens: Map<string, number[]>
  /** bumped whenever more foods have been indexed */
  version: number
  /** every shard is loaded */
  complete: boolean
  portions: Record<string, [string, number][]>
  counts?: Record<string, number>
  _vocab?: { v: number; list: string[] }
  _cache: Map<number, DbFood>
  _ids?: { size: number; map: Map<string, number> }
}

let loading: Promise<FoodIndex> | null = null
let base = './'
const listeners = new Set<(ix: FoodIndex) => void>()

/** Load the generic foods and index them (the branded products follow in the background). Safe to call repeatedly. */
export function loadFoodDb(): Promise<FoodIndex> {
  loading ??= build().catch(e => { loading = null; throw e })
  return loading
}
export function setFoodDbBase(b: string) { base = b }
/** Resolves once every shard (the branded products too) is indexed. */
export async function loadFullFoodDb(): Promise<FoodIndex> {
  const ix = await loadFoodDb()
  if (ix.complete) return ix
  return new Promise(res => { const off = onFoodDbChange(x => { if (x.complete) { off(); res(x) } }) })
}
/** Called each time more foods become searchable. Returns an unsubscribe function. */
export function onFoodDbChange(cb: (ix: FoodIndex) => void) { listeners.add(cb); return () => { listeners.delete(cb) } }

type TextFetcher = (url: string) => Promise<string>
const fetchText: TextFetcher = async url => { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.text() }

export function emptyIndex(): FoodIndex {
  return { raw: [], names: [], brands: [], generic: [], pops: [], tokens: new Map(), version: 0, complete: false, portions: {}, _cache: new Map() }
}

function add(ix: FoodIndex, raw: FoodItem | string, name: string, brand: string | undefined, generic: boolean, pop: number) {
  const i = ix.raw.length
  ix.raw.push(raw); ix.names.push(name); ix.brands.push(brand); ix.generic.push(generic); ix.pops.push(pop)
  for (const t of new Set(searchWords(brand ? `${name} ${brand}` : name))) { const l = ix.tokens.get(t); if (l) l.push(i); else ix.tokens.set(t, [i]) }
}

/** Index shard text (one food per line), yielding to the screen every few thousand lines when asked to. */
export async function addShard(ix: FoodIndex, text: string, kind: 'generic' | 'branded', yieldEvery = 0) {
  let start = 0, n = 0
  while (start < text.length) {
    let end = text.indexOf('\n', start)
    if (end < 0) end = text.length
    const line = text.slice(start, end)
    start = end + 1
    if (!line) continue
    const a = line.indexOf('\t'), b = line.indexOf('\t', a + 1), c = line.indexOf('\t', b + 1)
    const name = line.slice(a + 1, b), brand = line.slice(b + 1, c) || undefined
    const pop = +line.slice(line.lastIndexOf('\t') + 1) || 0
    add(ix, line, name, brand, kind === 'generic', pop)
    if (yieldEvery && ++n % yieldEvery === 0) await new Promise(r => setTimeout(r, 0))
  }
}

/** Generic foods first (they resolve the promise), branded shards afterwards. */
async function build(get: TextFetcher = fetchText): Promise<FoodIndex> {
  const ix = emptyIndex()
  const [generic, manifest] = await Promise.all([loadGenericFoods(), get(`${base}fooddb/manifest.json`).then(t => JSON.parse(t) as Manifest).catch(() => null)])
  for (const f of generic) add(ix, f, f.name, undefined, true, 0)
  if (manifest) {
    ix.counts = manifest.counts
    const url = (f: string) => `${base}fooddb/${f}`
    const [portions, ...texts] = await Promise.all([
      manifest.portions ? get(url(manifest.portions)).then(t => JSON.parse(t)).catch(() => ({})) : {},
      ...manifest.shards.filter(s => s.kind === 'generic').map(s => get(url(s.file)).catch(() => '')),
    ])
    ix.portions = portions
    for (const t of texts) await addShard(ix, t, 'generic')
    ix.version++
    void loadBranded(ix, manifest.shards.filter(s => s.kind === 'branded'), url, get)
  } else ix.complete = true
  return ix
}

async function loadBranded(ix: FoodIndex, shards: Shard[], url: (f: string) => string, get: TextFetcher) {
  // downloads run together; indexing goes in order, a shard at a time, in small batches
  const texts = shards.map(s => get(url(s.file)).catch(() => ''))
  for (const t of texts) {
    await addShard(ix, await t, 'branded', 3000)
    ix.version++
    for (const cb of listeners) cb(ix)
  }
  ix.complete = true
  for (const cb of listeners) cb(ix)
}

const num = (s: string) => (s === '' ? undefined : +s)

/** The food at position i, as a full object (cached). */
export function foodAt(ix: FoodIndex, i: number): DbFood {
  const hit = ix._cache.get(i)
  if (hit) return hit
  const raw = ix.raw[i]
  let f: DbFood
  if (typeof raw !== 'string') {
    const extra = ix.portions[raw.id]
    f = { ...raw, servings: extra ? extra.map(([label, grams]) => ({ label, grams })) : raw.servings, db: { kind: 'generic', srcLabel: raw.source === 'cofid' ? 'UK CoFID 2021' : 'USDA SR Legacy (US)', pop: 0 } }
  } else {
    const [id, name, brand, src, kcal, protein, carbs, fat, fibre, sugar, satFat, salt, servings, barcode, basis, pop] = raw.split('\t')
    const meta = SOURCE_NAMES[src] ?? { label: src, source: 'usda' as FoodSource }
    const sv: Serving[] = servings ? servings.split('|').map(s => { const k = s.lastIndexOf('~'); return { label: s.slice(0, k), grams: +s.slice(k + 1) } }) : []
    f = {
      id, name, brand: brand || undefined, barcode: barcode || undefined, source: meta.source, basis: basis === 'ml' ? 'ml' : 'g',
      per100: { kcal: +kcal, protein: num(protein) ?? 0, carbs: num(carbs) ?? 0, fat: num(fat) ?? 0, fibre: num(fibre), sugar: num(sugar), satFat: num(satFat), salt: num(salt) },
      servings: sv, incomplete: [protein, carbs, fat].some(v => v === '') || undefined,
      externalId: id, createdAt: 0, updatedAt: 0,
      db: { kind: ix.generic[i] ? 'generic' : 'branded', srcLabel: meta.label, pop: +pop || 0 },
    }
  }
  if (ix._cache.size > 20000) ix._cache.clear()
  ix._cache.set(i, f)
  return f
}

/** A product in the bundled database by barcode (offline), or null. */
export function findBarcode(ix: FoodIndex, code: string): DbFood | null {
  if (!ix._ids || ix._ids.size !== ix.raw.length) {
    const map = new Map<string, number>()
    ix.raw.forEach((r, i) => { if (typeof r === 'string' && r.startsWith('off-')) map.set(r.slice(4, r.indexOf('\t')), i) })
    ix._ids = { size: ix.raw.length, map }
  }
  const i = ix._ids.map.get(code.replace(/^0+/, ''))
  return i == null ? null : foodAt(ix, i)
}

function vocab(ix: FoodIndex) {
  if (ix._vocab?.v !== ix.version) ix._vocab = { v: ix.version, list: [...ix.tokens.keys()] }
  return ix._vocab.list
}

/** Tokens in the index that could match one query word, with how closely: exact 1, synonym .8, prefix .85, typo .6. */
function matchingTokens(ix: FoodIndex, q: string): Map<string, number> {
  const out = new Map<string, number>()
  const put = (t: string, w: number) => { if ((out.get(t) ?? 0) < w) out.set(t, w) }
  const parts = q.includes(' ') ? searchWords(q) : [q]
  // a phrase ("low fat"): any food with all its words is a candidate; scoring checks the order
  if (parts.length > 1) { for (const p of parts) if (ix.tokens.has(p)) put(p, 1); return out }
  if (ix.tokens.has(q)) put(q, 1)
  for (const alt of synonymsOf(q)) for (const w of searchWords(alt)) if (ix.tokens.has(w)) put(w, 0.8)
  for (const t of vocab(ix)) {
    if (q.length >= 3 && t.length > q.length && t.startsWith(q)) put(t, 0.85)
    else if (q.length >= 4 && Math.abs(t.length - q.length) <= 1 && t[0] === q[0] && near(q, t)) put(t, 0.6)
  }
  return out
}
function near(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0, j = 0, d = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue }
    if (++d > 1) return false
    if (a[i + 1] === b[j] && a[i] === b[j + 1]) { i += 2; j += 2; continue }
    if (a.length > b.length) i++
    else if (b.length > a.length) j++
    else { i++; j++ }
  }
  return d + (a.length - i) + (b.length - j) <= 1
}

/**
 * A misspelt word ("brocoli") that a few product names share would otherwise beat the food itself: when a word is
 * rare and a word one letter away is far more common, search for the common one (the rare spelling still matches
 * as a near miss).
 */
export function correctSpelling(ix: FoodIndex, w: string): string {
  if (w.length < 4 || w.includes(' ')) return w
  const n = ix.tokens.get(w)?.length ?? 0
  if (n >= 5) return w
  let best = w, bestN = 0
  for (const t of vocab(ix)) {
    if (t === w || t[0] !== w[0] || Math.abs(t.length - w.length) > 1 || !near(w, t)) continue
    const c = ix.tokens.get(t)!.length
    if (c > bestN) { best = t; bestN = c }
  }
  return bestN >= 50 * Math.max(1, n) ? best : w
}

export interface DbHit { food: DbFood; score: number }
/** Results, best first; total counts every match, including any beyond the limit. */
export type DbResults = DbHit[] & { total: number }

/**
 * Bundled foods that match the query, best first, without repeats (the same product from two datasets or
 * under two barcodes). Generic foods get a small lead over branded ones of the same score, and among branded
 * products the ones most scanned in the UK come first. At most `limit` are returned (default 1,500: 75 pages);
 * pass a smaller limit for the page being shown, which keeps typing fast.
 */
export function searchFoodDb(ix: FoodIndex, p0: ParsedQuery, opts: { min?: number; relaxed?: boolean; limit?: number } = {}): DbResults {
  const none = Object.assign([] as DbHit[], { total: 0 })
  if (!p0.core.length) return none
  const p = { ...p0, core: p0.core.map(w => correctSpelling(ix, w)) }
  // candidates: foods with (nearly) every query word, with a quick estimate of how well they match
  const counts = new Map<number, number>(), weight = new Map<number, number>()
  for (const w of p.core) {
    const best = new Map<number, number>()
    for (const [t, tw] of matchingTokens(ix, w)) for (const i of ix.tokens.get(t) ?? []) if ((best.get(i) ?? 0) < tw) best.set(i, tw)
    for (const [i, tw] of best) { counts.set(i, (counts.get(i) ?? 0) + 1); weight.set(i, (weight.get(i) ?? 0) + tw) }
  }
  const need = p.core.length - (p.core.length >= 3 || opts.relaxed ? 1 : 0)
  let cands: number[] = []
  for (const [i, c] of counts) if (c >= Math.max(1, need)) cands.push(i)
  // a short, half-typed word ("chi") can match tens of thousands of foods: only the most likely few thousand
  // get the full (slower) scoring; nobody pages that far, and the next letter narrows it anyway
  const MAX_SCORED = 1500
  const matched = cands.length
  if (cands.length > MAX_SCORED) {
    const est = (i: number) => (weight.get(i) ?? 0) * 100 / p.core.length + (ix.generic[i] ? 3 : 0) + Math.min(4, ix.pops[i]) - ix.names[i].length / 8
    const e = new Map(cands.map(i => [i, est(i)]))
    cands.sort((a, b) => e.get(b)! - e.get(a)!)
    cands = cands.slice(0, MAX_SCORED)
  }
  const q = opts.relaxed ? { ...p, brand: [] } : p
  const scored: { i: number; score: number }[] = []
  for (const i of cands) {
    const s = scoreFood(q, ix.names[i], ix.brands[i])
    if (s < (opts.min ?? 40)) continue
    scored.push({ i, score: s + (ix.generic[i] ? 3 : 0) + Math.min(4, ix.pops[i]) })
  }
  scored.sort((a, b) => b.score - a.score || ix.names[a.i].length - ix.names[b.i].length)
  const limit = opts.limit ?? 1500
  const out: DbHit[] = []
  const seen = new Set<string>()
  let total = 0
  for (const s of scored) {
    // the repeat check needs the full food, so it runs only while the page is filling; past the limit the
    // rest are only counted
    if (out.length >= limit) { total++; continue }
    const food = foodAt(ix, s.i)
    // the same product under two barcodes, or listed twice, looks identical in the list: show it once
    const k = sameFoodKey(food), shown = `${(food.brand ?? '').toLowerCase()}|${food.name.toLowerCase()}|${Math.round(food.per100.kcal)}`
    if (seen.has(k) || seen.has(shown)) continue
    seen.add(k); seen.add(shown)
    out.push({ food, score: s.score })
    total++
  }
  // when only the likeliest candidates were scored, the count is the number of foods containing the words
  return Object.assign(out, { total: matched > MAX_SCORED ? Math.max(total, matched) : total })
}

/** A key that treats the same product from two places (bundled and online, or two datasets) as one. */
export function sameFoodKey(f: Pick<FoodItem, 'name' | 'brand' | 'barcode' | 'per100'>) {
  if (f.barcode) return `b:${f.barcode.replace(/^0+/, '')}`
  return `n:${searchWords(`${f.brand ?? ''} ${f.name}`).join(' ')}|${Math.round(f.per100.kcal)}`
}

/** For tests: build an index from shard texts without the network. */
export async function buildIndexForTest(generic: FoodItem[], shards: { text: string; kind: 'generic' | 'branded' }[], portions: FoodIndex['portions'] = {}) {
  const ix = emptyIndex()
  for (const f of generic) add(ix, f, f.name, undefined, true, 0)
  ix.portions = portions
  for (const s of shards) await addShard(ix, s.text, s.kind)
  ix.version++
  ix.complete = true
  return ix
}
