import { normaliseSalt } from '../core/nutrition'
import { kjToKcal } from '../core/units'
import type { FoodItem, Nutrients, Serving } from '../core/types'
import { uid } from '../db/db'

/**
 * Open Food Facts (openfoodfacts.org): a free, open, crowd-sourced database with strong UK
 * supermarket coverage. No key needed. Data is contributed by the public, so the app shows
 * its source and lets the user correct any value (corrections are saved as their own food).
 */
const FIELDS = 'code,product_name,product_name_en,generic_name,brands,quantity,serving_size,serving_quantity,serving_quantity_unit,nutriments,nutrition_data_per,image_front_small_url,countries_tags'
const BASE = 'https://world.openfoodfacts.org'
const UK = 'https://uk.openfoodfacts.org'

export class FoodLookupError extends Error {
  readonly kind: 'network' | 'not-found' | 'server'
  constructor(message: string, kind: 'network' | 'not-found' | 'server') { super(message); this.kind = kind }
}

type Fetch = typeof fetch

interface OffProduct {
  code?: string
  product_name?: string
  product_name_en?: string
  generic_name?: string
  brands?: string
  quantity?: string
  serving_size?: string
  serving_quantity?: number | string
  serving_quantity_unit?: string
  nutriments?: Record<string, number | string | undefined>
  image_front_small_url?: string
  countries_tags?: string[]
}

const num = (v: unknown): number | undefined => {
  const n = typeof v === 'string' ? parseFloat(v) : typeof v === 'number' ? v : NaN
  return Number.isFinite(n) ? n : undefined
}

/** Map an OFF product to a FoodItem. Returns undefined when there is no usable nutrition panel. */
export function mapProduct(p: OffProduct): FoodItem | undefined {
  const n = p.nutriments ?? {}
  const name = (p.product_name_en || p.product_name || p.generic_name || '').trim()
  if (!name) return undefined
  let kcal = num(n['energy-kcal_100g'])
  if (kcal == null) {
    const kj = num(n['energy-kj_100g']) ?? (n['energy_unit'] === 'kJ' ? num(n['energy_100g']) : undefined)
    if (kj != null) kcal = kjToKcal(kj)
  }
  const protein = num(n['proteins_100g'])
  const carbs = num(n['carbohydrates_100g'])
  const fat = num(n['fat_100g'])
  if (kcal == null && protein == null && carbs == null && fat == null) return undefined
  const incomplete = kcal == null || protein == null || carbs == null || fat == null
  const per100: Nutrients = normaliseSalt({
    kcal: kcal ?? 0, protein: protein ?? 0, carbs: carbs ?? 0, fat: fat ?? 0,
    fibre: num(n['fiber_100g']), sugar: num(n['sugars_100g']), satFat: num(n['saturated-fat_100g']),
    salt: num(n['salt_100g']), sodium: num(n['sodium_100g']) != null ? num(n['sodium_100g'])! * 1000 : undefined,
  })
  const micros: Record<string, number> = {}
  for (const [k, key] of [['calcium', 'calcium_100g'], ['iron', 'iron_100g'], ['potassium', 'potassium_100g'], ['vitaminC', 'vitamin-c_100g'], ['vitaminD', 'vitamin-d_100g'], ['vitaminB12', 'vitamin-b12_100g'], ['magnesium', 'magnesium_100g'], ['zinc', 'zinc_100g']] as const) {
    const v = num(n[key])
    if (v != null) micros[k] = v * 1000 // g → mg
  }
  if (Object.keys(micros).length) per100.micros = micros
  const liquid = /\b(ml|cl|l)\b/i.test(p.quantity ?? '') || p.serving_quantity_unit === 'ml'
  const servings: Serving[] = []
  const sq = num(p.serving_quantity)
  if (sq && sq > 0) servings.push({ label: p.serving_size ? `1 serving (${p.serving_size})` : `1 serving (${sq} ${liquid ? 'ml' : 'g'})`, grams: sq })
  const pack = parseQuantity(p.quantity)
  if (pack && pack > 0 && pack !== sq) servings.push({ label: `Whole pack (${p.quantity})`, grams: pack })
  const now = Date.now()
  return {
    id: uid(), name, brand: p.brands?.split(',')[0]?.trim() || undefined, barcode: p.code, source: 'off', basis: liquid ? 'ml' : 'g',
    per100, servings, incomplete, imageUrl: p.image_front_small_url, externalId: p.code, createdAt: now, updatedAt: now,
  }
}

/** "500 g", "4 x 330ml", "1.5 l", "6 x 25g" → grams/ml total. */
export function parseQuantity(q?: string): number | undefined {
  if (!q) return undefined
  const m = q.toLowerCase().replace(',', '.').match(/(?:(\d+)\s*[x×]\s*)?(\d+(?:\.\d+)?)\s*(kg|g|ml|cl|l)\b/)
  if (!m) return undefined
  const count = m[1] ? parseInt(m[1]) : 1
  const v = parseFloat(m[2])
  const f = { kg: 1000, g: 1, ml: 1, cl: 10, l: 1000 }[m[3] as 'kg']
  return count * v * f
}

async function getJson(url: string, f: Fetch, signal?: AbortSignal) {
  let res: Response
  try {
    res = await f(url, { signal, headers: { Accept: 'application/json' } })
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e
    throw new FoodLookupError('Could not reach the food database. Check your connection; you can still add the food manually.', 'network')
  }
  if (res.status === 404) throw new FoodLookupError('Product not found', 'not-found')
  if (res.status === 429 || res.status === 503) throw new FoodLookupError('The food database is busy or rate-limiting requests. Wait a minute and try again; your own foods still work.', 'server')
  if (!res.ok) throw new FoodLookupError(`Food database error (${res.status}). Try again shortly.`, 'server')
  return res.json()
}

export async function lookupBarcode(code: string, f: Fetch = fetch, signal?: AbortSignal): Promise<FoodItem | undefined> {
  const clean = code.replace(/\D/g, '')
  if (clean.length < 6) throw new FoodLookupError('That barcode looks too short', 'not-found')
  try {
    const data = await getJson(`${BASE}/api/v2/product/${clean}.json?fields=${FIELDS}`, f, signal)
    if (data.status !== 1 || !data.product) return undefined
    return mapProduct({ ...data.product, code: data.product.code ?? clean })
  } catch (e) {
    if (e instanceof FoodLookupError && e.kind === 'not-found') return undefined
    throw e
  }
}

/** Text search, UK products first (most-scanned first). */
// Open Food Facts allows ~10 searches/min per IP: cache answers and refuse locally before the server bans us.
const searchCache = new Map<string, { at: number; items: FoodItem[] }>()
const searchTimes: number[] = []
export const SEARCH_LIMIT_PER_MIN = 8
/** searches left in this minute, and whether a query is already cached (costs nothing) */
export function searchBudget(query?: string) {
  const now = Date.now()
  while (searchTimes.length && now - searchTimes[0] > 60_000) searchTimes.shift()
  const hit = query ? searchCache.get(`${query.trim().toLowerCase()}|1`) : undefined
  return { left: SEARCH_LIMIT_PER_MIN - searchTimes.length, cached: !!hit && now - hit.at < 15 * 60_000 }
}

/** products asked for per page of an online search */
export const OFF_PAGE_SIZE = 50

export async function searchFoods(query: string, f: Fetch = fetch, signal?: AbortSignal, page = 1): Promise<FoodItem[]> {
  const q = query.trim()
  if (q.length < 2) return []
  const key = `${q.toLowerCase()}|${page}`
  const hit = searchCache.get(key)
  if (hit && Date.now() - hit.at < 15 * 60_000) return hit.items
  const now = Date.now()
  while (searchTimes.length && now - searchTimes[0] > 60_000) searchTimes.shift()
  if (searchTimes.length >= SEARCH_LIMIT_PER_MIN) {
    const wait = Math.ceil((60_000 - (now - searchTimes[0])) / 1000)
    throw new FoodLookupError(`That's a lot of searches in a minute. Open Food Facts allows about 10, so try again in ${wait} s. Barcode lookups still work.`, 'server')
  }
  searchTimes.push(now)
  const params = new URLSearchParams({ search_terms: q, search_simple: '1', action: 'process', json: '1', page_size: String(OFF_PAGE_SIZE), page: String(page), fields: FIELDS, sort_by: 'unique_scans_n' })
  const data = await getJson(`${UK}/cgi/search.pl?${params}`, f, signal)
  const items = ((data.products ?? []) as OffProduct[]).map(mapProduct).filter(Boolean) as FoodItem[]
  // de-duplicate by barcode
  const seen = new Set<string>()
  const out = items.filter(i => (i.barcode ? !seen.has(i.barcode) && (seen.add(i.barcode), true) : true))
  searchCache.set(key, { at: Date.now(), items: out })
  return out
}

export function offProductUrl(code: string) { return `${BASE}/product/${code}` }
export function offContributeUrl(code: string) { return `${BASE}/cgi/product.pl?type=add&code=${encodeURIComponent(code)}` }
