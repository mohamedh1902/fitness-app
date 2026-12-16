import { useEffect, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, Copy, Pencil, Plus, Trash2 } from 'lucide-react'
import { useApp } from '../../app/ctx'
import { db, uid } from '../../db/db'
import { PERIODISATION_HINT, PERIODISATION_LABEL, presetWeeks } from '../../core/periodisation'
import type { Periodisation, Programme, WeekTarget, WorkoutTemplate } from '../../core/types'
import { Confirm, Field, NumInput, SortableList, Toggle, haptic } from '../../ui/kit'
import { pauseProgramme, resumeProgramme } from '../../core/programme'
import { PROGRAMME_COLOURS, PROGRAMME_ICONS, estMinutes, useLib } from './shared'
import { ExerciseThumb } from './ExercisePicker'

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0]
const DAY_NAME = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
/** Spread n training days across the week with rest in between. */
const SPREAD: Record<number, number[]> = { 1: [1], 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 5, 6], 6: [1, 2, 3, 4, 5, 6], 7: [1, 2, 3, 4, 5, 6, 0] }

/** The old single "weekly schedule" link opens the active programme in the builder. */
export function ProgrammeRedirect() {
  const p = useLiveQuery(async () => (await db.programmes.filter(x => x.active && !x.archived).first()) ?? null)
  if (p === undefined) return null
  return <Navigate replace to={`/workout/programme/${p?.id ?? 'new'}`} />
}

export default function ProgrammeBuilder() {
  const { id } = useParams()
  const nav = useNavigate()
  const { toast, today } = useApp()
  const templates = useLiveQuery(() => db.templates.toArray(), [], [] as WorkoutTemplate[])
  const lib = useLib()
  const existing = useLiveQuery(async () => (id && id !== 'new' ? (await db.programmes.get(id)) ?? null : null), [id])
  const [p, setP] = useState<Programme | null>(null)
  const [del, setDel] = useState(false)
  useEffect(() => {
    if (existing === undefined || p) return
    if (existing) {
      // older programmes have only a weekday schedule: derive the ordered day list from it
      const days = existing.days?.length ? existing.days : WEEKDAYS.map(d => existing.schedule[d]).filter((x): x is string => !!x)
      setP({ ...existing, days: [...new Set(days)] })
    } else setP({ id: uid(), name: '', schedule: {}, days: [], active: true, createdAt: Date.now(), startDate: today, weeks: 6, periodisation: 'static', icon: 'dumbbell', colour: PROGRAMME_COLOURS[0] })
  }, [existing, p, today])
  if (existing === undefined || !p) return null
  if (id !== 'new' && existing === null) return <Navigate replace to="/workout" />

  const tpl = new Map(templates.map(t => [t.id, t]))
  const days = p.days ?? []
  const weeks = p.weekTargets?.length ? p.weekTargets : presetWeeks(p.periodisation ?? 'static', p.weeks ?? 6)
  const set = (patch: Partial<Programme>) => setP({ ...p, ...patch })
  const usedWeekdays = WEEKDAYS.filter(d => p.schedule[d])

  const setDays = (next: string[]) => {
    // keep each weekday on the routine it had; new days land on free weekdays
    const keep = Object.fromEntries(Object.entries(p.schedule).filter(([, v]) => v && next.includes(v)))
    const free = (SPREAD[next.length] ?? WEEKDAYS).filter(d => !keep[d])
    for (const t of next) if (!Object.values(keep).includes(t)) { const d = free.shift() ?? WEEKDAYS.find(w => !keep[w]); if (d != null) keep[d] = t }
    setP({ ...p, days: next, schedule: keep })
  }
  const newDay = async () => {
    const now = Date.now()
    const t: WorkoutTemplate = { id: uid(), name: `Day ${days.length + 1}`, exercises: [], createdAt: now, updatedAt: now }
    await db.templates.put(t)
    setDays([...days, t.id]); haptic('light')
  }
  const dupDay = async (tid: string) => {
    const src = tpl.get(tid); if (!src) return
    const now = Date.now()
    const t: WorkoutTemplate = { ...src, id: uid(), name: `${src.name} (copy)`, createdAt: now, updatedAt: now, exercises: src.exercises.map(e => ({ ...e, key: uid() })) }
    await db.templates.put(t); setDays([...days, t.id])
  }
  const setPeriod = (m: Periodisation) => set({ periodisation: m, weekTargets: m === 'custom' ? weeks : undefined })
  const setWeek = (i: number, patch: Partial<WeekTarget>) => set({ periodisation: 'custom', weekTargets: weeks.map((w, j) => (j === i ? { ...w, ...patch } : w)) })
  const persist = async () => {
    const out: Programme = { ...p, name: p.name.trim() || 'My programme', days }
    await db.transaction('rw', db.programmes, async () => {
      if (out.active) await db.programmes.toCollection().modify({ active: false })
      await db.programmes.put(out)
    })
  }
  const save = async () => { await persist(); haptic('success'); toast('Programme saved'); nav('/workout') }

  return (
    <div className="page">
      <header className="pagehead"><button className="iconbtn" aria-label="Back" onClick={() => nav('/workout')}><ChevronLeft /></button><h2 className="grow">{id === 'new' ? 'New programme' : 'Edit programme'}</h2><button className="btn primary sm" disabled={!days.length} onClick={save}>Save</button></header>

      <div className="card">
        <Field label="Name"><input className="input" value={p.name} placeholder="e.g. Upper / Lower strength" onChange={e => set({ name: e.target.value })} /></Field>
        <Field label="Description (optional)"><textarea className="input" rows={2} value={p.description ?? ''} onChange={e => set({ description: e.target.value || undefined })} /></Field>
        <Field label="Icon"><div className="row wrap" role="radiogroup" aria-label="Icon">{Object.entries(PROGRAMME_ICONS).map(([k, I]) => <button key={k} type="button" role="radio" aria-checked={p.icon === k} aria-label={k} className="swatch" onClick={() => set({ icon: k })} style={{ color: p.colour }}><I size={18} /></button>)}</div></Field>
        <Field label="Colour"><div className="row wrap" role="radiogroup" aria-label="Colour">{PROGRAMME_COLOURS.map(c => <button key={c} type="button" role="radio" aria-checked={p.colour === c} aria-label={`Colour ${c}`} className="swatch" style={{ background: c }} onClick={() => set({ colour: c })} />)}</div></Field>
      </div>

      <h3>Training days</h3>
      <p className="small muted">Each day is a workout. Drag to change the order. Editing a workout never changes workouts you've already logged.</p>
      {days.length > 0 && <SortableList label="Training days" items={days} keyOf={x => x} onChange={setDays} render={(tid, i, handle) => {
        const t = tpl.get(tid)
        return <div className="li">{handle}<span className="main"><span className="title">{i + 1}. {t?.name ?? 'Missing workout'}</span><span className="meta">{t ? `${t.exercises.length} exercises · about ${estMinutes(t)} min` : 'This workout was deleted'}</span>
          {t && <span className="row wrap" style={{ gap: 4, marginTop: 4 }}>{t.exercises.slice(0, 8).map(e => { const ex = lib.get(e.exerciseId); return ex ? <ExerciseThumb key={e.key} ex={ex} /> : null })}</span>}</span>
          {t && <button className="iconbtn" aria-label={`Edit ${t.name}`} onClick={async () => { await persist(); nav(`/workout/routine/${t.id}?back=/workout/programme/${p.id}`) }}><Pencil size={16} /></button>}
          {t && <button className="iconbtn" aria-label={`Duplicate ${t.name}`} onClick={() => dupDay(tid)}><Copy size={16} /></button>}
          <button className="iconbtn" aria-label={`Remove day ${i + 1}`} onClick={() => setDays(days.filter(x => x !== tid))}><Trash2 size={16} /></button></div>
      }} />}
      <div className="row wrap">
        <button className="btn sm" onClick={newDay}><Plus size={16} /> New day</button>
        {templates.filter(t => !days.includes(t.id)).length > 0 && <select className="input" style={{ width: 'auto' }} aria-label="Add an existing workout" value="" onChange={e => e.target.value && setDays([...days, e.target.value])}><option value="">Add existing workout…</option>{templates.filter(t => !days.includes(t.id)).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select>}
      </div>

      {days.length > 0 && <>
        <h3>Weekly schedule</h3>
        <p className="small muted">{usedWeekdays.length} training day{usedWeekdays.length === 1 ? '' : 's'}, {7 - usedWeekdays.length} rest day{7 - usedWeekdays.length === 1 ? '' : 's'}.</p>
        <div className="list">{WEEKDAYS.map(d => (
          <div key={d} className="li"><span className="main"><span className="title">{DAY_NAME[d]}</span></span>
            <select className="input" style={{ width: 180 }} aria-label={`Workout for ${DAY_NAME[d]}`} value={p.schedule[d] ?? ''} onChange={e => set({ schedule: { ...p.schedule, [d]: e.target.value || undefined } })}><option value="">Rest</option>{days.map(t => <option key={t} value={t}>{tpl.get(t)?.name ?? 'Workout'}</option>)}</select>
          </div>))}</div>
      </>}

      <h3>Block and progression</h3>
      <div className="grid2">
        <Field label="Start date (week 1)"><input className="input" type="date" value={p.startDate ?? today} onChange={e => e.target.value && set({ startDate: e.target.value })} /></Field>
        <NumInput label="Length in weeks" value={p.weeks} onChange={v => { const n = v && v > 0 ? Math.min(52, Math.round(v)) : undefined; set({ weeks: n, weekTargets: p.periodisation === 'custom' && n ? Array.from({ length: n }, (_, i) => weeks[i] ?? { ...weeks[weeks.length - 1], deload: false, note: undefined }) : undefined }) }} min={1} max={52} />
      </div>
      <Field label="Periodisation"><select className="input" value={p.periodisation ?? 'static'} onChange={e => setPeriod(e.target.value as Periodisation)}>{(Object.keys(PERIODISATION_LABEL) as Periodisation[]).map(k => <option key={k} value={k}>{PERIODISATION_LABEL[k]}</option>)}</select></Field>
      <p className="small muted">{PERIODISATION_HINT[p.periodisation ?? 'static']}</p>
      <div className="card" style={{ overflowX: 'auto' }}>
        <table className="weektable"><thead><tr><th>Week</th><th>Reps in reserve</th><th>Sets ±</th><th>Load %</th><th>Deload</th></tr></thead>
          <tbody>{weeks.map((w, i) => <tr key={i}>
            <td>{i + 1}{w.note ? <span className="tiny muted"> {w.note}</span> : null}</td>
            <td><NumInput ariaLabel={`Week ${i + 1} reps in reserve`} value={w.rir} min={0} max={5} onChange={v => setWeek(i, { rir: v ?? 0 })} /></td>
            <td><NumInput ariaLabel={`Week ${i + 1} set change`} value={w.setsDelta} min={-3} max={3} onChange={v => setWeek(i, { setsDelta: Math.round(v ?? 0) })} /></td>
            <td><NumInput ariaLabel={`Week ${i + 1} load percent`} value={w.loadPct} min={50} max={130} onChange={v => setWeek(i, { loadPct: v ?? 100 })} /></td>
            <td><input type="checkbox" aria-label={`Week ${i + 1} deload`} checked={!!w.deload} onChange={e => setWeek(i, { deload: e.target.checked, note: e.target.checked ? 'Deload' : undefined })} /></td>
          </tr>)}</tbody></table>
        <p className="tiny faint">These adjust the workouts when you start them from this programme: working sets get the week's reps-in-reserve target, planned loads scale by the load %, and sets are added or removed (never below one). Changing a value switches the programme to Custom.</p>
      </div>

      <Toggle label="Active programme" hint="Its workouts appear on your calendar" checked={p.active} onChange={v => set({ active: v, archived: v ? false : p.archived })} />
      {id !== 'new' && <Toggle label="Paused" hint="Nothing is scheduled while paused, and the weeks don't count down" checked={!!p.paused} onChange={v => setP(v ? pauseProgramme(p, today) : resumeProgramme(p, today))} />}
      {id !== 'new' && <button className="btn danger block" onClick={() => setDel(true)}>Delete programme</button>}
      {del && <Confirm title={`Delete ${p.name}?`} body="Its workouts and your history are kept." onConfirm={async () => { await db.programmes.delete(p.id); nav('/workout') }} onClose={() => setDel(false)} />}
    </div>
  )
}
