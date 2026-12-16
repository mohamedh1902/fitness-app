import { addDays, daysBetween, startOfWeek, type DateKey } from './dates'
import type { Progression, Exercise, LoggedSet, Muscle, SessionExercise, TemplateSet, WorkoutSession } from './types'

/** Sets that count for volume, PRs and progression (warm-ups excluded). */
export const isWorkSet = (s: LoggedSet) => s.done && s.type !== 'warmup' && s.reps > 0

/** Epley estimate. Only trustworthy up to ~12 reps; beyond that, returns undefined. */
export function e1rm(kg: number, reps: number): number | undefined {
  if (!(kg > 0) || !(reps > 0)) return undefined
  if (reps === 1) return kg
  if (reps > 12) return undefined
  return kg * (1 + reps / 30)
}

/** Volume load = Σ load × reps over completed working sets. For bodyweight moves the
 * load is bodyweight + added load when bodyweight is known. */
export function setLoad(s: LoggedSet, ex?: Pick<Exercise, 'bodyweight'>, bodyweightKg?: number): number {
  return (ex?.bodyweight && bodyweightKg ? bodyweightKg + s.kg : s.kg)
}

export function exerciseVolume(se: SessionExercise, ex?: Pick<Exercise, 'bodyweight'>, bw?: number): number {
  return se.sets.filter(isWorkSet).reduce((a, s) => a + setLoad(s, ex, bw) * s.reps, 0)
}

export function sessionStats(s: WorkoutSession, lib: Map<string, Exercise>) {
  let volume = 0, sets = 0, reps = 0
  for (const se of s.exercises) {
    const ex = lib.get(se.exerciseId)
    volume += exerciseVolume(se, ex, s.bodyweightKg)
    for (const st of se.sets.filter(isWorkSet)) { sets++; reps += st.reps }
  }
  const durationMin = s.endedAt ? Math.round((s.endedAt - s.startedAt) / 60000) : undefined
  return { volume, sets, reps, durationMin }
}

export interface BestSet { kg: number; reps: number; e1rm?: number; date: DateKey; sessionId: string }

export interface ExerciseRecords {
  heaviest?: BestSet
  bestE1rm?: BestSet
  mostReps?: BestSet
  bestSetVolume?: BestSet
  bestSessionVolume?: { volume: number; date: DateKey; sessionId: string }
  repsAtWeight: Map<number, BestSet> // most reps achieved at each load
}

export function exerciseRecords(exerciseId: string, sessions: WorkoutSession[]): ExerciseRecords {
  const r: ExerciseRecords = { repsAtWeight: new Map() }
  const sorted = [...sessions].filter(s => s.status === 'completed').sort((a, b) => a.startedAt - b.startedAt)
  for (const s of sorted) {
    let sessVol = 0
    for (const se of s.exercises.filter(e => e.exerciseId === exerciseId)) {
      for (const st of se.sets.filter(isWorkSet)) {
        const b: BestSet = { kg: st.kg, reps: st.reps, e1rm: e1rm(st.kg, st.reps), date: s.date, sessionId: s.id }
        sessVol += st.kg * st.reps
        if (!r.heaviest || st.kg > r.heaviest.kg || (st.kg === r.heaviest.kg && st.reps > r.heaviest.reps)) r.heaviest = b
        if (b.e1rm != null && (!r.bestE1rm || b.e1rm > (r.bestE1rm.e1rm ?? 0))) r.bestE1rm = b
        if (!r.mostReps || st.reps > r.mostReps.reps) r.mostReps = b
        if (!r.bestSetVolume || st.kg * st.reps > r.bestSetVolume.kg * r.bestSetVolume.reps) r.bestSetVolume = b
        const at = r.repsAtWeight.get(st.kg)
        if (!at || st.reps > at.reps) r.repsAtWeight.set(st.kg, b)
      }
    }
    if (sessVol > 0 && (!r.bestSessionVolume || sessVol > r.bestSessionVolume.volume)) r.bestSessionVolume = { volume: sessVol, date: s.date, sessionId: s.id }
  }
  return r
}

export type PrKind = 'weight' | 'e1rm' | 'reps' | 'set-volume' | 'session-volume'
export interface PrHit { exerciseId: string; kind: PrKind; value: number; setId?: string; label: string }

/** PRs achieved in `session` compared with all earlier completed sessions. First-ever performances are not PRs. */
export function detectPrs(session: WorkoutSession, history: WorkoutSession[]): PrHit[] {
  const prior = history.filter(h => h.id !== session.id && h.status === 'completed' && h.startedAt < session.startedAt)
  const hits: PrHit[] = []
  const ids = [...new Set(session.exercises.map(e => e.exerciseId))]
  for (const id of ids) {
    const before = exerciseRecords(id, prior)
    if (!before.heaviest) continue
    const sets = session.exercises.filter(e => e.exerciseId === id).flatMap(e => e.sets.filter(isWorkSet))
    if (!sets.length) continue
    const top = sets.reduce((a, s) => (s.kg > a.kg || (s.kg === a.kg && s.reps > a.reps) ? s : a))
    if (top.kg > before.heaviest.kg) hits.push({ exerciseId: id, kind: 'weight', value: top.kg, setId: top.id, label: `Heaviest weight: ${top.kg} kg` })
    const bestE = sets.map(s => ({ s, e: e1rm(s.kg, s.reps) ?? 0 })).reduce((a, b) => (b.e > a.e ? b : a))
    if (bestE.e > 0 && bestE.e > (before.bestE1rm?.e1rm ?? 0) + 0.01) hits.push({ exerciseId: id, kind: 'e1rm', value: bestE.e, setId: bestE.s.id, label: `Estimated 1RM: ${bestE.e.toFixed(1)} kg` })
    for (const s of sets) {
      const at = before.repsAtWeight.get(s.kg)
      if (at && s.reps > at.reps) { hits.push({ exerciseId: id, kind: 'reps', value: s.reps, setId: s.id, label: `Most reps at ${s.kg} kg: ${s.reps}` }); break }
    }
    const bestSetVol = Math.max(...sets.map(s => s.kg * s.reps))
    if (before.bestSetVolume && bestSetVol > before.bestSetVolume.kg * before.bestSetVolume.reps) hits.push({ exerciseId: id, kind: 'set-volume', value: bestSetVol, label: `Best set volume: ${Math.round(bestSetVol)} kg` })
    const vol = sets.reduce((a, s) => a + s.kg * s.reps, 0)
    if (before.bestSessionVolume && vol > before.bestSessionVolume.volume) hits.push({ exerciseId: id, kind: 'session-volume', value: vol, label: `Session volume: ${Math.round(vol)} kg` })
  }
  return hits
}

/** The most recent completed performance of an exercise before `beforeTs`. */
export function lastPerformance(exerciseId: string, sessions: WorkoutSession[], beforeTs = Infinity): { session: WorkoutSession; sets: LoggedSet[] } | undefined {
  const s = sessions
    .filter(x => x.status === 'completed' && x.startedAt < beforeTs && x.exercises.some(e => e.exerciseId === exerciseId && e.sets.some(isWorkSet)))
    .sort((a, b) => b.startedAt - a.startedAt)[0]
  if (!s) return undefined
  return { session: s, sets: s.exercises.filter(e => e.exerciseId === exerciseId).flatMap(e => e.sets.filter(st => st.done)) }
}

export interface ProgressionRule { incrementKg: number; deloadPct: number; stallSessions: number }

export function defaultIncrement(ex: Pick<Exercise, 'equipment' | 'loadIncrementKg'>): number {
  if (ex.loadIncrementKg) return ex.loadIncrementKg
  switch (ex.equipment) {
    case 'barbell': case 'smith': case 'ez-bar': return 2.5
    case 'dumbbell': case 'kettlebell': return 2
    case 'machine': case 'cable': return 2.5
    default: return 0
  }
}

export interface Suggestion { kg: number; reps: number; action: 'increase-weight' | 'increase-reps' | 'repeat' | 'deload' | 'hold' | 'new'; reason: string }

/**
 * Double progression. Work up the rep range at a fixed load; when every working set reaches
 * the top of the range, add the smallest sensible increment and restart at the bottom.
 * Missing the bottom of the range repeatedly triggers a small deload. Low readiness holds.
 */
export function suggestNext(exerciseId: string, plan: TemplateSet[], sessions: WorkoutSession[], rule: ProgressionRule, opts: { lowReadiness?: boolean; beforeTs?: number; scheme?: Progression } = {}): Suggestion[] {
  const scheme = opts.scheme ?? 'double'
  if (scheme === 'none') return []
  const work = plan.filter(p => p.type !== 'warmup')
  const last = lastPerformance(exerciseId, sessions, opts.beforeTs)
  if (!last) return plan.map(p => ({ kg: p.targetKg ?? 0, reps: p.repMin, action: 'new', reason: 'No history yet: choose a weight you could lift for a couple more reps.' }))
  const lastWork = last.sets.filter(s => s.type !== 'warmup')
  if (!lastWork.length) return plan.map(p => ({ kg: p.targetKg ?? 0, reps: p.repMin, action: 'new', reason: 'No working sets recorded last time.' }))
  const repMin = work[0]?.repMin ?? 8
  const repMax = work[0]?.repMax ?? 12
  const topKg = Math.max(...lastWork.map(s => s.kg))
  const atTop = lastWork.filter(s => s.kg === topKg)
  const allAtMax = atTop.length >= Math.min(work.length || atTop.length, atTop.length) && atTop.every(s => s.reps >= repMax)
  const anyBelowMin = atTop.some(s => s.reps < repMin)

  // consecutive sessions missing the bottom of the range at this load
  let misses = 0
  const hist = sessions.filter(x => x.status === 'completed' && x.startedAt < (opts.beforeTs ?? Infinity)).sort((a, b) => b.startedAt - a.startedAt)
  for (const s of hist) {
    const sets = s.exercises.filter(e => e.exerciseId === exerciseId).flatMap(e => e.sets.filter(isWorkSet))
    if (!sets.length) continue
    if (sets.some(st => st.reps < repMin)) misses++
    else break
  }

  const mk = (kg: number, reps: (i: number) => number, action: Suggestion['action'], reason: string) =>
    plan.map((p, i) => (p.type === 'warmup' ? { kg: Math.round((kg * 0.5) / 2.5) * 2.5, reps: p.repMin, action, reason: 'Warm-up' } : { kg, reps: reps(i), action, reason }))

  if (opts.lowReadiness) return mk(topKg, i => Math.min(lastWork[i]?.reps ?? repMin, repMax), 'hold', 'Recovery looks low today: match last time rather than push.')
  if (misses >= rule.stallSessions) {
    const kg = Math.max(0, Math.round((topKg * (1 - rule.deloadPct)) / Math.max(rule.incrementKg, 0.5)) * Math.max(rule.incrementKg, 0.5))
    return mk(kg, () => repMax - 2 > repMin ? repMax - 2 : repMin, 'deload', `Below ${repMin} reps for ${misses} sessions: drop ~${Math.round(rule.deloadPct * 100)}% and rebuild.`)
  }
  if (scheme === 'linear') {
    const hitAll = atTop.every(s => s.reps >= repMin)
    if (hitAll && rule.incrementKg > 0) return mk(topKg + rule.incrementKg, () => repMin, 'increase-weight', `Linear progression: all sets reached ${repMin} reps at ${topKg} kg last time, so add ${rule.incrementKg} kg.`)
    return mk(topKg, () => repMin, 'repeat', `Linear progression: not every set reached ${repMin} reps last time, so repeat ${topKg} kg.`)
  }
  if (scheme === 'rir') {
    const rirs = atTop.map(s => s.rir ?? (s.rpe != null ? 10 - s.rpe : undefined)).filter((x): x is number => x != null)
    if (rirs.length) {
      const avg = rirs.reduce((a, b) => a + b, 0) / rirs.length
      const target = work[0]?.targetRir ?? (work[0]?.targetRpe != null ? 10 - work[0].targetRpe! : 2)
      const steps = avg >= target + 3 ? 2 : avg >= target + 1 ? 1 : 0
      const r = Math.round(avg * 10) / 10
      if (steps && rule.incrementKg > 0) return mk(topKg + steps * rule.incrementKg, i => Math.max(repMin, Math.min(lastWork[i]?.reps ?? repMin, repMax)), 'increase-weight', `You left about ${r} reps in reserve last time against a target of ${target}: add ${steps * rule.incrementKg} kg.`)
      if (avg < target - 0.5 && anyBelowMin) { const kg = Math.max(0, Math.round(topKg * 0.95 / Math.max(rule.incrementKg, 0.5)) * Math.max(rule.incrementKg, 0.5)); return mk(kg, () => repMin, 'deload', `Sets were harder than planned (about ${r} in reserve, target ${target}) and fell short of ${repMin} reps: ease off about 5%.`) }
      return mk(topKg, i => Math.min((lastWork[i]?.reps ?? repMin) + (avg > target ? 1 : 0), repMax), avg > target ? 'increase-reps' : 'repeat', avg > target ? `About ${r} reps in reserve against a target of ${target}: same weight, one more rep.` : `Effort was on target (about ${r} in reserve): repeat and aim for clean reps.`)
    }
  }
  if (allAtMax && rule.incrementKg > 0) return mk(topKg + rule.incrementKg, () => repMin, 'increase-weight', `Hit ${repMax} reps on every set: add ${rule.incrementKg} kg.`)
  if (allAtMax) return mk(topKg, () => repMax + 1, 'increase-reps', 'Top of range reached and no load increment: add a rep.')
  if (anyBelowMin) return mk(topKg, i => Math.max(lastWork[i]?.reps ?? repMin, repMin), 'repeat', `Some sets fell below ${repMin} reps: repeat this weight.`)
  return mk(topKg, i => Math.min((atTop[i]?.reps ?? atTop[atTop.length - 1].reps) + 1, repMax), 'increase-reps', 'Same weight: aim for one more rep per set.')
}

/** Weekly hard sets per muscle (primary = 1, secondary = 0.5). */
export function muscleSets(sessions: WorkoutSession[], lib: Map<string, Exercise>, from: DateKey, to: DateKey): Map<Muscle, number> {
  const m = new Map<Muscle, number>()
  for (const s of sessions) {
    if (s.status !== 'completed' || s.date < from || s.date > to) continue
    for (const se of s.exercises) {
      const ex = lib.get(se.exerciseId)
      if (!ex) continue
      const n = se.sets.filter(isWorkSet).length
      for (const mu of ex.primary) m.set(mu, (m.get(mu) ?? 0) + n)
      for (const mu of ex.secondary) m.set(mu, (m.get(mu) ?? 0) + n * 0.5)
    }
  }
  return m
}

export function weeklyVolumeSeries(sessions: WorkoutSession[], lib: Map<string, Exercise>, weeks: number, today: DateKey) {
  const out: { week: DateKey; volume: number; sessions: number; sets: number }[] = []
  const thisWeek = startOfWeek(today)
  for (let i = weeks - 1; i >= 0; i--) {
    const wk = addDays(thisWeek, -7 * i)
    const end = addDays(wk, 6)
    const ss = sessions.filter(s => s.status === 'completed' && s.date >= wk && s.date <= end)
    let volume = 0, sets = 0
    for (const s of ss) { const st = sessionStats(s, lib); volume += st.volume; sets += st.sets }
    out.push({ week: wk, volume, sessions: ss.length, sets })
  }
  return out
}

export function e1rmHistory(exerciseId: string, sessions: WorkoutSession[]) {
  return sessions
    .filter(s => s.status === 'completed')
    .sort((a, b) => a.startedAt - b.startedAt)
    .map(s => {
      const sets = s.exercises.filter(e => e.exerciseId === exerciseId).flatMap(e => e.sets.filter(isWorkSet))
      const best = Math.max(0, ...sets.map(st => e1rm(st.kg, st.reps) ?? 0))
      const top = Math.max(0, ...sets.map(st => st.kg))
      return { date: s.date, e1rm: best, topKg: top, volume: sets.reduce((a, st) => a + st.kg * st.reps, 0) }
    })
    .filter(p => p.volume > 0 || p.topKg > 0)
}

export interface TrainingInsight { kind: 'balance' | 'neglected' | 'frequency' | 'progress' | 'decline' | 'stall'; text: string; severity: 'info' | 'positive' | 'attention' }

export function trainingInsights(sessions: WorkoutSession[], lib: Map<string, Exercise>, today: DateKey): TrainingInsight[] {
  const done = sessions.filter(s => s.status === 'completed')
  if (done.length < 3) return []
  const out: TrainingInsight[] = []
  const last14 = muscleSets(done, lib, addDays(today, -13), today)
  const push = (last14.get('chest') ?? 0) + (last14.get('front-delts') ?? 0) * 0.5
  const pull = (last14.get('lats') ?? 0) + (last14.get('upper-back') ?? 0)
  if (push >= 6 && pull > 0 && push / pull >= 1.5) out.push({ kind: 'balance', severity: 'attention', text: `Chest/pressing work (${push.toFixed(0)} sets) is ${(push / pull).toFixed(1)}× your back work (${pull.toFixed(0)} sets) over the last 2 weeks.` })
  if (pull >= 6 && push > 0 && pull / push >= 2) out.push({ kind: 'balance', severity: 'info', text: `Back work is ${(pull / push).toFixed(1)}× your pressing volume over the last 2 weeks.` })
  const quads = last14.get('quads') ?? 0, hams = last14.get('hamstrings') ?? 0
  if (quads >= 6 && hams < quads / 3) out.push({ kind: 'balance', severity: 'attention', text: `Hamstrings got ${hams.toFixed(0)} sets vs ${quads.toFixed(0)} for quads in the last 2 weeks.` })

  // neglected muscles: trained in the previous 6 weeks, not in the last 10 days
  const before = muscleSets(done, lib, addDays(today, -49), addDays(today, -10))
  const recent = muscleSets(done, lib, addDays(today, -9), today)
  const major: Muscle[] = ['chest', 'lats', 'upper-back', 'quads', 'hamstrings', 'glutes', 'side-delts', 'biceps', 'triceps', 'calves']
  for (const mu of major) if ((before.get(mu) ?? 0) >= 6 && !(recent.get(mu) ?? 0)) out.push({ kind: 'neglected', severity: 'info', text: `You haven't trained ${mu.replace('-', ' ')} in over 9 days.` })

  const n14 = done.filter(s => daysBetween(s.date, today) < 14).length
  const prev28 = done.filter(s => daysBetween(s.date, today) >= 14 && daysBetween(s.date, today) < 42).length
  if (prev28 >= 4 && n14 / 2 < (prev28 / 4) * 0.6) out.push({ kind: 'frequency', severity: 'attention', text: `Training frequency dropped to ${(n14 / 2).toFixed(1)} sessions/week from ${(prev28 / 4).toFixed(1)}.` })

  // per-exercise progress and decline
  const ids = [...new Set(done.flatMap(s => s.exercises.map(e => e.exerciseId)))]
  let declines = 0
  for (const id of ids) {
    const h = e1rmHistory(id, done).filter(p => p.e1rm > 0)
    if (h.length < 3) continue
    const name = lib.get(id)?.name ?? 'This exercise'
    const sixWeeks = h.filter(p => daysBetween(p.date, today) <= 42)
    if (sixWeeks.length >= 3) {
      const first = sixWeeks[0].e1rm, last = sixWeeks[sixWeeks.length - 1].e1rm
      const pct = (last - first) / first
      if (pct >= 0.05) out.push({ kind: 'progress', severity: 'positive', text: `${name} estimated 1RM is up ${(pct * 100).toFixed(0)}% over ${Math.max(1, Math.round(daysBetween(sixWeeks[0].date, sixWeeks[sixWeeks.length - 1].date) / 7))} weeks.` })
    }
    const l3 = h.slice(-3)
    if (l3.length === 3 && l3[2].e1rm < l3[1].e1rm && l3[1].e1rm < l3[0].e1rm) declines++
    const l4 = h.slice(-4)
    if (l4.length === 4 && Math.max(...l4.slice(1).map(p => p.e1rm)) <= l4[0].e1rm && daysBetween(l4[0].date, today) >= 14) out.push({ kind: 'stall', severity: 'info', text: `${name} hasn't beaten ${l4[0].e1rm.toFixed(1)} kg e1RM in the last 3 sessions.` })
  }
  if (declines >= 2) out.push({ kind: 'decline', severity: 'attention', text: `Performance dropped across ${declines} exercises over the last 3 sessions. Check sleep, food intake and recovery.` })
  return out
}
