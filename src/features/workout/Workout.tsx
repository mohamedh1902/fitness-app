import { useEffect, useState } from 'react'
import { Route, Routes, useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { BookOpen, CalendarRange, ChevronDown, ChevronLeft, ChevronUp, Copy, Dumbbell, History, Link2, Pause, Pencil, Play, Plus, Trash2, Trophy } from 'lucide-react'
import { useApp } from '../../app/ctx'
import { Figure } from '../../ui/figure/Figure'
import { PATTERNS } from '../../ui/figure/patterns'
import { db, uid } from '../../db/db'
import { deleteSession, duplicateTemplate, startWorkout } from '../../db/repo'
import { addDays, formatDay, startOfWeek, weekday } from '../../core/dates'
import { detectPrs, sessionStats, trainingInsights, weeklyVolumeSeries, muscleSets } from '../../core/workout'
import type { Exercise, Programme, SetType, TemplateExercise, WorkoutSession, WorkoutTemplate } from '../../core/types'
import { MUSCLE_LABEL } from '../../data/exercises'
import { fmtLoad, loadUnitLabel } from '../../core/units'
import { Chart } from '../../ui/charts'
import { Bar, Confirm, Empty, Field, NumInput, Seg, Sheet, Toggle, haptic } from '../../ui/kit'
import { pauseProgramme, programmeProgress, resumeProgramme, upcoming } from '../../core/programme'
import { CustomExerciseSheet, ExerciseBrowser, ExercisePicker, ExerciseThumb } from './ExercisePicker'
import LiveWorkout from './LiveWorkout'
import ExerciseDetail from './ExerciseDetail'

export default function Workout() {
  return (
    <Routes>
      <Route index element={<Dashboard />} />
      <Route path="routine/:id" element={<RoutineBuilder />} />
      <Route path="programme" element={<ProgrammeEditor />} />
      <Route path="library" element={<Library />} />
      <Route path="exercise/:id" element={<ExerciseDetail />} />
      <Route path="history" element={<HistoryList />} />
      <Route path="figures" element={<FigureGallery />} />
      <Route path="session/:id" element={<SessionDetail />} />
      <Route path="session/:id/edit" element={<LiveWorkout />} />
    </Routes>
  )
}

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const ORDER = [1, 2, 3, 4, 5, 6, 0]

function FigureGallery() {
  // QA view of every movement illustration (not linked from the menus)
  const [still, setStill] = useState<'start' | 'end' | undefined>('start')
  return (
    <div className="page">
      <header className="pagehead"><h2>Movement illustrations</h2><Seg value={still ?? 'anim'} onChange={v => setStill(v === 'anim' ? undefined : v)} options={[{ value: 'start', label: 'Start' }, { value: 'end', label: 'End' }, { value: 'anim', label: 'Animate' }]} /></header>
      <div className="gallery">{Object.keys(PATTERNS).map(k => <figure key={k}><Figure key={k + (still ?? 'a')} id={k} size={104} label={k} still={still} animate={!still} /><figcaption className="tiny">{k}</figcaption></figure>)}</div>
    </div>
  )
}

function estMinutes(t: WorkoutTemplate) {
  // ~45 s per set plus the rest after it, rounded to 5 min
  const sec = t.exercises.reduce((a, e) => a + e.sets.length * (45 + (e.restSec ?? 120)), 0)
  return Math.max(5, Math.round(sec / 300) * 5)
}

function useLib() { return useLiveQuery(async () => new Map((await db.exercises.toArray()).map(e => [e.id, e])), [], new Map<string, Exercise>()) }

function Dashboard() {
  const nav = useNavigate()
  const { today, profile } = useApp()
  const lib = useLib()
  const templates = useLiveQuery(() => db.templates.orderBy('name').toArray(), [], [])
  const sessions = useLiveQuery(() => db.sessions.where('status').equals('completed').toArray(), [], [] as WorkoutSession[])
  const active = useLiveQuery(() => db.sessions.where('status').equals('active').first())
  const programme = useLiveQuery(() => db.programmes.filter(p => p.active).first())
  const [del, setDel] = useState<WorkoutTemplate | null>(null)
  const todayTpl = templates.find(t => t.id === programme?.schedule[weekday(today)])
  const wk = startOfWeek(today)
  const thisWeek = sessions.filter(s => s.date >= wk)
  const vol = thisWeek.reduce((a, s) => a + sessionStats(s, lib).volume, 0)
  const weeks = weeklyVolumeSeries(sessions, lib, 8, today)
  const insights = trainingInsights(sessions, lib, today)
  const recent = [...sessions].sort((a, b) => b.startedAt - a.startedAt)
  const recentPrs = recent.slice(0, 6).flatMap(s => detectPrs(s, sessions).filter(p => p.kind === 'e1rm' || p.kind === 'weight').map(p => ({ ...p, date: s.date }))).slice(0, 5)
  const go = async (t?: WorkoutTemplate) => { await startWorkout(t, today); haptic('medium'); nav('/live') }
  const prog = programme ? programmeProgress(programme, sessions, today) : undefined
  const next = upcoming(programme, today)
  const muscles = [...muscleSets(sessions, lib, wk, today)].filter(([m]) => m !== 'cardio').sort((a, b) => b[1] - a[1])

  return (
    <div className="page">
      <header className="pagehead"><h1>Train</h1><div className="row" style={{ gap: 0 }}><button className="iconbtn" aria-label="Exercise library" onClick={() => nav('/workout/library')}><BookOpen size={20} /></button><button className="iconbtn" aria-label="Workout history" onClick={() => nav('/workout/history')}><History size={20} /></button></div></header>
      {active ? <button className="card tap" onClick={() => nav('/live')}><div className="row between"><div><div className="tiny muted">In progress</div><h3>{active.name}</h3></div><span className="btn primary">Resume</span></div></button>
        : <div className="card">
          <div className="row between"><span className="tiny muted">{formatDay(today, { weekday: 'long', day: 'numeric', month: 'short' })}</span>{programme && <span className="tag">{programme.paused ? 'Programme paused' : prog ? `Week ${prog.week}${prog.weeks ? ` of ${prog.weeks}` : ''}` : ''}</span>}</div>
          {todayTpl && !programme?.paused ? <>
            <div className="row between"><div><h2>{todayTpl.name}</h2><span className="small muted">{todayTpl.exercises.length} exercises · {todayTpl.exercises.reduce((a, e) => a + e.sets.length, 0)} sets · about {estMinutes(todayTpl)} min</span></div><button className="btn primary" onClick={() => go(todayTpl)}><Play size={18} /> Start</button></div>
            <div className="ex-strip">{todayTpl.exercises.slice(0, 8).map(e => { const ex = lib.get(e.exerciseId); return ex ? <button key={e.key} className="ex-chip" onClick={() => nav(`/workout/exercise/${ex.id}`)}><ExerciseThumb ex={ex} /><span className="tiny clamp2">{ex.name}</span><span className="tiny muted">{e.sets.length} × {e.sets[0]?.repMin}–{e.sets[0]?.repMax}</span></button> : null })}</div>
          </> : <p className="muted">{programme?.paused ? 'Your programme is paused. Resume it when you\'re ready, or train freely.' : programme ? 'Rest day in your programme.' : 'No programme set.'}</p>}
          <button className="btn block" onClick={() => go()}><Plus size={18} /> Start empty workout</button>
        </div>}

      {programme && prog && <div className="card">
        <div className="cardhead"><span className="label"><CalendarRange size={16} /> {programme.name}</span><div className="row" style={{ gap: 4 }}>
          <button className="btn sm" onClick={async () => { const next = programme.paused ? resumeProgramme(programme, today) : pauseProgramme(programme, today); await db.programmes.put(next); haptic('medium') }}>{programme.paused ? <><Play size={14} /> Resume</> : <><Pause size={14} /> Pause</>}</button>
          <button className="btn sm" onClick={() => nav('/workout/programme')}>Edit</button></div></div>
        {prog.weeks ? <Bar value={Math.min(prog.week, prog.weeks)} max={prog.weeks} label="Programme progress" /> : null}
        <div className="grid3">
          <div><div className="tiny muted">Week</div><b className="num">{prog.week}{prog.weeks ? ` / ${prog.weeks}` : ''}</b></div>
          <div><div className="tiny muted">Sessions done</div><b className="num">{prog.completed} / {prog.planned}</b></div>
          <div><div className="tiny muted">Adherence</div><b className="num">{prog.adherence != null ? `${Math.round(prog.adherence * 100)}%` : '—'}</b></div>
        </div>
        {prog.finished && <p className="note">You've completed the planned {prog.weeks} weeks. Edit the programme to extend it or start a new block.</p>}
        {next.length > 0 && <div className="stack" style={{ gap: 2 }}><span className="tiny muted">Up next</span>{next.slice(todayTpl ? 1 : 0, (todayTpl ? 1 : 0) + 3).map(u => <span key={u.date} className="small">{formatDay(u.date, { weekday: 'short' })} · {templates.find(t => t.id === u.templateId)?.name ?? 'Routine'}</span>)}</div>}
      </div>}

      <div className="grid3 card center">
        <div><div className="mid num">{thisWeek.length}<span className="small muted">/{profile.trainingGoalPerWeek}</span></div><div className="tiny muted">sessions this week</div></div>
        <div><div className="mid num">{Math.round(vol / 1000 * 10) / 10}t</div><div className="tiny muted">volume</div></div>
        <div><div className="mid num">{thisWeek.reduce((a, s) => a + sessionStats(s, lib).sets, 0)}</div><div className="tiny muted">working sets</div></div>
      </div>
      {sessions.length > 0 && <div className="card"><div className="cardhead"><span className="label">Weekly volume (kg)</span></div><Chart ariaLabel="Weekly training volume" height={140} series={[{ name: 'Volume', color: 'var(--accent)', kind: 'bars', points: weeks.map((w, i) => ({ x: i, y: w.volume })) }]} xLabel={i => formatDay(weeks[i].week, { day: 'numeric', month: 'short' })} yFmt={v => (v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(Math.round(v)))} /></div>}
      {insights.length > 0 && <div className="card"><span className="label small muted">From your training log</span>{insights.slice(0, 4).map(i => <p key={i.text} className="small"><span className={`tag ${i.severity === 'positive' ? 'good' : i.severity === 'attention' ? 'warn' : ''}`} style={{ marginRight: 6 }}>{i.kind}</span>{i.text}</p>)}</div>}

      {muscles.length > 0 && <div className="card">
        <div className="cardhead"><span className="label">Sets per muscle this week</span><span className="tiny muted">guide: 10–20</span></div>
        <div className="stack" style={{ gap: 6 }}>{muscles.slice(0, 8).map(([m, n]) => <div key={m} className="row" style={{ gap: 8 }}><span className="small" style={{ width: 92 }}>{MUSCLE_LABEL[m]}</span><div className="grow"><Bar value={Math.min(n, 20)} max={20} label={`${MUSCLE_LABEL[m]} ${n} sets`} color={n >= 10 ? 'var(--good)' : 'var(--accent)'} /></div><span className="small num" style={{ width: 28, textAlign: 'right' }}>{Math.round(n * 10) / 10}</span></div>)}</div>
        <p className="tiny faint">Working sets, counting secondary muscles as half a set. 10–20 hard sets per muscle per week is a common evidence-based range; individual needs vary.</p>
      </div>}
      {recent.length > 0 && <><div className="row between"><h2>Recent workouts</h2><button className="btn sm" onClick={() => nav('/workout/history')}><History size={16} /> All</button></div>
        <div className="list">{recent.slice(0, 3).map(s => { const st = sessionStats(s, lib); return <button key={s.id} className="li" onClick={() => nav(`/workout/session/${s.id}`)}><span className="main"><span className="title">{s.name}</span><span className="meta">{formatDay(s.date)} · {st.sets} sets · {Math.round(st.volume).toLocaleString('en-GB')} kg</span></span></button> })}</div></>}

      <div className="row between"><h2>Routines</h2><button className="btn sm" onClick={() => nav('/workout/routine/new')}><Plus size={16} /> New</button></div>
      {templates.length ? <div className="list">{templates.map(t => (
        <div key={t.id} className="li">
          <button className="main" style={{ background: 'none', border: 0, textAlign: 'left', padding: 0 }} onClick={() => nav(`/workout/routine/${t.id}`)}><span className="title" style={{ display: 'block' }}>{t.name}</span><span className="meta" style={{ display: 'block' }}>{t.exercises.map(e => lib.get(e.exerciseId)?.name).filter(Boolean).join(', ')}</span></button>
          <button className="iconbtn" aria-label={`Duplicate ${t.name}`} onClick={() => duplicateTemplate(t.id)}><Copy size={16} /></button>
          <button className="iconbtn" aria-label={`Delete ${t.name}`} onClick={() => setDel(t)}><Trash2 size={16} /></button>
          <button className="iconbtn filled" aria-label={`Start ${t.name}`} onClick={() => go(t)}><Play size={18} /></button>
        </div>))}</div>
        : <Empty icon={<Dumbbell size={28} />} title="No routines yet" body="Create one, use a template, or finish a workout and save it as a routine." action={<StarterTemplates />} />}

      <div className="row between"><h2>Weekly schedule</h2><button className="btn sm" onClick={() => nav('/workout/programme')}><CalendarRange size={16} /> Edit</button></div>
      <div className="card"><div className="grid3" style={{ gridTemplateColumns: 'repeat(7, minmax(0,1fr))', gap: 4 }}>{ORDER.map(d => {
        const t = templates.find(x => x.id === programme?.schedule[d])
        const date = addDays(wk, (d + 6) % 7)
        const did = sessions.some(s => s.date === date)
        return <div key={d} className="center" style={{ padding: '6px 2px', borderRadius: 10, background: date === today ? 'var(--accent-soft)' : undefined }}><div className="tiny muted">{DAY[d]}</div><div className="tiny" style={{ fontWeight: 650, minHeight: 32, overflow: 'hidden' }}>{t?.name ?? 'Rest'}</div>{did && <span className="tag good" style={{ padding: '0 4px' }}>✓</span>}</div>
      })}</div></div>

      {recentPrs.length > 0 && <><h2>Recent records</h2><div className="list">{recentPrs.map((p, i) => <div key={i} className="li"><Trophy size={18} color="var(--carbs)" /><span className="main"><span className="title">{lib.get(p.exerciseId)?.name}</span><span className="meta">{p.label} · {p.date}</span></span></div>)}</div></>}
      {del && <Confirm title={`Delete ${del.name}?`} body="Past workouts are kept." onConfirm={() => db.templates.delete(del.id)} onClose={() => setDel(null)} />}
    </div>
  )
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

function StarterTemplates() {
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
    await db.programmes.put({ id: uid(), name: plan.name, schedule, active: true, createdAt: now, startDate: today, weeks: 8 })
    toast(`${plan.name} added with a weekly schedule`); setOpen(false)
  }
  return <>
    <button className="btn primary" onClick={() => setOpen(true)}>Use a template</button>
    {open && <Sheet title="Training templates" onClose={() => setOpen(false)}>
      <p className="small muted">Starting points with sensible volume. Edit anything afterwards.</p>
      <div className="list">{STARTERS.map((s, i) => <button key={s.name} className="li" onClick={() => install(i)}><span className="main"><span className="title">{s.name}</span><span className="meta">{s.days.map(d => d.name).join(' · ')}</span></span></button>)}</div>
    </Sheet>}
  </>
}

function RoutineBuilder() {
  const { id } = useParams()
  const nav = useNavigate()
  const { toast, profile } = useApp()
  const lib = useLib()
  const existing = useLiveQuery(async () => (id && id !== 'new' ? (await db.templates.get(id)) ?? null : null), [id])
  const [t, setT] = useState<WorkoutTemplate>({ id: uid(), name: '', exercises: [], createdAt: Date.now(), updatedAt: Date.now() })
  const [picker, setPicker] = useState(false)
  useEffect(() => { if (existing) setT(existing) }, [existing])
  if (existing === undefined) return null
  const setEx = (i: number, p: Partial<TemplateExercise>) => setT({ ...t, exercises: t.exercises.map((e, j) => (j === i ? { ...e, ...p } : e)) })
  const move = (i: number, d: number) => { const xs = [...t.exercises]; const [it] = xs.splice(i, 1); xs.splice(i + d, 0, it); setT({ ...t, exercises: xs }) }
  const wu = profile.units.weight
  return (
    <div className="page">
      <header className="pagehead"><button className="iconbtn" aria-label="Back" onClick={() => nav('/workout')}><ChevronLeft /></button><h2 className="grow">{id === 'new' ? 'New routine' : 'Edit routine'}</h2><button className="btn primary sm" disabled={!t.name.trim() || !t.exercises.length} onClick={async () => { await db.templates.put({ ...t, name: t.name.trim(), updatedAt: Date.now() }); toast('Routine saved'); nav('/workout') }}>Save</button></header>
      <Field label="Name"><input className="input" value={t.name} placeholder="e.g. Push A" onChange={e => setT({ ...t, name: e.target.value })} /></Field>
      {t.exercises.map((e, i) => {
        const ex = lib.get(e.exerciseId)
        return (
          <div key={e.key} className="card" style={{ borderLeft: e.group ? '4px solid var(--accent)' : undefined }}>
            <div className="cardhead"><h3>{ex?.name}</h3><div className="row" style={{ gap: 0 }}>
              {i > 0 && <button className="iconbtn" aria-label="Move up" onClick={() => move(i, -1)}><ChevronUp size={18} /></button>}
              {i < t.exercises.length - 1 && <button className="iconbtn" aria-label="Move down" onClick={() => move(i, 1)}><ChevronDown size={18} /></button>}
              <button className="iconbtn" aria-label="Remove exercise" onClick={() => setT({ ...t, exercises: t.exercises.filter((_, j) => j !== i) })}><Trash2 size={18} /></button>
            </div></div>
            {e.sets.map((s, si) => (
              <div key={si} className="row" style={{ gap: 6 }}>
                <select className="input" style={{ width: 92 }} aria-label="Set type" value={s.type} onChange={x => setEx(i, { sets: e.sets.map((y, k) => (k === si ? { ...y, type: x.target.value as SetType } : y)) })}><option value="working">Work</option><option value="warmup">Warm-up</option><option value="drop">Drop</option><option value="failure">Failure</option></select>
                <NumInput ariaLabel="Min reps" value={s.repMin} onChange={v => v && setEx(i, { sets: e.sets.map((y, k) => (k === si ? { ...y, repMin: v } : y)) })} min={1} max={100} />
                <span className="muted">–</span>
                <NumInput ariaLabel="Max reps" value={s.repMax} onChange={v => v && setEx(i, { sets: e.sets.map((y, k) => (k === si ? { ...y, repMax: Math.max(v, y.repMin) } : y)) })} min={1} max={100} />
                <NumInput ariaLabel="Target weight" value={s.targetKg != null ? Number(fmtLoad(s.targetKg, wu)) : undefined} onChange={v => setEx(i, { sets: e.sets.map((y, k) => (k === si ? { ...y, targetKg: v != null ? (wu === 'kg' ? v : v * 0.45359237) : undefined } : y)) })} suffix={loadUnitLabel(wu)} placeholder="auto" />
                <button className="iconbtn" aria-label="Remove set" onClick={() => setEx(i, { sets: e.sets.filter((_, k) => k !== si) })}><Trash2 size={14} /></button>
              </div>
            ))}
            <div className="row wrap">
              <button className="btn sm" onClick={() => setEx(i, { sets: [...e.sets, { ...(e.sets[e.sets.length - 1] ?? { type: 'working', repMin: 8, repMax: 12 }) }] })}><Plus size={14} /> Set</button>
              <div style={{ width: 120 }}><NumInput ariaLabel="Rest seconds" value={e.restSec} onChange={v => setEx(i, { restSec: v ?? 0 })} suffix="s rest" min={0} max={900} /></div>
              {i < t.exercises.length - 1 && <button className="btn sm" aria-pressed={!!e.group} onClick={() => { const g = e.group ? undefined : String.fromCharCode(65 + new Set(t.exercises.map(x => x.group).filter(Boolean)).size); setT({ ...t, exercises: t.exercises.map((x, j) => (j === i || j === i + 1 ? { ...x, group: g } : x)) }) }}><Link2 size={14} /> {e.group ? `Superset ${e.group}` : 'Superset'}</button>}
            </div>
            <input className="input" placeholder="Notes (seat height, cues…)" value={e.notes ?? ''} onChange={x => setEx(i, { notes: x.target.value })} />
          </div>
        )
      })}
      <button className="btn block" onClick={() => setPicker(true)}><Plus size={18} /> Add exercises</button>
      <Field label="Routine notes"><textarea className="input" value={t.notes ?? ''} onChange={e => setT({ ...t, notes: e.target.value })} /></Field>
      {picker && <ExercisePicker multi onClose={() => setPicker(false)} onPick={ids => { setT({ ...t, exercises: [...t.exercises, ...ids.map(x => ({ key: uid(), exerciseId: x, restSec: lib.get(x)?.defaultRestSec ?? 120, sets: Array.from({ length: 3 }, () => ({ type: 'working' as SetType, repMin: 8, repMax: 12 })) }))] }); setPicker(false) }} />}
    </div>
  )
}

function ProgrammeEditor() {
  const nav = useNavigate()
  const { toast, today } = useApp()
  const templates = useLiveQuery(() => db.templates.orderBy('name').toArray(), [], [])
  const existing = useLiveQuery(async () => (await db.programmes.filter(p => p.active).first()) ?? null)
  const [p, setP] = useState<Programme | null>(null)
  useEffect(() => { if (existing !== undefined) setP(existing ?? { id: uid(), name: 'My programme', schedule: {}, active: true, createdAt: Date.now(), startDate: today, weeks: 8 }) }, [existing, today])
  if (!p) return null
  return (
    <div className="page">
      <header className="pagehead"><button className="iconbtn" aria-label="Back" onClick={() => nav('/workout')}><ChevronLeft /></button><h2 className="grow">Weekly schedule</h2><button className="btn primary sm" onClick={async () => { await db.programmes.toCollection().modify({ active: false }); await db.programmes.put({ ...p, active: true }); toast('Schedule saved'); nav('/workout') }}>Save</button></header>
      <Field label="Programme name"><input className="input" value={p.name} onChange={e => setP({ ...p, name: e.target.value })} /></Field>
      <div className="grid2">
        <Field label="Start date (week 1)"><input className="input" type="date" value={p.startDate ?? today} onChange={e => e.target.value && setP({ ...p, startDate: e.target.value })} /></Field>
        <NumInput label="Length (weeks, blank = ongoing)" value={p.weeks} onChange={v => setP({ ...p, weeks: v && v > 0 ? Math.round(v) : undefined })} min={1} max={52} />
      </div>
      <Toggle label="Paused" hint="Nothing is scheduled while paused, and the weeks don't count down" checked={!!p.paused} onChange={v => setP(v ? pauseProgramme(p, today) : resumeProgramme(p, today))} />
      {!templates.length && <p className="note">Create routines first, then assign them to days.</p>}
      <div className="list">{ORDER.map(d => (
        <div key={d} className="li"><span className="main"><span className="title">{['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d]}</span></span>
          <select className="input" style={{ width: 170 }} aria-label={`Routine for ${DAY[d]}`} value={p.schedule[d] ?? ''} onChange={e => setP({ ...p, schedule: { ...p.schedule, [d]: e.target.value || undefined } })}><option value="">Rest</option>{templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
        </div>))}</div>
    </div>
  )
}

function Library() {
  const nav = useNavigate()
  const [creating, setCreating] = useState<string | null>(null)
  const n = useLiveQuery(() => db.exercises.count(), [], 0)
  return (
    <div className="page">
      <header className="pagehead"><button className="iconbtn" aria-label="Back" onClick={() => nav('/workout')}><ChevronLeft /></button><div className="grow"><h2>Exercise library</h2><span className="tiny muted">{n} exercises</span></div><button className="btn sm" onClick={() => setCreating('')}><Plus size={16} /> Custom</button></header>
      <ExerciseBrowser onTap={e => nav(`/workout/exercise/${e.id}`)} onCreate={q => setCreating(q)} />
      {creating != null && <CustomExerciseSheet seedName={creating} onClose={() => setCreating(null)} onSaved={id => { setCreating(null); nav(`/workout/exercise/${id}`) }} />}
    </div>
  )
}

function HistoryList() {
  const nav = useNavigate()
  const lib = useLib()
  const sessions = useLiveQuery(() => db.sessions.where('status').equals('completed').reverse().sortBy('startedAt'), [], [] as WorkoutSession[])
  const [q, setQ] = useState('')
  const list = sessions.filter(s => !q || s.name.toLowerCase().includes(q.toLowerCase()) || s.exercises.some(e => lib.get(e.exerciseId)?.name.toLowerCase().includes(q.toLowerCase())))
  return (
    <div className="page">
      <header className="pagehead"><button className="iconbtn" aria-label="Back" onClick={() => nav('/workout')}><ChevronLeft /></button><h2 className="grow">History</h2></header>
      <div className="search"><input aria-label="Filter workouts" placeholder="Filter by workout or exercise" value={q} onChange={e => setQ(e.target.value)} /></div>
      {list.length ? <div className="list">{list.map(s => { const st = sessionStats(s, lib); return <button key={s.id} className="li" onClick={() => nav(`/workout/session/${s.id}`)}><span className="main"><span className="title">{s.name}</span><span className="meta">{formatDay(s.date)} · {st.durationMin ?? '?'} min · {st.sets} sets</span></span><span className="end small num">{Math.round(st.volume).toLocaleString('en-GB')} kg</span></button> })}</div> : <Empty icon={<History size={28} />} title="No workouts yet" />}
    </div>
  )
}

function SessionDetail() {
  const { id } = useParams()
  const nav = useNavigate()
  const { profile, toast } = useApp()
  const lib = useLib()
  const s = useLiveQuery(() => db.sessions.get(id!), [id])
  const all = useLiveQuery(() => db.sessions.where('status').equals('completed').toArray(), [], [] as WorkoutSession[])
  const [del, setDel] = useState(false)
  if (!s) return null
  const st = sessionStats(s, lib)
  const prs = detectPrs(s, all)
  const ms = muscleSets([s], lib, s.date, s.date)
  const wu = profile.units.weight
  return (
    <div className="page">
      <header className="pagehead"><button className="iconbtn" aria-label="Back" onClick={() => nav(-1)}><ChevronLeft /></button><div className="grow"><h2>{s.name}</h2><span className="small muted">{formatDay(s.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span></div><button className="btn sm" onClick={() => nav(`/workout/session/${s.id}/edit`)}><Pencil size={14} /> Edit</button></header>
      <div className="grid3 card center"><div><div className="mid num">{st.durationMin ?? '—'}</div><div className="tiny muted">min</div></div><div><div className="mid num">{Math.round(st.volume).toLocaleString('en-GB')}</div><div className="tiny muted">kg volume</div></div><div><div className="mid num">{st.reps}</div><div className="tiny muted">reps</div></div></div>
      {prs.length > 0 && <div className="card">{prs.map((p, i) => <div key={i} className="small"><Trophy size={14} color="var(--carbs)" /> <b>{lib.get(p.exerciseId)?.name}</b> · {p.label}</div>)}</div>}
      {s.exercises.map(e => <div key={e.key} className="card"><h3>{lib.get(e.exerciseId)?.name}</h3>{e.sets.map((x, i) => <div key={x.id} className="row between small num"><span className="muted">{x.type === 'working' ? `Set ${i + 1}` : x.type}</span><span>{fmtLoad(x.kg, wu)} {loadUnitLabel(wu)} × {x.reps}{x.rir != null ? ` · RIR ${x.rir}` : ''}</span></div>)}{e.notes && <p className="tiny muted">{e.notes}</p>}</div>)}
      <div className="card"><span className="label small muted">Hard sets by muscle</span><div className="row wrap">{[...ms.entries()].sort((a, b) => b[1] - a[1]).map(([m, v]) => <span key={m} className="tag">{MUSCLE_LABEL[m]} {v}</span>)}</div></div>
      {s.notes && <p className="note">{s.notes}</p>}
      <button className="btn danger block" onClick={() => setDel(true)}>Delete workout</button>
      {del && <Confirm title="Delete this workout?" body="Records and analytics will be recalculated. You can undo straight afterwards." onConfirm={async () => { await deleteSession(s.id); toast('Workout deleted', { undo: true }); nav('/workout') }} onClose={() => setDel(false)} />}
    </div>
  )
}
