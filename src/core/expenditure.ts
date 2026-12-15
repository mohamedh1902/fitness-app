import { addDays, daysBetween, type DateKey } from './dates'
import { KCAL_PER_KG } from './energy'
import { dailyWeights, slope } from './trend'
import type { WeightEntry } from './types'

/**
 * Adaptive expenditure (energy balance) estimate.
 *
 *   expenditure ≈ average intake − (rate of weight change × energy per kg)
 *
 * Each day, a 28-day window is examined. The rate of weight change is a least-squares slope
 * through every weigh-in in the window, so a single high or low reading (water, salt,
 * glycogen, digestive contents, menstrual cycle) moves it very little. The window estimate is
 * then blended into a running estimate that starts at the formula-based value and moves at most
 * a small step per day, weighted by how much data supports it. With little data the estimate
 * stays near the formula; with consistent logging it converges on what the data shows.
 */
export const WINDOW_DAYS = 28
export const MIN_LOGGED_DAYS = 10
export const MIN_WEIGH_INS = 5
export const MIN_WEIGH_SPAN = 10
export const LEARNING_RATE = 0.15
export const MAX_DAILY_STEP = 50

export type Confidence = 'insufficient' | 'low' | 'moderate' | 'high'

export interface IntakeDay { date: DateKey; kcal: number }

export interface ExpenditurePoint { date: DateKey; estimate: number; windowValue?: number; weight: number }

export interface ExpenditureResult {
  estimate: number
  prior: number
  confidence: Confidence
  series: ExpenditurePoint[]
  window?: { avgIntake: number; kgPerWeek: number; loggedDays: number; weighIns: number; days: number; value: number }
  needs: string[]
}

/** A day counts towards intake when it looks fully logged. Users can also exclude days. */
export function usableIntake(days: IntakeDay[], excluded: Set<DateKey> = new Set(), minKcal = 800): IntakeDay[] {
  return days.filter(d => d.kcal >= minKcal && !excluded.has(d.date))
}

export function estimateExpenditure(intake: IntakeDay[], weights: Pick<WeightEntry, 'date' | 'kg'>[], prior: number, today: DateKey): ExpenditureResult {
  const daily = dailyWeights(weights)
  const intakeMap = new Map(intake.map(d => [d.date, d.kcal]))
  const firstDates = [daily[0]?.date, intake.map(i => i.date).sort()[0]].filter(Boolean) as DateKey[]
  const needs: string[] = []
  if (!firstDates.length) {
    return { estimate: prior, prior, confidence: 'insufficient', series: [], needs: ['Log food and weigh in to start personalising your expenditure.'] }
  }
  const start = firstDates.sort()[0]
  let est = prior
  const series: ExpenditurePoint[] = []
  let lastWindow: ExpenditureResult['window']
  let lastWeight = 0
  for (let d = start; d <= today; d = addDays(d, 1)) {
    const from = addDays(d, -(WINDOW_DAYS - 1))
    const logged: number[] = []
    for (let x = from < start ? start : from; x <= d; x = addDays(x, 1)) {
      const k = intakeMap.get(x)
      if (k != null) logged.push(k)
    }
    const ws = daily.filter(w => w.date >= from && w.date <= d)
    const span = ws.length ? daysBetween(ws[0].date, ws[ws.length - 1].date) : 0
    let windowValue: number | undefined
    let weight = 0
    if (logged.length >= MIN_LOGGED_DAYS && ws.length >= MIN_WEIGH_INS && span >= MIN_WEIGH_SPAN) {
      const avgIntake = logged.reduce((a, b) => a + b, 0) / logged.length
      const kgPerDay = slope(ws.map(w => ({ x: daysBetween(from, w.date), y: w.kg })))
      windowValue = Math.min(Math.max(avgIntake - kgPerDay * KCAL_PER_KG, 800), 7000)
      const days = Math.min(daysBetween(from < start ? start : from, d) + 1, WINDOW_DAYS)
      weight = Math.min(1, logged.length / 21) * Math.min(1, ws.length / 12) * Math.min(1, span / 21)
      const step = Math.max(-MAX_DAILY_STEP, Math.min(MAX_DAILY_STEP, LEARNING_RATE * weight * (windowValue - est)))
      est += step
      lastWindow = { avgIntake, kgPerWeek: kgPerDay * 7, loggedDays: logged.length, weighIns: ws.length, days, value: windowValue }
    }
    lastWeight = weight
    series.push({ date: d, estimate: est, windowValue, weight })
  }

  const totalLogged = intake.filter(i => i.date > addDays(today, -WINDOW_DAYS)).length
  const totalWeighs = daily.filter(w => w.date > addDays(today, -WINDOW_DAYS)).length
  const updatedDays = series.filter(p => p.windowValue != null).length
  let confidence: Confidence = 'insufficient'
  if (updatedDays > 0) confidence = lastWeight >= 0.8 && updatedDays >= 14 ? 'high' : lastWeight >= 0.45 ? 'moderate' : 'low'
  if (totalLogged < MIN_LOGGED_DAYS) needs.push(`Log ${MIN_LOGGED_DAYS - totalLogged} more full day${MIN_LOGGED_DAYS - totalLogged === 1 ? '' : 's'} of food in the last 4 weeks.`)
  if (totalWeighs < MIN_WEIGH_INS) needs.push(`Weigh in ${MIN_WEIGH_INS - totalWeighs} more time${MIN_WEIGH_INS - totalWeighs === 1 ? '' : 's'}.`)
  return { estimate: Math.round(est), prior: Math.round(prior), confidence, series, window: lastWindow, needs }
}
