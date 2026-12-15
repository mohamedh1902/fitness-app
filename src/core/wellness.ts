import { addDays, type DateKey } from './dates'
import type { WellnessCheckin } from './types'

export interface Readiness { score?: number; label: string; inputs: number; notes: string[]; estimate: true }

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined)

/**
 * A wellness estimate (not a clinical measure) built from today's check-in compared with
 * the person's own 14-day baseline. Needs at least 3 inputs, otherwise no score is given.
 */
export function readiness(today: DateKey, checkins: WellnessCheckin[], recentTrainingSets?: { last7: number; prior28Avg: number }): Readiness {
  const c = checkins.find(x => x.date === today)
  const base = checkins.filter(x => x.date < today && x.date >= addDays(today, -14))
  const notes: string[] = []
  if (!c) return { label: 'No check-in today', inputs: 0, notes, estimate: true }
  const parts: number[] = []
  const sleepBase = mean(base.map(b => b.sleepHours).filter((v): v is number => v != null))
  if (c.sleepHours != null) {
    const ref = sleepBase ?? 7.5
    parts.push(Math.max(0, Math.min(1, 0.5 + (c.sleepHours - ref) / 3)))
    if (sleepBase != null && c.sleepHours < sleepBase - 1) notes.push(`You slept ${(sleepBase - c.sleepHours).toFixed(1)} h less than your recent average.`)
  }
  if (c.sleepQuality != null) parts.push((c.sleepQuality - 1) / 4)
  const rhrBase = mean(base.map(b => b.restingHr).filter((v): v is number => v != null))
  if (c.restingHr != null && rhrBase != null) {
    parts.push(Math.max(0, Math.min(1, 0.5 - (c.restingHr - rhrBase) / 14)))
    if (c.restingHr - rhrBase >= 5) notes.push(`Resting heart rate is ${Math.round(c.restingHr - rhrBase)} bpm above your baseline.`)
  }
  const hrvBase = mean(base.map(b => b.hrvMs).filter((v): v is number => v != null))
  if (c.hrvMs != null && hrvBase != null) {
    parts.push(Math.max(0, Math.min(1, 0.5 + (c.hrvMs - hrvBase) / (hrvBase * 0.4))))
    if (c.hrvMs < hrvBase * 0.85) notes.push('HRV is noticeably below your baseline.')
  }
  if (c.energy != null) parts.push((c.energy - 1) / 4)
  if (c.mood != null) parts.push((c.mood - 1) / 4)
  if (c.stress != null) parts.push((5 - c.stress) / 4)
  if (c.soreness != null) parts.push((5 - c.soreness) / 4)
  if (c.fatigue != null) parts.push((5 - c.fatigue) / 4)
  if (recentTrainingSets && recentTrainingSets.prior28Avg > 0 && recentTrainingSets.last7 > recentTrainingSets.prior28Avg * 1.3)
    notes.push(`Training volume this week is ${Math.round((recentTrainingSets.last7 / recentTrainingSets.prior28Avg - 1) * 100)}% above your recent average.`)

  // several poor days in a row
  const lastDays = [addDays(today, -2), addDays(today, -1)].map(d => checkins.find(x => x.date === d))
  const poor = (x?: WellnessCheckin) => x && ((x.energy ?? 3) <= 2 || (x.sleepQuality ?? 3) <= 2 || (x.fatigue ?? 3) >= 4)
  if (poor(c) && lastDays.every(poor)) notes.push('Recovery has been poor for 3 days running. Consider a lighter session or extra rest.')

  if (parts.length < 3) return { label: 'Add a few more check-in answers for a score', inputs: parts.length, notes, estimate: true }
  const score = Math.round((parts.reduce((a, b) => a + b, 0) / parts.length) * 100)
  const label = score >= 70 ? 'Ready to train hard' : score >= 45 ? 'Train as planned, listen to your body' : 'Consider an easier day'
  return { score, label, inputs: parts.length, notes, estimate: true }
}

export function sleepConsistency(checkins: WellnessCheckin[], today: DateKey): number | undefined {
  const xs = checkins.filter(c => c.date > addDays(today, -14) && c.sleepHours != null).map(c => c.sleepHours!)
  if (xs.length < 4) return undefined
  const m = mean(xs)!
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / xs.length)
}
