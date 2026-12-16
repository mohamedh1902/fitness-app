// Time-zone-aware calendar dates. A "date key" is a local calendar day: YYYY-MM-DD.
export type DateKey = string

export function defaultTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/London'
  } catch {
    return 'Europe/London'
  }
}

/** Local calendar day of an instant, in the given IANA time zone. */
export function dateKey(at: Date = new Date(), timeZone: string = defaultTimeZone()): DateKey {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)
}

export function isDateKey(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z'))
}

function toUtc(key: DateKey): number {
  return Date.parse(key + 'T00:00:00Z')
}

export function addDays(key: DateKey, n: number): DateKey {
  return new Date(toUtc(key) + n * 86400000).toISOString().slice(0, 10)
}

/** Whole days from a to b (b - a). */
export function daysBetween(a: DateKey, b: DateKey): number {
  return Math.round((toUtc(b) - toUtc(a)) / 86400000)
}

export function dateRange(from: DateKey, to: DateKey): DateKey[] {
  const out: DateKey[] = []
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d)
  return out
}

/** 0 = Sunday … 6 = Saturday */
export function weekday(key: DateKey): number {
  return new Date(toUtc(key)).getUTCDay()
}

/** Monday-start week (UK convention). */
export function startOfWeek(key: DateKey): DateKey {
  const wd = weekday(key)
  return addDays(key, -((wd + 6) % 7))
}

// Building an Intl formatter is slow (tens of microseconds); lists call this hundreds of times, so reuse them.
const FMT = new Map<string, Intl.DateTimeFormat>()
export function formatDay(key: DateKey, opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }): string {
  const k = JSON.stringify(opts)
  let f = FMT.get(k)
  if (!f) { f = new Intl.DateTimeFormat('en-GB', { ...opts, timeZone: 'UTC' }); FMT.set(k, f) }
  return f.format(new Date(toUtc(key)))
}

export function ageFrom(birthDate: DateKey, today: DateKey): number {
  const [by, bm, bd] = birthDate.split('-').map(Number)
  const [ty, tm, td] = today.split('-').map(Number)
  let age = ty - by
  if (tm < bm || (tm === bm && td < bd)) age--
  return age
}
