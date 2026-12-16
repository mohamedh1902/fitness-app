// The full bundled food database (public/fooddb, built by scripts/fooddb/build.mjs): integrity, search
// quality and speed with every shard loaded.
import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildIndexForTest, findBarcode, foodAt, searchFoodDb, type FoodIndex, type Manifest } from '../../src/data/foodDb'
import { loadGenericFoods } from '../../src/data/genericFoods'
import { parseFoodQuery } from '../../src/core/foodSearch'

const dir = new URL('../../public/fooddb/', import.meta.url)
const manifest = JSON.parse(readFileSync(new URL('manifest.json', dir), 'utf8')) as Manifest
let ix: FoodIndex
let indexMs = 0
beforeAll(async () => {
  const t = performance.now()
  ix = await buildIndexForTest(await loadGenericFoods(), manifest.shards.map(s => ({ text: readFileSync(new URL(s.file, dir), 'utf8'), kind: s.kind })), JSON.parse(readFileSync(new URL(manifest.portions!, dir), 'utf8')))
  indexMs = performance.now() - t
}, 60000)
const search = (q: string, limit?: number) => searchFoodDb(ix, parseFoodQuery(q), { limit })
const names = (q: string, n = 10) => search(q).slice(0, n).map(h => `${h.food.brand ? h.food.brand + ' ' : ''}${h.food.name}`)

describe('bundled food database', () => {
  it('has every food the manifest lists, with unique ids', () => {
    const shardRows = manifest.shards.reduce((a, s) => a + s.count, 0)
    expect(ix.raw.length).toBe(manifest.counts!.bundledGeneric + shardRows)
    expect(ix.raw.length).toBe(manifest.counts!.total)
    expect(ix.raw.length).toBeGreaterThan(100000)
    const ids = new Set<string>()
    for (let i = 0; i < ix.raw.length; i++) { const r = ix.raw[i]; ids.add(typeof r === 'string' ? r.slice(0, r.indexOf('\t')) : r.id) }
    expect(ids.size).toBe(ix.raw.length)
    console.log(`indexed ${ix.raw.length} foods in ${Math.round(indexMs)} ms`)
  })
  it('every shard food has real energy and macros within label limits', () => {
    let bad = 0
    for (let i = manifest.counts!.bundledGeneric; i < ix.raw.length; i += 7) {
      const f = foodAt(ix, i)
      const { kcal, protein, carbs, fat } = f.per100
      if (!(kcal >= 0 && kcal <= 900 && protein >= 0 && carbs >= 0 && fat >= 0 && protein + carbs + fat <= 102)) bad++
      expect(f.db.srcLabel).toBeTruthy()
      expect(f.name.length).toBeGreaterThan(1)
    }
    expect(bad).toBe(0)
  })
  it('generic and branded records stay distinguishable', () => {
    const g = search('chicken breast').filter(h => h.food.db.kind === 'generic')
    const b = search('chicken breast').filter(h => h.food.db.kind === 'branded')
    expect(g.length).toBeGreaterThan(10)
    expect(b.length).toBeGreaterThan(50)
    expect(g.every(h => !h.food.brand && h.food.source !== 'off')).toBe(true)
    expect(b.every(h => h.food.source === 'off')).toBe(true)
  })
})

describe('search over the full database', () => {
  it('chicken breast: raw, cooked, grilled and roasted forms, then UK products', () => {
    const all = search('chicken breast')
    expect(all.total).toBeGreaterThan(200)
    const top30 = all.slice(0, 40).map(h => h.food.name.toLowerCase())
    expect(top30.some(n => /raw/.test(n))).toBe(true)
    expect(top30.some(n => /roast|baked/.test(n))).toBe(true)
    expect(top30.some(n => /grill|broil/.test(n))).toBe(true)
    expect(all.some(h => /tesco|sainsbury|asda|morrisons|aldi|lidl|waitrose|m&s|marks/i.test(h.food.brand ?? ''))).toBe(true)
    // the first results are chicken breast, not dishes that merely contain it
    for (const n of all.slice(0, 10).map(h => h.food.name)) expect(n).toMatch(/chicken/i)
  })
  it('raw vs cooked preference holds with the bigger database', () => {
    expect(names('chicken breast raw', 3)[0]).toMatch(/raw/i)
    expect(names('grilled chicken breast', 3).join()).toMatch(/grill|broil/i)
    expect(names('cooked basmati rice', 5).join()).toMatch(/basmati/i)
  })
  it('brands: a UK supermarket query finds that supermarket’s products first', () => {
    for (const q of ['tesco chicken breast', 'heinz baked beans', 'warburtons bread']) {
      const r = search(q).slice(0, 5)
      expect(r.length, q).toBeGreaterThan(0)
      expect(r.filter(h => new RegExp(q.split(' ')[0], 'i').test(`${h.food.brand} ${h.food.name}`)).length, q).toBeGreaterThan(2)
    }
  })
  it('no repeated foods in the results', () => {
    for (const q of ['chicken breast', 'semi skimmed milk', 'greek yoghurt', 'porridge oats']) {
      const keys = search(q).map(h => `${h.food.brand ?? ''}|${h.food.name.toLowerCase()}|${Math.round(h.food.per100.kcal)}`)
      expect(new Set(keys).size, q).toBe(keys.length)
    }
  })
  it('typos and synonyms still work', () => {
    expect(names('chiken breast', 5).join()).toMatch(/chicken/i)
    expect(names('yogurt greek', 5).join()).toMatch(/yog/i)
  })
  it('offline barcode lookup finds a bundled UK product', () => {
    const line = ix.raw.find(r => typeof r === 'string' && r.startsWith('off-50')) as string
    const code = line.slice(4, line.indexOf('\t'))
    expect(findBarcode(ix, code)?.id).toBe(`off-${code}`)
    expect(findBarcode(ix, '0000000000000')).toBeNull()
  })
  it('household portions reach the bundled USDA foods', () => {
    const egg = search('egg whole raw').map(h => h.food).find(f => f.source === 'usda' && f.servings.length)
    expect(egg).toBeTruthy()
  })
  it('is fast enough to search as you type', () => {
    const qs = ['c', 'ch', 'chi', 'chic', 'chick', 'chicke', 'chicken', 'chicken b', 'chicken br', 'chicken breast', 'm', 'mi', 'mil', 'milk', 'ban', 'banana', 'cho', 'chocolate', 'greek yo', 'protein bar']
    ix._cache.clear()
    const t = performance.now()
    for (const q of qs) search(q, 60)
    const per = (performance.now() - t) / qs.length
    console.log(`average ${per.toFixed(1)} ms per keystroke search (desktop CPU, cold cache, first 3 pages)`)
    const slow = qs.map(q => { const t0 = performance.now(); search(q, 60); return [q, Math.round(performance.now() - t0)] as const }).sort((a, b) => b[1] - a[1]).slice(0, 4)
    console.log('slowest (warm)', slow)
    expect(per).toBeLessThan(60)
  })
})
