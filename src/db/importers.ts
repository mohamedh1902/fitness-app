// Writes parsed imports into the database. Imports only ever ADD records: nothing that already exists is
// changed. Every record carries the batch id, so a whole import can be undone without touching anything else.
import { db, uid, type ImportBatch } from './db'
import type { Equipment, Exercise, SessionExercise, TemplateExercise, TemplateSet, WorkoutSession, WorkoutTemplate } from '../core/types'
import type { StrongParse, StrongRoutine } from '../core/importers/strong'
import { lbToKg } from '../core/units'
import { minuteKey } from '../services/healthShared'
import type { ActivityDay, CardioSession, FoodEntry, Measurement, WeightEntry, WellnessCheckin } from '../core/types'
import type { HealthParse, HealthWorkout } from '../core/importers/appleHealth'
import type { MfpParse, MfpFood, MfpExercise } from '../core/importers/mfp'

export type ExerciseChoice = { kind: 'existing'; id: string } | { kind: 'new' }

export const equipmentFromName = (name: string): Equipment => {
  const n = name.toLowerCase()
  if (/barbell/.test(n)) return 'barbell'
  if (/dumbbell/.test(n)) return 'dumbbell'
  if (/kettlebell/.test(n)) return 'kettlebell'
  if (/cable/.test(n)) return 'cable'
  if (/smith/.test(n)) return 'smith'
  if (/machine/.test(n)) return 'machine'
  if (/band/.test(n)) return 'band'
  if (/ez ?bar/.test(n)) return 'ez-bar'
  if (/bodyweight|assisted|push ?up|pull ?up|chin ?up|dip/.test(n)) return 'bodyweight'
  return 'other'
}

const sameMinute = (a: number, b: number) => Math.abs(a - b) < 60_000

/** Workouts in the file that are already in the app (same start minute and name). */
export async function strongDuplicates(p: StrongParse): Promise<Set<string>> {
  const lo = Math.min(...p.workouts.map(w => w.startedAt)) - 60_000, hi = Math.max(...p.workouts.map(w => w.startedAt)) + 60_000
  const existing = await db.sessions.filter(s => s.startedAt >= lo && s.startedAt <= hi).toArray()
  const dup = new Set<string>()
  for (const w of p.workouts) if (existing.some(s => sameMinute(s.startedAt, w.startedAt) && s.name.trim().toLowerCase() === w.name.toLowerCase())) dup.add(w.key)
  return dup
}

/** Exercise ids for imported names: the chosen match, an earlier import's custom exercise with the same
 * name, or a new custom exercise that keeps the original name. */
function resolveExercises(names: string[], mapping: Record<string, ExerciseChoice>, lib: Exercise[], now: number, restFor: (n: string) => number | undefined) {
  const ids: Record<string, string> = {}
  const newExercises: Exercise[] = []
  for (const name of names) {
    const c = mapping[name] ?? { kind: 'new' }
    if (c.kind === 'existing' && lib.some(e => e.id === c.id)) { ids[name] = c.id; continue }
    const same = lib.find(e => e.custom && e.name.trim().toLowerCase() === name.toLowerCase()) ?? newExercises.find(e => e.name === name)
    if (same) { ids[name] = same.id; continue }
    const ex: Exercise = { id: `custom-${uid()}`, name, primary: [], secondary: [], equipment: equipmentFromName(name), category: 'imported', instructions: [], mistakes: [], alternatives: [], defaultRestSec: restFor(name) ?? 120, custom: true, createdAt: now }
    newExercises.push(ex); ids[name] = ex.id
  }
  return { ids, newExercises }
}

const fmtDate = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const fmtDur = (m?: number) => m == null ? '' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`

/** Build routines from the most recent session of each chosen Strong workout. Only adds: existing routines
 * are never changed, no programme is started and the schedule isn't touched. */
export function planStrongRoutines(chosen: { routine: StrongRoutine; name: string }[], unit: 'kg' | 'lb', ids: Record<string, string>, batchId: string, now: number): WorkoutTemplate[] {
  return chosen.map(({ routine: r, name }) => {
    const w = r.latest
    const exercises: TemplateExercise[] = w.exercises.map((e, i) => {
      const logged = e.sets.filter(s => !s.empty)
      const empty = e.sets.length - logged.length
      const sets: TemplateSet[] = e.sets.map(s => s.empty
        ? { type: s.type, repMin: 8, repMax: 12 }
        : { type: s.type, repMin: s.reps, repMax: s.reps, targetKg: s.weight > 0 ? Math.round(((s.unit ?? unit) === 'lb' ? lbToKg(s.weight) : s.weight) * 100) / 100 : undefined })
      const notes = [...new Set(e.sets.map(s => s.note).filter(Boolean))]
      if (empty) notes.push(`Strong had ${empty === 1 ? 'a set' : `${empty} sets`} here with no reps or weight logged, so ${empty === 1 ? 'it uses' : 'they use'} 8–12 reps as a placeholder target. Change it to what you plan to do.`)
      return { key: `${i}-${uid()}`, exerciseId: ids[e.name], sets, restSec: e.restSec ?? 120, notes: notes.join(' · ') || undefined }
    })
    const span = r.sessions > 1 ? ` It was logged ${r.sessions} times between ${fmtDate(r.firstDate)} and ${fmtDate(r.lastDate)}.` : ''
    const notes = `From Strong: “${r.sourceName}”, built from your session on ${fmtDate(w.date)} at ${w.time}${w.durationMin ? ` (${fmtDur(w.durationMin)})` : ''}.${span}${w.notes ? `\n${w.notes}` : ''}`
    return { id: uid(), name: name.trim(), notes, exercises, createdAt: now, updatedAt: now, importId: batchId, source: 'strong' }
  })
}

/** Existing routines with the same name (case-insensitive) as a planned one. */
export async function routineNameClashes(names: string[]): Promise<Set<string>> {
  const have = new Set((await db.templates.toArray()).map(t => t.name.trim().toLowerCase()))
  return new Set(names.filter(n => have.has(n.trim().toLowerCase())))
}

export async function applyStrongRoutines(o: { fileName: string; unit: 'kg' | 'lb'; mapping: Record<string, ExerciseChoice>; chosen: { routine: StrongRoutine; name: string }[] }): Promise<ImportBatch> {
  const names = o.chosen.map(c => c.name.trim())
  if (names.some(n => !n)) throw new Error('Every routine needs a name')
  if (new Set(names.map(n => n.toLowerCase())).size !== names.length) throw new Error('Two routines have the same name')
  const clash = await routineNameClashes(names)
  if (clash.size) throw new Error(`You already have a routine called ${[...clash].join(', ')}`)
  const batchId = uid()
  const now = Date.now()
  const lib = await db.exercises.toArray()
  const exNames = [...new Set(o.chosen.flatMap(c => c.routine.latest.exercises.map(e => e.name)))]
  const rest = new Map(o.chosen.flatMap(c => c.routine.latest.exercises.map(e => [e.name, e.restSec] as const)))
  const { ids, newExercises } = resolveExercises(exNames, o.mapping, lib, now, n => rest.get(n))
  const templates = planStrongRoutines(o.chosen, o.unit, ids, batchId, now)
  const batch: ImportBatch = {
    id: batchId, source: 'strong', at: now, fileName: o.fileName,
    counts: { routines: templates.length, exercises: templates.reduce((a, t) => a + t.exercises.length, 0), sets: templates.reduce((a, t) => a + t.exercises.reduce((b, e) => b + e.sets.length, 0), 0), newExercises: newExercises.length },
    ids: { templates: templates.map(t => t.id), exercises: newExercises.map(e => e.id) },
  }
  await db.transaction('rw', db.templates, db.exercises, db.imports, async () => {
    await db.exercises.bulkAdd(newExercises)
    await db.templates.bulkAdd(templates)
    await db.imports.add(batch)
  })
  return batch
}

export async function applyStrong(p: StrongParse, o: { fileName: string; unit: 'kg' | 'lb'; mapping: Record<string, ExerciseChoice>; skip: Set<string> }): Promise<ImportBatch> {
  const batchId = uid()
  const now = Date.now()
  const lib = await db.exercises.toArray()
  const { ids, newExercises } = resolveExercises(p.exerciseNames, o.mapping, lib, now, () => undefined)
  const sessions: WorkoutSession[] = p.workouts.filter(w => !o.skip.has(w.key)).map(w => {
    const exercises: SessionExercise[] = w.exercises.map((e, i) => ({
      key: `${i}-${uid()}`, exerciseId: ids[e.name], restSec: e.restSec ?? 120,
      sets: e.sets.map(s => ({ id: uid(), type: s.type, kg: Math.round(((s.unit ?? o.unit) === 'lb' ? lbToKg(s.weight) : s.weight) * 100) / 100, reps: s.reps, rpe: s.rpe, done: true })),
      notes: [...new Set(e.sets.map(s => s.note).filter(Boolean))].join(' · ') || undefined,
    }))
    return { id: uid(), name: w.name, date: w.date, startedAt: w.startedAt, endedAt: w.durationMin ? w.startedAt + w.durationMin * 60_000 : undefined, status: 'completed', exercises, notes: w.notes, updatedAt: now, source: 'strong', importId: batchId }
  })
  const batch: ImportBatch = {
    id: batchId, source: 'strong', at: now, fileName: o.fileName,
    counts: { workouts: sessions.length, sets: sessions.reduce((a, s) => a + s.exercises.reduce((b, e) => b + e.sets.length, 0), 0), newExercises: newExercises.length, skippedDuplicates: p.workouts.length - sessions.length },
    ids: { sessions: sessions.map(s => s.id), exercises: newExercises.map(e => e.id) },
  }
  await db.transaction('rw', db.sessions, db.exercises, db.imports, async () => {
    await db.exercises.bulkAdd(newExercises)
    await db.sessions.bulkAdd(sessions)
    await db.imports.add(batch)
  })
  return batch
}

/** Remove exactly what one import added. Exercises it created are kept if anything else now uses them. */
export async function undoImport(id: string): Promise<void> {
  const b = await db.imports.get(id)
  if (!b) return
  await db.transaction('rw', [db.sessions, db.exercises, db.entries, db.weights, db.cardio, db.foods, db.templates, db.programmes, db.measurements, db.activity, db.wellness, db.imports], async () => {
    const own = <T extends { importId?: string }>(rows: (T | undefined)[]) => rows.filter((r): r is T => !!r && r.importId === id)
    if (b.ids.sessions?.length) await db.sessions.bulkDelete(own(await db.sessions.bulkGet(b.ids.sessions)).map(s => s.id))
    if (b.ids.entries?.length) await db.entries.bulkDelete(own(await db.entries.bulkGet(b.ids.entries)).map(s => s.id))
    if (b.ids.weights?.length) await db.weights.bulkDelete(own(await db.weights.bulkGet(b.ids.weights)).map(s => s.id))
    if (b.ids.cardio?.length) await db.cardio.bulkDelete((await db.cardio.bulkGet(b.ids.cardio)).filter(c => c && c.externalId?.startsWith(`${id}:`)).map(c => c!.id))
    if (b.ids.activity?.length) await db.activity.bulkDelete(own(await db.activity.bulkGet(b.ids.activity)).map(a => a.date))
    if (b.ids.wellness?.length) await db.wellness.bulkDelete(own(await db.wellness.bulkGet(b.ids.wellness)).map(w => w.date))
    if (b.ids.measurements?.length) await db.measurements.bulkDelete(b.ids.measurements)
    if (b.ids.templates?.length) {
      // a routine the user has edited since the import is theirs now: keep it
      // any id a programme refers to (schedule or day list) keeps that routine
      const inProgramme = new Set((await db.programmes.toArray()).flatMap(pr => JSON.stringify(pr).match(/"[^"]+"/g) ?? []).map(x => x.slice(1, -1)))
      const mine = own(await db.templates.bulkGet(b.ids.templates)).filter(t => t.updatedAt === t.createdAt && !inProgramme.has(t.id))
      await db.templates.bulkDelete(mine.map(t => t.id))
    }
    if (b.ids.exercises?.length) {
      const used = new Set<string>()
      for (const s of await db.sessions.toArray()) for (const e of s.exercises) used.add(e.exerciseId)
      for (const t of await db.templates.toArray()) for (const e of t.exercises) used.add(e.exerciseId)
      await db.exercises.bulkDelete(b.ids.exercises.filter(x => !used.has(x)))
    }
    if (b.ids.foods?.length) {
      const used = new Set((await db.entries.toArray()).map(e => e.foodId))
      await db.foods.bulkDelete(b.ids.foods.filter(x => !used.has(x)))
    }
    await db.imports.delete(id)
  })
}

// ── MyFitnessPal


export type MfpWeightUnit = 'kg' | 'lb' | 'st'
export const mfpToKg = (v: number, u: MfpWeightUnit) => Math.round((u === 'kg' ? v : lbToKg(u === 'st' ? v * 14 : v)) * 100) / 100
const foodKey = (date: string, meal: string, name: string, kcal: number) => `${date}|${meal}|${name.trim().toLowerCase()}|${Math.round(kcal)}`
const exKey = (e: MfpExercise) => `mfp:${e.date}|${e.name.toLowerCase()}|${e.minutes ?? ''}`
export const isStrengthRow = (e: MfpExercise) => !!e.strengthDetail || /strength/i.test(e.type)

export function cardioType(name: string): CardioSession['type'] {
  const n = name.toLowerCase()
  if (/run|jog/.test(n)) return 'run'
  if (/walk|hike/.test(n)) return 'walk'
  if (/cycl|bike|biking|spin/.test(n)) return 'cycle'
  if (/swim/.test(n)) return 'swim'
  if (/row/.test(n)) return 'row'
  if (/elliptical|cross ?trainer/.test(n)) return 'elliptical'
  if (/hiit|interval|circuit/.test(n)) return 'hiit'
  if (/football|tennis|squash|basketball|badminton|golf|netball|rugby|cricket|sport/.test(n)) return 'sport'
  return 'other'
}

export interface MfpPlan { foods: MfpFood[]; dupFoods: number; weights: MfpParse['weights']; dupWeights: number; measurements: MfpParse['measurements']; dupMeasurements: number; cardio: MfpExercise[]; dupCardio: number; strengthRows: number }

/** Work out what is new, so nothing already in the app is added twice. */
export async function planMfp(p: MfpParse): Promise<MfpPlan> {
  const dates = [...new Set([...p.foods.map(f => f.date), ...p.weights.map(w => w.date), ...p.measurements.map(m => m.date), ...p.exercises.map(e => e.date)])]
  const [entries, weights, meas, cardio] = await Promise.all([
    db.entries.where('date').anyOf(dates).toArray(), db.weights.where('date').anyOf(dates).toArray(),
    db.measurements.where('date').anyOf(dates).toArray(), db.cardio.where('date').anyOf(dates).toArray(),
  ])
  const haveFood = new Set(entries.map(e => foodKey(e.date, e.meal, e.name, e.nutrients.kcal)))
  const haveW = new Set(weights.map(w => w.date))
  const haveM = new Set(meas.map(m => `${m.date}|${m.site.toLowerCase()}`))
  const haveC = new Set(cardio.map(c => c.externalId?.replace(/^[^:]*:(?=mfp:)/, '')).filter(Boolean))
  const foods = p.foods.filter(f => !haveFood.has(foodKey(f.date, f.slot, f.name, f.nutrients.kcal)))
  const ws = p.weights.filter(w => !haveW.has(w.date))
  const ms = p.measurements.filter(m => !haveM.has(`${m.date}|${m.site.toLowerCase()}`))
  const strength = p.exercises.filter(isStrengthRow)
  const cardioRows = p.exercises.filter(e => !isStrengthRow(e))
  const cs = cardioRows.filter(e => !haveC.has(exKey(e)))
  return { foods, dupFoods: p.foods.length - foods.length, weights: ws, dupWeights: p.weights.length - ws.length, measurements: ms, dupMeasurements: p.measurements.length - ms.length, cardio: cs, dupCardio: cardioRows.length - cs.length, strengthRows: strength.length }
}

export async function applyMfp(plan: MfpPlan, o: { fileName: string; weightUnit: MfpWeightUnit; lengthUnit: 'cm' | 'in'; include: { foods: boolean; weights: boolean; measurements: boolean; cardio: boolean } }): Promise<ImportBatch> {
  const batchId = uid(), now = Date.now()
  const entries: FoodEntry[] = o.include.foods ? plan.foods.map(f => ({
    id: uid(), date: f.date, meal: f.slot, name: f.name, grams: 0, servingLabel: f.quantity ? `${f.quantity} (MyFitnessPal)` : f.kind === 'meal-total' ? `MyFitnessPal ${f.mealName} total` : 'MyFitnessPal entry',
    servingGrams: 0, servingCount: 1, basis: 'g', nutrients: f.nutrients, estimated: false, source: 'mfp', loggedAt: now, importId: batchId, updatedAt: now,
  })) : []
  const weights: WeightEntry[] = o.include.weights ? plan.weights.map(w => ({ id: uid(), date: w.date, at: new Date(`${w.date}T08:00:00`).getTime(), kg: mfpToKg(w.value, o.weightUnit), note: 'Imported from MyFitnessPal', importId: batchId })) : []
  const measurements: Measurement[] = o.include.measurements ? plan.measurements.map(m => ({ id: uid(), date: m.date, site: m.site, cm: Math.round((o.lengthUnit === 'in' ? m.value * 2.54 : m.value) * 10) / 10 })) : []
  const cardio: CardioSession[] = o.include.cardio ? plan.cardio.filter(e => (e.minutes ?? 0) > 0 || (e.kcal ?? 0) > 0).map(e => ({
    id: uid(), date: e.date, type: cardioType(e.name), durationMin: Math.round(e.minutes ?? 0), kcal: e.kcal, source: 'mfp', externalId: `${batchId}:${exKey(e)}`, notes: e.name, createdAt: now,
  })) : []
  const batch: ImportBatch = {
    id: batchId, source: 'mfp', at: now, fileName: o.fileName,
    counts: { foodEntries: entries.length, weights: weights.length, measurements: measurements.length, cardio: cardio.length, skippedDuplicates: plan.dupFoods + plan.dupWeights + plan.dupMeasurements + plan.dupCardio },
    ids: { entries: entries.map(e => e.id), weights: weights.map(w => w.id), measurements: measurements.map(m => m.id), cardio: cardio.map(c => c.id) },
  }
  await db.transaction('rw', [db.entries, db.weights, db.measurements, db.cardio, db.imports], async () => {
    await db.entries.bulkAdd(entries); await db.weights.bulkAdd(weights); await db.measurements.bulkAdd(measurements); await db.cardio.bulkAdd(cardio)
    await db.imports.add(batch)
  })
  return batch
}

// ── Apple Health (and anything synced into it, such as Fitbit via the Google Health app)

export interface HealthPlan { activity: ActivityDay[]; wellness: WellnessCheckin[]; weights: HealthParse['weights']; cardio: HealthWorkout[]; dup: { activity: number; wellness: number; weights: number; cardio: number } }
const ahKey = (w: HealthWorkout) => { const ms = Date.parse(w.startedAt.replace(' ', 'T').replace(' ', '')); return `ah:${Number.isFinite(ms) ? minuteKey(ms) : w.startedAt.slice(0, 16)}|${w.type}` }

export async function planHealth(p: HealthParse, sinceDate?: string): Promise<HealthPlan> {
  const keep = (d: string) => !sinceDate || d >= sinceDate
  const days = Object.entries(p.days).filter(([d]) => keep(d))
  const [act, well, ws, cardio] = await Promise.all([db.activity.toArray(), db.wellness.toArray(), db.weights.toArray(), db.cardio.toArray()])
  const haveA = new Set(act.map(a => a.date)), haveW = new Set(well.map(w => w.date)), haveKg = new Set(ws.map(w => w.date))
  const haveC = new Set(cardio.map(c => c.externalId?.replace(/^[^:]*:(?=ah:)/, '')).filter(Boolean))
  const now = Date.now()
  const actRows = days.filter(([, d]) => d.steps != null || d.activeKcal != null || d.distanceKm != null)
  const wellRows = days.filter(([, d]) => d.sleepHours != null || d.restingHr != null || d.hrvMs != null)
  const activity: ActivityDay[] = actRows.filter(([d]) => !haveA.has(d)).map(([date, d]) => ({ date, steps: d.steps, distanceKm: d.distanceKm, activeKcal: d.activeKcal, source: 'apple-health', updatedAt: now }))
  const wellness: WellnessCheckin[] = wellRows.filter(([d]) => !haveW.has(d)).map(([date, d]) => ({ date, sleepHours: d.sleepHours, restingHr: d.restingHr, hrvMs: d.hrvMs, updatedAt: now }))
  const weights = p.weights.filter(w => keep(w.date) && !haveKg.has(w.date))
  const wk = p.workouts.filter(w => keep(w.date))
  const cardioNew = wk.filter(w => !haveC.has(ahKey(w)))
  return { activity, wellness, weights, cardio: cardioNew, dup: { activity: actRows.length - activity.length, wellness: wellRows.length - wellness.length, weights: p.weights.filter(w => keep(w.date)).length - weights.length, cardio: wk.length - cardioNew.length } }
}

export async function applyHealth(plan: HealthPlan, o: { fileName: string; include: { activity: boolean; wellness: boolean; weights: boolean; cardio: boolean } }): Promise<ImportBatch> {
  const batchId = uid(), now = Date.now()
  const activity = o.include.activity ? plan.activity.map(a => ({ ...a, importId: batchId })) : []
  const wellness = o.include.wellness ? plan.wellness.map(w => ({ ...w, importId: batchId })) : []
  const weights: WeightEntry[] = o.include.weights ? plan.weights.map(w => ({ id: uid(), date: w.date, at: Date.parse(w.at.replace(' ', 'T').replace(' ', '')) || now, kg: w.kg, note: 'Imported from Apple Health', importId: batchId })) : []
  const cardio: CardioSession[] = o.include.cardio ? plan.cardio.map(w => ({ id: uid(), date: w.date, type: w.type, durationMin: w.durationMin, distanceKm: w.distanceKm, kcal: w.kcal, source: 'apple-health', externalId: `${batchId}:${ahKey(w)}`, notes: `${w.rawType} (${w.source})`, createdAt: now })) : []
  const batch: ImportBatch = {
    id: batchId, source: 'apple-health', at: now, fileName: o.fileName,
    counts: { activityDays: activity.length, wellnessDays: wellness.length, weights: weights.length, cardio: cardio.length },
    ids: { activity: activity.map(a => a.date), wellness: wellness.map(w => w.date), weights: weights.map(w => w.id), cardio: cardio.map(c => c.id) },
  }
  await db.transaction('rw', [db.activity, db.wellness, db.weights, db.cardio, db.imports], async () => {
    await db.activity.bulkAdd(activity); await db.wellness.bulkAdd(wellness); await db.weights.bulkAdd(weights); await db.cardio.bulkAdd(cardio)
    await db.imports.add(batch)
  })
  return batch
}
