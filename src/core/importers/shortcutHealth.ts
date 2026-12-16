// Text produced by the "Fitness Health Sync" shortcut (Apple's Shortcuts app reads Apple Health and copies
// this to the clipboard). One record per line, fields separated by "|":
//   steps|2026-12-15|8,532            daily total (Find Health Samples grouped by day)
//   distance|2026-12-15|6.1 km        daily total (km or mi)
//   active|2026-12-15|512 kcal        active energy daily total (kcal or kJ)
//   resting|2026-12-15|58             resting heart rate (daily average)
//   hrv|2026-12-15|41 ms              heart rate variability sample (averaged per day)
//   weight|2026-12-15 07:31|82.4 kg   a weigh-in (kg, lb or st)
//   sleep|2026-12-14 23:10|2026-12-15 06:40|Core   a sleep sample (credited to the day you wake). "In Bed" and
//                                     "Awake" samples are ignored; overlapping samples (watch + Fitbit) are merged.
// Shortcuts formats dates and numbers using the phone's settings, so several forms are accepted.
import type { WellnessCheckin } from '../types'

export interface ShortcutParse {
  activity: Map<string, { steps?: number; distanceKm?: number; activeKcal?: number }>
  wellness: Map<string, Partial<WellnessCheckin>>
  weights: Map<string, { kg: number; at: number }>
  lines: number
  skipped: string[]
}

const MON: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 }
const pad = (n: number) => String(n).padStart(2, '0')

/** Parses a date/time in ISO, dd/mm/yyyy or "15 Dec 2026" forms (UK order), with an optional hh:mm. */
export function parseWhen(v: string): { date: string; ms: number } | undefined {
  const t = v.trim().replace(/\s+at\s+/i, ' ')
  // ISO 8601 with a time zone (e.g. 2026-12-02T02:16:59Z): convert to the phone's local day
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:?\d{2})$/.test(t)) {
    const ms = Date.parse(t)
    if (Number.isFinite(ms)) { const dt = new Date(ms); return { date: `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`, ms } }
  }
  let y: number, mo: number, d: number
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3] }
  else if ((m = t.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})/))) { d = +m[1]; mo = +m[2]; y = +m[3] < 100 ? 2000 + +m[3] : +m[3] }
  else if ((m = t.match(/^(?:\w+,?\s+)?(\d{1,2})\s+([A-Za-z]{3,})\.?,?\s+(\d{4})/))) { d = +m[1]; mo = MON[m[2].slice(0, 4).toLowerCase()] ?? MON[m[2].slice(0, 3).toLowerCase()]; y = +m[3] }
  else return undefined
  if (!mo || mo > 12 || d < 1 || d > 31) return undefined
  const tm = t.match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?/i)
  let h = tm ? +tm[1] : 12, mi = tm ? +tm[2] : 0
  if (tm?.[3]) { const pm = /pm/i.test(tm[3]); if (pm && h < 12) h += 12; if (!pm && h === 12) h = 0 }
  return { date: `${y}-${pad(mo)}-${pad(d)}`, ms: new Date(y, mo - 1, d, h, mi).getTime() }
}

/** "8,532 steps" → 8532; "82,4 kg" → 82.4; "1 234" → 1234. */
export function parseNum(v: string): number | undefined {
  const m = v.replace(/ | /g, ' ').match(/-?\d[\d,. ]*/)
  if (!m) return undefined
  let s = m[0].trim().replace(/ (?=\d{3}\b)/g, '').replace(/ /g, '')
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '')
  else if (/^\d+,\d+$/.test(s)) s = s.replace(',', '.')
  else s = s.replace(/,/g, '')
  const n = Number(s)
  return Number.isFinite(n) ? n : undefined
}

export function parseShortcutText(text: string): ShortcutParse {
  const out: ShortcutParse = { activity: new Map(), wellness: new Map(), weights: new Map(), lines: 0, skipped: [] }
  const sleep = new Map<string, [number, number][]>(), hrv = new Map<string, number[]>()
  const act = (d: string) => { const r = out.activity.get(d) ?? {}; out.activity.set(d, r); return r }
  const well = (d: string) => { const r = out.wellness.get(d) ?? {}; out.wellness.set(d, r); return r }
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || /^fitness-health/i.test(line)) continue
    const [k, a = '', b = '', c = ''] = line.split('|').map(x => x.trim())
    const kind = k.toLowerCase()
    const when = parseWhen(a), val = parseNum(b), unit = b.toLowerCase()
    if (!when || (kind !== 'sleep' && val == null)) { out.skipped.push(line); continue }
    out.lines++
    switch (kind) {
      case 'steps': if (val! >= 0) act(when.date).steps = Math.round(val!); break
      case 'distance': act(when.date).distanceKm = Math.round((/mi/.test(unit) ? val! * 1.609344 : /\bm\b/.test(unit) && !/km/.test(unit) ? val! / 1000 : val!) * 100) / 100; break
      case 'active': act(when.date).activeKcal = Math.round(/kj/.test(unit) ? val! / 4.184 : val!); break
      case 'resting': if (val! > 20 && val! < 200) well(when.date).restingHr = Math.round(val!); break
      case 'hrv': if (val! > 0 && val! < 500) hrv.set(when.date, [...(hrv.get(when.date) ?? []), val!]); break
      case 'weight': {
        const kg = /lb/.test(unit) ? val! * 0.45359237 : /st/.test(unit) ? val! * 6.35029318 : val!
        const prev = out.weights.get(when.date)
        if (kg > 20 && kg < 400 && (!prev || when.ms < prev.at)) out.weights.set(when.date, { kg: Math.round(kg * 100) / 100, at: when.ms })
        break
      }
      case 'sleep': {
        const end = parseWhen(b)
        const mins = end ? (end.ms - when.ms) / 60000 : NaN
        if (/bed|awake/i.test(c)) { out.lines--; break } // not asleep
        if (end && mins > 0 && mins < 24 * 60) sleep.set(end.date, [...(sleep.get(end.date) ?? []), [when.ms, end.ms]])
        else { out.lines--; out.skipped.push(line) }
        break
      }
      default: out.lines--; out.skipped.push(line)
    }
  }
  // "in the last N days" starts mid-day, so the oldest grouped day is only partly counted: leave it out
  if (out.activity.size > 1) out.activity.delete([...out.activity.keys()].sort()[0])
  for (const [d, iv] of sleep) well(d).sleepHours = Math.round(mergedMinutes(iv) / 6) / 10
  for (const [d, xs] of hrv) well(d).hrvMs = Math.round(xs.reduce((a, x) => a + x, 0) / xs.length)
  return out
}

/** Total minutes covered by possibly overlapping intervals (ms). */
function mergedMinutes(iv: [number, number][]) {
  let total = 0, curS = -Infinity, curE = -Infinity
  for (const [s, e] of [...iv].sort((a, b) => a[0] - b[0])) {
    if (s > curE) { if (curE > curS) total += curE - curS; curS = s; curE = e } else curE = Math.max(curE, e)
  }
  if (curE > curS) total += curE - curS
  return total / 60000
}
