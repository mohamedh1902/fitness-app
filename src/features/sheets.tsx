import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../app/ctx'
import { db, uid } from '../db/db'
import { addWeight } from '../db/repo'
import type { CardioSession, WellnessCheckin } from '../core/types'
import { Field, NumInput, Scale5, Sheet, haptic } from '../ui/kit'
import { WeightInput } from '../ui/inputs'
import { fmtWeight } from '../core/units'
import { currentSession } from '../services/auth'
import { syncNow } from '../services/sync'

export function WeightSheet({ onClose, date }: { onClose: () => void; date?: string }) {
  const { profile, today, toast } = useApp()
  const last = useLiveQuery(() => db.weights.orderBy('at').last())
  const [kg, setKg] = useState<number>()
  const [d, setD] = useState(date ?? today)
  const [note, setNote] = useState('')
  const [err, setErr] = useState('')
  const save = async () => {
    try {
      await addWeight(kg!, d, note || undefined)
      haptic('success'); toast('Weight logged', { undo: true }); onClose()
    } catch (e) { setErr((e as Error).message) }
  }
  return (
    <Sheet title="Log weight" onClose={onClose}>
      <WeightInput label="Weight" kg={kg} unit={profile.units.weight} onChange={setKg} autoFocus />
      {last && <p className="small muted">Last: {fmtWeight(last.kg, profile.units.weight)} on {last.date}</p>}
      <Field label="Date"><input className="input" type="date" value={d} max={today} onChange={e => setD(e.target.value)} /></Field>
      <Field label="Note (optional)"><input className="input" value={note} placeholder="e.g. after a salty meal" onChange={e => setNote(e.target.value)} /></Field>
      <p className="tiny faint">For the most consistent trend, weigh first thing in the morning after the toilet. Several weigh-ins on one day are averaged.</p>
      {err && <p className="err">{err}</p>}
      <button className="btn primary block" disabled={!kg} onClick={save}>Save</button>
    </Sheet>
  )
}

export function StepsSheet({ onClose, date }: { onClose: () => void; date?: string }) {
  const { today, toast } = useApp()
  const d = date ?? today
  const row = useLiveQuery(() => db.activity.get(d), [d])
  const [steps, setSteps] = useState<number>()
  const [km, setKm] = useState<number>()
  const [kcal, setKcal] = useState<number>()
  const save = async () => {
    await db.activity.put({ date: d, steps: steps ?? row?.steps, distanceKm: km ?? row?.distanceKm, activeKcal: kcal ?? row?.activeKcal, source: 'manual', updatedAt: Date.now() })
    toast('Activity saved'); onClose()
  }
  return (
    <Sheet title="Daily activity" onClose={onClose}>
      {row?.source === 'apple-health' && <p className="small muted" data-testid="steps-source">From Apple Health · read {new Date(row.updatedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}{currentSession() && <> · <button className="linkbtn" onClick={() => { void syncNow(); toast('Checking for new Health data', { undo: false }) }}>check now</button></>}. Saving here replaces it with your own number for this day.</p>}
      {row && row.source !== 'apple-health' && row.source !== 'manual' && <p className="small muted">Imported ({row.source}). Saving here replaces it with your own number.</p>}
      <NumInput label="Steps" value={steps ?? row?.steps} onChange={setSteps} min={0} max={150000} autoFocus={row?.source !== 'apple-health'} />
      <NumInput label="Walking + running distance" value={km ?? row?.distanceKm} onChange={setKm} suffix="km" min={0} max={300} />
      <NumInput label="Active energy (from your watch, optional)" value={kcal ?? row?.activeKcal} onChange={setKcal} suffix="kcal" min={0} max={10000} />
      <p className="tiny faint">Active energy is shown for context only. Your calorie target comes from your intake and weight trend, so exercise calories are never added on top (which would double-count them).</p>
      <button className="btn primary block" onClick={save}>Save</button>
    </Sheet>
  )
}

const CARDIO: CardioSession['type'][] = ['walk', 'run', 'cycle', 'swim', 'row', 'elliptical', 'hiit', 'sport', 'other']
export function CardioSheet({ onClose, existing }: { onClose: () => void; existing?: CardioSession }) {
  const { today, toast } = useApp()
  const [c, setC] = useState<Partial<CardioSession>>(existing ?? { type: 'walk', date: today })
  const save = async () => {
    if (!c.durationMin) return
    await db.cardio.put({ id: existing?.id ?? uid(), source: 'manual', createdAt: Date.now(), ...c, date: c.date ?? today, type: c.type ?? 'other', durationMin: c.durationMin } as CardioSession)
    toast('Cardio saved'); onClose()
  }
  return (
    <Sheet title={existing ? 'Edit cardio' : 'Log cardio'} onClose={onClose}>
      <div className="row wrap">{CARDIO.map(t => <button key={t} className="chip" aria-pressed={c.type === t} onClick={() => setC({ ...c, type: t })}>{t[0].toUpperCase() + t.slice(1)}</button>)}</div>
      <div className="grid2">
        <NumInput label="Duration" value={c.durationMin} onChange={v => setC({ ...c, durationMin: v })} suffix="min" min={1} max={1440} />
        <NumInput label="Distance" value={c.distanceKm} onChange={v => setC({ ...c, distanceKm: v })} suffix="km" min={0} max={500} />
        <NumInput label="Avg heart rate" value={c.avgHr} onChange={v => setC({ ...c, avgHr: v })} suffix="bpm" min={30} max={230} />
        <NumInput label="Energy (device)" value={c.kcal} onChange={v => setC({ ...c, kcal: v })} suffix="kcal" min={0} max={5000} />
      </div>
      <Field label="Date"><input className="input" type="date" value={c.date} max={today} onChange={e => setC({ ...c, date: e.target.value })} /></Field>
      <button className="btn primary block" disabled={!c.durationMin} onClick={save}>Save</button>
      {existing && <button className="btn danger block" onClick={async () => { await db.cardio.delete(existing.id); toast('Deleted'); onClose() }}>Delete</button>}
    </Sheet>
  )
}

export function CheckinSheet({ onClose, date }: { onClose: () => void; date?: string }) {
  const { today, toast, profile } = useApp()
  const d = date ?? today
  const row = useLiveQuery(() => db.wellness.get(d), [d])
  const [c, setC] = useState<Partial<WellnessCheckin> | null>(null)
  const v = c ?? row ?? {}
  const set = (p: Partial<WellnessCheckin>) => setC({ ...v, ...p })
  const save = async () => {
    // a value you change here is yours from now on: automatic Health sync won't overwrite it
    const was = row?.healthFields ?? (row?.importId === 'apple-health-sync' ? (['sleepHours', 'restingHr', 'hrvMs'] as const) : [])
    const healthFields = row ? was.filter(k => v[k] === row[k]) : undefined
    await db.wellness.put({ ...v, date: d, healthFields, updatedAt: Date.now() } as WellnessCheckin)
    haptic('success'); toast('Check-in saved'); onClose()
  }
  return (
    <Sheet title="Daily check-in" onClose={onClose}>
      <div className="grid2">
        <NumInput label="Sleep" value={v.sleepHours} onChange={x => set({ sleepHours: x })} suffix="h" min={0} max={16} />
        <NumInput label="Resting HR" value={v.restingHr} onChange={x => set({ restingHr: x })} suffix="bpm" min={25} max={140} />
      </div>
      <Scale5 label="Sleep quality" value={v.sleepQuality} onChange={x => set({ sleepQuality: x })} labels={['poor', 'great']} />
      <Scale5 label="Energy" value={v.energy} onChange={x => set({ energy: x })} labels={['drained', 'energised']} />
      <Scale5 label="Mood" value={v.mood} onChange={x => set({ mood: x })} labels={['low', 'great']} />
      <Scale5 label="Stress" value={v.stress} onChange={x => set({ stress: x })} labels={['calm', 'very stressed']} />
      <Scale5 label="Soreness" value={v.soreness} onChange={x => set({ soreness: x })} labels={['none', 'very sore']} />
      <details>
        <summary className="small muted" style={{ minHeight: 36, cursor: 'pointer' }}>More (HRV, fatigue{profile.tracksCycle ? ', cycle' : ''}, notes)</summary>
        <div className="stack" style={{ marginTop: 8 }}>
          <NumInput label="HRV" value={v.hrvMs} onChange={x => set({ hrvMs: x })} suffix="ms" min={5} max={300} />
          <Scale5 label="Fatigue" value={v.fatigue} onChange={x => set({ fatigue: x })} labels={['fresh', 'exhausted']} />
          {profile.tracksCycle && <NumInput label="Cycle day" value={v.cycleDay} onChange={x => set({ cycleDay: x })} min={1} max={60} />}
          <Field label="Notes"><textarea className="input" value={v.notes ?? ''} onChange={e => set({ notes: e.target.value })} /></Field>
        </div>
      </details>
      <p className="tiny faint">Wellness scores are personal estimates from your answers, not medical measurements.</p>
      <button className="btn primary block" onClick={save}>Save check-in</button>
    </Sheet>
  )
}

export function useWater({ date }: { date: string }) {
  const { profile, toast } = useApp()
  const total = useLiveQuery(async () => (await db.water.where('date').equals(date).toArray()).reduce((a, w) => a + w.ml, 0), [date], 0)
  const add = async (ml: number) => {
    if (ml < 0 && total + ml < 0) return
    await db.water.add({ id: uid(), date, ml, at: Date.now() })
    const goal = profile.waterGoalMl
    if (ml > 0 && total < goal && total + ml >= goal) { haptic('success'); toast(`Water goal reached: ${+(goal / 1000).toFixed(2)} L`, { undo: false }); return }
    haptic(ml > 0 ? 'light' : 'selection')
    if (ml > 0) toast(`+${ml} ml water`, { undo: false })
  }
  return { total, goal: profile.waterGoalMl, add }
}

