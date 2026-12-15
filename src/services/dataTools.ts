// Read-only views over the user's on-device data. Used by the AI coach (as tools) and by the
// offline quick answers. Every value returned comes from stored data; nothing is invented.
import { db } from '../db/db'
import { addDays, dateKey, weekday, type DateKey } from '../core/dates'
import { sum, roundNutrients } from '../core/nutrition'
import { computeTargets } from '../core/targets'
import { intakeDays, getProfile, recentFoods } from '../db/repo'
import { e1rmHistory, exerciseRecords, lastPerformance, muscleSets, sessionStats, trainingInsights } from '../core/workout'
import { readiness } from '../core/wellness'
import { weightStats } from '../core/trend'

async function lib() { return new Map((await db.exercises.toArray()).map(e => [e.id, e])) }
async function todayKey() { const p = await getProfile(); return dateKey(new Date(), p.timeZone) }

export async function findExercise(name: string) {
  const all = await db.exercises.toArray()
  const n = name.toLowerCase().trim()
  return all.find(e => e.name.toLowerCase() === n) ?? all.find(e => e.name.toLowerCase().includes(n)) ?? all.find(e => n.split(/\s+/).every(w => e.name.toLowerCase().includes(w)))
}

export const tools = {
  async today_overview() {
    const today = await todayKey()
    const p = await getProfile()
    const entries = await db.entries.where('date').equals(today).toArray()
    const n = roundNutrients(sum(entries.map(e => e.nutrients)))
    const t = computeTargets(p, await db.weights.toArray(), await intakeDays(addDays(today, -120), today), today)
    const water = (await db.water.where('date').equals(today).toArray()).reduce((a, w) => a + w.ml, 0)
    const act = await db.activity.get(today)
    const prog = await db.programmes.filter(x => x.active).first()
    const tplId = prog?.schedule[weekday(today)]
    const tpl = tplId ? await db.templates.get(tplId) : undefined
    return {
      date: today, eaten: n, targets: { kcal: t.calories, protein: t.macros.protein, carbs: t.macros.carbs, fat: t.macros.fat, fibre: t.macros.fibre },
      remaining: { kcal: Math.round(t.calories - n.kcal), protein: Math.round(t.macros.protein - n.protein), carbs: Math.round(t.macros.carbs - n.carbs), fat: Math.round(t.macros.fat - n.fat) },
      entriesLogged: entries.length, waterMl: water, steps: act?.steps ?? null, stepGoal: p.stepGoal,
      scheduledWorkout: tpl?.name ?? null, dietaryPreferences: p.dietary, goal: p.goal,
    }
  },
  async nutrition_range({ days = 7 }: { days?: number }) {
    const today = await todayKey()
    const from = addDays(today, -(days - 1))
    const rows = await db.entries.where('date').between(from, today, true, true).toArray()
    const byDay = new Map<string, typeof rows>()
    for (const r of rows) byDay.set(r.date, [...(byDay.get(r.date) ?? []), r])
    const daily = [...byDay.entries()].sort().map(([date, es]) => ({ date, ...roundNutrients(sum(es.map(e => e.nutrients))) }))
    const avg = daily.length ? roundNutrients({ kcal: daily.reduce((a, d) => a + d.kcal, 0) / daily.length, protein: daily.reduce((a, d) => a + d.protein, 0) / daily.length, carbs: daily.reduce((a, d) => a + d.carbs, 0) / daily.length, fat: daily.reduce((a, d) => a + d.fat, 0) / daily.length, fibre: daily.reduce((a, d) => a + (d.fibre ?? 0), 0) / daily.length }) : null
    return { from, to: today, daysWithFood: daily.length, daysInRange: days, averagePerLoggedDay: avg, daily }
  },
  async frequent_foods({ limit = 10 }: { limit?: number }) {
    const r = await recentFoods(200, 90)
    return r.sort((a, b) => b.count - a.count).slice(0, limit).map(x => ({ name: x.entry.name, brand: x.entry.brand, timesLogged: x.count, typicalServing: `${x.entry.servingCount} × ${x.entry.servingLabel}` }))
  },
  async weight_and_expenditure() {
    const today = await todayKey()
    const p = await getProfile()
    const weights = await db.weights.toArray()
    const t = computeTargets(p, weights, await intakeDays(addDays(today, -120), today), today)
    const st = weightStats(weights, today)
    const e = t.expenditure
    const series = e?.series ?? []
    const fourWeeksAgo = series.find(s => s.date === addDays(today, -28))
    return {
      latestWeighInKg: st.latest?.kg ?? null, latestDate: st.latest?.date ?? null, trendWeightKg: st.trend ?? null, avg7Kg: st.avg7 ?? null,
      trendChangeLast7DaysKg: st.weekChangeKg ?? null, ratePerWeekKg_last3Weeks: st.weeklyRateKg ?? null, goalRatePerWeekKg: p.rateKgPerWeek, goalWeightKg: p.goalWeightKg ?? null,
      expenditureEstimate: e ? { kcalPerDay: e.estimate, confidence: e.confidence, startingFormulaEstimate: e.prior, fourWeeksAgo: fourWeeksAgo ? Math.round(fourWeeksAgo.estimate) : null, window: e.window ?? null, needs: e.needs } : null,
      calorieTarget: t.calories, bmr: t.bmr ? Math.round(t.bmr.value) : null, missingProfile: t.missing,
      method: 'Trend = time-aware exponential moving average of daily weights (alpha 0.1). Expenditure = average intake minus weight-change slope × 7700 kcal/kg over a 28-day window, blended slowly into the running estimate.',
    }
  },
  async training_overview({ days = 28 }: { days?: number }) {
    const today = await todayKey()
    const l = await lib()
    const sessions = await db.sessions.where('status').equals('completed').toArray()
    const recent = sessions.filter(s => s.date > addDays(today, -days)).sort((a, b) => b.startedAt - a.startedAt)
    const ms = muscleSets(sessions, l, addDays(today, -6), today)
    return {
      sessionsInPeriod: recent.length, periodDays: days,
      sessions: recent.slice(0, 12).map(s => ({ date: s.date, name: s.name, ...sessionStats(s, l), exercises: s.exercises.map(e => l.get(e.exerciseId)?.name ?? e.exerciseId) })),
      hardSetsPerMuscleLast7Days: Object.fromEntries([...ms.entries()].map(([k, v]) => [k, Math.round(v * 10) / 10])),
      insights: trainingInsights(sessions, l, today).map(i => i.text),
    }
  },
  async exercise_history({ exercise }: { exercise: string }) {
    const ex = await findExercise(exercise)
    if (!ex) return { error: `No exercise called "${exercise}" in the library.` }
    const sessions = await db.sessions.where('status').equals('completed').toArray()
    const last = lastPerformance(ex.id, sessions)
    const rec = exerciseRecords(ex.id, sessions)
    const hist = e1rmHistory(ex.id, sessions)
    return {
      exercise: ex.name, sessionsLogged: hist.length,
      lastTime: last ? { date: last.session.date, sets: last.sets.map(s => `${s.kg} kg × ${s.reps}${s.type === 'warmup' ? ' (warm-up)' : ''}`) } : null,
      records: { heaviestKg: rec.heaviest?.kg ?? null, bestE1rmKg: rec.bestE1rm?.e1rm ? Math.round(rec.bestE1rm.e1rm * 10) / 10 : null, bestSet: rec.bestSetVolume ? `${rec.bestSetVolume.kg} kg × ${rec.bestSetVolume.reps}` : null },
      e1rmHistory: hist.slice(-12).map(h => ({ date: h.date, e1rmKg: Math.round(h.e1rm * 10) / 10, topKg: h.topKg })),
      alternatives: (await db.exercises.bulkGet(ex.alternatives)).filter(Boolean).map(a => a!.name),
      primaryMuscles: ex.primary, equipment: ex.equipment,
    }
  },
  async wellness_recent({ days = 14 }: { days?: number }) {
    const today = await todayKey()
    const rows = await db.wellness.where('date').between(addDays(today, -(days - 1)), today, true, true).toArray()
    const r = readiness(today, await db.wellness.where('date').between(addDays(today, -15), today, true, true).toArray())
    const act = await db.activity.where('date').between(addDays(today, -(days - 1)), today, true, true).toArray()
    return { checkins: rows, readinessToday: r.score ?? null, readinessNotes: r.notes, activity: act.map(a => ({ date: a.date, steps: a.steps, km: a.distanceKm })), note: 'Readiness is a wellness estimate from self-reported check-ins, not a clinical measure.' }
  },
}

export type ToolName = keyof typeof tools

export const TOOL_DEFS: { name: ToolName; description: string; input_schema: Record<string, unknown> }[] = [
  { name: 'today_overview', description: "Today's food totals, targets, remaining calories/macros, water, steps, scheduled workout, dietary preferences.", input_schema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'nutrition_range', description: 'Daily calorie and macro totals for the last N days and the average per logged day.', input_schema: { type: 'object', properties: { days: { type: 'integer', minimum: 1, maximum: 365 } }, additionalProperties: false } },
  { name: 'frequent_foods', description: 'Foods logged most often in the last 90 days.', input_schema: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 50 } }, additionalProperties: false } },
  { name: 'weight_and_expenditure', description: 'Scale weight, trend weight, rate of change, adaptive expenditure estimate with confidence, calorie target and the method used.', input_schema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'training_overview', description: 'Recent workouts, volume, hard sets per muscle in the last 7 days, and data-driven training insights.', input_schema: { type: 'object', properties: { days: { type: 'integer', minimum: 7, maximum: 365 } }, additionalProperties: false } },
  { name: 'exercise_history', description: 'Last performance, records, estimated 1RM history and alternatives for one exercise.', input_schema: { type: 'object', properties: { exercise: { type: 'string' } }, required: ['exercise'], additionalProperties: false } },
  { name: 'wellness_recent', description: 'Recent sleep, resting heart rate, HRV, subjective check-ins, readiness estimate and daily steps.', input_schema: { type: 'object', properties: { days: { type: 'integer', minimum: 1, maximum: 90 } }, additionalProperties: false } },
]

export async function runTool(name: string, input: Record<string, unknown>) {
  const fn = (tools as unknown as Record<string, (i: Record<string, unknown>) => Promise<unknown>>)[name]
  if (!fn) return { error: `Unknown tool ${name}` }
  return fn(input ?? {})
}

export type { DateKey }
