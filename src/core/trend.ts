import { addDays, daysBetween, type DateKey } from './dates'
import type { WeightEntry } from './types'

/** Smoothing per day. 0.1 ≈ a 10-day memory: robust to water, glycogen and gut-content swings. */
export const TREND_ALPHA = 0.1

export interface DailyWeight { date: DateKey; kg: number; count: number }
export interface TrendPoint { date: DateKey; scale?: number; trend: number }

/** Multiple weigh-ins on one day are averaged into one daily value. */
export function dailyWeights(entries: Pick<WeightEntry, 'date' | 'kg'>[]): DailyWeight[] {
  const map = new Map<DateKey, { s: number; n: number }>()
  for (const e of entries) {
    if (!(e.kg > 0)) continue
    const m = map.get(e.date) ?? { s: 0, n: 0 }
    m.s += e.kg; m.n++
    map.set(e.date, m)
  }
  return [...map.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, m]) => ({ date, kg: m.s / m.n, count: m.n }))
}

/**
 * Time-aware exponentially smoothed trend weight. A gap of n days moves the trend
 * as if n days of identical readings had happened, so missing days neither freeze nor
 * exaggerate the trend. Returns one point per calendar day from first weigh-in to `until`.
 */
export function trendSeries(entries: Pick<WeightEntry, 'date' | 'kg'>[], until?: DateKey, alpha = TREND_ALPHA): TrendPoint[] {
  const days = dailyWeights(entries)
  if (!days.length) return []
  const end = until && until > days[days.length - 1].date ? until : days[days.length - 1].date
  const byDate = new Map(days.map(d => [d.date, d.kg]))
  const out: TrendPoint[] = []
  let trend = days[0].kg
  let lastObs = days[0].date
  for (let d = days[0].date; d <= end; d = addDays(d, 1)) {
    const kg = byDate.get(d)
    if (kg != null) {
      const gap = Math.max(1, daysBetween(lastObs, d))
      const a = d === days[0].date ? 1 : 1 - (1 - alpha) ** gap
      trend = trend + a * (kg - trend)
      lastObs = d
    }
    out.push({ date: d, scale: kg, trend })
  }
  return out
}

export function trendOn(series: TrendPoint[], date: DateKey): number | undefined {
  // binary search would be faster; series are small (days)
  for (let i = series.length - 1; i >= 0; i--) if (series[i].date <= date) return series[i].trend
  return undefined
}

/** Least-squares slope of trend weight (kg/day) across the window. */
export function slope(points: { x: number; y: number }[]): number {
  const n = points.length
  if (n < 2) return 0
  const mx = points.reduce((a, p) => a + p.x, 0) / n
  const my = points.reduce((a, p) => a + p.y, 0) / n
  let num = 0, den = 0
  for (const p of points) { num += (p.x - mx) * (p.y - my); den += (p.x - mx) ** 2 }
  return den === 0 ? 0 : num / den
}

export interface WeightStats {
  latest?: DailyWeight
  trend?: number
  avg7?: number
  avg30?: number
  weeklyRateKg?: number // trend change per week over the last 21 days (or what exists)
  weekChangeKg?: number // trend change over the last 7 days
  daysOfData: number
}

export function weightStats(entries: Pick<WeightEntry, 'date' | 'kg'>[], today: DateKey): WeightStats {
  const days = dailyWeights(entries)
  if (!days.length) return { daysOfData: 0 }
  const series = trendSeries(entries, today)
  const avg = (from: DateKey) => {
    const xs = days.filter(d => d.date > from && d.date <= today)
    return xs.length ? xs.reduce((a, d) => a + d.kg, 0) / xs.length : undefined
  }
  const t = trendOn(series, today)
  const win = series.filter(p => p.date > addDays(today, -21))
  const first = series[0].date
  const rate = win.length >= 7 ? slope(win.map(p => ({ x: daysBetween(first, p.date), y: p.trend }))) * 7 : undefined
  const t7 = trendOn(series, addDays(today, -7))
  return {
    latest: days[days.length - 1], trend: t, avg7: avg(addDays(today, -7)), avg30: avg(addDays(today, -30)),
    weeklyRateKg: rate, weekChangeKg: t != null && t7 != null && daysBetween(first, today) >= 7 ? t - t7 : undefined,
    daysOfData: days.length,
  }
}
