import type { DietPreset, MacroSettings, Profile, Sex } from './types'

/** kcal stored per kg of body-mass change. ~7700 kcal/kg is the standard approximation for
 * mostly-fat tissue; real tissue mixes vary (lean tissue is far lower), which is one reason
 * short-term estimates are noisy. */
export const KCAL_PER_KG = 7700

export interface BmrInput { sex?: Sex; weightKg: number; heightCm: number; age: number; bodyFatPct?: number }

/** Mifflin–St Jeor (1990). When sex is not given, uses the midpoint of the two constants. */
export function bmrMifflin({ sex, weightKg, heightCm, age }: BmrInput): number {
  const s = sex === 'male' ? 5 : sex === 'female' ? -161 : -78
  return 10 * weightKg + 6.25 * heightCm - 5 * age + s
}

/** Katch–McArdle, only for a measured body-fat percentage. */
export function bmrKatch(weightKg: number, bodyFatPct: number): number {
  const lbm = weightKg * (1 - bodyFatPct / 100)
  return 370 + 21.6 * lbm
}

export function bmr(input: BmrInput): { value: number; method: string } {
  if (!(input.weightKg > 0 && input.heightCm > 0 && input.age > 0)) throw new Error('Weight, height and age are needed for BMR')
  if (input.bodyFatPct != null && input.bodyFatPct > 2 && input.bodyFatPct < 60) {
    return { value: bmrKatch(input.weightKg, input.bodyFatPct), method: 'Katch–McArdle (measured body fat)' }
  }
  return { value: bmrMifflin(input), method: 'Mifflin–St Jeor' }
}

/**
 * Initial activity factor from habitual steps and training sessions. This is only a starting
 * point; the adaptive algorithm replaces it with an estimate derived from intake and weight trend.
 */
export function activityFactor(stepsPerDay = 5000, trainingDaysPerWeek = 0): number {
  let f: number
  if (stepsPerDay < 4000) f = 1.2
  else if (stepsPerDay < 7000) f = 1.3
  else if (stepsPerDay < 10000) f = 1.4
  else if (stepsPerDay < 13000) f = 1.5
  else f = 1.6
  f += Math.min(Math.max(trainingDaysPerWeek, 0), 7) * 0.025
  return Math.round(f * 1000) / 1000
}

export function initialTdee(b: number, stepsPerDay?: number, trainingDays?: number): number {
  return b * activityFactor(stepsPerDay, trainingDays)
}

export const RATE_LIMITS = {
  /** Max sensible loss as % body weight per week */
  maxLossPct: 1.0,
  /** Max sensible gain as % body weight per week */
  maxGainPct: 0.5,
}

export function clampRate(rateKgPerWeek: number, weightKg: number): { rate: number; clamped: boolean } {
  const maxLoss = -(weightKg * RATE_LIMITS.maxLossPct) / 100
  const maxGain = (weightKg * RATE_LIMITS.maxGainPct) / 100
  const rate = Math.min(Math.max(rateKgPerWeek, maxLoss), maxGain)
  return { rate, clamped: Math.abs(rate - rateKgPerWeek) > 1e-9 }
}

export function calorieFloor(sex?: Sex): number {
  return sex === 'male' ? 1500 : 1200
}

export interface CalorieTarget { target: number; dailyDelta: number; rate: number; notes: string[] }

/** Daily calorie target from expenditure and desired rate of change. */
export function calorieTarget(tdee: number, rateKgPerWeek: number, weightKg: number, sex?: Sex, bmrValue?: number): CalorieTarget {
  const notes: string[] = []
  const { rate, clamped } = clampRate(rateKgPerWeek, weightKg)
  if (clamped) notes.push(`Rate limited to ${Math.abs(rate).toFixed(2)} kg/week to protect muscle and adherence.`)
  const dailyDelta = (rate * KCAL_PER_KG) / 7
  let target = tdee + dailyDelta
  const floor = calorieFloor(sex)
  if (target < floor) { target = floor; notes.push(`Target raised to the ${floor} kcal minimum.`) }
  if (bmrValue && target < bmrValue) notes.push('Target is below your estimated BMR. Consider a slower rate.')
  return { target: Math.round(target / 10) * 10, dailyDelta, rate, notes }
}

export interface MacroTargets { kcal: number; protein: number; carbs: number; fat: number; fibre: number; notes: string[] }

const PRESETS: Record<DietPreset, { fatPct: number; carbCapG?: number }> = {
  balanced: { fatPct: 0.3 },
  'low-carb': { fatPct: 0.45, carbCapG: 100 },
  'high-carb': { fatPct: 0.2 },
  keto: { fatPct: 0.7, carbCapG: 30 },
  'low-fat': { fatPct: 0.2 },
}

/** Reference weight for protein: avoids inflated targets at high body fat. */
export function proteinReferenceWeight(weightKg: number, heightCm?: number): number {
  if (!heightCm) return weightKg
  const h = heightCm / 100
  const bmi = weightKg / (h * h)
  return bmi > 30 ? 27.5 * h * h : weightKg
}

/**
 * Macro targets. Protein is fixed first (g/kg), fat second (share of calories with a
 * minimum of 0.6 g/kg for hormonal health), carbohydrates take the remainder.
 */
export function macroTargets(kcal: number, weightKg: number, s: MacroSettings, heightCm?: number): MacroTargets {
  const notes: string[] = []
  if (s.mode === 'manual' && s.manual) {
    const implied = s.manual.protein * 4 + s.manual.carbs * 4 + s.manual.fat * 9
    if (Math.abs(implied - kcal) > 50) notes.push(`Manual macros add up to ${Math.round(implied)} kcal, not the ${Math.round(kcal)} kcal target.`)
    return { kcal: Math.round(implied), ...s.manual, fibre: s.fibreG, notes }
  }
  if (s.mode === 'ratio') {
    const t = s.proteinPct + s.carbPct + s.fatPct
    if (Math.abs(t - 100) > 0.5) throw new Error('Macro percentages must add up to 100')
    return {
      kcal, protein: Math.round((kcal * s.proteinPct) / 100 / 4), carbs: Math.round((kcal * s.carbPct) / 100 / 4),
      fat: Math.round((kcal * s.fatPct) / 100 / 9), fibre: s.fibreG, notes,
    }
  }
  const ref = proteinReferenceWeight(weightKg, heightCm)
  let protein = Math.round(s.proteinGPerKg * ref)
  const preset = PRESETS[s.preset]
  let fat = Math.max((kcal * preset.fatPct) / 9, 0.6 * weightKg)
  let carbs = (kcal - protein * 4 - fat * 9) / 4
  if (preset.carbCapG != null) {
    // carb-capped diets: fix carbs at the cap (or less if energy is short), fat fills the rest
    carbs = Math.min(preset.carbCapG, Math.max(0, (kcal - protein * 4 - 0.6 * weightKg * 9) / 4))
    fat = (kcal - protein * 4 - carbs * 4) / 9
  }
  if (carbs < 0) {
    // Not enough energy for protein + minimum fat: keep protein, trim fat to the floor, carbs to 0.
    carbs = 0
    fat = Math.max((kcal - protein * 4) / 9, 0)
    if (fat < 0.6 * weightKg) notes.push('Calorie target is too low to meet both protein and minimum fat.')
    if (protein * 4 > kcal) { protein = Math.floor(kcal / 4); fat = 0 }
  }
  return { kcal: Math.round(kcal), protein, carbs: Math.round(carbs), fat: Math.round(fat), fibre: s.fibreG, notes }
}

export function defaultMacroSettings(): MacroSettings {
  return { mode: 'auto', preset: 'balanced', proteinGPerKg: 1.8, proteinPct: 30, carbPct: 40, fatPct: 30, fibreG: 30 }
}

export function defaultRate(goal: Profile['goal'], weightKg: number): number {
  switch (goal) {
    case 'lose': return -Math.round(weightKg * 0.005 * 100) / 100 // 0.5% BW/week
    case 'gain': return Math.round(weightKg * 0.0025 * 100) / 100 // 0.25% BW/week
    default: return 0
  }
}
