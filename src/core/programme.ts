// Programme progress: which week you're in, sessions planned vs done, and what's next.
import { addDays, daysBetween, weekday, type DateKey } from './dates'
import type { Programme, WorkoutSession } from './types'

export interface ProgrammeProgress {
  week: number // 1-based
  weeks?: number
  planned: number // scheduled sessions from the start up to today (excluding paused days)
  completed: number // of those, days with a completed session of the scheduled routine
  adherence?: number // completed / planned, when planned > 0
  finished: boolean
}

export function programmeProgress(p: Programme, sessions: WorkoutSession[], today: DateKey): ProgrammeProgress {
  const start = p.startDate ?? today
  const pausedSoFar = (p.pausedDays ?? 0) + (p.paused && p.pausedOn ? Math.max(0, daysBetween(p.pausedOn, today)) : 0)
  const activeDays = Math.max(0, daysBetween(start, today) + 1 - pausedSoFar)
  const week = Math.floor(Math.max(0, activeDays - 1) / 7) + 1
  const doneByDate = new Map<string, Set<string | undefined>>()
  for (const s of sessions) if (s.status === 'completed') {
    const set = doneByDate.get(s.date) ?? new Set(); set.add(s.templateId); doneByDate.set(s.date, set)
  }
  let planned = 0, completed = 0
  const pausedFrom = p.paused ? p.pausedOn : undefined
  for (let d = start; d <= today; d = addDays(d, 1)) {
    if (pausedFrom && d >= pausedFrom) break
    const tpl = p.schedule[weekday(d)]
    if (!tpl) continue
    if (d === today && !doneByDate.has(d)) continue // today isn't missed yet
    planned++
    const done = doneByDate.get(d)
    if (done && (done.has(tpl) || done.size > 0)) completed++
  }
  const finished = p.weeks != null && week > p.weeks
  return { week: p.weeks ? Math.min(week, p.weeks) : week, weeks: p.weeks, planned, completed, adherence: planned ? completed / planned : undefined, finished }
}

/** The next scheduled routines from today, skipping rest days (none while paused). */
export function upcoming(p: Programme | undefined, today: DateKey, days = 7): { date: DateKey; templateId: string }[] {
  if (!p || p.paused) return []
  const out: { date: DateKey; templateId: string }[] = []
  for (let i = 0; i < days; i++) {
    const d = addDays(today, i)
    const t = p.schedule[weekday(d)]
    if (t) out.push({ date: d, templateId: t })
  }
  return out
}

export function pauseProgramme(p: Programme, today: DateKey): Programme {
  return p.paused ? p : { ...p, paused: true, pausedOn: today }
}
export function resumeProgramme(p: Programme, today: DateKey): Programme {
  if (!p.paused) return p
  const extra = p.pausedOn ? Math.max(0, daysBetween(p.pausedOn, today)) : 0
  return { ...p, paused: false, pausedOn: undefined, pausedDays: (p.pausedDays ?? 0) + extra }
}
