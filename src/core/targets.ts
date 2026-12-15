import { ageFrom, type DateKey } from './dates'
import { bmr, calorieTarget, initialTdee, macroTargets, type MacroTargets } from './energy'
import { estimateExpenditure, type ExpenditureResult, type IntakeDay } from './expenditure'
import { weightStats, type WeightStats } from './trend'
import type { Profile, WeightEntry } from './types'

export interface TargetsSnapshot {
  weight?: number
  bmr?: { value: number; method: string }
  formulaTdee?: number
  expenditure?: ExpenditureResult
  calories: number
  macros: MacroTargets
  stats: WeightStats
  missing: string[]
}

/** Everything the app needs to know about today's targets, derived from stored data only. */
export function computeTargets(p: Profile, weights: WeightEntry[], intake: IntakeDay[], today: DateKey): TargetsSnapshot {
  const stats = weightStats(weights, today)
  const weight = stats.trend ?? stats.latest?.kg
  const missing: string[] = []
  if (!weight) missing.push('weight')
  if (!p.heightCm) missing.push('height')
  if (!p.birthDate) missing.push('age')
  let b: TargetsSnapshot['bmr']
  let formulaTdee: number | undefined
  let expenditure: ExpenditureResult | undefined
  if (weight && p.heightCm && p.birthDate) {
    b = bmr({ sex: p.sex, weightKg: weight, heightCm: p.heightCm, age: ageFrom(p.birthDate, today), bodyFatPct: p.bodyFatPct })
    formulaTdee = Math.round(initialTdee(b.value, p.stepsPerDay, p.trainingDaysPerWeek))
    expenditure = estimateExpenditure(intake, weights, formulaTdee, today)
  }
  let calories = p.calorieTarget ?? 0
  if (!calories && expenditure && weight) calories = calorieTarget(expenditure.estimate, p.rateKgPerWeek, weight, p.sex, b?.value).target
  if (!calories) calories = 2000 // only when profile is incomplete; UI flags it
  const macros = macroTargets(calories, weight ?? 70, p.macros, p.heightCm)
  return { weight, bmr: b, formulaTdee, expenditure, calories, macros, stats, missing }
}
