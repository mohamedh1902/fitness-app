import { lazy, Suspense, useEffect, useState } from 'react'
import RecoverRoutines from './RecoverRoutines'
import { Route, Routes, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronDown, ChevronLeft, Copy, History, Link2, Pencil, Plus, Repeat, Trash2, Trophy } from 'lucide-react'
import { useApp } from '../../app/ctx'
import { Figure } from '../../ui/figure/Figure'
import { PATTERNS } from '../../ui/figure/patterns'
import { db, uid } from '../../db/db'
import { deleteSession, templateFromSession } from '../../db/repo'
import { SwipeRow } from '../../ui/SwipeRow'
import { formatDay } from '../../core/dates'
import { detectPrs, sessionStats, muscleSets } from '../../core/workout'
import type { Progression, SetType, TemplateExercise, TemplateSet, WorkoutSession, WorkoutTemplate } from '../../core/types'
import { MUSCLE_LABEL } from '../../data/exercises'
import { fmtLoad, loadUnitLabel } from '../../core/units'
import { Confirm, Empty, Field, NumInput, Seg, SortableList, haptic } from '../../ui/kit'
import { CustomExerciseSheet, ExerciseBrowser, ExercisePicker, ExerciseThumb } from './ExercisePicker'
import LiveWorkout from './LiveWorkout'
import ExerciseDetail from './ExerciseDetail'
import WorkoutHome, { ProgrammeList } from './WorkoutHome'
import ProgrammeBuilder, { ProgrammeRedirect } from './ProgrammeBuilder'
import MuscleAnalytics from './MuscleAnalytics'
import { estMinutes, useLib } from './shared'
export default function Workout() {
  return (
    <Routes>
      <Route index element={<WorkoutHome />} />
      <Route path="routine/:id" element={<RoutineBuilder />} />
      <Route path="programme" element={<ProgrammeRedirect />} />
      <Route path="programme/:id" element={<ProgrammeBuilder />} />
      <Route path="muscles" element={<MuscleAnalytics />} />
      <Route path="programmes" element={<ProgrammesPage />} />
      <Route path="library" element={<Library />} />
      <Route path="exercise/:id" element={<ExerciseDetail />} />
      <Route path="history" element={<HistoryList />} />
      <Route path="recover" element={<RecoverRoutines />} />
      <Route path="figures" element={<FigureGallery />} />
      <Route path="figures3d" element={<Suspense fallback={null}><Figure3DGallery /></Suspense>} />
      <Route path="session/:id" element={<SessionDetail />} />
      <Route path="session/:id/edit" element={<LiveWorkout />} />
    </Routes>
  )
}


const Figure3DLazy = lazy(() => import('../../ui/figure3d/Figure3D'))
function Figure3DGallery() {
  // QA view: one 3D figure at a time (not linked from the menus). ?p=<pattern>
  const [sp, setSp] = useSearchParams()
  const keys = Object.keys(PATTERNS)
  const p = sp.get('p') ?? keys[0]
  return (
    <div className="page">
      <header className="pagehead"><h2>3D figures</h2><select className="input" aria-label="Pattern" value={p} onChange={e => setSp({ p: e.target.value })}>{keys.map(k => <option key={k}>{k}</option>)}</select></header>
      <Figure3DLazy key={p} patternId={p} primary={['chest', 'quads']} secondary={['triceps']} label={p} />
    </div>
  )
}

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

const PROGRESSION_LABEL: Record<Progression, string> = { double: 'Double progression (reps, then load)', linear: 'Linear (add load each session)', rir: 'By reps in reserve', none: 'No suggestions' }
const SET_TYPES: [SetType, string][] = [['working', 'Work'], ['warmup', 'Warm-up'], ['drop', 'Drop'], ['myo', 'Myo-rep'], ['failure', 'Failure']]

function RoutineBuilder() {
  const { id } = useParams()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const back = params.get('back') ?? '/workout'
  const { toast, profile } = useApp()
  const lib = useLib()
  const existing = useLiveQuery(async () => (id && id !== 'new' ? (await db.templates.get(id)) ?? null : null), [id])
  const [t, setT] = useState<WorkoutTemplate>({ id: uid(), name: '', exercises: [], createdAt: Date.now(), updatedAt: Date.now() })
  const [picker, setPicker] = useState<null | { swap?: number }>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  useEffect(() => { if (existing && !loaded) { setT(existing); setLoaded(true) } }, [existing, loaded])
  if (existing === undefined) return null
  const setEx = (i: number, p: Partial<TemplateExercise>) => setT({ ...t, exercises: t.exercises.map((e, j) => (j === i ? { ...e, ...p } : e)) })
  const setSet = (i: number, si: number, p: Partial<TemplateSet>) => setEx(i, { sets: t.exercises[i].sets.map((y, k) => (k === si ? { ...y, ...p } : y)) })
  const wu = profile.units.weight
  const nextGroup = () => { const used = new Set(t.exercises.map(x => x.group).filter(Boolean)); let c = 65; while (used.has(String.fromCharCode(c))) c++; return String.fromCharCode(c) }
  const link = (i: number, kind: 'superset' | 'circuit') => {
    const e = t.exercises[i]
    if (e.group) { const g = e.group; setT({ ...t, exercises: t.exercises.map(x => (x.group === g ? { ...x, group: undefined, groupKind: undefined } : x)) }); return }
    const g = t.exercises[i + 1]?.group ?? nextGroup()
    setT({ ...t, exercises: t.exercises.map((x, j) => (j === i || j === i + 1 || x.group === g ? { ...x, group: g, groupKind: kind } : x)) })
  }
  const add = (ids: string[]) => {
    const made = ids.map(x => { const ex = lib.get(x); const cardio = ex?.category === 'cardio'; return { key: uid(), exerciseId: x, restSec: ex?.defaultRestSec ?? 120, progression: 'double' as Progression, sets: Array.from({ length: cardio ? 1 : 3 }, () => ({ type: 'working' as SetType, repMin: 8, repMax: 12, targetRir: cardio ? undefined : 2 })) } })
    if (picker?.swap != null) setT({ ...t, exercises: t.exercises.map((e, j) => (j === picker.swap ? { ...e, exerciseId: ids[0] } : e)) })
    else setT({ ...t, exercises: [...t.exercises, ...made] })
    setPicker(null)
  }
  const save = async () => { await db.templates.put({ ...t, name: t.name.trim(), updatedAt: Date.now() }); haptic('success'); toast('Workout saved'); nav(back) }
  return (
    <div className="page">
      <header className="pagehead"><button className="iconbtn" aria-label="Back" onClick={() => nav(back)}><ChevronLeft /></button><h2 className="grow">{id === 'new' ? 'New workout' : 'Edit workout'}</h2><button className="btn primary sm" disabled={!t.name.trim() || !t.exercises.length} onClick={save}>Save</button></header>
      <Field label="Name"><input className="input" value={t.name} placeholder="e.g. Push A" onChange={e => setT({ ...t, name: e.target.value })} /></Field>
      {t.exercises.length > 0 && <p className="tiny muted">{t.exercises.length} exercises · {t.exercises.reduce((a, e) => a + e.sets.length, 0)} sets · about {estMinutes(t)} min. Drag the handle to reorder.</p>}
      <SortableList label="Exercises" items={t.exercises} keyOf={e => e.key} onChange={exercises => setT({ ...t, exercises })} render={(e, i, handle) => {
        const ex = lib.get(e.exerciseId)
        const isOpen = open === e.key
        const work = e.sets.filter(s => s.type !== 'warmup')
        return (
          <div className="rb-ex" style={{ borderLeft: e.group ? '4px solid var(--accent)' : undefined }}>
            <div className="row" style={{ gap: 6 }}>{handle}
              {ex && <ExerciseThumb ex={ex} />}
              <button className="main" style={{ background: 'none', border: 0, padding: 0, textAlign: 'left', flex: 1, minWidth: 0 }} aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : e.key)}>
                <span className="title" style={{ display: 'block', fontWeight: 650 }}>{ex?.name ?? 'Unknown exercise'}</span>
                <span className="meta tiny muted" style={{ display: 'block' }}>{work.length} × {work[0]?.repMin}–{work[0]?.repMax}{work[0]?.targetRir != null ? ` @ ${work[0].targetRir} RIR` : work[0]?.targetRpe != null ? ` @ RPE ${work[0].targetRpe}` : ''}{e.warmupSets ? ` · ${e.warmupSets} warm-up` : ''} · rest {Math.round(e.restSec / 15) / 4} min{e.group ? ` · ${e.groupKind === 'circuit' ? 'circuit' : 'superset'} ${e.group}` : ''}</span>
              </button>
              <ChevronDown size={18} className={'chev' + (isOpen ? '' : ' closed')} />
            </div>
            {isOpen && <div className="stack" style={{ gap: 8, marginTop: 8 }}>
              <div className="settable rb">
                <div className="tiny muted rb-row"><span>Type</span><span>Reps</span><span>Load</span><span>RIR</span><span>RPE</span><span /></div>
                {e.sets.map((s, si) => (
                  <div key={si} className="rb-row">
                    <select className="input" aria-label={`Set ${si + 1} type`} value={s.type} onChange={x => setSet(i, si, { type: x.target.value as SetType })}>{SET_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                    <span className="row" style={{ gap: 2 }}><NumInput ariaLabel={`Set ${si + 1} min reps`} value={s.repMin} onChange={v => v && setSet(i, si, { repMin: v, repMax: Math.max(v, s.repMax) })} min={1} max={100} /><span className="muted">–</span><NumInput ariaLabel={`Set ${si + 1} max reps`} value={s.repMax} onChange={v => v && setSet(i, si, { repMax: Math.max(v, s.repMin) })} min={1} max={100} /></span>
                    <NumInput ariaLabel={`Set ${si + 1} target load`} value={s.targetKg != null ? Number(fmtLoad(s.targetKg, wu)) : undefined} onChange={v => setSet(i, si, { targetKg: v != null ? (wu === 'kg' ? v : v * 0.45359237) : undefined })} placeholder="auto" />
                    <NumInput ariaLabel={`Set ${si + 1} target RIR`} value={s.targetRir} onChange={v => setSet(i, si, { targetRir: v, targetRpe: v != null ? undefined : s.targetRpe })} min={0} max={5} placeholder="–" />
                    <NumInput ariaLabel={`Set ${si + 1} target RPE`} value={s.targetRpe} onChange={v => setSet(i, si, { targetRpe: v, targetRir: v != null ? undefined : s.targetRir })} min={5} max={10} step={0.5} placeholder="–" />
                    <button className="iconbtn" aria-label={`Remove set ${si + 1}`} onClick={() => setEx(i, { sets: e.sets.filter((_, k) => k !== si) })}><Trash2 size={14} /></button>
                  </div>
                ))}
              </div>
              <p className="tiny faint">Load in {loadUnitLabel(wu)}; leave it on auto to use smart suggestions from your history. Set either RIR (reps in reserve) or RPE.</p>
              <div className="row wrap">
                <button className="btn sm" onClick={() => setEx(i, { sets: [...e.sets, { ...(e.sets[e.sets.length - 1] ?? { type: 'working', repMin: 8, repMax: 12 }) }] })}><Plus size={14} /> Set</button>
                <div style={{ width: 120 }}><NumInput ariaLabel="Rest seconds" value={e.restSec} onChange={v => setEx(i, { restSec: v ?? 0 })} suffix="s rest" min={0} max={900} /></div>
                <div style={{ width: 150 }}><NumInput ariaLabel="Warm-up sets" value={e.warmupSets ?? 0} onChange={v => setEx(i, { warmupSets: v ? Math.min(4, Math.round(v)) : undefined })} suffix="warm-up sets" min={0} max={4} /></div>
              </div>
              <Field label="Progression"><select className="input" value={e.progression ?? 'double'} onChange={x => setEx(i, { progression: x.target.value as Progression })}>{(Object.keys(PROGRESSION_LABEL) as Progression[]).map(k => <option key={k} value={k}>{PROGRESSION_LABEL[k]}</option>)}</select></Field>
              <div className="row wrap">
                {(i < t.exercises.length - 1 || e.group) && <button className="btn sm" aria-pressed={!!e.group && e.groupKind !== 'circuit'} onClick={() => link(i, 'superset')}><Link2 size={14} /> {e.group ? 'Unlink' : 'Superset with next'}</button>}
                {!e.group && i < t.exercises.length - 1 && <button className="btn sm" onClick={() => link(i, 'circuit')}><Link2 size={14} /> Circuit with next</button>}
                <button className="btn sm" onClick={() => setPicker({ swap: i })}><Repeat size={14} /> Swap</button>
                <button className="btn sm" onClick={() => { const xs = [...t.exercises]; xs.splice(i + 1, 0, { ...e, key: uid(), group: undefined, groupKind: undefined, sets: e.sets.map(x => ({ ...x })) }); setT({ ...t, exercises: xs }) }}><Copy size={14} /> Duplicate</button>
                <button className="btn sm danger" onClick={() => setT({ ...t, exercises: t.exercises.filter((_, j) => j !== i) })}><Trash2 size={14} /> Remove</button>
              </div>
              <input className="input" placeholder="Notes (seat height, cues…)" value={e.notes ?? ''} onChange={x => setEx(i, { notes: x.target.value })} />
            </div>}
          </div>
        )
      }} />
      <button className="btn block" onClick={() => setPicker({})}><Plus size={18} /> Add exercises</button>
      <Field label="Workout notes"><textarea className="input" value={t.notes ?? ''} onChange={e => setT({ ...t, notes: e.target.value })} /></Field>
      {picker && <ExercisePicker multi={picker.swap == null} title={picker.swap != null ? 'Swap exercise' : 'Add exercises'} onClose={() => setPicker(null)} onPick={add} />}
    </div>
  )
}

function ProgrammesPage() {
  const nav = useNavigate()
  const programmes = useLiveQuery(() => db.programmes.toArray(), [], [])
  return (
    <div className="page">
      <header className="pagehead"><button className="iconbtn" aria-label="Back" onClick={() => nav('/workout')}><ChevronLeft /></button><h2 className="grow">Training programmes</h2></header>
      <ProgrammeList programmes={programmes} />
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
  const { toast } = useApp()
  const lib = useLib()
  const sessions = useLiveQuery(() => db.sessions.where('status').equals('completed').reverse().sortBy('startedAt'), [], [] as WorkoutSession[])
  const [q, setQ] = useState('')
  const list = sessions.filter(s => !q || s.name.toLowerCase().includes(q.toLowerCase()) || s.exercises.some(e => lib.get(e.exerciseId)?.name.toLowerCase().includes(q.toLowerCase())))
  return (
    <div className="page">
      <header className="pagehead"><button className="iconbtn" aria-label="Back" onClick={() => nav('/workout')}><ChevronLeft /></button><h2 className="grow">History</h2></header>
      <div className="search"><input aria-label="Filter workouts" placeholder="Filter by workout or exercise" value={q} onChange={e => setQ(e.target.value)} /></div>
      {list.length ? <div className="list">{list.map(s => { const st = sessionStats(s, lib); return <SwipeRow key={s.id} label={s.name} actions={[
        { label: 'Save as workout', icon: <Copy size={18} />, tone: 'accent', onAction: async () => { await templateFromSession(s, s.name); toast(`Saved “${s.name}” to your workouts`) } },
        // completed history: always confirmed, and undoable
        { label: 'Delete', icon: <Trash2 size={18} />, tone: 'danger', onAction: async () => { await deleteSession(s.id); toast('Workout deleted', { undo: true }) }, confirm: { title: `Delete ${s.name} on ${formatDay(s.date)}?`, body: 'This removes a completed workout from your history. Records and analytics will be recalculated. You can undo straight afterwards.', button: 'Delete workout' } },
      ]}><button className="li" onClick={() => nav(`/workout/session/${s.id}`)}><span className="main"><span className="title">{s.name}</span><span className="meta">{formatDay(s.date)} · {st.durationMin ?? '?'} min · {st.sets} sets</span></span><span className="end small num">{Math.round(st.volume).toLocaleString('en-GB')} kg</span></button></SwipeRow> })}</div> : <Empty icon={<History size={28} />} title="No workouts yet" />}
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
      {s.exercises.map(e => { const ex = lib.get(e.exerciseId); return <div key={e.key} className="card"><div className="row" style={{ gap: 10 }}>{ex && <ExerciseThumb ex={ex} />}<h3>{ex?.name ?? 'Unknown exercise'}</h3></div>{e.sets.map((x, i) => <div key={x.id} className="row between small num"><span className="muted">{x.type === 'working' ? `Set ${i + 1}` : x.type}</span><span>{fmtLoad(x.kg, wu)} {loadUnitLabel(wu)} × {x.reps}{x.rir != null ? ` · RIR ${x.rir}` : ''}</span></div>)}{e.notes && <p className="tiny muted">{e.notes}</p>}</div> })}
      <div className="card"><span className="label small muted">Hard sets by muscle</span><div className="row wrap">{[...ms.entries()].sort((a, b) => b[1] - a[1]).map(([m, v]) => <span key={m} className="tag">{MUSCLE_LABEL[m]} {v}</span>)}</div></div>
      {s.notes && <p className="note">{s.notes}</p>}
      <button className="btn danger block" onClick={() => setDel(true)}>Delete workout</button>
      {del && <Confirm title="Delete this workout?" body="Records and analytics will be recalculated. You can undo straight afterwards." onConfirm={async () => { await deleteSession(s.id); toast('Workout deleted', { undo: true }); nav('/workout') }} onClose={() => setDel(false)} />}
    </div>
  )
}
