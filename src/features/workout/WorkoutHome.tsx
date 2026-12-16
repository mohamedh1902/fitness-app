import { useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Archive, ArchiveRestore, BarChart3, BookOpen, Check, ChevronDown, ChevronLeft, ChevronRight, Copy, Dumbbell, History, MoreHorizontal, Pause, Pencil, Play, Plus, Settings2, Star, Trash2, Trophy } from 'lucide-react'
import { useApp } from '../../app/ctx'
import { db, uid } from '../../db/db'
import { deleteTemplate, duplicateTemplate, startWorkout } from '../../db/repo'
import { missingImportedRoutineIds } from '../../services/recoverRoutines'
import { addDays, formatDay, startOfWeek, type DateKey } from '../../core/dates'
import { detectPrs, muscleSets, sessionStats, trainingInsights, weeklyVolumeSeries } from '../../core/workout'
import { pauseProgramme, programmeProgress, resumeProgramme } from '../../core/programme'
import { weekTargetFor } from '../../core/periodisation'
import type { Programme, WorkoutSession, WorkoutTemplate } from '../../core/types'
import { MUSCLE_LABEL } from '../../data/exercises'
import { Chart } from '../../ui/charts'
import { Bar, Confirm, Empty, Sheet, SortableList, Toggle, haptic } from '../../ui/kit'
import { ExerciseThumb } from './ExercisePicker'
import { SwipeRow } from '../../ui/SwipeRow'
import { ProgrammeIcon, StarterTemplates, estMinutes, routineMuscles, scheduledOn, useLib } from './shared'

type SectionId = 'programme' | 'workouts' | 'programmes' | 'week' | 'muscles' | 'history' | 'records'
const SECTIONS: { id: SectionId; label: string }[] = [
  { id: 'programme', label: 'Active programme' }, { id: 'workouts', label: 'Workouts' }, { id: 'programmes', label: 'Programmes' },
  { id: 'week', label: 'Training stats' }, { id: 'muscles', label: 'Muscles trained' }, { id: 'history', label: 'History' }, { id: 'records', label: 'Recent records' },
]
type Layout = { order: SectionId[]; hidden: SectionId[]; collapsed: SectionId[] }
const LAYOUT_KEY = 'workout-home-layout'
function loadLayout(): Layout {
  try {
    const l = JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? 'null') as Layout | null
    if (l?.order) return { ...l, order: [...l.order.filter(id => SECTIONS.some(s => s.id === id)), ...SECTIONS.map(s => s.id).filter(id => !l.order.includes(id))] }
  } catch { /* fall through to default */ }
  return { order: SECTIONS.map(s => s.id), hidden: [], collapsed: [] }
}

export default function WorkoutHome() {
  const nav = useNavigate()
  const { today, profile, toast } = useApp()
  const lib = useLib()
  const templates = useLiveQuery(() => db.templates.orderBy('name').toArray(), [], [] as WorkoutTemplate[])
  const sessions = useLiveQuery(() => db.sessions.where('status').equals('completed').toArray(), [], [] as WorkoutSession[])
  const active = useLiveQuery(() => db.sessions.where('status').equals('active').first())
  const programmes = useLiveQuery(() => db.programmes.toArray(), [], [] as Programme[])
  const programme = programmes.find(p => p.active && !p.archived)
  const [layout, setLayoutState] = useState(loadLayout)
  const setLayout = (l: Layout) => { setLayoutState(l); localStorage.setItem(LAYOUT_KEY, JSON.stringify(l)) }
  const [customise, setCustomise] = useState(false)
  const [weekStart, setWeekStart] = useState(() => startOfWeek(today))
  const [day, setDay] = useState(today)
  const [menu, setMenu] = useState<WorkoutTemplate | null>(null)
  const [del, setDel] = useState<WorkoutTemplate | null>(null)
  // routines an import added that aren't here any more (deleted, or never reached this device)
  const missingImported = useLiveQuery(() => missingImportedRoutineIds(), [templates.length], [] as string[])
  const tplById = useMemo(() => new Map(templates.map(t => [t.id, t])), [templates])
  const byDate = useMemo(() => { const m = new Map<string, WorkoutSession[]>(); for (const s of sessions) m.set(s.date, [...(m.get(s.date) ?? []), s]); return m }, [sessions])

  const go = async (t?: WorkoutTemplate) => {
    const wt = t && programme && scheduledOn(programme, today) === t.id ? weekTargetFor(programme, today) : undefined
    haptic('medium') // at the tap, before any waiting, so it fires on every device
    await startWorkout(t, today, wt); nav('/live')
  }
  const toggleCollapse = (id: SectionId) => { haptic('light'); setLayout({ ...layout, collapsed: layout.collapsed.includes(id) ? layout.collapsed.filter(x => x !== id) : [...layout.collapsed, id] }) }

  const wk = startOfWeek(today)
  const thisWeek = sessions.filter(s => s.date >= wk)
  const recent = [...sessions].sort((a, b) => b.startedAt - a.startedAt)

  const sectionBody: Record<SectionId, () => ReactNode> = {
    programme: () => <ActiveProgramme p={programme} sessions={sessions} templates={tplById} today={today} />,
    workouts: () => <>
      <div className="row wrap"><button className="btn sm" onClick={() => nav('/workout/routine/new')}><Plus size={16} /> New workout</button><StarterTemplates label="Templates" /></div>
      {missingImported.length > 0 && <button className="note row between" style={{ width: '100%', textAlign: 'left', border: 0, cursor: 'pointer' }} onClick={() => nav('/workout/recover')} data-testid="missing-banner"><span>{missingImported.length === 1 ? 'A routine from one of your imports is missing.' : `${missingImported.length} routines from your imports are missing.`} Find and restore</span><ChevronRight size={16} /></button>}
      {templates.length ? <div className="stack" style={{ gap: 8 }}>{templates.map(t => (
        <SwipeRow key={t.id} className="swipe-card" more={false} label={t.name} actions={[
          { label: 'Edit', icon: <Pencil size={18} />, tone: 'neutral', onAction: () => nav(`/workout/routine/${t.id}`) },
          { label: 'Copy', icon: <Copy size={18} />, tone: 'accent', onAction: async () => { await duplicateTemplate(t.id); toast(`${t.name} duplicated`) } },
          { label: 'Delete', icon: <Trash2 size={18} />, tone: 'danger', onAction: () => setDel(t) },
        ]}>
        <div className="card routine">
          <button className="routine-main" onClick={() => nav(`/workout/routine/${t.id}`)} aria-label={`Edit ${t.name}`}>
            <span className="title">{t.name}</span>
            <span className="meta">{t.exercises.length} exercises · about {estMinutes(t)} min</span>
            <span className="row wrap" style={{ gap: 4 }}>{routineMuscles(t, lib).map(m => <span key={m} className="tag">{MUSCLE_LABEL[m as keyof typeof MUSCLE_LABEL]}</span>)}</span>
          </button>
          <button className="iconbtn" aria-label={`More actions for ${t.name}`} onClick={() => setMenu(t)}><MoreHorizontal size={18} /></button>
          <button className="iconbtn filled" data-haptic aria-label={`Start ${t.name}`} onClick={() => go(t)}><Play size={18} /></button>
        </div></SwipeRow>))}</div>
        : <Empty icon={<Dumbbell size={28} />} title="No workouts yet" body="Create one, use a template, or finish a workout and save it." action={<StarterTemplates />} />}
    </>,
    programmes: () => <ProgrammeList programmes={programmes} />,
    week: () => <WeekStats sessions={sessions} thisWeek={thisWeek} goal={profile.trainingGoalPerWeek} />,
    muscles: () => <MusclesThisWeek sessions={sessions} from={wk} today={today} />,
    history: () => recent.length ? <>
      <div className="list">{recent.slice(0, 4).map(s => { const st = sessionStats(s, lib); return <button key={s.id} className="li" onClick={() => nav(`/workout/session/${s.id}`)}><span className="main"><span className="title">{s.name}</span><span className="meta">{formatDay(s.date)} · {st.durationMin ?? '?'} min · {st.sets} sets · {Math.round(st.volume).toLocaleString('en-GB')} kg</span></span><ChevronRight size={16} className="faint" /></button> })}</div>
      <button className="btn sm" onClick={() => nav('/workout/history')}><History size={16} /> All workouts</button>
    </> : <p className="small muted">Finished workouts appear here.</p>,
    records: () => <RecentRecords sessions={recent} />,
  }

  return (
    <div className="page">
      <header className="pagehead"><h1 className="grow">Workouts</h1>
        <button className="iconbtn" aria-label="Exercise library" onClick={() => nav('/workout/library')}><BookOpen size={20} /></button>
        <button className="iconbtn" aria-label="Muscle analytics" onClick={() => nav('/workout/muscles')}><BarChart3 size={20} /></button>
        <button className="iconbtn" aria-label="Workout history" onClick={() => nav('/workout/history')}><History size={20} /></button>
        <button className="iconbtn" aria-label="Customise this page" onClick={() => setCustomise(true)}><Settings2 size={20} /></button>
      </header>

      {active && <button className="card tap resume" onClick={() => nav('/live')}><div className="row between"><div><div className="tiny muted">In progress · started {new Date(active.startedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</div><h3>{active.name}</h3></div><span className="btn primary">Resume</span></div></button>}

      <div className="card weekcal">
        <div className="row between">
          <button className="iconbtn" aria-label="Previous week" onClick={() => { haptic('selection'); setWeekStart(addDays(weekStart, -7)) }}><ChevronLeft size={18} /></button>
          <button className="small" style={{ background: 'none', border: 0, fontWeight: 650 }} onClick={() => { setWeekStart(startOfWeek(today)); setDay(today) }}>{weekStart === startOfWeek(today) ? 'This week' : `${formatDay(weekStart, { day: 'numeric', month: 'short' })} – ${formatDay(addDays(weekStart, 6), { day: 'numeric', month: 'short' })}`}</button>
          <button className="iconbtn" aria-label="Next week" onClick={() => { haptic('selection'); setWeekStart(addDays(weekStart, 7)) }}><ChevronRight size={18} /></button>
        </div>
        <div className="weekcal-days" role="tablist" aria-label="Days">{Array.from({ length: 7 }, (_, i) => {
          const d = addDays(weekStart, i)
          const done = byDate.has(d)
          const sched = scheduledOn(programme, d)
          const state = done ? 'done' : sched ? (d < today ? 'missed' : 'planned') : 'rest'
          return <button key={d} role="tab" aria-selected={d === day} className={`wday ${state}${d === today ? ' today' : ''}`} onClick={() => { haptic('selection'); setDay(d) }} aria-label={`${formatDay(d, { weekday: 'long', day: 'numeric', month: 'long' })}: ${done ? 'completed' : sched ? `${tplById.get(sched)?.name ?? 'workout'} scheduled` : 'rest day'}`}>
            <span className="tiny">{formatDay(d, { weekday: 'narrow' })}</span><span className="num">{Number(d.slice(8))}</span><span className="dot">{done ? <Check size={10} strokeWidth={3} /> : null}</span>
          </button>
        })}</div>
        <DayPanel day={day} today={today} done={byDate.get(day) ?? []} scheduled={tplById.get(scheduledOn(programme, day) ?? '')} programme={programme} onStart={go} />
      </div>

      {layout.order.filter(id => !layout.hidden.includes(id)).map(id => {
        if (id === 'programme' && !programme) return null
        const meta = SECTIONS.find(s => s.id === id)!
        const closed = layout.collapsed.includes(id)
        return <section key={id} className="hsec" aria-label={meta.label}>
          <button className="hsec-head" aria-expanded={!closed} onClick={() => toggleCollapse(id)}><h2>{meta.label}</h2><ChevronDown size={18} className={'chev' + (closed ? ' closed' : '')} /></button>
          {!closed && <div className="hsec-body">{sectionBody[id]()}</div>}
        </section>
      })}

      {customise && <Sheet title="Customise workouts page" onClose={() => setCustomise(false)}>
        <p className="small muted">Drag to reorder. Turn sections off to hide them.</p>
        <SortableList label="Sections" items={layout.order} keyOf={x => x} onChange={order => setLayout({ ...layout, order })} render={(id, _i, handle) => {
          const meta = SECTIONS.find(s => s.id === id)!
          return <div className="li">{handle}<span className="main"><Toggle label={meta.label} checked={!layout.hidden.includes(id)} onChange={v => setLayout({ ...layout, hidden: v ? layout.hidden.filter(x => x !== id) : [...layout.hidden, id] })} /></span></div>
        }} />
        <button className="btn" onClick={() => setLayout({ order: SECTIONS.map(s => s.id), hidden: [], collapsed: [] })}>Reset to default</button>
      </Sheet>}
      {menu && <Sheet title={menu.name} onClose={() => setMenu(null)}>
        <div className="list">
          <button className="li" onClick={() => { const t = menu; setMenu(null); void go(t) }}><Play size={18} /><span className="main"><span className="title">Start</span></span></button>
          <button className="li" onClick={() => { setMenu(null); nav(`/workout/routine/${menu.id}`) }}><Pencil size={18} /><span className="main"><span className="title">Edit</span></span></button>
          <button className="li" onClick={async () => { await duplicateTemplate(menu.id); setMenu(null); haptic('success') }}><Copy size={18} /><span className="main"><span className="title">Duplicate</span></span></button>
          <button className="li danger" onClick={() => { setDel(menu); setMenu(null) }}><Trash2 size={18} /><span className="main"><span className="title">Delete</span></span></button>
        </div>
      </Sheet>}
      {del && <Confirm title={`Delete ${del.name}?`} body="Past workouts are kept. Programme days that used it become rest days." onConfirm={async () => {
        const name = del.name
        await deleteTemplate(del.id)
        toast(`Deleted ${name}`, { undo: true })
      }} onClose={() => setDel(null)} />}
    </div>
  )
}

function DayPanel({ day, today, done, scheduled, programme, onStart }: { day: DateKey; today: DateKey; done: WorkoutSession[]; scheduled?: WorkoutTemplate; programme?: Programme; onStart: (t?: WorkoutTemplate) => void }) {
  const nav = useNavigate()
  const lib = useLib()
  const wt = programme && day >= today ? weekTargetFor(programme, day) : undefined
  return (
    <div className="daypanel">
      <div className="tiny muted">{day === today ? 'Today' : formatDay(day, { weekday: 'long', day: 'numeric', month: 'short' })}{wt ? ` · week ${wt.week}${wt.note ? ` (${wt.note})` : ''}` : ''}</div>
      {done.map(s => { const st = sessionStats(s, lib); return <button key={s.id} className="li" onClick={() => nav(`/workout/session/${s.id}`)}><Check size={18} color="var(--good)" /><span className="main"><span className="title">{s.name}</span><span className="meta">{st.sets} sets · {st.durationMin ?? '?'} min · {Math.round(st.volume).toLocaleString('en-GB')} kg</span></span><ChevronRight size={16} className="faint" /></button> })}
      {scheduled && !done.length && <>
        <div className="row between"><div><h3>{scheduled.name}</h3><span className="small muted">{scheduled.exercises.length} exercises · about {estMinutes(scheduled)} min{wt ? ` · aim for ${wt.rir} reps in reserve` : ''}</span></div>{day >= today && <button className="btn primary" data-haptic onClick={() => onStart(scheduled)}><Play size={18} /> {day === today ? 'Start' : 'Start now'}</button>}</div>
        <div className="ex-strip">{scheduled.exercises.slice(0, 8).map(e => { const ex = lib.get(e.exerciseId); return ex ? <button key={e.key} className="ex-chip" onClick={() => nav(`/workout/exercise/${ex.id}`)}><ExerciseThumb ex={ex} demo={false} /><span className="tiny clamp2">{ex.name}</span><span className="tiny muted">{e.sets.filter(s => s.type !== 'warmup').length} × {e.sets[0]?.repMin}–{e.sets[0]?.repMax}</span></button> : null })}</div>
        {day < today && <p className="tiny muted">Missed. Programmes don't shift automatically; you can train it today from Workouts.</p>}
      </>}
      {!scheduled && !done.length && <p className="small muted">{day < today ? 'No workout logged.' : programme?.paused ? 'Programme paused.' : programme ? 'Rest day.' : 'Nothing scheduled.'}</p>}
      {day === today && <button className="btn block" onClick={() => onStart()}><Plus size={18} /> Start empty workout</button>}
    </div>
  )
}

function ActiveProgramme({ p, sessions, templates, today }: { p?: Programme; sessions: WorkoutSession[]; templates: Map<string, WorkoutTemplate>; today: DateKey }) {
  const nav = useNavigate()
  if (!p) return null
  const prog = programmeProgress(p, sessions, today)
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i)).map(d => ({ d, t: scheduledOn(p, d) })).filter(x => x.t)
  const doneThisWeek = sessions.filter(s => s.date >= startOfWeek(today) && s.templateId && Object.values(p.schedule).includes(s.templateId))
  const wt = weekTargetFor(p, today)
  return (
    <div className="card">
      <div className="row" style={{ gap: 10 }}><ProgrammeIcon p={p} /><div className="grow"><h3>{p.name}</h3><span className="tiny muted">{p.paused ? 'Paused' : `Week ${prog.week}${prog.weeks ? ` of ${prog.weeks}` : ''}`}{wt?.note ? ` · ${wt.note}` : ''}</span></div>
        <button className="btn sm" onClick={async () => { await db.programmes.put(p.paused ? resumeProgramme(p, today) : pauseProgramme(p, today)); haptic('medium') }}>{p.paused ? <><Play size={14} /> Resume</> : <><Pause size={14} /> Pause</>}</button>
        <button className="btn sm" onClick={() => nav(`/workout/programme/${p.id}`)}>Edit</button></div>
      {prog.weeks ? <Bar value={Math.min(prog.week, prog.weeks)} max={prog.weeks} label="Programme progress" color={p.colour} /> : null}
      <div className="grid3">
        <div><div className="tiny muted">This week</div><b className="num">{doneThisWeek.length} done</b></div>
        <div><div className="tiny muted">Sessions</div><b className="num">{prog.completed} / {prog.planned}</b></div>
        <div><div className="tiny muted">Adherence</div><b className="num">{prog.adherence != null ? `${Math.round(prog.adherence * 100)}%` : '—'}</b></div>
      </div>
      {prog.finished && <p className="note">You've completed the planned {prog.weeks} weeks. Edit the programme to extend it or start a new block.</p>}
      {!p.paused && days.length > 0 && <div className="stack" style={{ gap: 2 }}><span className="tiny muted">Upcoming</span>{days.slice(0, 4).map(x => <span key={x.d} className="small">{x.d === today ? 'Today' : formatDay(x.d, { weekday: 'short', day: 'numeric' })} · {templates.get(x.t!)?.name ?? 'Workout'}</span>)}</div>}
    </div>
  )
}

export function ProgrammeList({ programmes }: { programmes: Programme[] }) {
  const nav = useNavigate()
  const { toast, today } = useApp()
  const [showArchived, setShowArchived] = useState(false)
  const [del, setDel] = useState<Programme | null>(null)
  const live = programmes.filter(p => !p.archived).sort((a, b) => Number(b.active) - Number(a.active) || b.createdAt - a.createdAt)
  const archived = programmes.filter(p => p.archived)
  const activate = async (p: Programme) => { await db.transaction('rw', db.programmes, async () => { await db.programmes.toCollection().modify({ active: false }); await db.programmes.put({ ...p, active: true, archived: false, startDate: p.startDate ?? today }) }); haptic('success'); toast(`${p.name} is now your active programme`) }
  const row = (p: Programme) => (
    <SwipeRow key={p.id} more={false} label={p.name} actions={[
      { label: p.archived ? 'Restore' : 'Archive', icon: p.archived ? <ArchiveRestore size={18} /> : <Archive size={18} />, tone: 'neutral', onAction: async () => { await db.programmes.put({ ...p, archived: !p.archived, active: p.archived ? p.active : false }); toast(p.archived ? 'Programme restored' : 'Programme archived') } },
      { label: 'Delete', icon: <Trash2 size={18} />, tone: 'danger', onAction: () => setDel(p) },
    ]}>
    <div className="li">
      <ProgrammeIcon p={p} />
      <button className="main" style={{ background: 'none', border: 0, textAlign: 'left', padding: 0 }} onClick={() => nav(`/workout/programme/${p.id}`)}>
        <span className="title" style={{ display: 'block' }}>{p.name}{p.active && !p.archived && <span className="tag accent" style={{ marginLeft: 6 }}>Active</span>}</span>
        <span className="meta" style={{ display: 'block' }}>{Object.values(p.schedule).filter(Boolean).length} days a week{p.weeks ? ` · ${p.weeks} weeks` : ''}{p.periodisation && p.periodisation !== 'static' ? ` · ${p.periodisation === 'reverse' ? 'reverse linear' : p.periodisation}` : ''}</span>
      </button>
      {!p.active && !p.archived && <button className="iconbtn" aria-label={`Make ${p.name} active`} onClick={() => activate(p)}><Star size={16} /></button>}
      <button className="iconbtn" aria-label={`Duplicate ${p.name}`} onClick={async () => { await db.programmes.put({ ...p, id: uid(), name: `${p.name} (copy)`, active: false, archived: false, createdAt: Date.now(), paused: false, pausedDays: 0, pausedOn: undefined }); toast('Programme duplicated') }}><Copy size={16} /></button>
      <button className="iconbtn" aria-label={p.archived ? `Restore ${p.name}` : `Archive ${p.name}`} onClick={async () => { await db.programmes.put({ ...p, archived: !p.archived, active: p.archived ? p.active : false }); toast(p.archived ? 'Programme restored' : 'Programme archived') }}>{p.archived ? <ArchiveRestore size={16} /> : <Archive size={16} />}</button>
      {p.archived && <button className="iconbtn" aria-label={`Delete ${p.name}`} onClick={() => setDel(p)}><Trash2 size={16} /></button>}
    </div>
    </SwipeRow>
  )
  return <>
    <div className="row wrap"><button className="btn sm" onClick={() => nav('/workout/programme/new')}><Plus size={16} /> New programme</button><StarterTemplates label="From a template" /></div>
    {live.length ? <div className="list">{live.map(row)}</div> : <p className="small muted">No programmes yet. A programme puts your workouts on a weekly schedule with week-by-week targets.</p>}
    {archived.length > 0 && <button className="btn sm" aria-expanded={showArchived} onClick={() => setShowArchived(!showArchived)}><Archive size={14} /> Archived ({archived.length})</button>}
    {showArchived && <div className="list">{archived.map(row)}</div>}
    {del && <Confirm title={`Delete ${del.name}?`} body="Its workouts and your history are kept." onConfirm={() => db.programmes.delete(del.id)} onClose={() => setDel(null)} />}
  </>
}

function WeekStats({ sessions, thisWeek, goal }: { sessions: WorkoutSession[]; thisWeek: WorkoutSession[]; goal: number }) {
  const lib = useLib()
  const { today } = useApp()
  const vol = thisWeek.reduce((a, s) => a + sessionStats(s, lib).volume, 0)
  const weeks = weeklyVolumeSeries(sessions, lib, 8, today)
  const insights = trainingInsights(sessions, lib, today)
  return <>
    <div className="grid3 card center">
      <div><div className="mid num">{thisWeek.length}<span className="small muted">/{goal}</span></div><div className="tiny muted">sessions</div></div>
      <div><div className="mid num">{Math.round(vol / 100) / 10}t</div><div className="tiny muted">volume</div></div>
      <div><div className="mid num">{thisWeek.reduce((a, s) => a + sessionStats(s, lib).sets, 0)}</div><div className="tiny muted">working sets</div></div>
    </div>
    {sessions.length > 0 && <div className="card"><span className="label small muted">Weekly volume (kg)</span><Chart ariaLabel="Weekly training volume" height={130} series={[{ name: 'Volume', color: 'var(--accent)', kind: 'bars', points: weeks.map((w, i) => ({ x: i, y: w.volume })) }]} xLabel={i => formatDay(weeks[i].week, { day: 'numeric', month: 'short' })} yFmt={v => (v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(Math.round(v)))} /></div>}
    {insights.length > 0 && <div className="card"><span className="label small muted">From your training log</span>{insights.slice(0, 4).map(i => <p key={i.text} className="small"><span className={`tag ${i.severity === 'positive' ? 'good' : i.severity === 'attention' ? 'warn' : ''}`} style={{ marginRight: 6 }}>{i.kind}</span>{i.text}</p>)}</div>}
  </>
}

function MusclesThisWeek({ sessions, from, today }: { sessions: WorkoutSession[]; from: DateKey; today: DateKey }) {
  const nav = useNavigate()
  const lib = useLib()
  const muscles = [...muscleSets(sessions, lib, from, today)].filter(([m]) => m !== 'cardio').sort((a, b) => b[1] - a[1])
  if (!muscles.length) return <p className="small muted">Log a workout to see sets per muscle.</p>
  return <div className="card">
    <div className="stack" style={{ gap: 6 }}>{muscles.slice(0, 8).map(([m, n]) => <button key={m} className="row" style={{ gap: 8, background: 'none', border: 0, padding: 0 }} onClick={() => nav(`/workout/muscles?m=${m}`)}><span className="small" style={{ width: 92, textAlign: 'left' }}>{MUSCLE_LABEL[m]}</span><div className="grow"><Bar value={Math.min(n, 20)} max={20} label={`${MUSCLE_LABEL[m]} ${n} sets`} color={n >= 10 ? 'var(--good)' : 'var(--accent)'} /></div><span className="small num" style={{ width: 28, textAlign: 'right' }}>{Math.round(n * 10) / 10}</span></button>)}</div>
    <button className="btn sm" onClick={() => nav('/workout/muscles')}><BarChart3 size={14} /> Muscle map and trends</button>
  </div>
}

function RecentRecords({ sessions }: { sessions: WorkoutSession[] }) {
  const lib = useLib()
  const prs = sessions.slice(0, 8).flatMap(s => detectPrs(s, sessions).filter(p => p.kind === 'e1rm' || p.kind === 'weight').map(p => ({ ...p, date: s.date }))).slice(0, 5)
  if (!prs.length) return <p className="small muted">Records you set show here.</p>
  return <div className="list">{prs.map((p, i) => <div key={i} className="li"><Trophy size={18} color="var(--carbs)" /><span className="main"><span className="title">{lib.get(p.exerciseId)?.name}</span><span className="meta">{p.label} · {formatDay(p.date)}</span></span></div>)}</div>
}
