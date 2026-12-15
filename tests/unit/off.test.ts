import { describe, expect, it, vi } from 'vitest'
import { lookupBarcode, mapProduct, parseQuantity, searchFoods, FoodLookupError } from '../../src/services/openFoodFacts'

const heinz = {
  code: '5000157024671', product_name: 'Baked Beanz', brands: 'Heinz', quantity: '415 g', serving_size: '207.5 g', serving_quantity: 207.5,
  nutriments: { 'energy-kcal_100g': 78, proteins_100g: 4.7, carbohydrates_100g: 12.5, sugars_100g: 4.7, fat_100g: 0.2, 'saturated-fat_100g': 0, fiber_100g: 3.7, salt_100g: 0.6 },
}
describe('Open Food Facts mapping', () => {
  it('maps per-100 g nutrition and servings', () => {
    const f = mapProduct(heinz)!
    expect(f).toMatchObject({ name: 'Baked Beanz', brand: 'Heinz', barcode: '5000157024671', basis: 'g', incomplete: false })
    expect(f.per100).toMatchObject({ kcal: 78, protein: 4.7, carbs: 12.5, fat: 0.2, fibre: 3.7, salt: 0.6 })
    expect(f.per100.sodium).toBeCloseTo(240, 6)
    expect(f.servings.map(s => s.grams)).toEqual([207.5, 415])
  })
  it('converts kJ when kcal is missing and flags missing macros', () => {
    const f = mapProduct({ product_name: 'X', nutriments: { 'energy-kj_100g': 418.4, proteins_100g: 1 } })!
    expect(f.per100.kcal).toBeCloseTo(100, 6)
    expect(f.incomplete).toBe(true)
  })
  it('refuses products with no nutrition (never invents values)', () => {
    expect(mapProduct({ product_name: 'Mystery', nutriments: {} })).toBeUndefined()
  })
  it('detects liquids', () => {
    expect(mapProduct({ product_name: 'Cola', quantity: '330 ml', nutriments: { 'energy-kcal_100g': 42, carbohydrates_100g: 10.6, proteins_100g: 0, fat_100g: 0 } })!.basis).toBe('ml')
  })
  it('parses pack sizes', () => {
    expect(parseQuantity('4 x 330ml')).toBe(1320)
    expect(parseQuantity('1.5 l')).toBe(1500)
    expect(parseQuantity('1,2 kg')).toBe(1200)
    expect(parseQuantity('six')).toBeUndefined()
  })
})

describe('Open Food Facts client', () => {
  it('returns undefined for unknown barcodes', async () => {
    const f = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: 0 }), { status: 404 }))
    expect(await lookupBarcode('5000000000000', f)).toBeUndefined()
  })
  it('looks up a barcode', async () => {
    const f = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: 1, product: heinz })))
    const item = await lookupBarcode('5000157024671', f)
    expect(item?.name).toBe('Baked Beanz')
    expect(f.mock.calls[0][0]).toContain('/api/v2/product/5000157024671.json')
  })
  it('reports network failures clearly', async () => {
    const f = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(lookupBarcode('5000157024671', f)).rejects.toBeInstanceOf(FoodLookupError)
  })
  it('searches the UK database and de-duplicates', async () => {
    const f = vi.fn().mockResolvedValue(new Response(JSON.stringify({ products: [heinz, heinz, { product_name: 'no data' }] })))
    const r = await searchFoods('beans', f)
    expect(r).toHaveLength(1)
    expect(f.mock.calls[0][0]).toContain('uk.openfoodfacts.org')
  })
})

import { validGtin } from '../../src/features/food/Scanner'
describe('barcode check digits', () => {
  it('accepts real EAN-13 and EAN-8 codes', () => { expect(validGtin('5000157024671')).toBe(true); expect(validGtin('96385074')).toBe(true) })
  it('rejects a misread digit', () => { expect(validGtin('5000157024672')).toBe(false) })
})
