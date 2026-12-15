import type { FoodItem, Nutrients, Recipe, Serving, FoodEntry, MealSlot } from './types'
import { SALT_PER_SODIUM } from './units'

export const ZERO: Nutrients = { kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0, sugar: 0, satFat: 0, salt: 0 }

const KEYS: (keyof Omit<Nutrients, 'micros'>)[] = ['kcal', 'protein', 'carbs', 'fat', 'fibre', 'sugar', 'satFat', 'salt', 'sodium']

/** Scale nutrients given per 100 g/ml to an amount in g/ml. Missing values stay missing. */
export function scale(per100: Nutrients, grams: number): Nutrients {
  if (!(grams >= 0)) throw new Error('Amount must be zero or more')
  const f = grams / 100
  const out: Nutrients = { kcal: per100.kcal * f, protein: per100.protein * f, carbs: per100.carbs * f, fat: per100.fat * f }
  for (const k of KEYS) {
    const v = per100[k]
    if (v != null && k !== 'kcal' && k !== 'protein' && k !== 'carbs' && k !== 'fat') out[k] = v * f
  }
  if (per100.micros) {
    out.micros = {}
    for (const [k, v] of Object.entries(per100.micros)) out.micros[k] = v * f
  }
  return out
}

export function sum(list: Nutrients[]): Nutrients {
  const out: Nutrients = { kcal: 0, protein: 0, carbs: 0, fat: 0 }
  for (const n of list) {
    for (const k of KEYS) {
      const v = n[k]
      if (v != null) out[k] = ((out[k] as number | undefined) ?? 0) + v
    }
    if (n.micros) {
      out.micros ??= {}
      for (const [k, v] of Object.entries(n.micros)) out.micros[k] = (out.micros[k] ?? 0) + v
    }
  }
  return out
}

export function divide(n: Nutrients, by: number): Nutrients {
  if (!(by > 0)) throw new Error('Divisor must be positive')
  return scale(n, 100 / by)
}

/** Energy implied by macros (Atwater: 4/4/9; fibre counted at 2 kcal/g in UK labelling). */
export function kcalFromMacros(n: Pick<Nutrients, 'protein' | 'carbs' | 'fat' | 'fibre'>, includeFibre = false): number {
  return n.protein * 4 + n.carbs * 4 + n.fat * 9 + (includeFibre ? (n.fibre ?? 0) * 2 : 0)
}

/**
 * Check label energy against macros. Alcohol, polyols and rounding cause legitimate gaps,
 * so this only flags clear inconsistencies (likely data-entry errors).
 */
export function energyConsistency(n: Nutrients): { ok: boolean; implied: number; diffPct: number } {
  const implied = kcalFromMacros(n, true)
  const base = Math.max(n.kcal, implied)
  if (base < 20) return { ok: true, implied, diffPct: 0 }
  const diffPct = Math.abs(n.kcal - implied) / base
  return { ok: diffPct <= 0.2 || n.kcal - implied > 0, implied, diffPct }
}

/** Fill salt/sodium from one another (UK labels give salt). */
export function normaliseSalt(n: Nutrients): Nutrients {
  const out = { ...n }
  if (out.salt == null && out.sodium != null) out.salt = (out.sodium / 1000) * SALT_PER_SODIUM
  if (out.sodium == null && out.salt != null) out.sodium = (out.salt / SALT_PER_SODIUM) * 1000
  return out
}

export function defaultServings(food: Pick<FoodItem, 'basis' | 'servings'>): Serving[] {
  const unit = food.basis
  const base: Serving[] = [{ label: `1 ${unit}`, grams: 1 }, { label: `100 ${unit}`, grams: 100 }]
  const seen = new Set(base.map(s => s.label))
  return [...food.servings.filter(s => s.grams > 0 && !seen.has(s.label)), ...base]
}

export function entryAmount(serving: Serving, count: number): number {
  if (!(count > 0)) throw new Error('Quantity must be more than zero')
  return serving.grams * count
}

export function totals(entries: Pick<FoodEntry, 'nutrients'>[]): Nutrients {
  return sum(entries.map(e => e.nutrients))
}

export function byMeal(entries: FoodEntry[]): Record<MealSlot, FoodEntry[]> {
  const out = { breakfast: [], lunch: [], dinner: [], snacks: [], drinks: [], supplements: [] } as Record<MealSlot, FoodEntry[]>
  for (const e of entries) out[e.meal].push(e)
  for (const k of Object.keys(out) as MealSlot[]) out[k].sort((a, b) => a.loggedAt - b.loggedAt)
  return out
}

export interface RecipeNutrition {
  total: Nutrients
  perServing: Nutrients
  per100: Nutrients
  rawWeightG: number
  finalWeightG: number
  servingWeightG: number
}

/**
 * Recipe maths. Nutrients come from raw ingredient amounts. If a cooked weight is given,
 * per-100 g and serving weights use it (cooking changes water, not the nutrients counted).
 */
export function recipeNutrition(r: Pick<Recipe, 'ingredients' | 'servings' | 'cookedWeightG'>): RecipeNutrition {
  if (!(r.servings > 0)) throw new Error('Servings must be more than zero')
  const total = sum(r.ingredients.map(i => scale(i.per100, i.grams)))
  const rawWeightG = r.ingredients.reduce((a, i) => a + i.grams, 0)
  const finalWeightG = r.cookedWeightG && r.cookedWeightG > 0 ? r.cookedWeightG : rawWeightG
  const perServing = divide(total, r.servings)
  const per100 = finalWeightG > 0 ? scale(total, 100 / finalWeightG * 100) : { ...ZERO }
  return { total, perServing, per100, rawWeightG, finalWeightG, servingWeightG: finalWeightG / r.servings }
}

export function macroSplit(n: Nutrients): { protein: number; carbs: number; fat: number } {
  const p = n.protein * 4, c = n.carbs * 4, f = n.fat * 9
  const t = p + c + f
  if (t <= 0) return { protein: 0, carbs: 0, fat: 0 }
  return { protein: p / t, carbs: c / t, fat: f / t }
}

export function roundNutrients(n: Nutrients): Nutrients {
  const r = (v: number | undefined, dp = 1) => (v == null ? undefined : Math.round(v * 10 ** dp) / 10 ** dp)
  return {
    kcal: Math.round(n.kcal), protein: r(n.protein)!, carbs: r(n.carbs)!, fat: r(n.fat)!,
    fibre: r(n.fibre), sugar: r(n.sugar), satFat: r(n.satFat), salt: r(n.salt, 2), sodium: r(n.sodium, 0),
  }
}

/** Validate a user-entered per-100 nutrient panel. Returns error messages. */
export function validatePer100(n: Nutrients, basis: 'g' | 'ml'): string[] {
  const errs: string[] = []
  for (const k of ['kcal', 'protein', 'carbs', 'fat'] as const) {
    if (!Number.isFinite(n[k]) || n[k] < 0) errs.push(`${k} must be a number of 0 or more`)
  }
  const mass = n.protein + n.carbs + n.fat + (n.fibre ?? 0)
  if (basis === 'g' && mass > 100.5) errs.push('Protein, carbs, fat and fibre add up to more than 100 g per 100 g')
  if (n.kcal > 900) errs.push('Energy above 900 kcal per 100 is not physically possible (pure fat is ~900)')
  if (n.sugar != null && n.sugar > n.carbs + 0.5) errs.push('Sugars cannot exceed total carbohydrate')
  if (n.satFat != null && n.satFat > n.fat + 0.5) errs.push('Saturates cannot exceed total fat')
  return errs
}
