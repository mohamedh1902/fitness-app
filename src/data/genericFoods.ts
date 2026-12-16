// Generic foods (UK CoFID 2021 + USDA SR Legacy), loaded on first food search. See scripts/build-generic-foods.mjs.
import type { FoodItem } from '../core/types'

type Row = [string, 'c' | 'u', number, number | null, number | null, number | null, number | null, number | null, number | null, number | null, number]
let cache: Promise<FoodItem[]> | null = null

export function loadGenericFoods(): Promise<FoodItem[]> {
  cache ??= import('./generic-foods.json').then(m => (m.default as unknown as { foods: Row[] }).foods.map(toFood))
  return cache
}

function toFood(r: Row): FoodItem {
  const [name, src, kcal, protein, carbs, fat, fibre, sugar, satFat, salt, ref] = r
  const missing = [protein, carbs, fat].some(v => v == null)
  return {
    id: `${src === 'c' ? 'cofid' : 'usda'}-${ref}`, name, source: src === 'c' ? 'cofid' : 'usda', basis: 'g',
    per100: { kcal, protein: protein ?? 0, carbs: carbs ?? 0, fat: fat ?? 0, fibre: fibre ?? undefined, sugar: sugar ?? undefined, satFat: satFat ?? undefined, salt: salt ?? undefined },
    servings: [], incomplete: missing || undefined, externalId: `${src}:${ref}`, createdAt: 0, updatedAt: 0,
  }
}
