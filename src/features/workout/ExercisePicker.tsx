import { useApp } from '../../app/ctx'
import { Figure } from '../../ui/figure/Figure'
import { patternFor } from '../../ui/figure/patterns'
import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Plus, Search, Star } from 'lucide-react'
import { db, uid } from '../../db/db'
import type { Equipment, Exercise, Muscle } from '../../core/types'
import { EQUIPMENT_LABEL, MUSCLE_LABEL } from '../../data/exercises'
import { Chips, Field, NumInput, Sheet } from '../../ui/kit'

export function ExercisePicker({ onPick, onClose, title = 'Add exercise', multi }: { onPick: (ids: string[]) => void; onClose: () => void; title?: string; multi?: boolean }) {
  const showImg = useApp().prefs.workout.showImages
  const [q, setQ] = useState('')
  const [muscle, setMuscle] = useState<'all' | Muscle | 'fav'>('all')
  const [eq, setEq] = useState<'all' | Equipment>('all')
  const [sel, setSel] = useState<string[]>([])
  const [creating, setCreating] = useState(false)
  const list = useLiveQuery(async () => {
    const all = await db.exercises.toArray()
    const t = q.toLowerCase().trim().split(/\s+/).filter(Boolean)
    return all.filter(e => t.every(w => e.name.toLowerCase().includes(w)) && (muscle === 'all' || (muscle === 'fav' ? e.favourite : e.primary.includes(muscle) || e.secondary.includes(muscle))) && (eq === 'all' || e.equipment === eq))
      .sort((a, b) => Number(!!b.favourite) - Number(!!a.favourite) || a.name.localeCompare(b.name))
  }, [q, muscle, eq], [])
  if (creating) return <CustomExerciseSheet seedName={q} onClose={() => setCreating(false)} onSaved={id => { setCreating(false); onPick([id]) }} />
  return (
    <Sheet title={title} onClose={onClose} full footer={multi && sel.length ? <button className="btn primary block" onClick={() => onPick(sel)}>Add {sel.length} exercise{sel.length === 1 ? '' : 's'}</button> : undefined}>
      <div className="search"><Search size={18} className="faint" /><input aria-label="Search exercises" placeholder="Search exercises" value={q} onChange={e => setQ(e.target.value)} autoFocus /></div>
      <Chips value={muscle} onChange={setMuscle} label="Muscle filter" options={[{ value: 'all', label: 'All muscles' }, { value: 'fav', label: 'Favourites' }, ...(['chest', 'lats', 'upper-back', 'side-delts', 'front-delts', 'rear-delts', 'biceps', 'triceps', 'quads', 'hamstrings', 'glutes', 'calves', 'abs', 'cardio'] as Muscle[]).map(m => ({ value: m, label: MUSCLE_LABEL[m] }))]} />
      <Chips value={eq} onChange={setEq} label="Equipment filter" options={[{ value: 'all', label: 'Any equipment' }, ...(Object.keys(EQUIPMENT_LABEL) as Equipment[]).map(k => ({ value: k, label: EQUIPMENT_LABEL[k] }))]} />
      <div className="list">
        {list.map(e => (
          <button key={e.id} className="li" aria-pressed={sel.includes(e.id)} style={sel.includes(e.id) ? { background: 'var(--accent-soft)' } : undefined}
            onClick={() => (multi ? setSel(s => (s.includes(e.id) ? s.filter(x => x !== e.id) : [...s, e.id])) : onPick([e.id]))}>
            {showImg && <ExerciseThumb ex={e} />}
            <span className="main"><span className="title">{e.name}{e.favourite && <Star size={12} fill="currentColor" style={{ marginLeft: 6, color: 'var(--carbs)' }} />}</span><span className="meta">{e.primary.map(m => MUSCLE_LABEL[m]).join(', ')} · {EQUIPMENT_LABEL[e.equipment]}{e.custom ? ' · custom' : ''}</span></span>
          </button>
        ))}
        <button className="li" onClick={() => setCreating(true)}><Plus size={18} /><span className="main"><span className="title">Create custom exercise{q ? ` “${q}”` : ''}</span></span></button>
      </div>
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
      <label className="row"><input type="checkbox" checked={!!e.bodyweight} onChange={x => setE({ ...e, bodyweight: x.target.checked })} /> <span className="small">Bodyweight exercise (volume includes your body weight)</span></label>
      <Field label="Technique notes (one per line)"><textarea className="input" value={(e.instructions ?? []).join('\n')} onChange={x => setE({ ...e, instructions: x.target.value.split('\n') })} /></Field>
      <button className="btn primary block" disabled={!e.name?.trim() || !e.primary!.length} onClick={save}>Save exercise</button>
    </Sheet>
  )
}

/** Small still of the movement (end position), or a blank tile when there's no illustration. */
export function ExerciseThumb({ ex }: { ex: Exercise }) {
  const p = patternFor(ex)
  return <span className="figure-thumb" aria-hidden>{p ? <Figure id={p} size={52} still="end" label="" animate={false} fit /> : null}</span>
}
