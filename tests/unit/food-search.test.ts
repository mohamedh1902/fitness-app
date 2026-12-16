import { describe, expect, it } from 'vitest'
import { offQuery, parseFoodQuery, rankFoods } from '../../src/core/foodSearch'
import { loadGenericFoods } from '../../src/data/genericFoods'

const top = async (q: string, n = 3) => {
  const foods = await loadGenericFoods()
  return rankFoods(parseFoodQuery(q), foods, f => ({ name: f.name })).slice(0, n).map(r => r.item.name)
}

describe('query parsing', () => {
  it('separates food, preparation, brand, amount and filler', () => {
    const p = parseFoodQuery('Chicken breast raw macros')
    expect(p.core).toEqual(['chicken', 'breast']); expect(p.prep).toEqual(['raw'])
    const t = parseFoodQuery('Tesco chicken breast'); expect(t.brand).toEqual(['tesco']); expect(t.core).toEqual(['chicken', 'breast'])
    const g = parseFoodQuery('100g raw chicken'); expect(g.grams).toBe(100); expect(g.core).toEqual(['chicken'])
    expect(offQuery(parseFoodQuery('chicken raw macros'))).toBe('chicken raw')
  })
})

describe('generic food search', () => {
  it('finds raw chicken however it is asked', async () => {
    for (const q of ['chicken raw macros', 'Raw chicken breast', 'Chicken breast raw macros', '100g raw chicken']) {
      const r = await top(q)
      expect(r.length, q).toBeGreaterThan(0)
      expect(r[0], q).toMatch(/^Chicken.*raw/i)
    }
  })
  it('cooked chicken breast is cooked, not raw', async () => {
    const r = await top('Chicken breast cooked')
    expect(r[0]).toMatch(/^Chicken/); expect(r[0]).not.toMatch(/raw/)
  })
  it('rice by preparation', async () => {
    expect((await top('Boiled white rice'))[0]).toMatch(/^Rice, white.*boiled/i)
    expect((await top('Cooked basmati rice'))[0]).toMatch(/basmati.*boiled|basmati.*cooked/i)
  })
  it('yoghurt and bread variants', async () => {
    expect((await top('Low-fat Greek yoghurt', 5)).some(n => /yog/i.test(n))).toBe(true)
    expect((await top('Wholemeal seeded bread', 5)).some(n => /bread/i.test(n))).toBe(true)
  })
  it('tolerates a typo and word order', async () => {
    expect((await top('chiken breast raw'))[0]).toMatch(/^Chicken.*raw/i)
    expect((await top('rice basmati boiled'))[0]).toMatch(/basmati/i)
  })
  it('does not return foods that only share one word', async () => {
    const r = await top('chicken raw macros', 20)
    expect(r.every(n => /chicken/i.test(n))).toBe(true)
  })
})
