import { useExerciseList } from '../../db/exerciseStore'
import { openDemo } from './demoBus'
import { useApp } from '../../app/ctx'
import { Figure } from '../../ui/figure/Figure'
import { patternFor } from '../../ui/figure/patterns'
import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, Play, Plus, Search, Star, X } from 'lucide-react'
import { db, uid } from '../../db/db'
import type { Equipment, Exercise, ExerciseGoal, ExerciseKind, ExerciseLevel, Movement, Muscle } from '../../core/types'
import { EQUIPMENT_CATALOGUE, EQUIPMENT_GROUP_LABEL, type EquipmentGroup } from '../../data/equipment'
import { movementOf } from '../../data/library'
import { haptic } from '../../services/haptics'
import { MuscleMap } from '../../ui/figure/MuscleMap'
import { EQUIPMENT_LABEL, MUSCLE_LABEL } from '../../data/exercises'
import { Field, Loading, NumInput, Sheet } from '../../ui/kit'

type Group<T extends string> = { value: T; label: string; test: (e: Exercise) => boolean }
const hits = (e: Exercise, ms: Muscle[]) => ms.some(m => e.primary.includes(m) || e.secondary.includes(m))
export const MUSCLE_FILTERS: Group<string>[] = [
  ['chest', 'Chest', ['chest']], ['upper-back', 'Upper back', ['upper-back', 'traps']], ['lats', 'Lats', ['lats']],
  ['shoulders', 'Shoulders', ['front-delts', 'side-delts', 'rear-delts']], ['front-delts', 'Front delts', ['front-delts']], ['side-delts', 'Side delts', ['side-delts']], ['rear-delts', 'Rear delts', ['rear-delts']],
  ['biceps', 'Biceps', ['biceps']], ['triceps', 'Triceps', ['triceps']], ['forearms', 'Forearms', ['forearms']], ['abs', 'Abs', ['abs']], ['obliques', 'Obliques', ['obliques']],
  ['lower-back', 'Lower back', ['lower-back']], ['glutes', 'Glutes', ['glutes']], ['quads', 'Quads', ['quads']], ['hamstrings', 'Hamstrings', ['hamstrings']],
  ['calves', 'Calves', ['calves']], ['adductors', 'Adductors', ['adductors']], ['abductors', 'Abductors', ['abductors']],
].map(([value, label, ms]) => ({ value: value as string, label: label as string, test: (e: Exercise) => hits(e, ms as Muscle[]) }))
export const EQUIPMENT_FILTERS: Group<string>[] = [
  ['barbell', 'Barbell', ['barbell', 'ez-bar']], ['dumbbell', 'Dumbbells', ['dumbbell']], ['cable', 'Cables', ['cable']], ['machine', 'Machines', ['machine']],
  ['smith', 'Smith machine', ['smith']], ['bodyweight', 'Bodyweight', ['bodyweight']], ['band', 'Bands', ['band']], ['kettlebell', 'Kettlebells', ['kettlebell']], ['other', 'Other', ['other', 'cardio']],
].map(([value, label, eqs]) => ({ value: value as string, label: label as string, test: (e: Exercise) => (eqs as string[]).includes(e.equipment) }))
export const MOVEMENT_FILTERS: Group<string>[] = (['push', 'pull', 'squat', 'hinge', 'lunge', 'isolation', 'compound', 'core', 'cardio', 'carry', 'mobility'] as Movement[])
  .map(m => ({ value: m, label: m[0].toUpperCase() + m.slice(1), test: (e: Exercise) => movementOf(e).includes(m) }))
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
const kindOf = (e: Exercise): ExerciseKind => e.kind ?? (e.category === 'cardio' ? 'cardio' : 'strength')
export const TYPE_FILTERS: Group<string>[] = (['strength', 'powerlifting', 'olympic', 'plyometric', 'strongman', 'conditioning', 'cardio', 'mobility', 'stretching'] as ExerciseKind[])
  .map(k => ({ value: k, label: k === 'olympic' ? 'Olympic lifting' : cap(k), test: (e: Exercise) => kindOf(e) === k }))
export const LEVEL_FILTERS: Group<string>[] = (['beginner', 'intermediate', 'advanced'] as ExerciseLevel[])
  .map(l => ({ value: l, label: cap(l), test: (e: Exercise) => e.level === l }))
export const GOAL_FILTERS: Group<string>[] = (['strength', 'hypertrophy', 'power', 'endurance', 'conditioning', 'fat-loss', 'mobility'] as ExerciseGoal[])
  .map(g => ({ value: g, label: g === 'hypertrophy' ? 'Muscle growth' : g === 'fat-loss' ? 'Fat loss' : cap(g), test: (e: Exercise) => (e.goals ?? []).includes(g) }))
/** The lifts most people look for first. */
export const POPULAR = ['bench-press', 'squat', 'deadlift', 'ohp', 'pull-up', 'lat-pulldown', 'barbell-row', 'rdl', 'leg-press', 'db-bench-press', 'incline-db-press', 'lateral-raise',
  'tricep-pushdown', 'db-curl', 'hip-thrust', 'leg-curl', 'leg-extension', 'seated-cable-row', 'standing-calf-raise', 'plank']
const PAGE = 30

export { searchExercises } from './search'
import { searchExercises } from './search'

/** How often and how recently each exercise was logged (completed sessions, newest 120). */
export function useUsage() {
  return useLiveQuery(async () => {
    const ss = await db.sessions.orderBy('startedAt').reverse().limit(120).toArray()
    const count = new Map<string, number>(); const last = new Map<string, number>()
    for (const s of ss) for (const x of s.exercises) { count.set(x.exerciseId, (count.get(x.exerciseId) ?? 0) + 1); if (!last.has(x.exerciseId)) last.set(x.exerciseId, s.startedAt) }
    return { count, last }
  }, [], { count: new Map<string, number>(), last: new Map<string, number>() })
}

function FilterChips({ groups, value, onChange, label }: { groups: Group<string>[]; value: string[]; onChange: (v: string[]) => void; label: string }) {
  return <div className="chips wrapline" role="group" aria-label={label}>{groups.map(g => <button key={g.value} type="button" className="chip sm" aria-pressed={value.includes(g.value)} onClick={() => { haptic('selection'); onChange(value.includes(g.value) ? value.filter(x => x !== g.value) : [...value, g.value]) }}>{g.label}</button>)}</div>
}

/** Search, multi-select filters and a sectioned list. Used by the picker sheet and the library page. */
export function ExerciseBrowser({ selected, onTap, onCreate, autoFocus, renderAction }: { selected?: string[]; onTap: (e: Exercise) => void; onCreate: (name: string) => void; autoFocus?: boolean; renderAction?: (e: Exercise) => ReactNode }) {
  const showImg = useApp().prefs.workout.showImages
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<'muscle' | 'equipment' | 'movement' | 'type' | 'level' | 'goal' | null>(null)
  const [fm, setFm] = useState<string[]>([]); const [fe, setFe] = useState<string[]>([]); const [fv, setFv] = useState<string[]>([])
  const [ft, setFt] = useState<string[]>([]); const [fl, setFl] = useState<string[]>([]); const [fg, setFg] = useState<string[]>([]); const [fq, setFq] = useState<string[]>([])
  const [favOnly, setFavOnly] = useState(false)
  const all = useExerciseList()
  const usage = useUsage()
  const filtering = !!(q.trim() || fm.length || fe.length || fv.length || ft.length || fl.length || fg.length || fq.length || favOnly)
  const list = useMemo(() => {
    if (!all) return []
    const pass = (gs: Group<string>[], v: string[], e: Exercise) => !v.length || gs.filter(g => v.includes(g.value)).some(g => g.test(e))
    return searchExercises(all, q).filter(e => pass(MUSCLE_FILTERS, fm, e) && pass(EQUIPMENT_FILTERS, fe, e) && pass(MOVEMENT_FILTERS, fv, e) && pass(TYPE_FILTERS, ft, e)
      && pass(LEVEL_FILTERS, fl, e) && pass(GOAL_FILTERS, fg, e) && (!fq.length || (e.equipmentIds ?? []).some(i => fq.includes(i))) && (!favOnly || e.favourite))
  }, [all, q, fm, fe, fv, ft, fl, fg, fq, favOnly])
  // render the long list in pages as you scroll, so 1,400 exercises open instantly
  const [shown, setShown] = useState(PAGE)
  useEffect(() => setShown(PAGE), [list])
  const more = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = more.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) setShown(n => n + PAGE) }, { rootMargin: '600px' })
    io.observe(el)
    return () => io.disconnect()
  }, [list, shown])
  const usedEquipment = useMemo(() => { const u = new Set<string>(); for (const e of all ?? []) for (const i of e.equipmentIds ?? []) u.add(i); return u }, [all])
  const byId = useMemo(() => new Map((all ?? []).map(e => [e.id, e])), [all])
  const recent = [...usage.last.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => byId.get(id)).filter(Boolean).slice(0, 8) as Exercise[]
  const frequent = [...usage.count.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).map(([id]) => byId.get(id)).filter(Boolean).slice(0, 8) as Exercise[]
  const favs = (all ?? []).filter(e => e.favourite).sort((a, b) => a.name.localeCompare(b.name))
  const popular = POPULAR.map(id => byId.get(id)).filter(Boolean) as Exercise[]
  const toggleFav = (e: Exercise) => { haptic('light'); db.exercises.update(e.id, { favourite: !e.favourite }) }
  const clear = () => { setFm([]); setFe([]); setFv([]); setFt([]); setFl([]); setFg([]); setFq([]); setFavOnly(false); setQ('') }
  const count = (v: string[]) => v.length ? ` (${v.length})` : ''
  const row = (e: Exercise, k: string) => {
    const on = selected?.includes(e.id)
    return (
      <div key={k + e.id} className={'excard' + (on ? ' on' : '')}>
        <button className="excard-main" aria-pressed={selected ? !!on : undefined} onClick={() => onTap(e)}>
          {showImg && <ExerciseThumb ex={e} />}
          <span className="main">
            <span className="title">{e.name}</span>
            <span className="meta">{e.primary.map(m => MUSCLE_LABEL[m]).join(', ')} · {EQUIPMENT_LABEL[e.equipment]}{e.level && e.level !== 'beginner' ? ` · ${e.level}` : ''}{e.custom ? ' · custom' : ''}</span>
            <span className="tiny faint clamp1">{e.description ?? e.instructions[0] ?? ''}</span>
          </span>
          {selected && <span className={'tick' + (on ? ' on' : '')} aria-hidden>{on ? <Check size={16} /> : null}</span>}
        </button>
        {renderAction?.(e)}
        <button className="iconbtn" aria-label={e.favourite ? `Remove ${e.name} from favourites` : `Add ${e.name} to favourites`} onClick={() => toggleFav(e)}><Star size={18} fill={e.favourite ? 'currentColor' : 'none'} style={{ color: e.favourite ? 'var(--carbs)' : 'var(--ink3)' }} /></button>
      </div>
    )
  }
  const section = (title: string, xs: Exercise[]) => xs.length ? <section className="exsec" key={title}><h4 className="eyebrow">{title}</h4>{xs.map(e => row(e, title))}</section> : null
  return (
    <div className="exbrowser">
      <div className="search"><Search size={18} className="faint" /><input aria-label="Search exercises" placeholder="Search name, muscle, equipment, type, goal" value={q} onChange={e => setQ(e.target.value)} autoFocus={autoFocus} />{q && <button className="iconbtn" aria-label="Clear search" onClick={() => setQ('')}><X size={16} /></button>}</div>
      <div className="chips" role="toolbar" aria-label="Filters">
        <button className="chip" aria-expanded={open === 'muscle'} aria-pressed={fm.length > 0} onClick={() => setOpen(open === 'muscle' ? null : 'muscle')}>Muscles{count(fm)}</button>
        <button className="chip" aria-expanded={open === 'equipment'} aria-pressed={fe.length > 0} onClick={() => setOpen(open === 'equipment' ? null : 'equipment')}>Equipment{count(fe)}</button>
        <button className="chip" aria-expanded={open === 'movement'} aria-pressed={fv.length > 0} onClick={() => setOpen(open === 'movement' ? null : 'movement')}>Movement{count(fv)}</button>
        <button className="chip" aria-expanded={open === 'type'} aria-pressed={ft.length > 0} onClick={() => setOpen(open === 'type' ? null : 'type')}>Type{count(ft)}</button>
        <button className="chip" aria-expanded={open === 'level'} aria-pressed={fl.length > 0} onClick={() => setOpen(open === 'level' ? null : 'level')}>Difficulty{count(fl)}</button>
        <button className="chip" aria-expanded={open === 'goal'} aria-pressed={fg.length > 0} onClick={() => setOpen(open === 'goal' ? null : 'goal')}>Goal{count(fg)}</button>
        <button className="chip" aria-pressed={favOnly} onClick={() => setFavOnly(!favOnly)}><Star size={14} /> Favourites</button>
        {filtering && <button className="chip" onClick={clear}>Clear all</button>}
      </div>
      {open === 'muscle' && <FilterChips groups={MUSCLE_FILTERS} value={fm} onChange={setFm} label="Muscles" />}
      {open === 'equipment' && <>
        <FilterChips groups={EQUIPMENT_FILTERS} value={fe} onChange={setFe} label="Equipment" />
        <details className="eqdetails"><summary className="small">Specific equipment{count(fq)}</summary>
          {(Object.keys(EQUIPMENT_GROUP_LABEL) as EquipmentGroup[]).map(g => {
            const items = EQUIPMENT_CATALOGUE.filter(x => x.group === g && usedEquipment.has(x.id))
            return items.length ? <div key={g}><h5 className="tiny faint">{EQUIPMENT_GROUP_LABEL[g]}</h5>
              <FilterChips groups={items.map(x => ({ value: x.id, label: x.name, test: () => true }))} value={fq} onChange={setFq} label={EQUIPMENT_GROUP_LABEL[g]} /></div> : null
          })}
        </details>
      </>}
      {open === 'type' && <FilterChips groups={TYPE_FILTERS} value={ft} onChange={setFt} label="Type" />}
      {open === 'level' && <FilterChips groups={LEVEL_FILTERS} value={fl} onChange={setFl} label="Difficulty" />}
      {open === 'goal' && <FilterChips groups={GOAL_FILTERS} value={fg} onChange={setFg} label="Goal" />}
      {open === 'movement' && <FilterChips groups={MOVEMENT_FILTERS} value={fv} onChange={setFv} label="Movement" />}
      {!all ? <Loading /> : (
        <div className="exlist">
          {!filtering && section('Recent', recent)}
          {!filtering && section('Frequently used', frequent)}
          {!filtering && section('Favourites', favs)}
          {!filtering && section('Popular', popular)}
          <section className="exsec">
            <h4 className="eyebrow">{filtering ? `${list.length} result${list.length === 1 ? '' : 's'}` : `All exercises (${list.length})`}</h4>
            {list.slice(0, shown).map(e => row(e, 'all'))}
            {shown < list.length && <div ref={more} className="tiny faint" style={{ padding: 12, textAlign: 'center' }}><button className="btn ghost sm" onClick={() => setShown(n => n + PAGE)}>Show more ({list.length - shown} left)</button></div>}
            {!list.length && <p className="small muted" style={{ padding: '8px 0' }}>No exercises match. You can create your own below.</p>}
          </section>
          <button className="li" onClick={() => onCreate(q.trim())}><Plus size={18} /><span className="main"><span className="title">Create custom exercise{q.trim() ? ` “${q.trim()}”` : ''}</span></span></button>
        </div>
      )}
    </div>
  )
}

export function ExercisePicker({ onPick, onClose, title = 'Add exercise', multi }: { onPick: (ids: string[]) => void; onClose: () => void; title?: string; multi?: boolean }) {
  const [sel, setSel] = useState<string[]>([])
  const [creating, setCreating] = useState<string | null>(null)
  const names = useLiveQuery(async () => new Map((await db.exercises.bulkGet(sel)).filter(Boolean).map(e => [e!.id, e!.name])), [sel.join()], new Map<string, string>())
  if (creating != null) return <CustomExerciseSheet seedName={creating} onClose={() => setCreating(null)} onSaved={id => { setCreating(null); if (multi) setSel(s => [...s, id]); else onPick([id]) }} />
  const footer = multi && sel.length ? (
    <div className="seltray">
      <div className="chips" aria-label="Selected exercises">{sel.map(id => <button key={id} className="chip sm" aria-label={`Remove ${names.get(id) ?? 'exercise'}`} onClick={() => setSel(s => s.filter(x => x !== id))}>{names.get(id) ?? '…'} <X size={12} /></button>)}</div>
      <button className="btn primary block" onClick={() => { haptic('success'); onPick(sel) }}>Add {sel.length} exercise{sel.length === 1 ? '' : 's'}</button>
    </div>
  ) : undefined
  return (
    <Sheet title={multi && sel.length ? `${title} · ${sel.length} selected` : title} onClose={onClose} full footer={footer}>
      <ExerciseBrowser autoFocus={false} selected={multi ? sel : undefined} onCreate={n => setCreating(n)}
        onTap={e => { haptic('selection'); if (multi) setSel(s => (s.includes(e.id) ? s.filter(x => x !== e.id) : [...s, e.id])); else onPick([e.id]) }} />
    </Sheet>
  )
}

export function CustomExerciseSheet({ seedName, existing, onClose, onSaved }: { seedName?: string; existing?: Exercise; onClose: () => void; onSaved: (id: string) => void }) {
  const [e, setE] = useState<Partial<Exercise>>(existing ?? { name: seedName ?? '', primary: [], secondary: [], equipment: 'barbell', category: 'push', defaultRestSec: 120 })
  const toggle = (k: 'primary' | 'secondary', m: Muscle) => setE({ ...e, [k]: e[k]!.includes(m) ? e[k]!.filter(x => x !== m) : [...e[k]!, m] })
  const save = async () => {
    const id = existing?.id ?? `custom-${uid()}`
    await db.exercises.put({ instructions: [], mistakes: [], alternatives: [], ...e, id, name: e.name!.trim(), custom: true, createdAt: Date.now() } as Exercise)
    onSaved(id)
  }
  return (
    <Sheet title={existing ? 'Edit exercise' : 'Custom exercise'} onClose={onClose} full>
      <Field label="Name"><input className="input" value={e.name} onChange={x => setE({ ...e, name: x.target.value })} /></Field>
      <Field label="Category (your own labels welcome)"><input className="input" list="cats" value={e.category} onChange={x => setE({ ...e, category: x.target.value })} /><datalist id="cats">{['push', 'pull', 'legs', 'core', 'cardio', 'mobility', 'olympic', 'strongman'].map(c => <option key={c} value={c} />)}</datalist></Field>
      <Field label="Equipment"><select className="input" value={e.equipment} onChange={x => setE({ ...e, equipment: x.target.value as Equipment })}>{(Object.keys(EQUIPMENT_LABEL) as Equipment[]).map(k => <option key={k} value={k}>{EQUIPMENT_LABEL[k]}</option>)}</select></Field>
      <Field label="Primary muscles"><div className="row wrap">{(Object.keys(MUSCLE_LABEL) as Muscle[]).map(m => <button key={m} type="button" className="chip" aria-pressed={e.primary!.includes(m)} onClick={() => toggle('primary', m)}>{MUSCLE_LABEL[m]}</button>)}</div></Field>
      <Field label="Secondary muscles"><div className="row wrap">{(Object.keys(MUSCLE_LABEL) as Muscle[]).map(m => <button key={m} type="button" className="chip" aria-pressed={e.secondary!.includes(m)} onClick={() => toggle('secondary', m)}>{MUSCLE_LABEL[m]}</button>)}</div></Field>
      <div className="grid2">
        <NumInput label="Default rest" value={e.defaultRestSec} onChange={v => setE({ ...e, defaultRestSec: v ?? 0 })} suffix="s" min={0} max={900} />
        <NumInput label="Load increment" value={e.loadIncrementKg} onChange={v => setE({ ...e, loadIncrementKg: v })} suffix="kg" min={0} max={50} />
      </div>
      <Field label="Movement (for filters)"><div className="row wrap">{MOVEMENT_FILTERS.map(m => { const on = (e.movement ?? []).includes(m.value as Movement); return <button key={m.value} type="button" className="chip" aria-pressed={on} onClick={() => setE({ ...e, movement: on ? (e.movement ?? []).filter(x => x !== m.value) : [...(e.movement ?? []), m.value as Movement] })}>{m.label}</button> })}</div></Field>
      <label className="row"><input type="checkbox" checked={!!e.bodyweight} onChange={x => setE({ ...e, bodyweight: x.target.checked })} /> <span className="small">Bodyweight exercise (volume includes your body weight)</span></label>
      <Field label="Technique notes (one per line)"><textarea className="input" value={(e.instructions ?? []).join('\n')} onChange={x => setE({ ...e, instructions: x.target.value.split('\n') })} /></Field>
      <button className="btn primary block" disabled={!e.name?.trim() || !e.primary!.length} onClick={save}>Save exercise</button>
    </Sheet>
  )
}

/** Small still of the movement (end position). With no fitting illustration it shows the muscles worked, never a blank tile. */
// memoised: the drawing only depends on the exercise, and lists re-render on every keystroke and filter tap
// Tapping it opens the demonstration over the current screen (it sits inside rows that do something else on
// tap, so it stops the tap there).
export const ExerciseThumb = memo(function ExerciseThumb({ ex, demo = true }: { ex: Exercise; demo?: boolean }) {
  const p = patternFor(ex)
  const pic = p ? <Figure id={p} size={52} still="end" label="" animate={false} fit /> : <MuscleMap primary={ex.primary} secondary={ex.secondary} size={46} />
  if (!demo) return <span className="figure-thumb" aria-hidden>{pic}</span>
  const open = (e: React.SyntheticEvent) => { e.stopPropagation(); e.preventDefault(); haptic('selection'); openDemo(ex.id) }
  return <span className="figure-thumb demo" role="button" tabIndex={0} aria-label={`Show how to do ${ex.name}`} data-no-menu-swipe
    onClick={open} onPointerDown={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') open(e) }}>{pic}<Play className="demo-badge" size={12} aria-hidden fill="currentColor" /></span>
})
