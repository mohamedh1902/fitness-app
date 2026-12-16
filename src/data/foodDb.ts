// The bundled food database: generic reference foods (UK CoFID, USDA) plus the extra datasets listed in
// public/fooddb/manifest.json (built by scripts/fooddb/build.mjs). Everything is searched on the device:
// no network per keystroke, no limit on how many results can be shown.
//
// Search uses an index of name/brand words so a query only scores the foods that can match it, which
// keeps typing fast with tens of thousands of foods. Ranking itself is core/foodSearch.ts (scoreFood).
import type { FoodItem, FoodSource } from '../core/types'
import { loadGenericFoods } from './genericFoods'
import { scoreFood, searchWords, synonymsOf, type ParsedQuery } from '../core/foodSearch'

/** One row of a shard: see FIELDS in scripts/fooddb/build.mjs */
type Row = [
  id: string, name: string, brand: string | null, src: string, kcal: number,
  protein: number | null, carbs: number | null, fat: number | null, fibre: number | null, sugar: number | null, satFat: number | null, salt: number | null,
  servingLabel: string | null, servingG: number | null, barcode: string | null, basis: 'g' | 'ml' | null, pop: number | null,
]
export interface Shard { file: string; kind: 'generic' | 'branded'; count: number; source: string }
export interface Manifest { version: string; built: string; shards: Shard[] }

/** Where each bundled source came from, shown on every food. */
export const SOURCE_NAMES: Record<string, { label: string; source: FoodSource }> = {
  c: { label: 'UK CoFID 2021', source: 'cofid' },
  u: { label: 'USDA SR Legacy', source: 'usda' },
  n: { label: 'USDA FNDDS', source: 'usda' },
  d: { label: 'USDA Foundation', source: 'usda' },
  k: { label: 'Canadian Nutrient File', source: 'usda' },
  o: { label: 'Open Food Facts', source: 'off' },
}

export interface DbFood extends FoodItem { db: { kind: 'generic' | 'branded'; srcLabel: string; pop: number } }

interface Index { foods: DbFood[]; tokens: Map<string, number[]>; vocab: string[]; docs: string[][] }
let loading: Promise<Index> | null = null
let base = './'

/** Load every bundled dataset once and index it. Safe to call repeatedly. */
export function loadFoodDb(): Promise<Index> {
  loading ??= build()
  return loading
}
export function setFoodDbBase(b: string) { base = b }

async function build(): Promise<Index> {
  const foods: DbFood[] = []
  for (const f of await loadGenericFoods()) foods.push({ ...f, db: { kind: 'generic', srcLabel: f.source === 'cofid' ? 'UK CoFID 2021' : 'USDA SR Legacy', pop: 0 } })
  const manifest = await fetchJson<Manifest>(`${base}fooddb/manifest.json`).catch(() => null)
  if (manifest) {
    const shards = await Promise.all(manifest.shards.map(s => fetchJson<{ rows: Row[] }>(`${base}fooddb/${s.file}?v=${manifest.version}`).then(d => ({ s, rows: d.rows })).catch(() => null)))
    for (const sh of shards) if (sh) for (const r of sh.rows) foods.push(toFood(r, sh.s.kind))
  }
  const tokens = new Map<string, number[]>()
  const docs: string[][] = []
  foods.forEach((f, i) => {
    const w = [...new Set(searchWords(`${f.name} ${f.brand ?? ''}`))]
    docs.push(w)
    for (const t of w) { const l = tokens.get(t); if (l) l.push(i); else tokens.set(t, [i]) }
  })
  return { foods, tokens, vocab: [...tokens.keys()], docs }
}

async function fetchJson<T>(url: string): Promise<T> {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`${url}: ${r.status}`)
  return r.json() as Promise<T>
}

function toFood(r: Row, kind: 'generic' | 'branded'): DbFood {
  const [id, name, brand, src, kcal, protein, carbs, fat, fibre, sugar, satFat, salt, servingLabel, servingG, barcode, basis, pop] = r
  const meta = SOURCE_NAMES[src] ?? { label: src, source: 'usda' as FoodSource }
  const b = basis ?? 'g'
  return {
    id, name, brand: brand ?? undefined, barcode: barcode ?? undefined, source: meta.source, basis: b,
    per100: { kcal, protein: protein ?? 0, carbs: carbs ?? 0, fat: fat ?? 0, fibre: fibre ?? undefined, sugar: sugar ?? undefined, satFat: satFat ?? undefined, salt: salt ?? undefined },
    servings: servingLabel && servingG ? [{ label: servingLabel, grams: servingG }] : [],
    incomplete: [protein, carbs, fat].some(v => v == null) || undefined,
    externalId: id, createdAt: 0, updatedAt: 0,
    db: { kind, srcLabel: meta.label, pop: pop ?? 0 },
  }
}

/** Tokens in the index that could match one query word: exact, prefix, synonym or one-letter typo. */
function matchingTokens(ix: Index, q: string): string[] {
  const out = new Set<string>()
  const parts = q.includes(' ') ? searchWords(q) : [q]
  // a phrase ("low fat"): any food with all its words is a candidate; scoring checks the order
  if (parts.length > 1) { for (const p of parts) if (ix.tokens.has(p)) out.add(p); return [...out] }
  if (ix.tokens.has(q)) out.add(q)
  for (const alt of synonymsOf(q)) for (const w of searchWords(alt)) if (ix.tokens.has(w)) out.add(w)
  for (const t of ix.vocab) {
    if (q.length >= 3 && t.length > q.length && t.startsWith(q)) out.add(t)
    else if (q.length >= 4 && Math.abs(t.length - q.length) <= 1 && t[0] === q[0] && near(q, t)) out.add(t)
  }
  return [...out]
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

export interface DbHit { food: DbFood; score: number }

/**
 * Every bundled food that matches the query, best first. Generic foods get a small lead over branded ones of
 * the same score, and among branded products the more commonly scanned come first.
 */
export function searchFoodDb(ix: Index, p: ParsedQuery, opts: { min?: number; relaxed?: boolean } = {}): DbHit[] {
  const words = [...p.core, ...(opts.relaxed ? [] : p.brand)]
  if (!words.length) return []
  const counts = new Map<number, number>()
  for (const w of p.core) {
    const seen = new Set<number>()
    for (const t of matchingTokens(ix, w)) for (const i of ix.tokens.get(t) ?? []) seen.add(i)
    for (const i of seen) counts.set(i, (counts.get(i) ?? 0) + 1)
  }
  const need = p.core.length - (p.core.length >= 3 || opts.relaxed ? 1 : 0)
  const q = opts.relaxed ? { ...p, brand: [] } : p
  const hits: DbHit[] = []
  for (const [i, c] of counts) {
    if (c < Math.max(1, need)) continue
    const f = ix.foods[i]
    const s = scoreFood(q, f.name, f.brand)
    if (s < (opts.min ?? 40)) continue
    hits.push({ food: f, score: s + (f.db.kind === 'generic' ? 3 : 0) + Math.min(4, f.db.pop) })
  }
  return hits.sort((a, b) => b.score - a.score || a.food.name.length - b.food.name.length)
}

/** A key that treats the same product from two places (bundled and online, or two datasets) as one. */
export function sameFoodKey(f: Pick<FoodItem, 'name' | 'brand' | 'barcode' | 'per100'>) {
  if (f.barcode) return `b:${f.barcode.replace(/^0+/, '')}`
  return `n:${searchWords(`${f.brand ?? ''} ${f.name}`).join(' ')}|${Math.round(f.per100.kcal)}`
}
