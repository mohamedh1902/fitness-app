import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft } from 'lucide-react'
import { useApp } from '../../app/ctx'
import { db } from '../../db/db'
import { addDays, formatDay, startOfWeek, type DateKey } from '../../core/dates'
import { isWorkSet, muscleSets } from '../../core/workout'
import type { Exercise, Muscle, WorkoutSession } from '../../core/types'
import { MUSCLE_LABEL } from '../../data/exercises'
import { Chart } from '../../ui/charts'
import { Bar, NumInput, Seg, Sheet } from '../../ui/kit'
import { MuscleHeatMap } from '../../ui/figure/MuscleMap'
import { useLib } from './shared'

const UPPER: Muscle[] = ['chest', 'front-delts', 'side-delts', 'rear-delts', 'lats', 'upper-back', 'traps', 'biceps', 'triceps', 'forearms']
const LOWER: Muscle[] = ['glutes', 'quads', 'hamstrings', 'adductors', 'abductors', 'calves']
const CORE: Muscle[] = ['abs', 'obliques', 'lower-back']
const ALL: Muscle[] = [...UPPER, ...CORE, ...LOWER]
type Range = '1' | '4' | '12'
const TKEY = 'muscle-set-targets'
const loadTargets = (): { min: number; max: number } => { try { return { min: 10, max: 20, ...JSON.parse(localStorage.getItem(TKEY) ?? '{}') } } catch { return { min: 10, max: 20 } } }

/** Days in the range on which a muscle got at least one working set as a primary mover. */
function frequency(sessions: WorkoutSession[], lib: Map<string, Exercise>, m: Muscle, from: DateKey, to: DateKey) {
  const days = new Set<string>()
  for (const s of sessions) if (s.date >= from && s.date <= to && s.exercises.some(e => lib.get(e.exerciseId)?.primary.includes(m) && e.sets.some(isWorkSet))) days.add(s.date)
  return days.size
}

export default function MuscleAnalytics() {
  const nav = useNavigate()
  const { today } = useApp()
  const lib = useLib()
  const [params, setParams] = useSearchParams()
  const sel = (params.get('m') as Muscle | null) ?? undefined
  const select = (m?: Muscle) => setParams(m ? { m } : {}, { replace: true })
  const [range, setRange] = useState<Range>('1')
  const [targets, setTargetsState] = useState(loadTargets)
  const [editT, setEditT] = useState(false)
  const setTargets = (t: { min: number; max: number }) => { setTargetsState(t); localStorage.setItem(TKEY, JSON.stringify(t)) }
  const sessions = useLiveQuery(() => db.sessions.where('status').equals('completed').toArray(), [], [] as WorkoutSession[])
  const weeks = Number(range)
  const to = range === '1' ? today : addDays(startOfWeek(today), -1)
  const from = range === '1' ? startOfWeek(today) : addDays(startOfWeek(today), -7 * weeks)
  const perWeek = useMemo(() => {
    const m = muscleSets(sessions, lib, from, to)
    return new Map([...m].map(([k, v]) => [k, Math.round(v / weeks * 10) / 10]))
  }, [sessions, lib, from, to, weeks])
  const sum = (ms: Muscle[]) => ms.reduce((a, m) => a + (perWeek.get(m) ?? 0), 0)
  const upper = sum(UPPER), lower = sum(LOWER), core = sum(CORE)
  const status = (v: number) => (v === 0 ? 'none' : v < targets.min ? 'low' : v > targets.max ? 'high' : 'ok')
  const rangeLabel = range === '1' ? 'this week' : `per week, last ${weeks} weeks`

  return (
    <div className="page">
      <header className="pagehead"><button className="iconbtn" aria-label="Back" onClick={() => nav(-1)}><ChevronLeft /></button><h2 className="grow">Muscles</h2><button className="btn sm" onClick={() => setEditT(true)}>Targets {targets.min}–{targets.max}</button></header>
      <Seg value={range} onChange={setRange} label="Range" options={[{ value: '1', label: 'This week' }, { value: '4', label: '4 weeks' }, { value: '12', label: '12 weeks' }]} />
      <div className="card">
        <MuscleHeatMap values={perWeek} target={targets.min} selected={sel} onSelect={m => select(m === sel ? undefined : m)} label={`Hard sets per muscle ${rangeLabel}. Darker means more sets.`} />
        <p className="tiny faint center">Tap a muscle for its history. Shading shows working sets {rangeLabel}; secondary muscles count as half a set.</p>
      </div>
      {sel && <MuscleDetail m={sel} sessions={sessions} lib={lib} today={today} targets={targets} onClose={() => select(undefined)} />}
      <div className="card">
        <span className="label small muted">Upper / lower split ({rangeLabel})</span>
        <div className="splitbar" role="img" aria-label={`Upper body ${Math.round(upper)} sets, core ${Math.round(core)} sets, lower body ${Math.round(lower)} sets`}>
          {upper + lower + core > 0 ? <><span style={{ flex: upper, background: 'var(--accent)' }} /><span style={{ flex: core, background: 'var(--carbs)' }} /><span style={{ flex: lower, background: 'var(--good)' }} /></> : <span style={{ flex: 1, background: 'var(--line)' }} />}
        </div>
        <div className="grid3 center"><div><b className="num">{Math.round(upper)}</b><div className="tiny muted">upper sets</div></div><div><b className="num">{Math.round(core)}</b><div className="tiny muted">core sets</div></div><div><b className="num">{Math.round(lower)}</b><div className="tiny muted">lower sets</div></div></div>
      </div>
      <div className="list">{ALL.map(m => {
        const v = perWeek.get(m) ?? 0
        const f = frequency(sessions, lib, m, from, to) / weeks
        const st = status(v)
        return <button key={m} className="li" aria-pressed={sel === m} onClick={() => select(m)}>
          <span className="main"><span className="title">{MUSCLE_LABEL[m]}</span><span className="meta">{Math.round(f * 10) / 10}× a week{st === 'low' ? ' · below target' : st === 'high' ? ' · above target' : st === 'ok' ? ' · in range' : ''}</span>
            <Bar value={Math.min(v, targets.max)} max={targets.max} label={`${MUSCLE_LABEL[m]} ${v} sets`} color={st === 'ok' ? 'var(--good)' : st === 'high' ? 'var(--carbs)' : 'var(--accent)'} /></span>
          <span className="end num">{v}</span></button>
      })}</div>
      <p className="tiny faint">10–20 hard sets per muscle per week is a common evidence-based range for growth; needs vary with experience and recovery. Change the range with Targets.</p>
      {editT && <Sheet title="Weekly set targets" onClose={() => setEditT(false)}>
        <div className="grid2"><NumInput label="Minimum" value={targets.min} min={0} max={40} onChange={v => setTargets({ ...targets, min: Math.max(0, Math.round(v ?? 0)) })} /><NumInput label="Maximum" value={targets.max} min={1} max={60} onChange={v => setTargets({ ...targets, max: Math.max(targets.min + 1, Math.round(v ?? 20)) })} /></div>
        <button className="btn primary block" onClick={() => setEditT(false)}>Done</button>
      </Sheet>}
    </div>
  )
}

function MuscleDetail({ m, sessions, lib, today, targets, onClose }: { m: Muscle; sessions: WorkoutSession[]; lib: Map<string, Exercise>; today: DateKey; targets: { min: number; max: number }; onClose: () => void }) {
  const nav = useNavigate()
  const wk = startOfWeek(today)
  const series = Array.from({ length: 12 }, (_, i) => { const from = addDays(wk, -7 * (11 - i)); return { from, sets: muscleSets(sessions, lib, from, addDays(from, 6)).get(m) ?? 0 } })
  const exCount = new Map<string, number>()
  const recent: { s: WorkoutSession; sets: number }[] = []
  for (const s of [...sessions].sort((a, b) => b.startedAt - a.startedAt)) {
    let n = 0
    for (const e of s.exercises) { const ex = lib.get(e.exerciseId); if (!ex?.primary.includes(m) && !ex?.secondary.includes(m)) continue; const k = e.sets.filter(isWorkSet).length; n += k; exCount.set(e.exerciseId, (exCount.get(e.exerciseId) ?? 0) + k) }
    if (n && recent.length < 6) recent.push({ s, sets: n })
  }
  const top = [...exCount].sort((a, b) => b[1] - a[1]).slice(0, 6)
  const suggestions = [...lib.values()].filter(e => e.primary.includes(m) && !exCount.has(e.id) && !e.custom).slice(0, 4)
  return (
    <div className="card" aria-label={`${MUSCLE_LABEL[m]} details`}>
      <div className="cardhead"><h3>{MUSCLE_LABEL[m]}</h3><button className="btn sm" onClick={onClose}>Close</button></div>
      <span className="label small muted">Weekly sets, last 12 weeks</span>
      <Chart ariaLabel={`${MUSCLE_LABEL[m]} weekly sets`} height={120} series={[{ name: 'Sets', color: 'var(--accent)', kind: 'bars', points: series.map((w, i) => ({ x: i, y: w.sets })) }]} xLabel={i => formatDay(series[i].from, { day: 'numeric', month: 'short' })} yFmt={v => String(Math.round(v))} target={{ y: targets.min, label: `${targets.min} target` }} zeroBased />
      {top.length > 0 ? <><span className="label small muted">Exercises you've used</span><div className="list">{top.map(([id, n]) => <button key={id} className="li" onClick={() => nav(`/workout/exercise/${id}`)}><span className="main"><span className="title">{lib.get(id)?.name}</span><span className="meta">{n} sets logged</span></span></button>)}</div></> : <p className="small muted">No logged sets for this muscle yet.</p>}
      {suggestions.length > 0 && <><span className="label small muted">Other exercises that train it</span><div className="row wrap">{suggestions.map(e => <button key={e.id} className="chip sm" onClick={() => nav(`/workout/exercise/${e.id}`)}>{e.name}</button>)}</div></>}
      {recent.length > 0 && <><span className="label small muted">Recent sessions</span>{recent.map(({ s, sets }) => <button key={s.id} className="row between small" style={{ background: 'none', border: 0, padding: '4px 0' }} onClick={() => nav(`/workout/session/${s.id}`)}><span>{formatDay(s.date)} · {s.name}</span><span className="num">{sets} sets</span></button>)}</>}
    </div>
  )
}
