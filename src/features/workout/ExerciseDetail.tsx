import { lazy, Suspense, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Box, ChevronLeft, ExternalLink, ImagePlus, Pencil, Star, Trash2 } from 'lucide-react'
import { useApp } from '../../app/ctx'
import { db, uid, type ExerciseMedia } from '../../db/db'
import { e1rmHistory, exerciseRecords } from '../../core/workout'
import type { Exercise, WorkoutSession } from '../../core/types'
import { EQUIPMENT_LABEL, MUSCLE_LABEL } from '../../data/exercises'
import { EQUIPMENT_BY_ID } from '../../data/equipment'
import { fmtLoad, loadUnitLabel } from '../../core/units'
import { Chart } from '../../ui/charts'
import { Confirm, Field, Seg, Sheet, haptic } from '../../ui/kit'
import { Figure } from '../../ui/figure/Figure'
import { MuscleMap } from '../../ui/figure/MuscleMap'
import { breathingCue, patternFor } from '../../ui/figure/patterns'
import { CustomExerciseSheet, ExerciseThumb } from './ExercisePicker'
import { movementOf } from '../../data/library'

const Figure3D = lazy(() => import('../../ui/figure3d/Figure3D'))
const canWebGL = () => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')) } catch { return false } }

export default function ExerciseDetail() {
  const { id } = useParams()
  const nav = useNavigate()
  const { profile, prefs } = useApp()
  const ex = useLiveQuery(() => db.exercises.get(id!), [id])
  const sessions = useLiveQuery(() => db.sessions.where('status').equals('completed').toArray(), [], [] as WorkoutSession[])
  const alts = useLiveQuery(async () => (ex ? (await db.exercises.bulkGet(ex.alternatives)).filter(Boolean) as Exercise[] : []), [ex], [])
  // variations: same demonstration movement, or same main muscle and movement with different equipment
  const variations = useLiveQuery(async () => {
    if (!ex) return []
    const p = patternFor(ex); const mv = movementOf(ex).join()
    const all = await db.exercises.toArray()
    return all.filter(o => o.id !== ex.id && !ex.alternatives.includes(o.id) && ((p && patternFor(o) === p) || (o.primary[0] === ex.primary[0] && movementOf(o).join() === mv && o.equipment !== ex.equipment))).slice(0, 8)
  }, [ex], [] as Exercise[])
  const media = useLiveQuery(() => db.media.where('exerciseId').equals(id!).sortBy('addedAt'), [id], [] as ExerciseMedia[])
  const [edit, setEdit] = useState(false)
  const [adding, setAdding] = useState(false)
  const [show3d, setShow3d] = useState(false)
  const [no3d, setNo3d] = useState(() => !canWebGL())
  if (!ex) return null
  const pat = patternFor(ex)
  const rec = exerciseRecords(ex.id, sessions)
  const hist = e1rmHistory(ex.id, sessions)
  const wu = profile.units.weight
  const done = sessions.filter(s => s.exercises.some(e => e.exerciseId === ex.id)).sort((a, b) => b.startedAt - a.startedAt)
  const steps = ex.instructions.filter(Boolean)
  return (
    <div className="page">
      <header className="pagehead"><button className="iconbtn" aria-label="Back" onClick={() => nav(-1)}><ChevronLeft /></button><h2 className="grow">{ex.name}</h2>
        <button className="iconbtn" aria-label={ex.favourite ? 'Unfavourite' : 'Favourite'} aria-pressed={!!ex.favourite} onClick={() => { haptic('selection'); void db.exercises.update(ex.id, { favourite: !ex.favourite }) }}><Star size={20} fill={ex.favourite ? 'currentColor' : 'none'} /></button>
        {ex.custom && <button className="iconbtn" aria-label="Edit exercise" onClick={() => setEdit(true)}><Pencil size={18} /></button>}
      </header>

      {show3d && pat ? <div className="card"><Suspense fallback={<div className="fig3d-stage sk" />}><Figure3D patternId={pat} primary={ex.primary} secondary={ex.secondary} label={ex.name} onFallback={() => { setShow3d(false); setNo3d(true) }} /></Suspense>
        <button className="btn sm ghost" onClick={() => setShow3d(false)}>Back to the drawing</button></div> : <div className="card figure-hero">
        {pat && prefs.workout.showImages
          ? <Figure id={pat} size={200} label={`Illustration of ${ex.name}`} />
          : <div className="small muted" style={{ padding: 12 }}>{pat ? 'Exercise pictures are turned off in Personalise → Workouts.' : 'This movement has no drawn figure yet, so the map shows the muscles it works. You can add your own photo or a licensed video below.'}</div>}
        <MuscleMap primary={ex.primary} secondary={ex.secondary} size={130} />
        {pat && prefs.workout.showImages && !no3d && <button className="btn sm fig3d-open" onClick={() => setShow3d(true)}><Box size={16} /> View in 3D</button>}
      </div>}
      <div className="row wrap">
        {ex.primary.map(m => <span key={m} className="tag accent">{MUSCLE_LABEL[m]}</span>)}
        {ex.secondary.map(m => <span key={m} className="tag">{MUSCLE_LABEL[m]}</span>)}
        <span className="tag">{EQUIPMENT_LABEL[ex.equipment]}</span>
        <span className="tag">Rest {Math.round(ex.defaultRestSec / 30) / 2} min</span>
        {ex.level && <span className="tag">{ex.level[0].toUpperCase() + ex.level.slice(1)}</span>}
        {ex.kind && ex.kind !== 'strength' && <span className="tag">{ex.kind === 'olympic' ? 'Olympic lifting' : ex.kind[0].toUpperCase() + ex.kind.slice(1)}</span>}
      </div>
      {(ex.equipmentIds ?? []).length > 0 && <p className="small muted">Equipment: {(ex.equipmentIds ?? []).map(i => EQUIPMENT_BY_ID[i]?.name).filter(Boolean).join(', ')}</p>}
      {(ex.aliases ?? []).length > 0 && <p className="tiny faint">Also called: {[...new Set(ex.aliases)].slice(0, 6).join(', ')}</p>}
      {pat && <p className="tiny faint">Illustration drawn for this app to show the movement path. Use the cues below for technique.</p>}

      {media.length > 0 && <div className="stack">{media.map(m => <MediaCard key={m.id} m={m} />)}</div>}
      <button className="btn" onClick={() => setAdding(true)}><ImagePlus size={16} /> Add your photo or a video link</button>

      {rec.heaviest && <div className="grid3 card center">
        <div><div className="mid num">{fmtLoad(rec.heaviest.kg, wu)}</div><div className="tiny muted">heaviest ({loadUnitLabel(wu)})</div></div>
        <div><div className="mid num">{rec.bestE1rm?.e1rm ? fmtLoad(Math.round(rec.bestE1rm.e1rm * 10) / 10, wu) : '—'}</div><div className="tiny muted">best est. 1RM</div></div>
        <div><div className="mid num">{rec.mostReps?.reps ?? '—'}</div><div className="tiny muted">most reps</div></div>
      </div>}
      {hist.length > 1 && <div className="card"><span className="label small muted">Estimated 1RM over time</span><Chart ariaLabel={`${ex.name} estimated one rep max over time`} series={[{ name: 'e1RM', color: 'var(--accent)', points: hist.map((h, i) => ({ x: i, y: h.e1rm })) }]} xLabel={i => hist[i]?.date.slice(5) ?? ''} yFmt={v => fmtLoad(v, wu)} /></div>}

      {steps.length > 0 && <div className="card">
        <h3>Setup</h3><p>{steps[0]}</p>
        {steps.length > 1 && <><h3>How to do it</h3><ol style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 4 }}>{steps.slice(1).map(s => <li key={s}>{s}</li>)}</ol></>}
        <h3>Breathing</h3><p className="small">{breathingCue(pat, ex.category)}</p>
      </div>}
      {ex.mistakes.filter(Boolean).length > 0 && <div className="card"><h3>Common mistakes</h3><ul style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 4 }}>{ex.mistakes.filter(Boolean).map(s => <li key={s}>{s}</li>)}</ul></div>}
      {alts.length > 0 && <><div className="section-title">Alternatives</div><div className="list">{alts.map(a => {
        return <button key={a.id} className="li" onClick={() => nav(`/workout/exercise/${a.id}`)}>
          <ExerciseThumb ex={a} />
          <span className="main"><span className="title">{a.name}</span><span className="meta">{EQUIPMENT_LABEL[a.equipment]}</span></span></button>
      })}</div></>}
      {variations.length > 0 && <><div className="section-title">Variations</div><div className="list">{variations.map(a => <button key={a.id} className="li" onClick={() => nav(`/workout/exercise/${a.id}`)}><ExerciseThumb ex={a} /><span className="main"><span className="title">{a.name}</span><span className="meta">{a.primary.map(m => MUSCLE_LABEL[m]).join(', ')} · {EQUIPMENT_LABEL[a.equipment]}</span></span></button>)}</div></>}
      {done.length > 0 && <><div className="section-title">History</div><div className="list">{done.slice(0, 20).map(s => {
        const sets = s.exercises.filter(e => e.exerciseId === ex.id).flatMap(e => e.sets.filter(x => x.done))
        return <button key={s.id} className="li" onClick={() => nav(`/workout/session/${s.id}`)}><span className="main"><span className="title">{s.date}</span><span className="meta">{sets.map(x => `${fmtLoad(x.kg, wu)}×${x.reps}`).join(', ')}</span></span></button>
      })}</div></>}
      {ex.source === 'free-exercise-db' && <p className="tiny faint">Description from free-exercise-db, released into the public domain.</p>}
      <p className="tiny faint">Technique notes are general coaching cues, not medical advice. Stop if something hurts.</p>
      {edit && <CustomExerciseSheet existing={ex} onClose={() => setEdit(false)} onSaved={() => setEdit(false)} />}
      {adding && <AddMediaSheet exerciseId={ex.id} onClose={() => setAdding(false)} />}
    </div>
  )
}

function MediaCard({ m }: { m: ExerciseMedia }) {
  const [del, setDel] = useState(false)
  const [src] = useState(() => (m.blob ? URL.createObjectURL(m.blob) : m.url))
  const yt = m.url?.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([\w-]{11})/)?.[1]
  return (
    <div className="card" style={{ gap: 8 }}>
      {m.kind === 'image' && src && <img src={src} alt={m.title ?? 'Exercise media'} style={{ width: '100%', borderRadius: 12 }} loading="lazy" />}
      {m.kind === 'video' && yt && <div style={{ position: 'relative', paddingTop: '56.25%' }}><iframe src={`https://www.youtube-nocookie.com/embed/${yt}`} title={m.title ?? 'Exercise video'} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0, borderRadius: 12 }} allow="encrypted-media; picture-in-picture" allowFullScreen loading="lazy" /></div>}
      {m.kind === 'video' && !yt && src && <video src={src} controls playsInline muted style={{ width: '100%', borderRadius: 12 }} />}
      {m.kind === 'link' && m.url && <a className="btn" href={m.url} target="_blank" rel="noreferrer noopener"><ExternalLink size={16} /> {m.title || 'Open demonstration'}</a>}
      <div className="row between"><span className="tiny muted">{[m.title, m.licence, m.author && `by ${m.author}`].filter(Boolean).join(' · ')}{m.sourceUrl && <> · <a href={m.sourceUrl} target="_blank" rel="noreferrer noopener">source</a></>}</span>
        <button className="iconbtn" aria-label="Remove media" onClick={() => setDel(true)}><Trash2 size={16} /></button></div>
      {del && <Confirm title="Remove this media?" body="It's removed from this exercise on this device." confirm="Remove" onConfirm={() => db.media.delete(m.id)} onClose={() => setDel(false)} />}
    </div>
  )
}

function AddMediaSheet({ exerciseId, onClose }: { exerciseId: string; onClose: () => void }) {
  const { toast } = useApp()
  const [mode, setMode] = useState<'own' | 'link'>('own')
  const [file, setFile] = useState<File | null>(null)
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')
  const [licence, setLicence] = useState('')
  const [author, setAuthor] = useState('')
  const [ok, setOk] = useState(false)
  const kindOfUrl = (u: string): ExerciseMedia['kind'] => /youtu\.?be|\.mp4($|\?)|\.webm($|\?)|vimeo/.test(u) ? 'video' : /\.(png|jpe?g|webp|gif|svg)($|\?)/i.test(u) ? 'image' : 'link'
  const valid = mode === 'own' ? !!file && ok : /^https:\/\//.test(url) && (licence.trim().length > 0) && ok
  const save = async () => {
    if (mode === 'own' && file) {
      if (file.size > 25 * 1024 * 1024) { toast('That file is over 25 MB. Trim the clip or use a link instead.'); return }
      await db.media.add({ id: uid(), exerciseId, kind: file.type.startsWith('video') ? 'video' : 'image', blob: file, title: title.trim() || undefined, licence: 'Your own media', addedAt: Date.now() })
    } else {
      await db.media.add({ id: uid(), exerciseId, kind: kindOfUrl(url), url, title: title.trim() || undefined, licence: licence.trim(), author: author.trim() || undefined, sourceUrl: url, addedAt: Date.now() })
    }
    haptic('success'); toast('Added to this exercise'); onClose()
  }
  return (
    <Sheet title="Add photo or video" onClose={onClose}>
      <Seg value={mode} onChange={setMode} label="Source" options={[{ value: 'own', label: 'My own photo/clip' }, { value: 'link', label: 'Link (licensed)' }]} />
      {mode === 'own' ? <>
        <label className="btn block"><ImagePlus size={16} /> {file ? file.name : 'Choose photo or video'}<input type="file" accept="image/*,video/*" hidden onChange={e => setFile(e.target.files?.[0] ?? null)} /></label>
        <p className="tiny muted">Stored only on this device. Videos up to 25 MB.</p>
        <label className="row small"><input type="checkbox" className="cbx" checked={ok} onChange={e => setOk(e.target.checked)} /> I took this myself or have permission to use it</label>
      </> : <>
        <Field label="Web address (https)"><input className="input" inputMode="url" value={url} onChange={e => setUrl(e.target.value.trim())} placeholder="https://…" /></Field>
        <Field label="Licence"><input className="input" value={licence} onChange={e => setLicence(e.target.value)} placeholder="e.g. CC BY-SA 4.0, or 'YouTube embed'" /></Field>
        <Field label="Author or channel (optional)"><input className="input" value={author} onChange={e => setAuthor(e.target.value)} /></Field>
        <p className="tiny muted">YouTube links play in the app using YouTube's own player. Other pages open in your browser. Only add media you're allowed to use.</p>
        <label className="row small"><input type="checkbox" className="cbx" checked={ok} onChange={e => setOk(e.target.checked)} /> The licence allows this use</label>
      </>}
      <Field label="Caption (optional)"><input className="input" value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Side view, my gym" /></Field>
      <button className="btn primary block" disabled={!valid} onClick={save}>Add</button>
    </Sheet>
  )
}
