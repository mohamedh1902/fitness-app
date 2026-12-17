// Live Apple Health sync for the native iPhone build (Capacitor + HealthKit). In the web app this module
// reports "not available" and the export-file import is used instead.
// Daily totals come from HealthKit's statistics queries, which merge overlapping sources (iPhone, Watch,
// Fitbit via Google Health) the same way the Health app does. Rules: never overwrite what you entered
// yourself; synced rows are marked so they can be refreshed (today's steps keep growing) or removed.
import { Capacitor } from '@capacitor/core'
import { db, uid } from '../db/db'
import { dateKey, addDays } from '../core/dates'
import type { CardioSession, HealthWellnessField, WellnessCheckin } from '../core/types'
import { cardioTypeFromHK, minuteKey } from './healthShared'

export const SYNC_ID = 'apple-health-sync' // importId on rows written by live sync
export const isNativeIOS = () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios'

type HealthMod = typeof import('@capgo/capacitor-health')
const load = (): Promise<HealthMod> => import('@capgo/capacitor-health')

const READ = ['steps', 'distance', 'calories', 'restingHeartRate', 'heartRateVariability', 'weight', 'sleep', 'workouts'] as const

export async function healthAvailable(): Promise<{ ok: boolean; reason?: string }> {
  if (!isNativeIOS()) return { ok: false, reason: 'Apple Health can only be read by the iPhone app build, not the web app.' }
  try { const { Health } = await load(); const r = await Health.isAvailable(); return { ok: r.available, reason: r.reason } }
  catch (e) { return { ok: false, reason: (e as Error).message } }
}

/** Shows Apple's permission sheet (first time only; later changes are made in the Health app). */
export async function connectHealth() {
  const { Health } = await load()
  return Health.requestAuthorization({ read: [...READ] as never })
}

export interface SyncResult { days: number; weights: number; workouts: number; sleepDays: number; at: number }

export async function syncHealth(timeZone: string, days = 14): Promise<SyncResult> {
  const { Health } = await load()
  const end = new Date(), start = new Date(addDays(dateKey(end, timeZone), -(days - 1)) + 'T00:00:00')
  const range = { startDate: start.toISOString(), endDate: end.toISOString() }
  const day = (iso: string) => dateKey(new Date(iso), timeZone)
  const agg = async (dataType: string, aggregation: 'sum' | 'average') => {
    try { return (await Health.queryAggregated({ dataType: dataType as never, ...range, bucket: 'day', aggregation })).samples } catch { return [] }
  }
  const samples = async (dataType: string) => { try { return (await Health.readSamples({ dataType: dataType as never, ...range, limit: 5000 })).samples } catch { return [] } }

  const [steps, dist, kcal, rhr, hrv, weights, sleep] = await Promise.all([
    agg('steps', 'sum'), agg('distance', 'sum'), agg('calories', 'sum'), agg('restingHeartRate', 'average'), samples('heartRateVariability'), samples('weight'), samples('sleep'),
  ])
  let workouts: Awaited<ReturnType<typeof Health.queryWorkouts>>['workouts'] = []
  try { workouts = (await Health.queryWorkouts({ ...range, limit: 200 })).workouts } catch { /* not authorised */ }

  // ---- activity (steps, distance, active energy) per day
  const act = new Map<string, { steps?: number; distanceKm?: number; activeKcal?: number }>()
  const put = (iso: string, f: (r: { steps?: number; distanceKm?: number; activeKcal?: number }) => void) => { const d = day(iso); const r = act.get(d) ?? {}; f(r); act.set(d, r) }
  for (const s of steps) if (s.value > 0) put(s.startDate, r => { r.steps = Math.round(s.value) })
  for (const s of dist) if (s.value > 0) put(s.startDate, r => { r.distanceKm = Math.round((s.unit === 'meter' ? s.value / 1000 : s.value) * 100) / 100 })
  for (const s of kcal) if (s.value > 0) put(s.startDate, r => { r.activeKcal = Math.round(s.value) })
  const now = Date.now()
  const changedDays = await writeActivity(act)

  // ---- sleep (asleep time, credited to the morning you wake), resting HR, HRV
  const well = new Map<string, Partial<WellnessCheckin>>()
  const sleepBy = new Map<string, number>()
  for (const s of sleep) {
    const asleep = s.sleepState ? ['asleep', 'rem', 'deep', 'light'].includes(s.sleepState) : true
    if (!asleep) continue
    const mins = (Date.parse(s.endDate) - Date.parse(s.startDate)) / 60000
    if (mins > 0 && mins < 24 * 60) sleepBy.set(day(s.endDate), (sleepBy.get(day(s.endDate)) ?? 0) + mins)
  }
  for (const [d, m] of sleepBy) well.set(d, { ...well.get(d), sleepHours: Math.round(m / 6) / 10 })
  for (const s of rhr) if (s.value > 0) { const d = day(s.startDate); well.set(d, { ...well.get(d), restingHr: Math.round(s.value) }) }
  const hrvBy = new Map<string, number[]>()
  for (const s of hrv) hrvBy.set(day(s.startDate), [...(hrvBy.get(day(s.startDate)) ?? []), s.value])
  for (const [d, xs] of hrvBy) well.set(d, { ...well.get(d), hrvMs: Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) })
  await writeWellness(well)

  // ---- weight: first reading of each day, only on days without a weigh-in
  const firstW = new Map<string, { kg: number; at: number }>()
  for (const w of weights) {
    const kg = w.unit === 'gram' ? w.value / 1000 : w.value, at = Date.parse(w.startDate), d = day(w.startDate)
    if (kg > 20 && kg < 400 && (!firstW.has(d) || at < firstW.get(d)!.at)) firstW.set(d, { kg: Math.round(kg * 100) / 100, at })
  }
  const addedW = await writeWeights(firstW)

  // ---- cardio workouts (strength sessions have no sets in Health, so they're left out)
  const existing = new Set((await db.cardio.toArray()).map(c => c.externalId?.replace(/^[^:]*:(?=ah:)/, '')))
  let addedC = 0
  for (const w of workouts) {
    const type = cardioTypeFromHK(w.workoutType)
    if (!type) continue
    const key = `ah:${minuteKey(Date.parse(w.startDate))}|${type}`
    if (existing.has(key)) continue
    existing.add(key)
    const c: CardioSession = { id: uid(), date: day(w.startDate), type, durationMin: Math.round(w.duration / 60), distanceKm: w.totalDistance ? Math.round(w.totalDistance / 10) / 100 : undefined, kcal: w.totalEnergyBurned ? Math.round(w.totalEnergyBurned) : undefined, source: 'apple-health', externalId: `${SYNC_ID}:${key}`, notes: `${w.workoutType}${w.sourceName ? ` (${w.sourceName})` : ''}`, createdAt: now }
    await db.cardio.add(c); addedC++
  }
  const r = { days: changedDays, weights: addedW, workouts: addedC, sleepDays: sleepBy.size, at: now }
  localStorage.setItem('health-sync:last', JSON.stringify(r))
  return r
}

// ---- shared writers (also used by the Shortcuts sync). Rules: your own entries are never overwritten.

/** `at`: when the data was read from Apple Health. Data read earlier never replaces data read later. */
export async function writeActivity(act: Map<string, { steps?: number; distanceKm?: number; activeKcal?: number }>, at = Date.now()) {
  let n = 0
  for (const [date, v] of act) {
    const cur = await db.activity.get(date)
    if (cur && cur.source !== 'apple-health') continue // something you entered yourself wins
    if (cur && cur.updatedAt > at) continue // a newer reading is already here
    // each run sends whole-day totals, so a repeat run replaces the day rather than adding to it; unchanged days aren't rewritten
    if (cur && (Object.keys(v) as (keyof typeof v)[]).every(k => cur[k] === v[k])) continue
    await db.activity.put({ ...(cur ?? {}), date, ...v, source: 'apple-health', updatedAt: at, importId: cur?.importId ?? SYNC_ID }); n++
  }
  return n
}

export async function writeWellness(well: Map<string, Partial<WellnessCheckin>>) {
  let n = 0; const now = Date.now()
  const FIELDS: HealthWellnessField[] = ['sleepHours', 'restingHr', 'hrvMs']
  for (const [date, v] of well) {
    const got = FIELDS.filter(k => v[k] != null)
    if (!got.length) continue
    const cur = await db.wellness.get(date)
    if (!cur) { await db.wellness.put({ date, ...pick(v, got), healthFields: got, updatedAt: now, importId: SYNC_ID }); n++; continue }
    // a value from an earlier run is replaced by the latest one (each run sends whole-night / whole-day figures,
    // so repeat runs never add up); a value you typed yourself is kept
    const fromHealth = new Set(cur.healthFields ?? (cur.importId === SYNC_ID ? FIELDS : []))
    const patch: Partial<WellnessCheckin> = {}
    for (const k of got) if ((cur[k] == null || fromHealth.has(k)) && cur[k] !== v[k]) { patch[k] = v[k]; fromHealth.add(k) }
    if (Object.keys(patch).length) { await db.wellness.update(date, { ...patch, healthFields: FIELDS.filter(k => fromHealth.has(k)), updatedAt: now }); n++ }
  }
  return n
}

const pick = <T extends object, K extends keyof T>(o: T, ks: K[]) => Object.fromEntries(ks.map(k => [k, o[k]])) as Pick<T, K>

export async function writeWeights(firstW: Map<string, { kg: number; at: number }>) {
  let n = 0
  for (const [date, w] of firstW) {
    if (await db.weights.where('date').equals(date).count()) continue
    await db.weights.add({ id: uid(), date, at: w.at, kg: w.kg, note: 'From Apple Health', importId: SYNC_ID }); n++
  }
  return n
}

export const lastSync = (): SyncResult | undefined => { try { return JSON.parse(localStorage.getItem('health-sync:last') ?? 'null') ?? undefined } catch { return undefined } }

/** Removes everything live sync wrote (the Health app keeps its own copy). */
export async function removeSynced() {
  await db.transaction('rw', [db.activity, db.wellness, db.weights, db.cardio], async () => {
    await db.activity.filter(a => a.importId === SYNC_ID).delete()
    await db.wellness.filter(w => w.importId === SYNC_ID).delete()
    await db.weights.filter(w => w.importId === SYNC_ID).delete()
    await db.cardio.filter(c => !!c.externalId?.startsWith(`${SYNC_ID}:`)).delete()
  })
  localStorage.removeItem('health-sync:last')
}
