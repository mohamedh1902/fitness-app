import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { ChevronLeft } from 'lucide-react'
import { useApp } from '../app/ctx'
import { addWeight, saveProfile } from '../db/repo'
import { ageFrom } from '../core/dates'
import { bmr, calorieTarget, clampRate, defaultRate, initialTdee, macroTargets } from '../core/energy'
import type { Baseline, DietPreset, GoalType, Profile, Sex } from '../core/types'
import { fmtWeight, type UnitPrefs } from '../core/units'
import { Chips, Field, NumInput, Seg, haptic } from '../ui/kit'
import { HeightInput, WeightInput } from '../ui/inputs'

const STEPS = ['welcome', 'units', 'you', 'weight', 'activity', 'goal', 'diet', 'summary'] as const
const DIETS = ['Vegetarian', 'Vegan', 'Pescatarian', 'Halal', 'Kosher', 'Gluten-free', 'Dairy-free', 'Nut allergy']

/**
 * First-run setup, and (mode 'update') re-entering your details later: everything is pre-filled, targets are
 * worked out again from scratch, and saving records a new baseline. Past logs, weigh-ins and check-ins stay
 * exactly as they were; the old target is kept in the baseline record.
 */
export function Onboarding({ mode = 'setup', onDone }: { mode?: 'setup' | 'update'; onDone?: () => void }) {
  const { profile, today } = useApp()
  const update = mode === 'update'
  const [i, setI] = useState(0)
  const [p, setP] = useState<Profile>(() => (update ? { ...profile, calorieTarget: undefined } : profile))
  const [weightKg, setWeightKg] = useState<number>()
  const latest = useLiveQuery(async () => (update ? await db.weights.orderBy('date').last() : undefined), [update])
  useEffect(() => { if (latest && weightKg == null) setWeightKg(latest.kg) }, [latest, weightKg])
  const [err, setErr] = useState('')
  const set = (patch: Partial<Profile>) => setP(x => ({ ...x, ...patch }))
  const step = STEPS[i]
  const units = p.units
  const setUnits = (u: Partial<UnitPrefs>) => set({ units: { ...units, ...u } })

  const age = p.birthDate ? ageFrom(p.birthDate, today) : undefined
  const canCompute = weightKg && p.heightCm && age && age >= 13
  const b = canCompute ? bmr({ sex: p.sex, weightKg: weightKg!, heightCm: p.heightCm!, age: age!, bodyFatPct: p.bodyFatPct }) : undefined
  const tdee = b ? Math.round(initialTdee(b.value, p.stepsPerDay, p.trainingDaysPerWeek)) : undefined
  const ct = tdee && weightKg ? calorieTarget(tdee, p.rateKgPerWeek, weightKg, p.sex, b?.value) : undefined
  const target = p.calorieTarget ?? ct?.target
  const macros = target && weightKg ? macroTargets(target, weightKg, p.macros, p.heightCm) : undefined

  const next = () => {
    setErr('')
    if (step === 'you' && p.birthDate && (age == null || age < 13 || age > 110)) return setErr('Enter a valid date of birth (13 or older).')
    if (step === 'goal' && p.goal === 'lose' && p.goalWeightKg && weightKg && p.goalWeightKg >= weightKg) return setErr('Your goal weight is above your current weight. Choose “Gain” or change the goal weight.')
    haptic()
    setI(x => Math.min(STEPS.length - 1, x + 1))
  }
  const finish = async () => {
    if (update) {
      const baseline: Baseline = { at: Date.now(), date: today, weightKg, bodyFatPct: p.bodyFatPct, bmr: b ? Math.round(b.value) : undefined, tdee, previousTarget: profile.calorieTarget, calorieTarget: target, protein: macros?.protein, carbs: macros?.carbs, fat: macros?.fat }
      await saveProfile({ ...p, calorieTarget: target ?? profile.calorieTarget, onboarded: true, baselines: [...(profile.baselines ?? []), baseline] })
      // a weigh-in only if it's new information (not the latest one shown back unchanged)
      if (weightKg && (!latest || Math.abs(latest.kg - weightKg) >= 0.05)) await addWeight(weightKg, today)
      onDone?.()
      return
    }
    await saveProfile({ ...p, calorieTarget: target, onboarded: true })
    if (weightKg) await addWeight(weightKg, today)
  }
  const setGoal = (g: GoalType) => set({ goal: g, rateKgPerWeek: weightKg ? defaultRate(g, weightKg) : g === 'lose' ? -0.4 : g === 'gain' ? 0.2 : 0, calorieTarget: undefined })

  const rateOptions = weightKg && p.goal !== 'maintain' && p.goal !== 'recomp'
    ? (p.goal === 'lose' ? [0.25, 0.5, 0.75, 1.0] : [0.1, 0.25, 0.5]).map(pct => ({ pct, kg: Math.round((p.goal === 'lose' ? -1 : 1) * weightKg * pct) / 100 }))
    : []

  return (
    <div className="app" style={{ paddingBottom: 24 }}>
      <div className="page" style={{ minHeight: '100dvh', alignContent: 'start' }}>
        <div className="row between">
          {i > 0 ? <button className="iconbtn" aria-label="Back" onClick={() => setI(i - 1)}><ChevronLeft /></button> : update ? <button className="iconbtn" aria-label="Cancel" onClick={onDone}><ChevronLeft /></button> : <span style={{ width: 44 }} />}
          <div className="dots" aria-label={`Step ${i + 1} of ${STEPS.length}`}>{STEPS.map((s, k) => <i key={s} className={k === i ? 'on' : ''} />)}</div>
          <span style={{ width: 44 }} />
        </div>

        {step === 'welcome' && update && <>
          <div style={{ padding: '32px 0 8px' }}>
            <h1 style={{ fontSize: 34 }}>Update your details</h1>
            <p className="muted" style={{ marginTop: 12 }}>Check each answer (they're filled in from before) and add anything missing. Your targets are then worked out again, and you choose whether to use them.</p>
          </div>
          <div className="note">This sets a new starting point. Your food diary, weigh-ins, workouts and past check-ins are kept exactly as they are.</div>
          <Field label="Name (optional)"><input className="input" value={p.name ?? ''} onChange={e => set({ name: e.target.value })} autoComplete="given-name" /></Field>
        </>}
        {step === 'welcome' && !update && <>
          <div style={{ padding: '32px 0 8px' }}>
            <h1 style={{ fontSize: 38 }}>Food, training and recovery. One place.</h1>
            <p className="muted" style={{ marginTop: 12 }}>A few questions to set your starting targets. Everything is editable later, and the targets learn from your real data over the first few weeks.</p>
          </div>
          <Field label="What should we call you? (optional)"><input className="input" value={p.name ?? ''} onChange={e => set({ name: e.target.value })} autoComplete="given-name" /></Field>
          <div className="note">Your data stays on this device unless you turn on sync. You can export or delete it at any time.</div>
        </>}

        {step === 'units' && <>
          <h1>Units</h1>
          <Field label="Body weight"><Seg value={units.weight} onChange={v => setUnits({ weight: v })} options={[{ value: 'kg', label: 'kg' }, { value: 'st', label: 'st & lb' }, { value: 'lb', label: 'lb' }]} /></Field>
          <Field label="Height"><Seg value={units.height} onChange={v => setUnits({ height: v })} options={[{ value: 'cm', label: 'cm' }, { value: 'ftin', label: 'ft & in' }]} /></Field>
          <Field label="Measurements"><Seg value={units.length} onChange={v => setUnits({ length: v })} options={[{ value: 'cm', label: 'cm' }, { value: 'in', label: 'in' }]} /></Field>
          <Field label="Energy"><Seg value={units.energy} onChange={v => setUnits({ energy: v })} options={[{ value: 'kcal', label: 'kcal' }, { value: 'kj', label: 'kJ' }]} /></Field>
          <p className="small muted">Gym loads use the same unit as body weight (stone users lift in kg).</p>
        </>}

        {step === 'you' && <>
          <h1>About you</h1>
          <p className="muted">Used only to estimate your energy needs. Skip anything you'd rather not share.</p>
          <Field label="Sex (for the metabolic equation)"><Seg<Sex | 'na'> value={p.sex ?? 'na'} onChange={v => set({ sex: v === 'na' ? undefined : v })} options={[{ value: 'female', label: 'Female' }, { value: 'male', label: 'Male' }, { value: 'na', label: 'Skip' }]} /></Field>
          <Field label="Date of birth"><input className="input" type="date" value={p.birthDate ?? ''} max={today} onChange={e => set({ birthDate: e.target.value || undefined })} /></Field>
          <HeightInput cm={p.heightCm} unit={units.height} onChange={cm => set({ heightCm: cm })} />
          {p.sex === 'female' && <label className="row"><input type="checkbox" checked={!!p.tracksCycle} onChange={e => set({ tracksCycle: e.target.checked })} /> <span className="small">I'd like to note my cycle in wellness check-ins (helps explain water-weight swings)</span></label>}
        </>}

        {step === 'weight' && <>
          <h1>Your weight</h1>
          <WeightInput label="Current weight" kg={weightKg} unit={units.weight} onChange={setWeightKg} autoFocus />
          <WeightInput label="Goal weight (optional)" kg={p.goalWeightKg} unit={units.weight} onChange={v => set({ goalWeightKg: v })} />
          <NumInput label="Measured body fat % (optional)" value={p.bodyFatPct} onChange={v => set({ bodyFatPct: v })} suffix="%" min={3} max={60} />
          <p className="small muted">Only enter body fat if it came from a reliable method such as DEXA. Smart-scale estimates are too variable to improve the maths.</p>
        </>}

        {step === 'activity' && <>
          <h1>Activity</h1>
          <Field label="Typical daily steps">
            <Chips value={String(p.stepsPerDay ?? '')} onChange={v => set({ stepsPerDay: Number(v) })} options={[3000, 6000, 8500, 11000, 14000].map(n => ({ value: String(n), label: n === 3000 ? 'Under 4k' : n === 14000 ? '13k+' : `~${n / 1000}k` }))} />
          </Field>
          <Field label="Training sessions per week">
            <Chips value={String(p.trainingDaysPerWeek ?? '')} onChange={v => set({ trainingDaysPerWeek: Number(v), trainingGoalPerWeek: Math.max(1, Number(v)) })} options={[0, 1, 2, 3, 4, 5, 6].map(n => ({ value: String(n), label: n === 6 ? '6+' : String(n) }))} />
          </Field>
          <Field label="Mostly"><Seg value={p.trainingType ?? 'strength'} onChange={v => set({ trainingType: v })} options={[{ value: 'strength', label: 'Strength' }, { value: 'mixed', label: 'Mixed' }, { value: 'cardio', label: 'Cardio' }, { value: 'none', label: 'None' }]} /></Field>
          <NumInput label="Daily step goal" value={p.stepGoal} onChange={v => v && set({ stepGoal: v })} min={1000} max={50000} />
        </>}

        {step === 'goal' && <>
          <h1>Your goal</h1>
          <Seg value={p.goal} onChange={setGoal} options={[{ value: 'lose', label: 'Lose fat' }, { value: 'maintain', label: 'Maintain' }, { value: 'gain', label: 'Build' }, { value: 'recomp', label: 'Recomp' }]} />
          {p.goal === 'recomp' && <p className="small muted">Recomposition keeps weight roughly stable with high protein and hard training. Best suited to newer lifters or those returning to training.</p>}
          {rateOptions.length > 0 && <Field label={`Rate of ${p.goal === 'lose' ? 'loss' : 'gain'} per week`}>
            <div className="stack">{rateOptions.map(o => (
              <button key={o.pct} type="button" className="li card" style={{ padding: '12px 14px', border: `2px solid ${Math.abs(p.rateKgPerWeek - o.kg) < 0.005 ? 'var(--accent)' : 'var(--line)'}` }} onClick={() => set({ rateKgPerWeek: o.kg, calorieTarget: undefined })}>
                <span className="main"><span className="title">{fmtWeight(Math.abs(o.kg), units.weight, 2)} / week</span><span className="meta">{o.pct}% of body weight{o.pct >= 1 && p.goal === 'lose' ? ' · aggressive' : o.pct <= 0.25 ? ' · gentle' : ''}</span></span>
              </button>))}
            </div>
          </Field>}
          {weightKg && clampRate(p.rateKgPerWeek, weightKg).clamped && <p className="note warn">That rate is faster than we recommend; targets will use a safer rate.</p>}
        </>}

        {step === 'diet' && <>
          <h1>How you like to eat</h1>
          <Field label="Macro style"><Chips<DietPreset> value={p.macros.preset} onChange={v => set({ macros: { ...p.macros, preset: v } })} options={[{ value: 'balanced', label: 'Balanced' }, { value: 'high-carb', label: 'Higher carb' }, { value: 'low-carb', label: 'Lower carb' }, { value: 'low-fat', label: 'Lower fat' }, { value: 'keto', label: 'Keto' }]} /></Field>
          <Field label="Protein"><Seg value={String(p.macros.proteinGPerKg)} onChange={v => set({ macros: { ...p.macros, proteinGPerKg: Number(v) } })} options={[{ value: '1.6', label: 'Moderate' }, { value: '1.8', label: 'High' }, { value: '2.2', label: 'Very high' }]} /></Field>
          <p className="small muted">{p.macros.proteinGPerKg} g per kg of body weight. 1.6–2.2 g/kg supports muscle in most people; higher is useful in a deficit.</p>
          <Field label="Dietary preferences">
            <div className="row wrap">{DIETS.map(d => <button key={d} type="button" className="chip" aria-pressed={p.dietary.includes(d)} onClick={() => set({ dietary: p.dietary.includes(d) ? p.dietary.filter(x => x !== d) : [...p.dietary, d] })}>{d}</button>)}</div>
          </Field>
        </>}

        {step === 'summary' && <>
          <h1>{update ? 'Your new plan' : 'Your starting plan'}</h1>
          {update && profile.calorieTarget != null && <p className="small muted">Your current target is {profile.calorieTarget.toLocaleString('en-GB')} kcal. It only changes when you press Use this plan.</p>}
          {!canCompute ? <p className="note warn">Add your height, date of birth and current weight to personalise your targets. Until then a placeholder of 2,000 kcal is used.</p> : <>
            <div className="card">
              <dl className="kv">
                <dt>BMR (energy at rest)</dt><dd>{Math.round(b!.value)} kcal <span className="est">estimate</span></dd>
                <dt>Maintenance (TDEE)</dt><dd>{tdee} kcal <span className="est">estimate</span></dd>
                <dt>Change per day</dt><dd>{ct!.dailyDelta >= 0 ? '+' : ''}{Math.round(ct!.dailyDelta)} kcal</dd>
              </dl>
              <p className="tiny faint">BMR via {b!.method}. Maintenance is a starting guess from your steps and training; the app replaces it with an estimate from your logged food and weight trend after 2–3 weeks.</p>
            </div>
            {ct!.notes.map(n => <p key={n} className="note warn">{n}</p>)}
          </>}
          <div className="card">
            <NumInput label="Daily calorie target" value={target} onChange={v => set({ calorieTarget: v })} suffix="kcal" min={800} max={8000} />
            {macros && <div className="grid3 center">
              <div><div className="mid num" style={{ color: 'var(--protein)' }}>{macros.protein}g</div><div className="tiny muted">Protein</div></div>
              <div><div className="mid num" style={{ color: 'var(--carbs)' }}>{macros.carbs}g</div><div className="tiny muted">Carbs</div></div>
              <div><div className="mid num" style={{ color: 'var(--fat)' }}>{macros.fat}g</div><div className="tiny muted">Fat</div></div>
            </div>}
          </div>
        </>}

        {err && <p className="err" role="alert">{err}</p>}
        <div className="stack" style={{ marginTop: 8 }}>
          {step === 'summary'
            ? <button className="btn primary block" onClick={finish}>{update ? 'Use this plan' : 'Start'}</button>
            : <button className="btn primary block" onClick={next}>{step === 'welcome' && !update ? 'Get started' : 'Continue'}</button>}
          {update && step === 'summary' && <button className="btn ghost block" onClick={onDone}>Keep my current plan</button>}
          {['you', 'weight', 'activity', 'diet'].includes(step) && <button className="btn ghost block" onClick={() => setI(i + 1)}>Skip for now</button>}
        </div>
      </div>
    </div>
  )
}
