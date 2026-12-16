import { useState } from 'react'
import { addDays, weekday, type DateKey } from '../../core/dates'
import { useLiveQuery } from 'dexie-react-hooks'
import { Activity, Dumbbell, Flame, Heart, Mountain, Target, Trophy, Zap, type LucideIcon } from 'lucide-react'
import { useApp } from '../../app/ctx'
import { db, uid } from '../../db/db'
import type { Exercise, Programme, SetType, WorkoutTemplate } from '../../core/types'
import { Sheet } from '../../ui/kit'

export const PROGRAMME_ICONS: Record<string, LucideIcon> = { dumbbell: Dumbbell, flame: Flame, zap: Zap, mountain: Mountain, trophy: Trophy, target: Target, heart: Heart, activity: Activity }
export const PROGRAMME_COLOURS = ['#5b5bd6', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#8b5cf6', '#64748b']
export function ProgrammeIcon({ p, size = 18 }: { p: Pick<Programme, 'icon' | 'colour'>; size?: number }) {
  const I = PROGRAMME_ICONS[p.icon ?? 'dumbbell'] ?? Dumbbell
  return <span className="icon-badge" style={{ background: `color-mix(in srgb, ${p.colour ?? 'var(--accent)'} 16%, transparent)`, color: p.colour ?? 'var(--accent)' }}><I size={size} /></span>
}

export function estMinutes(t: WorkoutTemplate) {
  // ~45 s per set plus the rest after it, rounded to 5 min
  const sec = t.exercises.reduce((a, e) => a + e.sets.length * (45 + (e.restSec ?? 120)), 0)
  return Math.max(5, Math.round(sec / 300) * 5)
}


export function useLib() { return useLiveQuery(async () => new Map((await db.exercises.toArray()).map(e => [e.id, e])), [], new Map<string, Exercise>()) }

/** Main muscles a routine trains, most sets first. */
export function routineMuscles(t: WorkoutTemplate, lib: Map<string, Exercise>, n = 3) {
  const c = new Map<string, number>()
  for (const e of t.exercises) for (const m of lib.get(e.exerciseId)?.primary ?? []) if (m !== 'cardio') c.set(m, (c.get(m) ?? 0) + e.sets.length)
  return [...c.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([m]) => m)
}

const STARTERS: { name: string; days: { name: string; ex: [string, number, number, number][] }[] }[] = [
  { name: 'Push / Pull / Legs', days: [
    { name: 'Push', ex: [['bench-press', 3, 6, 8], ['incline-db-press', 3, 8, 12], ['db-shoulder-press', 2, 8, 12], ['lateral-raise', 3, 12, 20], ['tricep-pushdown', 3, 10, 15]] },
    { name: 'Pull', ex: [['pull-up', 3, 6, 10], ['barbell-row', 3, 6, 10], ['seated-cable-row', 2, 10, 12], ['face-pull', 3, 12, 20], ['db-curl', 3, 10, 15]] },
    { name: 'Legs', ex: [['squat', 3, 5, 8], ['rdl', 3, 8, 10], ['leg-press', 2, 10, 15], ['leg-curl', 3, 10, 15], ['standing-calf-raise', 3, 10, 15]] },
  ] },
  { name: 'Upper / Lower', days: [
    { name: 'Upper', ex: [['bench-press', 3, 6, 8], ['barbell-row', 3, 6, 10], ['ohp', 2, 6, 10], ['lat-pulldown', 3, 8, 12], ['lateral-raise', 2, 12, 20], ['db-curl', 2, 10, 15], ['tricep-pushdown', 2, 10, 15]] },
    { name: 'Lower', ex: [['squat', 3, 5, 8], ['rdl', 3, 8, 10], ['bulgarian-split-squat', 2, 8, 12], ['leg-curl', 3, 10, 15], ['standing-calf-raise', 3, 10, 15], ['cable-crunch', 2, 10, 15]] },
  ] },
  { name: 'Full body (3 days)', days: [
    { name: 'Full body A', ex: [['squat', 3, 5, 8], ['bench-press', 3, 6, 8], ['barbell-row', 3, 8, 10], ['lateral-raise', 2, 12, 20]] },
    { name: 'Full body B', ex: [['deadlift', 2, 3, 5], ['ohp', 3, 6, 8], ['lat-pulldown', 3, 8, 12], ['leg-curl', 2, 10, 15]] },
    { name: 'Full body C', ex: [['leg-press', 3, 10, 12], ['incline-db-press', 3, 8, 12], ['seated-cable-row', 3, 10, 12], ['db-curl', 2, 10, 15]] },
  ] },
  { name: 'Bro split', days: [
    { name: 'Chest', ex: [['bench-press', 4, 6, 10], ['incline-db-press', 3, 8, 12], ['cable-fly', 3, 12, 15], ['dip', 2, 8, 12]] },
    { name: 'Back', ex: [['deadlift', 3, 3, 5], ['pull-up', 3, 6, 10], ['barbell-row', 3, 8, 10], ['straight-arm-pulldown', 2, 12, 15]] },
    { name: 'Shoulders', ex: [['ohp', 4, 6, 8], ['lateral-raise', 4, 12, 20], ['rear-delt-fly', 3, 12, 20], ['shrug', 3, 10, 15]] },
    { name: 'Legs', ex: [['squat', 4, 6, 8], ['leg-press', 3, 10, 12], ['rdl', 3, 8, 10], ['leg-extension', 2, 12, 15], ['seated-calf-raise', 3, 12, 15]] },
    { name: 'Arms', ex: [['barbell-curl', 3, 8, 12], ['skull-crusher', 3, 8, 12], ['hammer-curl', 3, 10, 15], ['tricep-pushdown', 3, 10, 15]] },
  ] },
  { name: 'Arnold split', days: [
    { name: 'Chest & back', ex: [['bench-press', 4, 6, 10], ['pull-up', 4, 6, 10], ['incline-db-press', 3, 8, 12], ['barbell-row', 3, 8, 10], ['db-fly', 3, 10, 15]] },
    { name: 'Shoulders & arms', ex: [['ohp', 4, 6, 10], ['lateral-raise', 3, 12, 20], ['barbell-curl', 3, 8, 12], ['skull-crusher', 3, 8, 12], ['hammer-curl', 2, 10, 15]] },
    { name: 'Legs', ex: [['squat', 4, 6, 8], ['rdl', 3, 8, 10], ['leg-press', 3, 10, 12], ['leg-curl', 3, 10, 15], ['standing-calf-raise', 4, 10, 15]] },
  ] },
]

export function StarterTemplates({ label }: { label?: string }) {
  const { toast, today } = useApp()
  const [open, setOpen] = useState(false)
  const install = async (i: number) => {
    const plan = STARTERS[i]
    const now = Date.now()
    const ex = new Map((await db.exercises.toArray()).map(e => [e.id, e]))
    const tpls: WorkoutTemplate[] = plan.days.map(d => ({
      id: uid(), name: d.name, createdAt: now, updatedAt: now,
      exercises: d.ex.map(([id, sets, lo, hi]) => ({ key: uid(), exerciseId: id, restSec: ex.get(id)?.defaultRestSec ?? 120, sets: Array.from({ length: sets }, () => ({ type: 'working' as SetType, repMin: lo, repMax: hi })) })),
    }))
    await db.templates.bulkPut(tpls)
    const days = { 3: [1, 3, 5], 2: [1, 4], 5: [1, 2, 3, 4, 5] }[tpls.length] ?? [1, 2, 3, 4, 5, 6]
    const schedule: Programme['schedule'] = {}
    days.forEach((d, k) => (schedule[d] = tpls[k % tpls.length].id))
    await db.programmes.toCollection().modify({ active: false })
    await db.programmes.put({ id: uid(), name: plan.name, schedule, active: true, createdAt: now, startDate: today, weeks: 8, days: tpls.map(t => t.id), icon: 'dumbbell', colour: '#5b5bd6', periodisation: 'static' })
    toast(`${plan.name} added with a weekly schedule`); setOpen(false)
  }
  return <>
    <button className={label ? 'btn sm' : 'btn primary'} onClick={() => setOpen(true)}>{label ?? 'Use a template'}</button>
    {open && <Sheet title="Training templates" onClose={() => setOpen(false)}>
      <p className="small muted">Starting points with sensible volume. Edit anything afterwards.</p>
      <div className="list">{STARTERS.map((s, i) => <button key={s.name} className="li" onClick={() => install(i)}><span className="main"><span className="title">{s.name}</span><span className="meta">{s.days.map(d => d.name).join(' · ')}</span></span></button>)}</div>
    </Sheet>}
  </>
}

/** Is a routine scheduled for this date by the programme (inside its block, not paused)? */
export function scheduledOn(p: Programme | undefined, date: DateKey) {
  if (!p || p.archived) return undefined
  if (p.startDate && date < p.startDate) return undefined
  if (p.paused && p.pausedOn && date >= p.pausedOn) return undefined
  if (p.weeks && p.startDate && date >= addDays(p.startDate, p.weeks * 7 + (p.pausedDays ?? 0))) return undefined
  return p.schedule[weekday(date)]
}
