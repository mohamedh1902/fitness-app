import { calorieTarget, macroTargets, type MacroTargets } from './energy'
import type { Confidence, ExpenditureResult } from './expenditure'
import type { Profile } from './types'
import type { WeightStats } from './trend'

export const MAX_WEEKLY_ADJUSTMENT = 200

export interface CheckinSuggestion {
  currentTarget: number
  suggestedTarget: number
  change: number
  status: 'hold' | 'adjust' | 'on-track'
  headline: string
  reasons: string[]
  macros: MacroTargets
  confidence: Confidence
}

/**
 * Weekly coaching check-in. Never changes anything by itself: it returns a suggestion
 * the user accepts or declines. Adjustments are capped per week and blocked when the
 * data cannot support them.
 */
export function weeklyCheckin(p: Profile, exp: ExpenditureResult, w: WeightStats, currentTarget: number, logCoverage: number): CheckinSuggestion {
  const weight = w.trend ?? w.latest?.kg
  if (!weight) throw new Error('A weigh-in is needed for coaching')
  const reasons: string[] = []
  const ideal = calorieTarget(exp.estimate, p.rateKgPerWeek, weight, p.sex)
  reasons.push(...ideal.notes)
  const mk = (t: number) => macroTargets(t, weight, p.macros, p.heightCm)

  if (exp.confidence === 'insufficient' || exp.confidence === 'low') {
    return {
      currentTarget, suggestedTarget: currentTarget, change: 0, status: 'hold', confidence: exp.confidence,
      headline: 'Keep your current target for now',
      reasons: ['Not enough consistent data yet to adjust safely.', ...exp.needs, ...(exp.confidence === 'low' ? ['The estimate is still settling; a few more weeks of logging will firm it up.'] : [])],
      macros: mk(currentTarget),
    }
  }

  if (logCoverage < 0.8) {
    reasons.push(`Food was logged on ${Math.round(logCoverage * 100)}% of the last 14 days. Gaps make intake look lower than it is, so no change is suggested.`)
    return { currentTarget, suggestedTarget: currentTarget, change: 0, status: 'hold', confidence: exp.confidence, headline: 'Log more consistently before adjusting', reasons, macros: mk(currentTarget) }
  }

  let delta = ideal.target - currentTarget
  const actual = w.weeklyRateKg
  if (actual != null) {
    const pct = (actual / weight) * 100
    reasons.push(`Trend weight is changing by ${actual >= 0 ? '+' : ''}${actual.toFixed(2)} kg/week (target ${p.rateKgPerWeek >= 0 ? '+' : ''}${p.rateKgPerWeek.toFixed(2)}).`)
    if (p.goal === 'lose' && pct < -1.0) reasons.push('Loss is faster than 1% of body weight per week, so calories are being raised.')
    if (p.goal === 'lose' && Math.abs(actual) < 0.05) reasons.push('Weight has plateaued while logging was consistent, so your expenditure estimate has come down.')
  }
  reasons.push(`Estimated expenditure is ${exp.estimate} kcal/day (${exp.confidence} confidence).`)

  if (Math.abs(delta) > MAX_WEEKLY_ADJUSTMENT) {
    reasons.push(`Change limited to ${MAX_WEEKLY_ADJUSTMENT} kcal this week; the rest follows if the data keeps pointing the same way.`)
    delta = Math.sign(delta) * MAX_WEEKLY_ADJUSTMENT
  }
  const suggested = Math.round((currentTarget + delta) / 10) * 10
  if (Math.abs(suggested - currentTarget) < 50) {
    return { currentTarget, suggestedTarget: currentTarget, change: 0, status: 'on-track', confidence: exp.confidence, headline: 'You are on track', reasons, macros: mk(currentTarget) }
  }
  return {
    currentTarget, suggestedTarget: suggested, change: suggested - currentTarget, status: 'adjust', confidence: exp.confidence,
    headline: `${suggested > currentTarget ? 'Raise' : 'Lower'} your target to ${suggested} kcal`, reasons, macros: mk(suggested),
  }
}
