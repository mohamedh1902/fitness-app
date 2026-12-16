import { useExerciseMap } from '../../db/exerciseStore'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, ChevronDown, ChevronUp, Copy, Flame, Info, Link2, MoreHorizontal, Pause, Play, Plus, Repeat, Settings2, SkipForward, StickyNote, Target, Timer, Trash2, TrendingUp, Trophy, Undo2, Wrench, X } from 'lucide-react'
import { useApp } from '../../app/ctx'
import { db, uid } from '../../db/db'
import { SwipeRow } from '../../ui/SwipeRow'
import { finishWorkout, saveSession, templateFromSession, deleteSession } from '../../db/repo'
import { defaultIncrement, detectPrs, lastPerformance, sessionStats, suggestNext, type PrHit, type Suggestion } from '../../core/workout'
import { readiness } from '../../core/wellness'
import { addDays } from '../../core/dates'
import type { Exercise, LoggedSet, Progression, SessionExercise, SetType, WorkoutSession } from '../../core/types'
import { EQUIPMENT_LABEL } from '../../data/exercises'
import { fmtLoad, loadUnitLabel, toKgFromLoad } from '../../core/units'
import { Confirm, Empty, Field, NumInput, Sheet, haptic } from '../../ui/kit'
import { PageSkeleton } from '../../ui/kit'
import { ExerciseThumb, ExercisePicker } from './ExercisePicker'
import { openDemo } from './demoBus'
import { warmupRamp } from '../../core/periodisation'
import { breathingCue, patternFor } from '../../ui/figure/patterns'
import { Figure } from '../../ui/figure/Figure'

/** Previous-session set to show beside set si: warm-ups line up with warm-ups, working sets with working sets. */
function prevFor(prev: LoggedSet[] | undefined, sets: LoggedSet[], si: number) {
  if (!prev) return undefined
  const warm = (x: LoggedSet) => x.type === 'warmup'
  const k = sets.slice(0, si).filter(x => warm(x) === warm(sets[si])).length
  return prev.filter(x => warm(x) === warm(sets[si]))[k]
}
const nextGroup = (x: WorkoutSession) => { const used = new Set(x.exercises.map(z => z.group).filter(Boolean)); let c = 65; while (used.has(String.fromCharCode(c))) c++; return String.fromCharCode(c) }

const TYPE_LABEL: Record<SetType, string> = { warmup: 'W', working: '', drop: 'D', failure: 'F', myo: 'M' }
const TYPE_NAMES: [SetType, string][] = [['working', 'Working'], ['warmup', 'Warm-up'], ['drop', 'Drop set'], ['myo', 'Myo-rep'], ['failure', 'To failure']]

/** Live logging, and editing of completed workouts (route /workout/session/:id/edit). */
export default function LiveWorkout() {
  const { id } = useParams()
  const nav = useNavigate()
  // Once a session is open, stay on it: finishing turns it from active to completed, and the
  // summary must still show.
  const [locked, setLocked] = useState<string | undefined>(id)
  const row = useLiveQuery(async () => (locked ? await db.sessions.get(locked) : await db.sessions.where('status').equals('active').first()) ?? null, [locked])
  useEffect(() => { if (row && !locked) setLocked(row.id) }, [row, locked])
  if (row === undefined) return <PageSkeleton />
  if (!row) return <div className="page"><Empty title="No workout in progress" body="Start one from Workouts." action={<button className="btn primary" onClick={() => nav('/workout')}>Go to Workouts</button>} /></div>
  return <Session key={row.id} initial={row} />
}

function Session({ initial }: { initial: WorkoutSession }) {
  const nav = useNavigate()
  const { profile, startRest, stopRest, toast, today, prefs } = useApp()
  const wp = prefs.workout
  const [s, setS] = useState(initial)
  const editing = initial.status === 'completed'
  const lib = useExerciseMap()
  const history = useLiveQuery(() => db.sessions.where('status').equals('completed').toArray(), [], [] as WorkoutSession[])
  const checkins = useLiveQuery(() => db.wellness.where('date').between(addDays(today, -15), today, true, true).toArray(), [today], [])
  const lowReadiness = (readiness(today, checkins).score ?? 100) < 45
  const [params, setParams] = useSearchParams()
  const [picker, setPicker] = useState<null | { swap?: number }>(() => (params.get('add') ? {} : null))
  useEffect(() => { if (params.get('add')) setParams({}, { replace: true }) }, [params, setParams])
  const [menu, setMenu] = useState<number | null>(null)
  const [finishing, setFinishing] = useState(false)
  const [summary, setSummary] = useState<{ session: WorkoutSession; prs: PrHit[] } | null>(null)
  const [discard, setDiscard] = useState(false)
  const [, tick] = useState(0)
  const unit = profile.units.weight === 'kg' ? 'kg' : 'lb'
  const wu = profile.units.weight

  // persist every change (debounced) so closing the app never loses a set
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    const t = setTimeout(() => saveSession(s), 250)
    return () => clearTimeout(t)
  }, [s])
  useEffect(() => { const t = setInterval(() => tick(x => x + 1), 1000); return () => clearInterval(t) }, [])

  // undo: snapshots before notable actions (completing or removing sets, swaps, removals)
  const [undo, setUndo] = useState<{ label: string; state: WorkoutSession }[]>([])
  const update = (fn: (x: WorkoutSession) => WorkoutSession, label?: string) => setS(x => { if (label) setUndo(u => [...u.slice(-19), { label, state: x }]); return fn(structuredClone(x)) })
  const undoLast = () => { const last = undo[undo.length - 1]; if (!last) return; setUndo(undo.slice(0, -1)); setS(last.state); haptic('light'); toast(`Undone: ${last.label}`) }
  const setSet = (ei: number, si: number, p: Partial<LoggedSet>, label?: string) => update(x => { Object.assign(x.exercises[ei].sets[si], p); return x }, label)
  const [ignored, setIgnored] = useState<string[]>([])
  const [sheet, setSheet] = useState<null | { kind: 'info' | 'targets' | 'notes' | 'progress' | 'equipment' | 'set'; ei: number; si?: number }>(null)
  // never lose the workout: write immediately when the app is hidden or closed
  const latest = useRef(s); latest.current = s
  useEffect(() => {
    const flush = () => { void saveSession(latest.current) }
    const vis = () => { if (document.visibilityState === 'hidden') flush() }
    document.addEventListener('visibilitychange', vis); window.addEventListener('pagehide', flush)
    return () => { document.removeEventListener('visibilitychange', vis); window.removeEventListener('pagehide', flush) }
  }, [])
  const paused = !!s.pausedAt && !editing
  const togglePause = () => { haptic('medium'); update(x => (x.pausedAt ? { ...x, pausedMs: (x.pausedMs ?? 0) + (Date.now() - x.pausedAt), pausedAt: undefined } : { ...x, pausedAt: Date.now() })); if (!s.pausedAt) stopRest() }

  const suggestions = useMemo(() => s.exercises.map(e => {
    const ex = lib.get(e.exerciseId)
    if (!ex) return []
    const plan = e.sets.map(st => ({ type: st.type, repMin: st.target?.repMin ?? 8, repMax: st.target?.repMax ?? 12, targetKg: st.target?.kg }))
    const plan2 = plan.map((p, i) => ({ ...p, targetRir: e.sets[i].target?.rir, targetRpe: e.sets[i].target?.rpe }))
    return suggestNext(e.exerciseId, plan2, history, { incrementKg: defaultIncrement(ex), deloadPct: profile.progression.deloadPct, stallSessions: profile.progression.stallSessions }, { lowReadiness, beforeTs: s.startedAt, scheme: e.progression })
  }), [s.exercises, lib, history, profile.progression, lowReadiness, s.startedAt])

  const complete = (ei: number, si: number) => {
    const e = s.exercises[ei]
    const st = e.sets[si]
    if (st.done) { haptic('light'); setSet(ei, si, { done: false, completedAt: undefined }, `untick set ${si + 1}`); return }
    if (paused) togglePause()
    const sug = suggestions[ei]?.[si]
    const prev = prevFor(lastPerformance(e.exerciseId, history, s.startedAt)?.sets, e.sets, si)
    const kg = st.kg || sug?.kg || prev?.kg || 0
    const reps = st.reps || sug?.reps || prev?.reps || 0
    if (!reps) { toast('Enter reps first'); return }
    setSet(ei, si, { done: true, kg, reps, completedAt: Date.now() }, `set ${si + 1} of ${lib.get(e.exerciseId)?.name ?? 'exercise'}`)
    // last open set of the exercise: a firmer "exercise done" pulse
    haptic(e.sets.every((x, i) => i === si || x.done) ? 'success' : 'medium')
    // rest: within a superset, rest only after the last exercise of the group
    const nextInGroup = e.group && s.exercises[ei + 1]?.group === e.group
    if (wp.autoRest && !nextInGroup && e.restSec > 0) startRest(e.restSec, lib.get(e.exerciseId)?.name ?? '')
  }

  const addExercises = (ids: string[], swap?: number) => {
    update(x => {
      const mk = (exId: string): SessionExercise => {
        const ex = lib.get(exId)
        const prev = lastPerformance(exId, history, x.startedAt)
        const n = Math.max(prev?.sets.filter(p => p.type !== 'warmup').length ?? 3, 1)
        return { key: uid(), exerciseId: exId, restSec: ex?.defaultRestSec ?? wp.defaultRestSec, sets: Array.from({ length: n }, () => ({ id: uid(), type: 'working' as SetType, kg: 0, reps: 0, done: false, target: { repMin: wp.repMin, repMax: wp.repMax } })) }
      }
      if (swap != null) {
        const old = x.exercises[swap]
        x.exercises[swap] = { ...mk(ids[0]), sets: old.sets.map(st => ({ ...st, kg: 0, reps: 0, done: false, id: uid() })), restSec: old.restSec, group: old.group, notes: old.notes }
      } else x.exercises.push(...ids.map(mk))
      return x
    }, swap != null ? 'swap' : undefined)
    setPicker(null)
  }

  const finish = async () => {
    const done = await finishWorkout({ ...s, endedAt: editing ? s.endedAt : Date.now() })
    if (!editing) stopRest()
    if (!done.exercises.length) { await deleteSession(done.id); toast('Empty workout discarded'); nav('/workout'); return }
    const all = await db.sessions.where('status').equals('completed').toArray()
    const prs = detectPrs(done, all)
    setSummary({ session: done, prs })
    haptic(prs.length ? 'heavy' : 'success')
    if (prs.length) setTimeout(() => haptic('success'), 220)
  }

  const now = editing ? s.endedAt ?? Date.now() : Date.now()
  const elapsed = Math.max(0, Math.floor((now - s.startedAt - (s.pausedMs ?? 0) - (s.pausedAt ? now - s.pausedAt : 0)) / 1000))
  const clock = `${elapsed >= 3600 ? `${Math.floor(elapsed / 3600)}:` : ''}${String(Math.floor(elapsed / 60) % 60).padStart(elapsed >= 3600 ? 2 : 1, '0')}:${String(elapsed % 60).padStart(2, '0')}`
  const applySuggestion = (ei: number) => update(x => { const sg = suggestions[ei]; x.exercises[ei].sets.forEach((st, si) => { if (!st.done && sg?.[si]) { st.kg = sg[si].kg; st.reps = sg[si].reps } }); return x }, 'use suggestion')
  const addWarmups = (ei: number) => update(x => {
    const e = x.exercises[ei]; const w = e.sets.find(z => z.type !== 'warmup'); const kg = w?.kg || suggestions[ei]?.find(z => z.reason !== 'Warm-up')?.kg || 0
    const ramp = warmupRamp(kg >= 60 ? 3 : 2, kg || undefined, w?.target?.repMin ?? 8).map(r => ({ id: uid(), type: 'warmup' as SetType, kg: r.targetKg ?? 0, reps: 0, done: false, target: { repMin: r.repMin, repMax: r.repMax, kg: r.targetKg } }))
    e.sets = [...ramp, ...e.sets.filter(z => z.type !== 'warmup' || z.done)]; return x
  }, 'add warm-ups')
  const st = sessionStats(s, lib)
  const incomplete = s.exercises.reduce((a, e) => a + e.sets.filter(x => !x.done).length, 0)

  if (summary) return <Summary {...summary} lib={lib} isNewFromScratch={!s.templateId} onDone={() => nav('/workout')} />

  return (
    <div className={`page live-${wp.layout}`} style={{ paddingBottom: 140 }}>
      <header className="pagehead" style={{ position: 'sticky', top: 0, background: 'var(--bg)', zIndex: 5 }}>
        <div className="grow">
          <input className="input" aria-label="Workout name" value={s.name} onChange={e => update(x => ({ ...x, name: e.target.value }))} style={{ fontWeight: 700, fontSize: 18, border: 0, background: 'transparent', padding: 0, minHeight: 32 }} />
          <span className="small muted num" aria-live="off">{editing ? `Editing ${s.date}` : <>{paused ? 'Paused · ' : ''}<span aria-label="Workout duration">{clock}</span></>} · {Math.round(st.volume).toLocaleString('en-GB')} kg · {st.sets} sets</span>
        </div>
        {undo.length > 0 && <button className="iconbtn" data-haptic aria-label={`Undo last action: ${undo[undo.length - 1].label}`} onClick={undoLast}><Undo2 size={20} /></button>}
        {!editing && <button className="iconbtn" data-haptic aria-label={paused ? 'Resume workout' : 'Pause workout'} onClick={togglePause}>{paused ? <Play size={20} /> : <Pause size={20} />}</button>}
        <button className="btn primary" data-haptic onClick={() => { haptic('medium'); if (incomplete && !editing) setFinishing(true); else void finish() }}>{editing ? 'Save' : 'Finish'}</button>
      </header>
      {paused && <button className="note" style={{ textAlign: 'left' }} onClick={togglePause}>Workout paused. The timer is stopped; tap to resume (ticking a set also resumes).</button>}
      {lowReadiness && !editing && <p className="note warn">Your check-in suggests low recovery today, so suggestions hold weights steady rather than progress.</p>}

      {s.exercises.length === 0 && <Empty title="Empty workout" body="Add your first exercise." />}

      {s.exercises.map((e, ei) => {
        const ex = lib.get(e.exerciseId)
        const prev = lastPerformance(e.exerciseId, history, s.startedAt)
        const sug = suggestions[ei]
        const firstWork = sug?.find(x => x.reason !== 'Warm-up')
        const grouped = e.group && (s.exercises[ei - 1]?.group === e.group || s.exercises[ei + 1]?.group === e.group)
        const t0 = e.sets.find(z => z.type !== 'warmup')?.target
        const target = t0 ? `${e.sets.filter(z => z.type !== 'warmup').length} × ${t0.repMin === t0.repMax ? t0.repMin : `${t0.repMin}–${t0.repMax}`} reps${t0.rir != null ? ` @ ${t0.rir} RIR` : t0.rpe != null ? ` @ RPE ${t0.rpe}` : ''}` : ''
        return (
          <section key={e.key} className="card" aria-label={ex?.name} style={{ opacity: e.skipped ? 0.5 : 1, borderLeft: grouped ? '4px solid var(--accent)' : undefined }}>
            <div className="cardhead">
              <button className="row" style={{ background: 'none', border: 0, padding: 0, textAlign: 'left', gap: 10 }} onClick={() => nav(`/workout/exercise/${e.exerciseId}`)} aria-label={`${ex?.name ?? 'Exercise'}: technique and history`}>{wp.showImages && ex && <ExerciseThumb ex={ex} />}<h3 style={{ color: 'var(--accent)' }}>{ex?.name ?? 'Unknown exercise'}</h3></button>
              <div className="row" style={{ gap: 0 }}>
                {grouped && <span className="tag accent">{e.groupKind === 'circuit' ? 'Circuit' : 'Superset'} {e.group}</span>}
                <button className="iconbtn" aria-label={`${ex?.name} options`} onClick={() => setMenu(ei)}><MoreHorizontal size={20} /></button>
              </div>
            </div>
            {e.notes && <p className="small muted">Note: {e.notes}</p>}
            {target && <p className="tiny muted">Target: {target}</p>}
            {!editing && firstWork && firstWork.action !== 'new' && !ignored.includes(e.key) && <div className="suggest" role="note" aria-label="Suggestion">
              <span className="small"><b>{fmtLoad(firstWork.kg, wu)} {loadUnitLabel(wu)} × {firstWork.reps}</b> <span className="muted">· {firstWork.reason}</span></span>
              <span className="row" style={{ gap: 4 }}><button className="btn sm" onClick={() => { applySuggestion(ei); haptic('success') }}>Use</button><button className="btn sm" onClick={() => setIgnored([...ignored, e.key])}>Ignore</button></span>
            </div>}
            {!editing && firstWork?.action === 'new' && <p className="small muted">{firstWork.reason}</p>}
            <div className="actionbar" role="toolbar" aria-label={`${ex?.name} actions`}>
              <button className="chip sm" onClick={() => setSheet({ kind: 'progress', ei })}><TrendingUp size={14} /> Progression</button>
              <button className="chip sm" onClick={() => setSheet({ kind: 'info', ei })}><Info size={14} /> Info</button>
              <button className="chip sm" onClick={() => addWarmups(ei)}><Flame size={14} /> Warm-up</button>
              <button className="chip sm" onClick={() => setSheet({ kind: 'targets', ei })}><Target size={14} /> Targets</button>
              <button className="chip sm" onClick={() => setPicker({ swap: ei })}><Repeat size={14} /> Swap</button>
              <button className="chip sm" onClick={() => setSheet({ kind: 'notes', ei })}><StickyNote size={14} /> Notes</button>
              {(e.group || ei < s.exercises.length - 1) && <button className="chip sm" aria-pressed={!!e.group} onClick={() => update(x => { if (x.exercises[ei].group) { const g = x.exercises[ei].group; x.exercises.forEach(z => { if (z.group === g) { z.group = undefined; z.groupKind = undefined } }) } else { const g = x.exercises[ei + 1]?.group ?? nextGroup(x); x.exercises[ei].group = g; x.exercises[ei + 1].group = g } return x })}><Link2 size={14} /> {e.group ? 'Unlink' : 'Superset'}</button>}
              <button className="chip sm" onClick={() => setSheet({ kind: 'equipment', ei })}><Wrench size={14} /> Equipment</button>
              <button className="chip sm" onClick={() => setMenu(ei)}><Settings2 size={14} /> Settings</button>
            </div>
            <div className={`settable${wp.showPrevious ? '' : ' noprev'}`} role="table" aria-label={`${ex?.name} sets`}>
              <div className="setrow head" role="row"><span role="columnheader" className="center">Set</span>{wp.showPrevious && <span role="columnheader" className="center">Previous</span>}<span role="columnheader" className="center">{unit}{ex?.bodyweight ? ' (+)' : ''}</span><span role="columnheader" className="center">Reps</span><span role="columnheader" className="center"><Check size={14} /></span></div>
              {e.sets.map((set, si) => {
                const p = prevFor(prev?.sets, e.sets, si)
                const sg = sug?.[si]
                const n = e.sets.slice(0, si + 1).filter(x => x.type !== 'warmup').length
                if (!wp.showWarmups && set.type === 'warmup' && !set.done) return null
                return (
                  <SwipeRow key={set.id} className="swipe-set" more={false} label={`Set ${si + 1}`} actions={[
                    { label: 'Copy', icon: <Copy size={16} />, tone: 'neutral', onAction: () => update(x => { x.exercises[ei].sets.splice(si + 1, 0, { ...set, id: uid(), done: false, completedAt: undefined }); return x }, 'copy set') },
                    { label: 'Delete', icon: <Trash2 size={16} />, tone: 'danger', onAction: () => { update(x => { x.exercises[ei].sets.splice(si, 1); return x }, `delete set ${si + 1}`); toast('Set deleted. Use undo at the top to bring it back.') } },
                  ]}>
                  <div className={`setrow${set.done ? ' done' : ''}`} role="row">
                    <button className={`setno ${set.type}`} aria-label={`Set ${si + 1}, ${set.type}. Options`} onClick={() => setSheet({ kind: 'set', ei, si })}>{TYPE_LABEL[set.type] || n}</button>
                    {wp.showPrevious && <button className="prev" style={{ background: 'none', border: 0, minHeight: 40 }} aria-label={p ? `Previous ${p.kg} by ${p.reps}, tap to copy` : 'No previous'} onClick={() => p && setSet(ei, si, { kg: p.kg, reps: p.reps })}>{p ? `${fmtLoad(p.kg, wu)}×${p.reps}` : '—'}</button>}
                    <input inputMode="decimal" aria-label={`Set ${si + 1} weight`} placeholder={sg ? fmtLoad(sg.kg, wu) : p ? fmtLoad(p.kg, wu) : '0'} value={set.kg ? fmtLoad(set.kg, wu) : ''} onChange={ev => { const v = parseFloat(ev.target.value.replace(',', '.')); setSet(ei, si, { kg: Number.isFinite(v) ? toKgFromLoad(v, wu) : 0 }) }} />
                    <input inputMode="numeric" aria-label={`Set ${si + 1} reps`} placeholder={sg ? String(sg.reps) : p ? String(p.reps) : '0'} value={set.reps || ''} onChange={ev => setSet(ei, si, { reps: Math.max(0, parseInt(ev.target.value) || 0) })} />
                    <button className="check" aria-pressed={set.done} aria-label={set.done ? `Undo set ${si + 1}` : `Complete set ${si + 1}`} onClick={() => complete(ei, si)}><Check size={20} /></button>
                    {set.done && wp.effort !== 'none' && set.type !== 'warmup' && (
                      <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 4, alignItems: 'center', justifyContent: 'flex-end', paddingRight: 4, flexWrap: 'wrap' }}>
                        {wp.effort === 'rir' ? <>
                          <span className="tiny muted">Reps in reserve</span>
                          {[0, 1, 2, 3, 4].map(r => <button key={r} className="chip" style={{ minHeight: 28, padding: '0 9px', fontSize: 12 }} aria-pressed={set.rir === r} onClick={() => { haptic('selection'); setSet(ei, si, { rir: set.rir === r ? undefined : r, rpe: set.rir === r ? undefined : 10 - r }) }}>{r === 4 ? '4+' : r}</button>)}
                        </> : <>
                          <span className="tiny muted">RPE</span>
                          {[6, 7, 7.5, 8, 8.5, 9, 9.5, 10].map(r => <button key={r} className="chip" style={{ minHeight: 28, padding: '0 7px', fontSize: 12 }} aria-pressed={set.rpe === r} onClick={() => { haptic('selection'); setSet(ei, si, { rpe: set.rpe === r ? undefined : r, rir: set.rpe === r ? undefined : Math.max(0, 10 - r) }) }}>{r}</button>)}
                        </>}
                      </div>
                    )}
                  </div>
                  </SwipeRow>
                )
              })}
            </div>
            <div className="row">
              <button className="btn sm grow" onClick={() => update(x => { const ls = x.exercises[ei].sets[x.exercises[ei].sets.length - 1]; x.exercises[ei].sets.push({ id: uid(), type: 'working', kg: ls?.kg ?? 0, reps: 0, done: false, target: ls?.target }); return x })}><Plus size={16} /> Add set</button>
              {e.sets.length > 0 && <button className="btn sm" aria-label="Remove last set" onClick={() => { update(x => { x.exercises[ei].sets.pop(); return x }, 'remove set'); haptic('light') }}><Trash2 size={16} /></button>}
              <span className="tag"><Timer size={12} /> {e.restSec}s</span>
            </div>
          </section>
        )
      })}

      <button className="btn block" onClick={() => setPicker({})}><Plus size={18} /> Add exercises</button>
      <Field label="Workout notes"><textarea className="input" value={s.notes ?? ''} onChange={e => update(x => ({ ...x, notes: e.target.value }))} placeholder="How did it feel?" /></Field>
      {!editing && <button className="btn danger block" onClick={() => setDiscard(true)}><X size={16} /> Discard workout</button>}

      {picker && <ExercisePicker multi={picker.swap == null} title={picker.swap != null ? 'Swap exercise' : 'Add exercises'} onClose={() => setPicker(null)} onPick={ids => addExercises(ids, picker.swap)} />}
      {menu != null && <ExerciseMenu e={s.exercises[menu]} ex={lib.get(s.exercises[menu].exerciseId)} lib={lib} isLast={menu === s.exercises.length - 1} isFirst={menu === 0}
        onClose={() => setMenu(null)}
        onSwap={() => { setPicker({ swap: menu }); setMenu(null) }}
        onAlt={altId => { addExercises([altId], menu); setMenu(null) }}
        onChange={p => update(x => { Object.assign(x.exercises[menu], p); return x }, p.skipped != null ? 'skip' : undefined)}
        onMove={d => { update(x => { const [it] = x.exercises.splice(menu, 1); x.exercises.splice(menu + d, 0, it); return x }); setMenu(null) }}
        onSuperset={() => { update(x => { const g = x.exercises[menu].group ?? nextGroup(x); x.exercises[menu].group = g; if (x.exercises[menu + 1]) x.exercises[menu + 1].group = g; return x }); setMenu(null) }}
        onUngroup={() => { update(x => { x.exercises[menu].group = undefined; return x }); setMenu(null) }}
        onRemove={() => { update(x => { x.exercises.splice(menu, 1); return x }, 'remove exercise'); setMenu(null); toast('Exercise removed. Use undo at the top to bring it back.') }} />}
      {sheet && s.exercises[sheet.ei] && <LiveSheet kind={sheet.kind} si={sheet.si} e={s.exercises[sheet.ei]} ex={lib.get(s.exercises[sheet.ei].exerciseId)} sug={suggestions[sheet.ei]} wu={wu}
        onClose={() => setSheet(null)}
        onChange={(p, label) => update(x => { Object.assign(x.exercises[sheet.ei], p); return x }, label)}
        onUse={() => { applySuggestion(sheet.ei); setSheet(null) }} />}
      {finishing && <Confirm title="Finish workout?" body={`${incomplete} set${incomplete === 1 ? ' is' : 's are'} not ticked and won't be saved.`} confirm="Finish" danger={false} onConfirm={finish} onClose={() => setFinishing(false)} />}
      {discard && <Confirm title="Discard this workout?" body="All sets logged in this session will be deleted." confirm="Discard" onConfirm={async () => { await db.sessions.delete(s.id); nav('/workout') }} onClose={() => setDiscard(false)} />}
    </div>
  )
}

function ExerciseMenu({ e, ex, lib, isFirst, isLast, onClose, onSwap, onAlt, onChange, onMove, onSuperset, onUngroup, onRemove }: {
  e: SessionExercise; ex?: Exercise; lib: Map<string, Exercise>; isFirst: boolean; isLast: boolean; onClose: () => void; onSwap: () => void; onAlt: (id: string) => void
  onChange: (p: Partial<SessionExercise>) => void; onMove: (d: 1 | -1) => void; onSuperset: () => void; onUngroup: () => void; onRemove: () => void
}) {
  const [notes, setNotes] = useState(e.notes ?? '')
  return (
    <Sheet title={ex?.name ?? 'Exercise'} onClose={onClose}>
      <NumInput label="Rest timer for this exercise" value={e.restSec} onChange={v => onChange({ restSec: v ?? 0 })} suffix="sec" min={0} max={900} />
      <div className="row">{[60, 90, 120, 180, 240].map(t => <button key={t} className="chip" aria-pressed={e.restSec === t} onClick={() => onChange({ restSec: t })}>{t < 120 ? `${t}s` : `${t / 60}m`}</button>)}</div>
      <Field label="Notes"><input className="input" value={notes} onChange={x => setNotes(x.target.value)} onBlur={() => onChange({ notes: notes || undefined })} placeholder="Seat 4, grip width…" /></Field>
      {ex?.alternatives?.length ? <><div className="section-title">Quick swaps</div><div className="row wrap">{ex.alternatives.map(a => lib.get(a) && <button key={a} className="chip" onClick={() => onAlt(a)}>{lib.get(a)!.name}</button>)}</div></> : null}
      <div className="list">
        <button className="li" onClick={onSwap}><Repeat size={18} /><span className="main"><span className="title">Swap for another exercise</span></span></button>
        <button className="li" onClick={() => { onChange({ skipped: !e.skipped }); onClose() }}><SkipForward size={18} /><span className="main"><span className="title">{e.skipped ? 'Un-skip' : 'Skip'} exercise</span></span></button>
        {!isLast && !e.group && <button className="li" onClick={onSuperset}><Link2 size={18} /><span className="main"><span className="title">Superset with next exercise</span><span className="meta">Rest starts after the last exercise in the group</span></span></button>}
        {e.group && <button className="li" onClick={onUngroup}><Link2 size={18} /><span className="main"><span className="title">Remove from superset</span></span></button>}
        {!isFirst && <button className="li" onClick={() => onMove(-1)}><ChevronUp size={18} /><span className="main"><span className="title">Move up</span></span></button>}
        {!isLast && <button className="li" onClick={() => onMove(1)}><ChevronDown size={18} /><span className="main"><span className="title">Move down</span></span></button>}
        <button className="li" onClick={onRemove}><Trash2 size={18} color="var(--bad)" /><span className="main"><span className="title" style={{ color: 'var(--bad)' }}>Remove exercise</span></span></button>
      </div>
      <p className="tiny faint"><StickyNote size={12} /> Tap a set number to change its type (warm-up W, drop D, myo-rep M, failure F), copy it or delete it.</p>
    </Sheet>
  )
}

function Summary({ session, prs, lib, isNewFromScratch, onDone }: { session: WorkoutSession; prs: PrHit[]; lib: Map<string, Exercise>; isNewFromScratch: boolean; onDone: () => void }) {
  const { toast } = useApp()
  const [name, setName] = useState(session.name)
  const [saved, setSaved] = useState(false)
  const st = sessionStats(session, lib)
  return (
    <div className="page">
      <h1>Workout saved</h1>
      <div className="grid3 card center">
        <div><div className="mid num">{st.durationMin ?? '—'}</div><div className="tiny muted">minutes</div></div>
        <div><div className="mid num">{Math.round(st.volume).toLocaleString('en-GB')}</div><div className="tiny muted">kg volume</div></div>
        <div><div className="mid num">{st.sets}</div><div className="tiny muted">working sets</div></div>
      </div>
      {prs.length > 0 ? <div className="card"><h3><Trophy size={18} color="var(--carbs)" /> Personal records</h3>{prs.map((p, i) => <div key={i} className="small"><b>{lib.get(p.exerciseId)?.name}</b> · {p.label}</div>)}</div>
        : <p className="muted small">No new records this time. Consistency is what drives them.</p>}
      {isNewFromScratch && !saved && <div className="card"><Field label="Save as a routine"><input className="input" value={name} onChange={e => setName(e.target.value)} /></Field><button className="btn" onClick={async () => { await templateFromSession(session, name); setSaved(true); toast('Routine saved') }}>Save routine</button></div>}
      <button className="btn primary block" onClick={onDone}>Done</button>
    </div>
  )
}

function LiveSheet({ kind, si, e, ex, sug, wu, onClose, onChange, onUse }: {
  kind: 'info' | 'targets' | 'notes' | 'progress' | 'equipment' | 'set'; si?: number; e: SessionExercise; ex?: Exercise; sug?: Suggestion[]; wu: 'kg' | 'lb' | 'st'
  onClose: () => void; onChange: (p: Partial<SessionExercise>, label?: string) => void; onUse: () => void
}) {
  const nav = useNavigate()
  const [notes, setNotes] = useState(e.notes ?? '')
  const name = ex?.name ?? 'Exercise'
  if (kind === 'set' && si != null) {
    const set = e.sets[si]
    if (!set) return null
    return <Sheet title={`Set ${si + 1}`} onClose={onClose}>
      <div className="row wrap">{TYPE_NAMES.map(([t, l]) => <button key={t} className="chip" aria-pressed={set.type === t} onClick={() => { onChange({ sets: e.sets.map((z, k) => (k === si ? { ...z, type: t } : z)) }); onClose() }}>{l}</button>)}</div>
      <div className="list">
        <button className="li" onClick={() => { const xs = [...e.sets]; xs.splice(si + 1, 0, { ...set, id: uid(), done: false, completedAt: undefined }); onChange({ sets: xs }); onClose() }}><Copy size={18} /><span className="main"><span className="title">Copy set below</span></span></button>
        <button className="li danger" onClick={() => { onChange({ sets: e.sets.filter((_, k) => k !== si) }, `delete set ${si + 1}`); onClose() }}><Trash2 size={18} /><span className="main"><span className="title">Delete set</span></span></button>
      </div>
      <p className="tiny faint">Drop sets: reduce the weight and keep going with little rest. Myo-reps: after an activation set, do short mini-sets of a few reps with 3–5 breaths between.</p>
    </Sheet>
  }
  if (kind === 'info') {
    const pat = ex ? patternFor(ex) : undefined
    return <Sheet title={name} onClose={onClose}>
      {pat && <div className="center"><button className="figure-tap" aria-label={`Show how to do ${name} in 3D`} onClick={() => ex && openDemo(ex.id)}><Figure id={pat} size={180} label={`Illustration of ${name}`} /></button></div>}
      {ex && <button className="btn" onClick={() => openDemo(ex.id)}><Play size={16} /> Watch the demo</button>}
      {ex?.instructions.filter(Boolean).length ? <ol style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 4 }}>{ex.instructions.filter(Boolean).map(x => <li key={x} className="small">{x}</li>)}</ol> : <p className="small muted">No technique notes for this exercise.</p>}
      {ex && <p className="small"><b>Breathing:</b> {breathingCue(pat, ex.category)}</p>}
      {ex?.mistakes.filter(Boolean).length ? <><h4>Common mistakes</h4><ul style={{ margin: 0, paddingLeft: 20 }}>{ex.mistakes.filter(Boolean).map(x => <li key={x} className="small">{x}</li>)}</ul></> : null}
      {ex && <button className="btn" onClick={() => nav(`/workout/exercise/${ex.id}`)}>Full details and history</button>}
    </Sheet>
  }
  if (kind === 'notes') return <Sheet title={`Notes · ${name}`} onClose={() => { onChange({ notes: notes || undefined }); onClose() }}>
    <textarea className="input" rows={4} autoFocus value={notes} onChange={x => setNotes(x.target.value)} placeholder="Seat height, grip, how it felt…" />
    <button className="btn primary block" onClick={() => { onChange({ notes: notes || undefined }); onClose() }}>Save note</button>
  </Sheet>
  if (kind === 'targets') return <Sheet title={`Targets · ${name}`} onClose={onClose}>
    <p className="small muted">Targets for today only. The saved workout is unchanged.</p>
    {e.sets.map((st, k) => <div key={st.id} className="row" style={{ gap: 6 }}><span className="small" style={{ width: 52 }}>{st.type === 'warmup' ? 'W' : `Set ${k + 1}`}</span>
      <NumInput ariaLabel={`Set ${k + 1} target min reps`} value={st.target?.repMin} min={1} max={100} onChange={v => onChange({ sets: e.sets.map((z, j) => (j === k ? { ...z, target: { repMin: v ?? 1, repMax: Math.max(v ?? 1, z.target?.repMax ?? 1), kg: z.target?.kg, rir: z.target?.rir } } : z)) })} />
      <span className="muted">–</span>
      <NumInput ariaLabel={`Set ${k + 1} target max reps`} value={st.target?.repMax} min={1} max={100} onChange={v => onChange({ sets: e.sets.map((z, j) => (j === k ? { ...z, target: { repMin: z.target?.repMin ?? 1, repMax: Math.max(v ?? 1, z.target?.repMin ?? 1), kg: z.target?.kg, rir: z.target?.rir } } : z)) })} />
      <NumInput ariaLabel={`Set ${k + 1} target RIR`} value={st.target?.rir} min={0} max={5} placeholder="RIR" onChange={v => onChange({ sets: e.sets.map((z, j) => (j === k ? { ...z, target: { repMin: z.target?.repMin ?? 8, repMax: z.target?.repMax ?? 12, kg: z.target?.kg, rir: v } } : z)) })} />
    </div>)}
    <button className="btn primary block" onClick={onClose}>Done</button>
  </Sheet>
  if (kind === 'progress') {
    const first = sug?.find(x => x.reason !== 'Warm-up')
    return <Sheet title={`Progression · ${name}`} onClose={onClose}>
      <Field label="Method"><select className="input" value={e.progression ?? 'double'} onChange={x => onChange({ progression: x.target.value as Progression })}>
        <option value="double">Double progression: build reps, then add load</option><option value="linear">Linear: add load each session</option><option value="rir">By reps in reserve</option><option value="none">No suggestions</option></select></Field>
      {first ? <div className="card">
        <b>{fmtLoad(first.kg, wu)} {loadUnitLabel(wu)} × {first.reps}</b>
        <p className="small">{first.reason}</p>
        <p className="tiny faint">Based on your last session with this exercise, the rep range{e.sets.some(z => z.target?.rir != null) ? ', your reps-in-reserve target' : ''} and your progression settings. Nothing changes unless you accept it, and you can edit any set afterwards.</p>
        <div className="row"><button className="btn primary" onClick={onUse}>Use for remaining sets</button><button className="btn" onClick={onClose}>Not now</button></div>
      </div> : <p className="small muted">{e.progression === 'none' ? 'Suggestions are off for this exercise.' : 'No suggestion yet. Log this exercise once and the next session gets one.'}</p>}
    </Sheet>
  }
  // equipment: load increment used by suggestions and the bodyweight flag
  return <Sheet title={`Equipment · ${name}`} onClose={onClose}>
    <p className="small muted">{ex ? `${EQUIPMENT_LABEL[ex.equipment]}. ` : ''}The smallest jump in weight you can make on this equipment sets how suggestions add load.</p>
    {ex && <NumInput label="Smallest load jump" value={ex.loadIncrementKg ?? defaultIncrement(ex)} suffix="kg" min={0} max={50} onChange={v => void db.exercises.update(ex.id, { loadIncrementKg: v })} />}
    {ex && <div className="row wrap">{[0.5, 1, 1.25, 2, 2.5, 5].map(v => <button key={v} className="chip" aria-pressed={(ex.loadIncrementKg ?? defaultIncrement(ex)) === v} onClick={() => void db.exercises.update(ex.id, { loadIncrementKg: v })}>{v} kg</button>)}</div>}
    <button className="btn primary block" onClick={onClose}>Done</button>
  </Sheet>
}
