import { useExerciseMap } from '../../db/exerciseStore'
import { useMemo, useState } from 'react'
import { lazyPreload } from '../../app/lazy'
import { Route, Routes, useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, ChevronRight, Dumbbell, FileUp, Heart, Undo2, Utensils } from 'lucide-react'
import { useApp } from '../../app/ctx'
import { db } from '../../db/db'
import { parseStrong, matchExercise, strongRoutines, type StrongParse, type StrongRoutine, type StrongSet } from '../../core/importers/strong'
import { parseMfp, guessWeightUnit, type MfpParse } from '../../core/importers/mfp'
import { applyMfp, applyStrong, applyStrongRoutines, mfpToKg, planMfp, strongDuplicates, undoImport, type ExerciseChoice, type MfpPlan, type MfpWeightUnit } from '../../db/importers'
import { addDays, formatDay } from '../../core/dates'
import { parseAppleHealth, type HealthParse } from '../../core/importers/appleHealth'
import { applyHealth, planHealth, type HealthPlan } from '../../db/importers'
import { Bar, Confirm, Seg, Toggle, haptic } from '../../ui/kit'
import type { Exercise } from '../../core/types'
import { ExercisePicker } from '../workout/ExercisePicker'

function Head({ title, to = '/profile/data' }: { title: string; to?: string }) {
  const nav = useNavigate()
  return <header className="pagehead"><button className="iconbtn" aria-label="Back" onClick={() => nav(to)}><ChevronLeft /></button><h2 className="grow">{title}</h2></header>
}

const fmtDate = (d: string) => formatDay(d, { day: 'numeric', month: 'short', year: 'numeric' })
const range = (dates: string[]) => { if (!dates.length) return ''; const s = [...dates].sort(); return s[0] === s[s.length - 1] ? fmtDate(s[0]) : `${fmtDate(s[0])} to ${fmtDate(s[s.length - 1])}` }
const pl = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const ShortcutSync = lazyPreload(() => import('./ShortcutSync'))
const SOURCE = { strong: 'Strong', mfp: 'MyFitnessPal', 'apple-health': 'Apple Health' } as const

export default function Imports() {
  return (
    <Routes>
      <Route index element={<Hub />} />
      <Route path="strong" element={<StrongImport />} />
      <Route path="mfp" element={<MfpImport />} />
      <Route path="apple-health" element={<HealthImport />} />
      <Route path="shortcut" element={<ShortcutSync />} />
    </Routes>
  )
}

/** Import sources plus the history of past imports, each of which can be undone. */
function Hub() {
  const nav = useNavigate()
  return (
    <div className="page">
      <Head title="Import from other apps" />
      <div className="list">
        <button className="li" onClick={() => nav('strong')}><span className="icon-badge"><Dumbbell size={18} /></span><span className="main"><span className="title">Strong</span><span className="meta">Routines and workout history from Strong's CSV export</span></span><ChevronRight size={18} className="faint" /></button>
        <button className="li" onClick={() => nav('mfp')}><span className="icon-badge"><Utensils size={18} /></span><span className="main"><span className="title">MyFitnessPal</span><span className="meta">Food diary, weight, measurements and exercise</span></span><ChevronRight size={18} className="faint" /></button>
        <button className="li" onClick={() => nav('shortcut')}><span className="icon-badge"><Heart size={18} /></span><span className="main"><span className="title">Apple Health sync (Shortcut)</span><span className="meta">Latest 14 days of steps, sleep, heart rate and weight, including Fitbit</span></span><ChevronRight size={18} className="faint" /></button>
        <button className="li" onClick={() => nav('apple-health')}><span className="icon-badge"><Heart size={18} /></span><span className="main"><span className="title">Apple Health (and Fitbit)</span><span className="meta">Steps, sleep, heart rate, weight and workouts from the Health app's export</span></span><ChevronRight size={18} className="faint" /></button>
      </div>
      <p className="tiny faint">Imports only add records. Nothing already in the app is changed, entries already here are skipped, and each import can be undone in full below.</p>
      <ImportHistory />
    </div>
  )
}

export function ImportHistory() {
  const { toast } = useApp()
  const batches = useLiveQuery(() => db.imports.orderBy('at').reverse().toArray(), [])
  const [undo, setUndo] = useState<string>()
  if (!batches?.length) return null
  const b = batches.find(x => x.id === undo)
  return (
    <div className="card">
      <h3>Past imports</h3>
      <div className="list">
        {batches.map(x => (
          <div key={x.id} className="li" style={{ padding: '10px 0' }}>
            <span className="main"><span className="title">{SOURCE[x.source]} · {new Date(x.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
              <span className="meta">{Object.entries(x.counts).filter(([k, v]) => v && k !== 'skippedDuplicates').map(([k, v]) => `${v} ${LABEL[k] ?? k}`).join(' · ') || 'Nothing added'}</span></span>
            <button className="btn sm" onClick={() => setUndo(x.id)}><Undo2 size={14} /> Undo</button>
          </div>
        ))}
      </div>
      {b && <Confirm title="Undo this import?" confirm="Undo import" body={<p className="small">This removes only what the {SOURCE[b.source]} import from {new Date(b.at).toLocaleDateString('en-GB')} added. Everything else, including anything you logged yourself, stays as it is.</p>}
        onConfirm={async () => { await undoImport(b.id); haptic('success'); toast('Import undone') }} onClose={() => setUndo(undefined)} />}
    </div>
  )
}

const LABEL: Record<string, string> = { routines: 'routines', exercises: 'exercises', activityDays: 'days of activity', wellnessDays: 'days of sleep and heart data', workouts: 'workouts', sets: 'sets', newExercises: 'new exercises', foodEntries: 'diary entries', weights: 'weigh-ins', measurements: 'measurements', cardio: 'cardio sessions' }

function FilePick({ accept, multiple, onFiles, label }: { accept: string; multiple?: boolean; onFiles: (f: File[]) => void; label: string }) {
  return <label className="btn primary block"><FileUp size={18} /> {label}<input type="file" accept={accept} multiple={multiple} hidden data-testid="import-file" onChange={e => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) onFiles(f) }} /></label>
}

function Issues({ items }: { items: string[] }) {
  if (!items.length) return null
  return <div className="card" role="status"><h3>Worth knowing</h3><ul className="small" style={{ margin: 0, paddingLeft: 18 }}>{items.map(i => <li key={i}>{i}</li>)}</ul></div>
}

// ── Strong

/** Shows the chosen match for an imported exercise name, with a picker to change it. */
function MatchRow({ name, choice, lib, onChange, detail }: { name: string; choice?: ExerciseChoice; lib: Map<string, Exercise>; onChange: (c: ExerciseChoice) => void; detail?: string }) {
  const [picking, setPicking] = useState(false)
  const ex = choice?.kind === 'existing' ? lib.get(choice.id) : undefined
  return (
    <div className="li tight" style={{ padding: '8px 0', display: 'grid', gap: 4 }}>
      <span className="title small">{name}</span>
      {detail && <span className="tiny muted">{detail}</span>}
      <span className="row" style={{ gap: 8, alignItems: 'center' }}>
        <span className={'small grow ' + (ex ? '' : 'muted')} data-match={name}>{ex ? `→ ${ex.name}` : `→ New exercise “${name}”`}</span>
        <button className="btn sm" aria-label={`Change match for ${name}`} onClick={() => setPicking(true)}>Change</button>
        {ex && <button className="btn sm ghost" aria-label={`Keep ${name} as its own exercise`} onClick={() => onChange({ kind: 'new' })}>Keep name</button>}
      </span>
      {picking && <ExercisePicker title={`Match “${name}”`} onClose={() => setPicking(false)} onPick={ids => { setPicking(false); if (ids[0]) onChange({ kind: 'existing', id: ids[0] }) }} />}
    </div>
  )
}

const setLabel = (s: StrongSet, unit: 'kg' | 'lb') => s.empty ? 'no reps logged' : `${s.type === 'warmup' ? 'W ' : s.type === 'drop' ? 'D ' : s.type === 'failure' ? 'F ' : ''}${s.weight ? `${s.weight} ${unit} × ` : ''}${s.reps}`

function StrongImport() {
  const { toast, profile } = useApp()
  const nav = useNavigate()
  const lib = useExerciseMap()
  const [file, setFile] = useState<string>()
  const [p, setP] = useState<StrongParse>()
  const [mode, setMode] = useState<'routines' | 'history'>('routines')
  const [dups, setDups] = useState<Set<string>>(new Set())
  const [unit, setUnit] = useState<'kg' | 'lb'>('kg')
  const [map, setMap] = useState<Record<string, ExerciseChoice>>({})
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<{ kind: 'routines' | 'history'; counts: Record<string, number>; names?: string[] }>()
  const routines = useMemo(() => p ? strongRoutines(p) : [], [p])
  const [pick, setPick] = useState<Record<string, { on: boolean; name: string }>>({})
  const [open, setOpen] = useState<string>()
  const existingNames = useLiveQuery(async () => new Set((await db.templates.toArray()).map(t => t.name.trim().toLowerCase())), [], new Set<string>())
  // routines already imported from this Strong workout (their notes say where they came from), by Strong name
  const alreadyFrom = useLiveQuery(async () => new Map((await db.templates.toArray()).flatMap(t => { const m = t.source === 'strong' ? /^From Strong: “([^”]+)”/.exec(t.notes ?? '') : null; return m ? [[m[1], t.name] as const] : [] })), [], new Map<string, string>())

  const load = async (f: File) => {
    const parsed = parseStrong(await f.text())
    setFile(f.name); setP(parsed); setDone(undefined)
    setUnit(parsed.unit === 'unknown' ? (profile?.units?.weight === 'kg' ? 'kg' : 'lb') : parsed.unit)
    setDups(parsed.workouts.length ? await strongDuplicates(parsed) : new Set())
    const all = await db.exercises.toArray()
    const names = [...new Set([...parsed.exerciseNames, ...parsed.allWorkouts.flatMap(w => w.exercises.map(e => e.name))])]
    setMap(Object.fromEntries(names.map(n => { const m = matchExercise(n, all); return [n, m ? { kind: 'existing', id: m.id } : { kind: 'new' }] })))
    // the five most recently used routines are ticked to start with, except ones already imported or whose
    // name is already taken: re-importing a file adds only what's missing and never duplicates a routine
    const tpls = await db.templates.toArray()
    const taken = new Set(tpls.map(t => t.name.trim().toLowerCase()))
    const from = new Set(tpls.flatMap(t => { const m = t.source === 'strong' ? /^From Strong: “([^”]+)”/.exec(t.notes ?? '') : null; return m ? [m[1]] : [] }))
    setPick(Object.fromEntries(strongRoutines(parsed).map((r, i) => [r.key, { on: i < 5 && !from.has(r.sourceName) && !taken.has(r.suggestedName.trim().toLowerCase()), name: r.suggestedName }])))
  }
  const chosen = routines.filter(r => pick[r.key]?.on).map(r => ({ routine: r, name: pick[r.key].name }))
  const chosenNames = chosen.map(c => c.name.trim().toLowerCase())
  const problem = (r: StrongRoutine) => {
    const n = (pick[r.key]?.name ?? '').trim().toLowerCase()
    if (!pick[r.key]?.on) return undefined
    if (!n) return 'Needs a name'
    if (existingNames.has(n)) return 'You already have a routine with this name'
    if (chosenNames.filter(x => x === n).length > 1) return 'Two ticked routines have this name'
    return undefined
  }
  const routineNames = [...new Set(chosen.flatMap(c => c.routine.latest.exercises.map(e => e.name)))]
  const historyMatched = useMemo(() => p ? p.exerciseNames.filter(n => map[n]?.kind === 'existing').length : 0, [p, map])

  if (done) return (
    <div className="page">
      <Head title="Strong import" to="/profile/data/import" />
      {done.kind === 'routines' ? <div className="card"><h3>Routines added</h3>
        <p>Added {pl(done.counts.routines, 'routine')}: {done.names?.join(', ')}. {done.counts.newExercises ? `${pl(done.counts.newExercises, 'exercise')} that had no reliable match ${done.counts.newExercises === 1 ? 'was' : 'were'} added under ${done.counts.newExercises === 1 ? 'its' : 'their'} Strong name.` : ''}</p>
        <p className="small muted">They’re in Workouts under your routines. No programme was started and your schedule wasn’t changed. You can undo this from Your data → Import.</p>
        <div className="grid2"><button className="btn primary" onClick={() => nav('/workout')}>Open Workouts</button><button className="btn" onClick={() => { setDone(undefined) }}>Back to the file</button></div>
      </div> : <div className="card"><h3>Import complete</h3>
        <p>Added {done.counts.workouts} workouts with {done.counts.sets} sets{done.counts.newExercises ? `, and ${done.counts.newExercises} new exercises under their Strong names` : ''}.{done.counts.skippedDuplicates ? ` Skipped ${done.counts.skippedDuplicates} workouts that were already here.` : ''}</p>
        <p className="small muted">Imported workouts count towards your records, charts and history. You can rename or edit the new exercises in the exercise library, or undo the whole import from Your data → Import.</p>
        <div className="grid2"><button className="btn primary" onClick={() => nav('/workout/history')}>See history</button><button className="btn" onClick={() => nav('/profile/data/import')}>Done</button></div>
      </div>}
    </div>
  )

  return (
    <div className="page">
      <Head title="Strong import" to="/profile/data/import" />
      {!p && <div className="card">
        <h3>Export from Strong</h3>
        <ol className="small" style={{ paddingLeft: 18, margin: '0 0 12px' }}>
          <li>In the Strong app, open <b>Settings</b> (or Profile → Settings).</li>
          <li>Tap <b>Export data</b> (Export Strong data), choose CSV, and save the file to Files.</li>
          <li>Come back here and choose that file.</li>
        </ol>
        <FilePick accept=".csv,text/csv,text/plain" onFiles={f => load(f[0])} label="Choose Strong CSV" />
        <p className="tiny faint">The file is read on this device only. You can rebuild your routines from it, import your workout history, or both. Menu names in Strong can change between versions.</p>
      </div>}
      {p && <>
        <div className="card">
          <h3>{file}</h3>
          {p.workouts.length ? <>
            <dl className="kv">
              <dt>Workouts</dt><dd>{p.counts.workouts}</dd>
              <dt>Routines (by name)</dt><dd>{routines.length}</dd>
              <dt>Sets</dt><dd>{p.counts.sets}</dd>
              <dt>Exercises</dt><dd>{p.counts.exercises}</dd>
              <dt>Dates</dt><dd>{range(p.workouts.map(w => w.date))}</dd>
            </dl>
            <Seg label="Weights in this file are in" value={unit} onChange={setUnit} options={[{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }]} />
            <p className="tiny faint">{p.unit === 'unknown' ? 'The file doesn\'t say which unit it uses: pick the one Strong was set to.' : `The file says ${p.unit}.`} Example: first set {p.workouts[0].exercises[0].sets[0].weight} {unit}{unit === 'lb' ? ` = ${(p.workouts[0].exercises[0].sets[0].weight * 0.45359237).toFixed(1)} kg` : ''}.</p>
            <Seg label="What to import" value={mode} onChange={setMode} options={[{ value: 'routines', label: 'Routines' }, { value: 'history', label: 'Workout history' }]} />
          </> : <p className="small">Nothing to import from this file.</p>}
        </div>
        <Issues items={p.issues} />

        {p.workouts.length > 0 && mode === 'routines' && <>
          <div className="card">
            <h3>Routines</h3>
            <p className="small muted">Each routine is rebuilt from the most recent time you did it: same exercises in the same order, with that session’s sets, reps, weights, set types, rest and notes. Repeats of the same workout are counted, not duplicated. Tick the ones you want and check the names.</p>
            <div className="list">{routines.map(r => {
              const st = pick[r.key] ?? { on: false, name: r.suggestedName }
              const err = problem(r)
              const w = r.latest
              return <div key={r.key} className="li tight" style={{ padding: '10px 0', display: 'grid', gap: 6 }} data-routine={r.sourceName}>
                <label className="row" style={{ gap: 8, alignItems: 'center' }}>
                  <input type="checkbox" checked={st.on} aria-label={`Import ${r.sourceName}`} onChange={e => setPick(x => ({ ...x, [r.key]: { ...st, on: e.target.checked } }))} />
                  <input className="input grow" aria-label={`Routine name for ${r.sourceName}`} value={st.name} onChange={e => setPick(x => ({ ...x, [r.key]: { ...st, name: e.target.value } }))} />
                </label>
                {alreadyFrom.has(r.sourceName) && <span className="tiny" data-testid="already-imported">Already in your routines as “{alreadyFrom.get(r.sourceName)}”</span>}
                <span className="tiny muted">Strong: “{r.sourceName}” · done {pl(r.sessions, 'time')} · last {fmtDate(w.date)} {w.time} · {pl(w.exercises.length, 'exercise')}</span>
                {err && <span className="tiny" style={{ color: 'var(--danger, #c0392b)' }} role="alert">{err}</span>}
                <button className="btn sm ghost" aria-expanded={open === r.key} onClick={() => setOpen(open === r.key ? undefined : r.key)}>{open === r.key ? 'Hide' : 'Preview'} exercises</button>
                {open === r.key && <ol className="small" style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }} aria-label={`Exercises in ${r.sourceName}`}>
                  {w.exercises.map(e => <li key={e.name}><b>{e.name}</b>{map[e.name]?.kind === 'existing' ? <span className="muted"> → {lib.get((map[e.name] as { id: string }).id)?.name}</span> : <span className="muted"> → new exercise</span>}
                    <div className="tiny">{pl(e.sets.length, 'set')}: {e.sets.map(s => setLabel(s, unit)).join(', ')} · rest {e.restSec ? `${Math.round(e.restSec / 15) / 4} min` : 'default'}</div>
                    {e.sets.some(s => s.note) && <div className="tiny muted">Notes: {[...new Set(e.sets.map(s => s.note).filter(Boolean))].join(' · ')}</div>}
                  </li>)}
                </ol>}
              </div>
            })}</div>
          </div>
          {chosen.length > 0 && <div className="card">
            <h3>Match exercises</h3>
            <p className="small muted">{routineNames.filter(n => map[n]?.kind === 'existing').length} of {routineNames.length} matched to exercises in this app. Names with no reliable match keep their Strong name as your own exercise.</p>
            <div className="list">{routineNames.map(n => <MatchRow key={n} name={n} choice={map[n]} lib={lib} onChange={c => setMap(m => ({ ...m, [n]: c }))} />)}</div>
          </div>}
          <div className="grid2">
            <button className="btn" onClick={() => setP(undefined)}>Choose another file</button>
            <button className="btn primary" disabled={busy || !chosen.length || routines.some(r => !!problem(r))} onClick={async () => {
              setBusy(true)
              try { const b = await applyStrongRoutines({ fileName: file ?? 'strong.csv', unit, mapping: map, chosen }); haptic('success'); setDone({ kind: 'routines', counts: b.counts, names: chosen.map(c => c.name.trim()) }) }
              catch (e) { toast(`Nothing was saved: ${(e as Error).message}`) }
              finally { setBusy(false) }
            }}>Create {pl(chosen.length, 'routine')}</button>
          </div>
        </>}

        {p.workouts.length > 0 && mode === 'history' && <>
          <div className="card">
            <h3>Workout history</h3>
            <dl className="kv">
              <dt>Workouts</dt><dd>{p.counts.workouts}</dd>
              {dups.size > 0 && <><dt>Already in the app</dt><dd>{dups.size} (will be skipped)</dd></>}
              {p.skipped.restTimers > 0 && <><dt>Rest timer rows</dt><dd>{p.skipped.restTimers} (used for rest times)</dd></>}
            </dl>
          </div>
          <div className="card">
            <h3>Match exercises</h3>
            <p className="small muted">{historyMatched} of {p.exerciseNames.length} matched to exercises in this app. Unmatched ones are added as your own exercises, keeping their Strong names. Check the suggestions and change any that are wrong.</p>
            <div className="list">{p.exerciseNames.map(n => <MatchRow key={n} name={n} choice={map[n]} lib={lib} onChange={c => setMap(m => ({ ...m, [n]: c }))} />)}</div>
          </div>
          <div className="grid2">
            <button className="btn" onClick={() => setP(undefined)}>Choose another file</button>
            <button className="btn primary" disabled={busy || p.workouts.length - dups.size <= 0} onClick={async () => {
              setBusy(true)
              try { const b = await applyStrong(p, { fileName: file ?? 'strong.csv', unit, mapping: map, skip: dups }); haptic('success'); setDone({ kind: 'history', counts: b.counts }) }
              catch (e) { toast(`Import failed, nothing was saved: ${(e as Error).message}`) }
              finally { setBusy(false) }
            }}>Import {Math.max(0, p.workouts.length - dups.size)} workouts</button>
          </div>
        </>}
      </>}
    </div>
  )
}

// ── MyFitnessPal

function MfpImport() {
  const { toast } = useApp()
  const nav = useNavigate()
  const [name, setName] = useState<string>()
  const [p, setP] = useState<MfpParse>()
  const [plan, setPlan] = useState<MfpPlan>()
  const [wu, setWu] = useState<MfpWeightUnit>('kg')
  const [lu, setLu] = useState<'cm' | 'in'>('cm')
  const [inc, setInc] = useState({ foods: true, weights: true, measurements: true, cardio: true })
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<Record<string, number>>()

  const load = async (files: File[]) => {
    try {
      const parsed = parseMfp(await Promise.all(files.map(async f => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) }))))
      setName(files.map(f => f.name).join(', ')); setP(parsed); setDone(undefined)
      setWu(guessWeightUnit(parsed.weights.map(w => w.value)))
      setPlan(await planMfp(parsed))
    } catch (e) { toast(`Couldn't read that file: ${(e as Error).message}`) }
  }

  if (done) return (
    <div className="page">
      <Head title="MyFitnessPal import" to="/profile/data/import" />
      <div className="card"><h3>Import complete</h3>
        <p>Added {[done.foodEntries && `${done.foodEntries} diary entries`, done.weights && `${done.weights} weigh-ins`, done.measurements && `${done.measurements} measurements`, done.cardio && `${done.cardio} cardio sessions`].filter(Boolean).join(', ') || 'nothing new'}.{done.skippedDuplicates ? ` Skipped ${done.skippedDuplicates} records already here.` : ''}</p>
        <p className="small muted">Imported diary days count towards your intake history and adaptive expenditure. Your targets haven't been changed. You can undo the whole import from Your data → Import.</p>
        <div className="grid2"><button className="btn primary" onClick={() => nav('/food')}>Open diary</button><button className="btn" onClick={() => nav('/profile/data/import')}>Done</button></div>
      </div>
    </div>
  )

  const recognised = p?.files.filter(f => f.kind !== 'unknown') ?? []
  const totals = !!p && p.foods.length > 0 && p.foods.every(f => f.kind === 'meal-total')
  const n = plan ? (inc.foods ? plan.foods.length : 0) + (inc.weights ? plan.weights.length : 0) + (inc.measurements ? plan.measurements.length : 0) + (inc.cardio ? plan.cardio.length : 0) : 0

  return (
    <div className="page">
      <Head title="MyFitnessPal import" to="/profile/data/import" />
      {!p && <div className="card">
        <h3>Get your MyFitnessPal export</h3>
        <ol className="small" style={{ paddingLeft: 18, margin: '0 0 12px' }}>
          <li>On a computer or your phone's browser, sign in at <b>myfitnesspal.com</b> (the export isn't in the app).</li>
          <li>Go to <b>Settings → Download your data</b>, pick the dates, and request it. Exports have needed Premium in the past; MyFitnessPal decides this.</li>
          <li>MyFitnessPal emails a link to a ZIP file. Save it to Files.</li>
          <li>Choose the ZIP here. You can also pick the CSV files from inside it.</li>
        </ol>
        <FilePick accept=".zip,.csv,application/zip,text/csv" multiple onFiles={load} label="Choose ZIP or CSV files" />
        <p className="tiny faint">Files are read on this device only. Menu names on myfitnesspal.com can change.</p>
      </div>}
      {p && plan && <>
        <div className="card">
          <h3>What's in the file</h3>
          <p className="tiny faint">{name}</p>
          {recognised.length > 0 && <ul className="small" style={{ margin: '0 0 8px', paddingLeft: 18 }}>{recognised.map(f => <li key={f.name}>{f.name}: {KIND[f.kind]}, {f.rows} rows</li>)}</ul>}
          {p.foods.length > 0 && <Toggle checked={inc.foods} onChange={v => setInc(s => ({ ...s, foods: v }))} label={`Food diary: ${plan.foods.length} entries`} hint={<>{range(p.foods.map(f => f.date))}{plan.dupFoods ? ` · ${plan.dupFoods} already here, skipped` : ''}{totals ? '. This export has one total per meal, not individual foods, so each meal comes in as one entry named after it.' : ''}</>} />}
          {p.weights.length > 0 && <Toggle checked={inc.weights} onChange={v => setInc(s => ({ ...s, weights: v }))} label={`Weight: ${pl(plan.weights.length, 'weigh-in')}`} hint={<>{range(p.weights.map(w => w.date))}{plan.dupWeights ? ` · ${plan.dupWeights} days already have a weigh-in, skipped` : ''}</>} />}
          {p.measurements.length > 0 && <Toggle checked={inc.measurements} onChange={v => setInc(s => ({ ...s, measurements: v }))} label={`Measurements: ${plan.measurements.length}`} hint={[...new Set(p.measurements.map(m => m.site))].join(', ')} />}
          {p.exercises.length > 0 && <Toggle checked={inc.cardio} onChange={v => setInc(s => ({ ...s, cardio: v }))} label={`Exercise: ${pl(plan.cardio.length, 'cardio session')}`} hint={<>{plan.dupCardio ? `${plan.dupCardio} already here, skipped. ` : ''}{plan.strengthRows ? `${pl(plan.strengthRows, 'strength entry', 'strength entries')} ${plan.strengthRows === 1 ? 'isn\'t' : 'aren\'t'} imported: MyFitnessPal only keeps sets × reps totals, not the sets themselves.` : ''}</>} />}
        </div>
        {inc.weights && p.weights.length > 0 && <div className="card">
          <Seg label="Weights in this file are in" value={wu} onChange={setWu} options={[{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }, { value: 'st', label: 'stone' }]} />
          <p className="tiny faint">The file doesn't say which unit it uses. Check this looks right: {fmtDate(p.weights[0].date)}, {p.weights[0].value} in the file = <b>{mfpToKg(p.weights[0].value, wu)} kg</b>.</p>
        </div>}
        {inc.measurements && p.measurements.length > 0 && <div className="card">
          <Seg label="Measurements are in" value={lu} onChange={setLu} options={[{ value: 'cm', label: 'cm' }, { value: 'in', label: 'inches' }]} />
        </div>}
        <Issues items={[...p.issues, ...(p.notImported.length ? [`Not imported: ${p.notImported.join('; ')}.`] : [])]} />
        <div className="grid2">
          <button className="btn" onClick={() => { setP(undefined); setPlan(undefined) }}>Choose other files</button>
          <button className="btn primary" disabled={busy || !n} onClick={async () => {
            setBusy(true)
            try { const b = await applyMfp(plan, { fileName: name ?? 'mfp', weightUnit: wu, lengthUnit: lu, include: inc }); haptic('success'); setDone(b.counts) }
            catch (e) { toast(`Import failed, nothing was saved: ${(e as Error).message}`) }
            finally { setBusy(false) }
          }}>Import {n} records</button>
        </div>
      </>}
    </div>
  )
}

const KIND: Record<string, string> = { nutrition: 'daily meal totals', foods: 'foods logged', measurements: 'weight and measurements', exercise: 'exercise' }

// ── Apple Health

function HealthImport() {
  const { toast, today } = useApp()
  const nav = useNavigate()
  const [name, setName] = useState<string>()
  const [prog, setProg] = useState<number>()
  const [p, setP] = useState<HealthParse>()
  const [since, setSince] = useState<'all' | '365' | '90'>('365')
  const [plan, setPlan] = useState<HealthPlan>()
  const [inc, setInc] = useState({ activity: true, wellness: true, weights: true, cardio: true })
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<Record<string, number>>()

  const replan = async (parsed: HealthParse, s: typeof since) => setPlan(await planHealth(parsed, s === 'all' ? undefined : addDays(today, -Number(s))))
  const load = async (f: File) => {
    setName(f.name); setP(undefined); setPlan(undefined); setDone(undefined); setProg(0)
    try { const parsed = await parseAppleHealth(f, setProg); setP(parsed); await replan(parsed, since) }
    catch (e) { toast(`Couldn't read that file: ${(e as Error).message}`) }
    finally { setProg(undefined) }
  }

  if (done) return (
    <div className="page">
      <Head title="Apple Health import" to="/profile/data/import" />
      <div className="card"><h3>Import complete</h3>
        <p>Added {[done.activityDays && pl(done.activityDays, 'day') + ' of steps and activity', done.wellnessDays && pl(done.wellnessDays, 'day') + ' of sleep and heart data', done.weights && pl(done.weights, 'weigh-in'), done.cardio && pl(done.cardio, 'workout')].filter(Boolean).join(', ') || 'nothing new'}.</p>
        <p className="small muted">This is a one-off copy. To bring in newer data later, export again and import: anything already here is skipped. Undo it any time from Your data → Import.</p>
        <div className="grid2"><button className="btn primary" onClick={() => nav('/progress')}>See progress</button><button className="btn" onClick={() => nav('/profile/data/import')}>Done</button></div>
      </div>
    </div>
  )

  const daysWith = (k: 'steps' | 'sleepHours' | 'restingHr') => p ? Object.values(p.days).filter(d => d[k] != null).length : 0
  const n = plan ? (inc.activity ? plan.activity.length : 0) + (inc.wellness ? plan.wellness.length : 0) + (inc.weights ? plan.weights.length : 0) + (inc.cardio ? plan.cardio.length : 0) : 0
  const skippedW = p ? Object.entries(p.skippedWorkouts) : []

  return (
    <div className="page">
      <Head title="Apple Health import" to="/profile/data/import" />
      {!p && prog == null && <div className="card">
        <h3>Export from the Health app</h3>
        <ol className="small" style={{ paddingLeft: 18, margin: '0 0 12px' }}>
          <li>Open the <b>Health</b> app and tap your picture (top right).</li>
          <li>Scroll down, tap <b>Export All Health Data</b>, then <b>Export</b>. It can take a few minutes.</li>
          <li>Choose <b>Save to Files</b>, then pick <b>export.zip</b> here.</li>
        </ol>
        <FilePick accept=".zip,.xml,application/zip,text/xml,application/xml" onFiles={f => load(f[0])} label="Choose export.zip" />
        <p className="tiny faint">Using a Fitbit? In the Google Health app go to Connections → Apps and services → Apple Health, so your Fitbit steps, sleep and heart rate reach Apple Health first. The file is read on this device only; a large export can take a minute.</p>
      </div>}
      {prog != null && <div className="card" role="status"><h3>Reading {name}…</h3><Bar value={prog} max={1} label="Progress" /><p className="tiny faint">{Math.round(prog * 100)}%. Keep this screen open.</p></div>}
      {p && plan && <>
        <div className="card">
          <h3>What's in the export</h3>
          <Seg label="Import from" value={since} onChange={v => { setSince(v); replan(p, v) }} options={[{ value: '90', label: '3 months' }, { value: '365', label: '1 year' }, { value: 'all', label: 'All' }]} />
          {Object.values(p.days).some(d => d.steps != null || d.activeKcal != null) && <Toggle checked={inc.activity} onChange={v => setInc(s => ({ ...s, activity: v }))} label={`Steps and activity: ${pl(plan.activity.length, 'day')}`} hint={`${daysWith('steps')} days with steps in the whole file${plan.dup.activity ? ` · ${plan.dup.activity} days already logged here, skipped` : ''}`} />}
          {Object.values(p.days).some(d => d.sleepHours != null || d.restingHr != null || d.hrvMs != null) && <Toggle checked={inc.wellness} onChange={v => setInc(s => ({ ...s, wellness: v }))} label={`Sleep and heart: ${pl(plan.wellness.length, 'day')}`} hint={`Sleep on ${daysWith('sleepHours')} days, resting heart rate on ${daysWith('restingHr')}${plan.dup.wellness ? ` · ${plan.dup.wellness} days already have a check-in, skipped` : ''}`} />}
          {p.weights.length > 0 && <Toggle checked={inc.weights} onChange={v => setInc(s => ({ ...s, weights: v }))} label={`Weight: ${pl(plan.weights.length, 'weigh-in')}`} hint={plan.dup.weights ? `${plan.dup.weights} days already have a weigh-in, skipped` : 'First weigh-in of each day'} />}
          {(p.workouts.length > 0 || skippedW.length > 0) && <Toggle checked={inc.cardio} onChange={v => setInc(s => ({ ...s, cardio: v }))} label={`Cardio workouts: ${plan.cardio.length}`} hint={skippedW.length ? `Strength and other sessions (${skippedW.map(([k, v]) => `${v} ${k.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()}`).join(', ')}) aren't imported: Health doesn't store their sets.` : undefined} />}
        </div>
        <Issues items={p.issues} />
        <div className="grid2">
          <button className="btn" onClick={() => { setP(undefined); setPlan(undefined) }}>Choose another file</button>
          <button className="btn primary" disabled={busy || !n} onClick={async () => {
            setBusy(true)
            try { const b = await applyHealth(plan, { fileName: name ?? 'export.zip', include: inc }); haptic('success'); setDone(b.counts) }
            catch (e) { toast(`Import failed, nothing was saved: ${(e as Error).message}`) }
            finally { setBusy(false) }
          }}>Import {n} records</button>
        </div>
      </>}
    </div>
  )
}
