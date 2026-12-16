// Programme periodisation: week-by-week effort, set and load targets, and applying them to a routine.
// The models are standard training-block shapes. Values are sensible starting points the user can edit.
import { daysBetween, type DateKey } from './dates'
import type { Periodisation, Programme, TemplateExercise, TemplateSet, WeekTarget } from './types'

export const PERIODISATION_LABEL: Record<Periodisation, string> = {
  static: 'Static', linear: 'Linear', reverse: 'Reverse linear', undulating: 'Undulating', custom: 'Custom',
}
export const PERIODISATION_HINT: Record<Periodisation, string> = {
  static: 'Same targets every week. Progress comes from adding reps or load as you get stronger.',
  linear: 'Effort and load build each week (fewer reps in reserve, slightly heavier), then a lighter deload week.',
  reverse: 'Starts heavy with fewer sets, then load eases while sets build up. Useful after a strength block.',
  undulating: 'Rotates heavy, volume and moderate weeks so you train different rep qualities across the block.',
  custom: 'Set your own targets for each week.',
}

const r1 = (x: number) => Math.round(x * 10) / 10

/** Targets for each week of a block of n weeks. */
export function presetWeeks(model: Periodisation, n: number): WeekTarget[] {
  n = Math.max(1, Math.min(52, Math.round(n)))
  const deloadLast = n >= 5 && (model === 'linear' || model === 'undulating')
  return Array.from({ length: n }, (_, i): WeekTarget => {
    if (deloadLast && i === n - 1) return { rir: 4, setsDelta: -1, loadPct: 90, deload: true, note: 'Deload' }
    const k = deloadLast ? n - 1 : n
    const f = k > 1 ? i / (k - 1) : 0
    switch (model) {
      case 'linear': return { rir: Math.round(3 - 2.5 * f), setsDelta: 0, loadPct: r1(100 + 2.5 * i) }
      case 'reverse': return { rir: Math.round(1 + 2 * f), setsDelta: Math.round(-1 + 2 * f), loadPct: r1(105 - 10 * f) }
      case 'undulating': return [
        { rir: 1, setsDelta: -1, loadPct: 105, note: 'Heavy' },
        { rir: 3, setsDelta: 1, loadPct: 92.5, note: 'Volume' },
        { rir: 2, setsDelta: 0, loadPct: 100, note: 'Moderate' },
      ][i % 3]
      default: return { rir: 2, setsDelta: 0, loadPct: 100 }
    }
  })
}

/** The 1-based programme week for a date, allowing for paused days. */
export function programmeWeek(p: Programme, date: DateKey): number {
  const start = p.startDate ?? date
  const paused = (p.pausedDays ?? 0) + (p.paused && p.pausedOn ? Math.max(0, daysBetween(p.pausedOn, date)) : 0)
  const days = Math.max(0, daysBetween(start, date) - paused)
  return Math.floor(days / 7) + 1
}

/** This week's target, or undefined when the programme has no periodisation (static with no table). */
export function weekTargetFor(p: Programme | undefined, date: DateKey): (WeekTarget & { week: number }) | undefined {
  if (!p || !p.periodisation || p.periodisation === 'static' && !p.weekTargets?.length) return undefined
  const weeks = p.weekTargets?.length ? p.weekTargets : presetWeeks(p.periodisation, p.weeks ?? 6)
  const week = programmeWeek(p, date)
  const t = weeks[Math.min(week, weeks.length) - 1]
  return t ? { ...t, week } : undefined
}

const roundLoad = (kg: number) => Math.round(kg / 1.25) * 1.25

/** A routine's exercises with a week's targets applied. Warm-up, drop and myo sets are left alone;
 * working sets get the week's reps-in-reserve, load change and set count change (never below one set). */
export function applyWeekTarget(exs: TemplateExercise[], t: WeekTarget | undefined): TemplateExercise[] {
  if (!t) return exs
  return exs.map(e => {
    const work = e.sets.filter(s => s.type === 'working' || s.type === 'failure')
    if (!work.length) return e
    const adj = (s: TemplateSet): TemplateSet => s.type === 'working' || s.type === 'failure'
      ? { ...s, targetRir: t.rir, targetKg: s.targetKg != null ? roundLoad(s.targetKg * t.loadPct / 100) : undefined }
      : s
    let sets = e.sets.map(adj)
    if (t.setsDelta > 0) {
      const last = adj(work[work.length - 1])
      const at = sets.lastIndexOf(sets.filter(s => s.type === 'working' || s.type === 'failure').pop()!) + 1
      sets = [...sets.slice(0, at), ...Array.from({ length: t.setsDelta }, () => ({ ...last })), ...sets.slice(at)]
    } else if (t.setsDelta < 0) {
      let drop = Math.min(-t.setsDelta, work.length - 1)
      for (let i = sets.length - 1; i >= 0 && drop > 0; i--) if (sets[i].type === 'working') { sets.splice(i, 1); drop-- }
    }
    return { ...e, sets }
  })
}

/** Warm-up ramp before the first working set: about 50/70/85% of the working load. */
export function warmupRamp(n: number, workKg: number | undefined, repMin: number): TemplateSet[] {
  const pcts = [[0.5], [0.5, 0.75], [0.45, 0.65, 0.85], [0.4, 0.55, 0.7, 0.85]][Math.min(4, Math.max(1, n)) - 1]
  return pcts.map((p, i) => ({ type: 'warmup', repMin: Math.max(1, Math.round(repMin * (1.2 - i * 0.25))), repMax: Math.max(1, Math.round(repMin * (1.2 - i * 0.25))), targetKg: workKg ? Math.round(workKg * p / 2.5) * 2.5 : undefined }))
}
