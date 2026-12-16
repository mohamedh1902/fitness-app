import { Fragment, useMemo, useState, useSyncExternalStore } from 'react'
import { lazyPreload } from '../../app/lazy'
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom'
const Personalise = lazyPreload(() => import('./Personalise'))
const Imports = lazyPreload(() => import('./Imports'))
// this module itself is fetched in the background; warm its sub-screens a little later
setTimeout(() => { void Personalise.preload().catch(() => {}); void Imports.preload().catch(() => {}) }, 3000)
import { HealthConnectCard } from './HealthConnect'
import { ExerciseLibrarySettings, PrivacyPage } from './MoreSettings'
import { useLiveQuery } from 'dexie-react-hooks'
import { clearProblems, onProblems, problems } from '../../services/errors'
import { backupFile, listBackups, restoreBackup, takeBackup } from '../../services/backups'
import { BarChart3, Bell, BookOpen, Brain, ChevronLeft, ChevronRight, Database, Dumbbell, Flame, Info, LayoutGrid, Navigation, Palette, Link as LinkIcon, Pill, Settings, Shield, Target, User, Check, Trash2, Plus, Upload, RotateCcw, UserRound, Utensils } from 'lucide-react'
import { useApp } from '../../app/ctx'
import { db, uid } from '../../db/db'
import { csvOf, deleteEverything, diaryCsv, exportAll, importAll, intakeDays, saveProfile, saveSettings } from '../../db/repo'
import { addDays, ageFrom, dateRange, formatDay, startOfWeek } from '../../core/dates'
import { calorieTarget, defaultRate } from '../../core/energy'
import { weeklyCheckin } from '../../core/coaching'
import { sum } from '../../core/nutrition'
import type { DietPreset, GoalType, MacroSettings, NotificationPrefs, Sex, Supplement } from '../../core/types'
import { fmtWeight } from '../../core/units'
import { Field, NumInput, Seg, Sheet, Chips } from '../../ui/kit'
import { HeightInput, WeightInput } from '../../ui/inputs'
import { DEFAULT_MODEL } from '../../services/ai'

const Account = lazyPreload(() => import('../auth/Account'))

export default function Profile() {
  return (
    <Routes>
      <Route index element={<Menu />} />
      <Route path="targets" element={<Targets />} />
      <Route path="goals" element={<Goals />} />
      <Route path="supplements" element={<Supplements />} />
      <Route path="settings" element={<SettingsPage />} />
      <Route path="dashboard" element={<Navigate to="/profile/personalise/dashboard" replace />} />
      <Route path="personalise/*" element={<Personalise />} />
      <Route path="notifications" element={<Notifications />} />
      <Route path="integrations" element={<Integrations />} />
      <Route path="ai" element={<AiSettings />} />
      <Route path="data" element={<DataPage />} />
      <Route path="data/import/*" element={<Imports />} />
      <Route path="about" element={<About />} />
      <Route path="account" element={<Account />} />
      <Route path="privacy" element={<PrivacyPage />} />
      <Route path="library" element={<ExerciseLibrarySettings />} />
    </Routes>
  )
}

function Back({ title }: { title: string }) {
  const nav = useNavigate()
  return <header className="pagehead"><button className="iconbtn" aria-label="Back" onClick={() => nav('/profile')}><ChevronLeft /></button><h2 className="grow">{title}</h2></header>
}

function Menu() {
  const nav = useNavigate()
  const { profile, targets } = useApp()
  const { prefs } = useApp()
  const groups: { title: string; items: { to: string; icon: React.ReactNode; title: string; meta: string }[] }[] = [
    { title: 'Your plan', items: [
      { to: 'targets', icon: <Target size={18} />, title: 'Targets and coaching', meta: `${targets.calories.toLocaleString('en-GB')} kcal · ${targets.macros.protein} g protein` },
      { to: '/update-details', icon: <UserRound size={18} />, title: 'Update your details', meta: 'Weight, body, activity and goal: recalculates targets' },
      { to: 'goals', icon: <Flame size={18} />, title: 'Goals and habits', meta: 'Streaks and weekly targets' },
      { to: 'supplements', icon: <Pill size={18} />, title: 'Supplements', meta: 'Doses, reminders, history' },
    ] },
    { title: 'Settings', items: [
      { to: 'account', icon: <UserRound size={18} />, title: 'Account', meta: 'Sign-in, sync across devices' },
      { to: 'personalise/appearance', icon: <Palette size={18} />, title: 'Appearance', meta: `${{ system: 'Automatic', light: 'Light', dark: 'Dark' }[prefs.appearance.theme]} theme, colours, text size, motion, haptics` },
      { to: 'personalise/dashboard', icon: <LayoutGrid size={18} />, title: 'Dashboard', meta: 'Widgets, layouts, sizes' },
      { to: 'personalise/navigation', icon: <Navigation size={18} />, title: 'Navigation', meta: 'Start page, side menu, quick add' },
      { to: 'personalise/nutrition', icon: <Utensils size={18} />, title: 'Nutrition', meta: 'Macros, meals, diary layout' },
      { to: 'personalise/workout', icon: <Dumbbell size={18} />, title: 'Workouts', meta: 'Rest, reps, effort, timer' },
      { to: 'library', icon: <BookOpen size={18} />, title: 'Exercise library', meta: 'Pictures, custom exercises, favourites' },
      { to: 'personalise/charts', icon: <BarChart3 size={18} />, title: 'Charts', meta: 'Ranges, trend lines, comparisons' },
      { to: 'settings', icon: <Settings size={18} />, title: 'Units and profile', meta: 'Units, time zone, daily goals' },
      { to: 'notifications', icon: <Bell size={18} />, title: 'Notifications', meta: 'Reminders you choose' },
      { to: 'integrations', icon: <LinkIcon size={18} />, title: 'Integrations', meta: 'Apple Health, Health Connect' },
      { to: 'ai', icon: <Brain size={18} />, title: 'AI assistant', meta: 'API key, model, photo and text logging' },
      { to: 'privacy', icon: <Shield size={18} />, title: 'Privacy', meta: 'Where your data is kept, AI access' },
      { to: 'data', icon: <Database size={18} />, title: 'Data', meta: 'Export, import, delete' },
    ] },
    { title: 'Help', items: [
      { to: 'about', icon: <Info size={18} />, title: 'How the maths works', meta: 'Trend weight, expenditure, progression' },
    ] },
  ]
  return (
    <div className="page">
      <header className="pagehead"><div className="row"><span className="icon-badge" style={{ width: 48, height: 48, borderRadius: 16 }}><User /></span><div><h1>{profile.name || 'You'}</h1><span className="small muted">{{ lose: 'Losing fat', maintain: 'Maintaining', gain: 'Building', recomp: 'Recomposition' }[profile.goal]}{targets.weight ? ` · ${fmtWeight(targets.weight, profile.units.weight)}` : ''}</span></div></div></header>
      {groups.map(g => (
        <section key={g.title} className="stack" style={{ gap: 6 }} aria-label={g.title}>
          <h3 className="label small muted">{g.title}</h3>
          <div className="list">{g.items.map(i => <button key={i.to} className="li" onClick={() => nav(i.to.startsWith('/') ? i.to : `/profile/${i.to}`)}><span className="icon-badge">{i.icon}</span><span className="main"><span className="title">{i.title}</span><span className="meta">{i.meta}</span></span><ChevronRight size={18} className="faint" /></button>)}</div>
        </section>
      ))}
    </div>
  )
}

function Targets() {
  const { profile: p, targets: t, today, toast } = useApp()
  const [edit, setEdit] = useState(false)
  const [macroEdit, setMacroEdit] = useState(false)
  const coverage = useLiveQuery(async () => (await intakeDays(addDays(today, -13), today)).length / 14, [today], 0)
  const lastCheckin = useLiveQuery(() => db.checkins.orderBy('date').last())
  const exp = t.expenditure
  const suggestion = exp && t.weight && p.calorieTarget ? weeklyCheckin(p, exp, t.stats, p.calorieTarget, coverage) : null
  const due = !lastCheckin || lastCheckin.date <= addDays(today, -7)
  const decide = async (accept: boolean) => {
    if (!suggestion) return
    await db.checkins.add({ id: uid(), date: today, expenditure: exp!.estimate, confidence: exp!.confidence, previousTarget: suggestion.currentTarget, suggestedTarget: suggestion.suggestedTarget, accepted: accept, reason: suggestion.reasons.join(' '), createdAt: Date.now() })
    if (accept && suggestion.status === 'adjust') { await saveProfile({ calorieTarget: suggestion.suggestedTarget }); toast(`Target updated to ${suggestion.suggestedTarget} kcal`) } else toast('Check-in recorded')
  }
  return (
    <div className="page">
      <Back title="Targets and coaching" />
      <div className="card">
        <div className="row between"><div><div className="tiny muted">Daily target</div><div className="big num">{t.calories.toLocaleString('en-GB')} <span className="small muted">kcal</span></div></div><button className="btn sm" onClick={() => setEdit(true)}>Edit goal</button></div>
        <div className="grid3 center">
          <div><div className="mid num" style={{ color: 'var(--protein)' }}>{t.macros.protein}g</div><div className="tiny muted">Protein</div></div>
          <div><div className="mid num" style={{ color: 'var(--carbs)' }}>{t.macros.carbs}g</div><div className="tiny muted">Carbs</div></div>
          <div><div className="mid num" style={{ color: 'var(--fat)' }}>{t.macros.fat}g</div><div className="tiny muted">Fat</div></div>
        </div>
        {t.macros.notes.map(n => <p key={n} className="note warn">{n}</p>)}
        <button className="btn sm" onClick={() => setMacroEdit(true)}>Macro settings</button>
      </div>
      <BaselineCard />

      <div className="card">
        <h3>Energy</h3>
        <dl className="kv">
          <dt>BMR</dt><dd>{t.bmr ? `${Math.round(t.bmr.value)} kcal` : '—'} <span className="est">estimate</span></dd>
          <dt>Starting maintenance (formula)</dt><dd>{t.formulaTdee ? `${t.formulaTdee} kcal` : '—'} <span className="est">estimate</span></dd>
          <dt>Adaptive expenditure</dt><dd>{exp ? `${exp.estimate} kcal` : '—'} <span className="est">{exp?.confidence === 'insufficient' ? 'not enough data' : `${exp?.confidence ?? ''} confidence`}</span></dd>
          {exp?.window && <><dt>Last 4 weeks</dt><dd>{Math.round(exp.window.avgIntake)} kcal avg intake, {exp.window.kgPerWeek >= 0 ? '+' : ''}{exp.window.kgPerWeek.toFixed(2)} kg/wk</dd></>}
          <dt>Food logged (last 14 days)</dt><dd>{Math.round(coverage * 100)}%</dd>
        </dl>
        {exp?.needs.map(n => <p key={n} className="small muted">• {n}</p>)}
        {t.missing.length > 0 && <p className="note warn">Add your {t.missing.join(', ')} to calculate BMR.</p>}
      </div>

      {suggestion && p.targetMode === 'coached' && <div className="card" style={{ borderColor: due ? 'var(--accent)' : undefined }}>
        <div className="cardhead"><h3>Weekly check-in</h3><span className="tag">{due ? 'due' : `last ${formatDay(lastCheckin!.date)}`}</span></div>
        <b>{suggestion.headline}</b>
        <ul style={{ margin: 0, paddingLeft: 18 }} className="small">{suggestion.reasons.map(r => <li key={r}>{r}</li>)}</ul>
        {suggestion.status === 'adjust' ? <div className="grid2"><button className="btn" onClick={() => decide(false)}>Keep {suggestion.currentTarget}</button><button className="btn primary" onClick={() => decide(true)}>Use {suggestion.suggestedTarget} kcal</button></div>
          : <button className="btn" onClick={() => decide(false)}>Mark check-in done</button>}
        <p className="tiny faint">Nothing changes unless you accept. Adjustments are limited to 200 kcal a week and paused when logging is incomplete.</p>
      </div>}
      {p.targetMode === 'manual' && <p className="note">Manual target mode: coaching suggestions are off. Switch to coached in Edit goal.</p>}
      {edit && <GoalEditor onClose={() => setEdit(false)} />}
      {macroEdit && <MacroEditor onClose={() => setMacroEdit(false)} />}
    </div>
  )
}

function GoalEditor({ onClose }: { onClose: () => void }) {
  const { profile, targets, today, toast } = useApp()
  const [p, setP] = useState(profile)
  const w = targets.weight
  const recalc = () => (targets.expenditure && w ? calorieTarget(targets.expenditure.estimate, p.rateKgPerWeek, w, p.sex, targets.bmr?.value).target : undefined)
  const age = p.birthDate ? ageFrom(p.birthDate, today) : undefined
  return (
    <Sheet title="Goal and details" onClose={onClose} full>
      <Field label="Goal"><Seg<GoalType> value={p.goal} onChange={g => setP({ ...p, goal: g, rateKgPerWeek: w ? defaultRate(g, w) : 0 })} options={[{ value: 'lose', label: 'Lose' }, { value: 'maintain', label: 'Maintain' }, { value: 'gain', label: 'Gain' }, { value: 'recomp', label: 'Recomp' }]} /></Field>
      {(p.goal === 'lose' || p.goal === 'gain') && <NumInput label={`Rate (kg per week, ${p.goal === 'lose' ? 'loss' : 'gain'})`} value={Math.abs(p.rateKgPerWeek)} onChange={v => v != null && setP({ ...p, rateKgPerWeek: (p.goal === 'lose' ? -1 : 1) * v })} min={0} max={1.5} />}
      <WeightInput label="Goal weight" kg={p.goalWeightKg} unit={p.units.weight} onChange={v => setP({ ...p, goalWeightKg: v })} />
      <Field label="Sex (metabolic equation)"><Seg<Sex | 'na'> value={p.sex ?? 'na'} onChange={v => setP({ ...p, sex: v === 'na' ? undefined : v })} options={[{ value: 'female', label: 'Female' }, { value: 'male', label: 'Male' }, { value: 'na', label: 'Not set' }]} /></Field>
      <Field label={`Date of birth${age ? ` (age ${age})` : ''}`}><input className="input" type="date" value={p.birthDate ?? ''} max={today} onChange={e => setP({ ...p, birthDate: e.target.value || undefined })} /></Field>
      <HeightInput cm={p.heightCm} unit={p.units.height} onChange={v => setP({ ...p, heightCm: v })} />
      <div className="grid2">
        <NumInput label="Typical steps" value={p.stepsPerDay} onChange={v => setP({ ...p, stepsPerDay: v })} min={0} max={50000} />
        <NumInput label="Training days/week" value={p.trainingDaysPerWeek} onChange={v => setP({ ...p, trainingDaysPerWeek: v })} min={0} max={14} />
      </div>
      <NumInput label="Measured body fat % (DEXA etc.)" value={p.bodyFatPct} onChange={v => setP({ ...p, bodyFatPct: v })} suffix="%" min={3} max={60} />
      <Field label="Target mode"><Seg value={p.targetMode} onChange={m => setP({ ...p, targetMode: m })} options={[{ value: 'coached', label: 'Coached (weekly check-ins)' }, { value: 'manual', label: 'Manual' }]} /></Field>
      <NumInput label="Daily calorie target" value={p.calorieTarget} onChange={v => setP({ ...p, calorieTarget: v })} suffix="kcal" min={800} max={8000} />
      <button className="btn sm" onClick={() => { const r = recalc(); if (r) setP({ ...p, calorieTarget: r }) }} disabled={!targets.expenditure}>Recalculate from current expenditure{targets.expenditure ? ` (${recalc()} kcal)` : ''}</button>
      <button className="btn primary block" onClick={async () => { await saveProfile(p); toast('Saved'); onClose() }}>Save</button>
    </Sheet>
  )
}

function MacroEditor({ onClose }: { onClose: () => void }) {
  const { profile, toast } = useApp()
  const [m, setM] = useState<MacroSettings>(profile.macros)
  const ratioOk = Math.abs(m.proteinPct + m.carbPct + m.fatPct - 100) < 0.5
  return (
    <Sheet title="Macros" onClose={onClose}>
      <Seg value={m.mode} onChange={mode => setM({ ...m, mode, manual: m.manual ?? { protein: 150, carbs: 200, fat: 70 } })} options={[{ value: 'auto', label: 'Automatic' }, { value: 'ratio', label: 'Percentages' }, { value: 'manual', label: 'Fixed grams' }]} />
      {m.mode === 'auto' && <>
        <NumInput label="Protein (g per kg body weight)" value={m.proteinGPerKg} onChange={v => v && setM({ ...m, proteinGPerKg: v })} min={0.8} max={3.3} />
        <Field label="Style"><Chips<DietPreset> value={m.preset} onChange={v => setM({ ...m, preset: v })} options={[{ value: 'balanced', label: 'Balanced' }, { value: 'high-carb', label: 'Higher carb' }, { value: 'low-carb', label: 'Lower carb' }, { value: 'low-fat', label: 'Lower fat' }, { value: 'keto', label: 'Keto' }]} /></Field>
        <p className="tiny faint">Protein is fixed first, then fat (never below 0.6 g/kg), carbohydrate fills the rest. Macros update automatically when your calorie target changes.</p>
      </>}
      {m.mode === 'ratio' && <><div className="grid3">
        <NumInput label="Protein %" value={m.proteinPct} onChange={v => setM({ ...m, proteinPct: v ?? 0 })} min={0} max={100} />
        <NumInput label="Carbs %" value={m.carbPct} onChange={v => setM({ ...m, carbPct: v ?? 0 })} min={0} max={100} />
        <NumInput label="Fat %" value={m.fatPct} onChange={v => setM({ ...m, fatPct: v ?? 0 })} min={0} max={100} />
      </div>{!ratioOk && <p className="err">Percentages must add up to 100 (currently {m.proteinPct + m.carbPct + m.fatPct}).</p>}</>}
      {m.mode === 'manual' && m.manual && <><div className="grid3">
        <NumInput label="Protein g" value={m.manual.protein} onChange={v => setM({ ...m, manual: { ...m.manual!, protein: v ?? 0 } })} min={0} />
        <NumInput label="Carbs g" value={m.manual.carbs} onChange={v => setM({ ...m, manual: { ...m.manual!, carbs: v ?? 0 } })} min={0} />
        <NumInput label="Fat g" value={m.manual.fat} onChange={v => setM({ ...m, manual: { ...m.manual!, fat: v ?? 0 } })} min={0} />
      </div><p className="small muted">= {m.manual.protein * 4 + m.manual.carbs * 4 + m.manual.fat * 9} kcal</p></>}
      <NumInput label="Fibre target (g)" value={m.fibreG} onChange={v => setM({ ...m, fibreG: v ?? 30 })} min={0} max={100} />
      <button className="btn primary block" disabled={m.mode === 'ratio' && !ratioOk} onClick={async () => { await saveProfile({ macros: m }); toast('Macros saved'); onClose() }}>Save</button>
    </Sheet>
  )
}

function Goals() {
  const { profile, targets, today } = useApp()
  const from = addDays(today, -59)
  const data = useLiveQuery(async () => {
    const [entries, water, act, well, weights, sessions] = await Promise.all([
      db.entries.where('date').between(from, today, true, true).toArray(), db.water.where('date').between(from, today, true, true).toArray(),
      db.activity.where('date').between(from, today, true, true).toArray(), db.wellness.where('date').between(from, today, true, true).toArray(),
      db.weights.where('date').between(from, today, true, true).toArray(), db.sessions.where('date').between(from, today, true, true).toArray(),
    ])
    return { entries, water, act, well, weights, sessions }
  }, [from, today])
  if (!data) return null
  const days = dateRange(from, today)
  const day = (d: string) => {
    const es = data.entries.filter(e => e.date === d)
    const n = sum(es.map(e => e.nutrients))
    return {
      protein: es.length > 0 && n.protein >= targets.macros.protein * 0.9,
      calories: es.length > 0 && Math.abs(n.kcal - targets.calories) <= targets.calories * 0.1,
      logged: es.length > 0,
      water: data.water.filter(w => w.date === d).reduce((a, w) => a + w.ml, 0) >= profile.waterGoalMl,
      steps: (data.act.find(a => a.date === d)?.steps ?? 0) >= profile.stepGoal,
      sleep: (data.well.find(w => w.date === d)?.sleepHours ?? 0) >= profile.sleepGoalH,
      weighin: data.weights.some(w => w.date === d),
      checkin: data.well.some(w => w.date === d),
    }
  }
  const per = days.map(d => ({ d, ...day(d) }))
  type K = 'protein' | 'calories' | 'logged' | 'water' | 'steps' | 'sleep' | 'weighin' | 'checkin'
  const streak = (k: K) => { let s = 0; for (let i = per.length - 1; i >= 0; i--) { if (per[i][k]) s++; else if (i === per.length - 1) continue; else break } return s }
  const week = (k: K) => per.filter(p => p.d >= startOfWeek(today) && p[k]).length
  const trainedThisWeek = data.sessions.filter(s => s.status === 'completed' && s.date >= startOfWeek(today)).length
  const habits: { k: K; label: string }[] = [
    { k: 'logged', label: 'Logged food' }, { k: 'protein', label: `Protein ≥ 90% (${targets.macros.protein} g)` }, { k: 'calories', label: 'Calories within ±10%' },
    { k: 'steps', label: `${profile.stepGoal.toLocaleString('en-GB')} steps` }, { k: 'water', label: `${profile.waterGoalMl / 1000} L water` }, { k: 'sleep', label: `${profile.sleepGoalH} h sleep` },
    { k: 'weighin', label: 'Weighed in' }, { k: 'checkin', label: 'Wellness check-in' },
  ]
  return (
    <div className="page">
      <Back title="Goals and habits" />
      <div className="card"><div className="row between"><div><div className="tiny muted">Training this week</div><div className="mid num">{trainedThisWeek} / {profile.trainingGoalPerWeek}</div></div><div className="bar" style={{ width: 120 }}><i style={{ width: `${Math.min(100, (trainedThisWeek / Math.max(1, profile.trainingGoalPerWeek)) * 100)}%` }} /></div></div></div>
      {habits.map(h => (
        <div key={h.k} className="card">
          <div className="cardhead"><b>{h.label}</b><span className="tag accent">{streak(h.k)} day streak</span></div>
          <div className="heat" role="img" aria-label={`${h.label}: last 28 days`}>{per.slice(-28).map(p => <i key={p.d} title={p.d} style={{ background: p[h.k] ? 'var(--accent)' : undefined }} />)}</div>
          <span className="tiny muted">{week(h.k)} of 7 days this week · {per.filter(p => p[h.k]).length} of the last 60 days</span>
        </div>
      ))}
      <p className="small muted">Missed days happen. Streaks show patterns, not pass/fail; the weekly count matters more than any single day.</p>
    </div>
  )
}

function Supplements() {
  const { today, toast } = useApp()
  const list = useLiveQuery(() => db.supplements.toArray(), [], [])
  const logs = useLiveQuery(() => db.supplementLogs.where('date').between(addDays(today, -13), today, true, true).toArray(), [today], [])
  const [edit, setEdit] = useState<Partial<Supplement> | null>(null)
  return (
    <div className="page">
      <Back title="Supplements" />
      <p className="small muted">Track what you take. The app doesn't recommend supplements or make health claims.</p>
      {list.map(s => {
        const taken = logs.filter(l => l.supplementId === s.id && l.date === today).length
        return (
          <div key={s.id} className="card">
            <div className="cardhead"><div><b>{s.name}</b><div className="small muted">{s.dose} {s.unit} · {s.frequency}{s.times.length ? ` · ${s.times.join(', ')}` : ''}</div></div><button className="btn sm" onClick={() => setEdit(s)}>Edit</button></div>
            <div className="row between">
              <button className={`btn sm ${taken ? '' : 'primary'}`} onClick={async () => { await db.supplementLogs.add({ id: uid(), date: today, supplementId: s.id, at: Date.now() }); toast(`${s.name} logged`) }}><Check size={16} /> {taken ? `Taken ×${taken} today` : 'Mark taken'}</button>
              <div className="heat" style={{ width: 160, gridTemplateColumns: 'repeat(14, 1fr)' }} aria-label="Last 14 days">{dateRange(addDays(today, -13), today).map(d => <i key={d} style={{ background: logs.some(l => l.supplementId === s.id && l.date === d) ? 'var(--good)' : undefined }} />)}</div>
            </div>
          </div>
        )
      })}
      <button className="btn block" onClick={() => setEdit({ name: '', dose: 1, unit: 'capsule', times: [], frequency: 'daily', active: true })}><Plus size={18} /> Add supplement</button>
      {edit && <Sheet title={edit.id ? 'Edit supplement' : 'Add supplement'} onClose={() => setEdit(null)}>
        <Field label="Name"><input className="input" value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} /></Field>
        <div className="grid2"><NumInput label="Dose" value={edit.dose} onChange={v => setEdit({ ...edit, dose: v })} min={0} /><Field label="Unit"><input className="input" value={edit.unit} onChange={e => setEdit({ ...edit, unit: e.target.value })} /></Field></div>
        <Field label="Frequency"><select className="input" value={edit.frequency} onChange={e => setEdit({ ...edit, frequency: e.target.value as Supplement['frequency'] })}><option value="daily">Daily</option><option value="training-days">Training days</option><option value="weekly">Weekly</option><option value="as-needed">As needed</option></select></Field>
        <Field label="Reminder time (optional)"><input className="input" type="time" value={edit.times?.[0] ?? ''} onChange={e => setEdit({ ...edit, times: e.target.value ? [e.target.value] : [] })} /></Field>
        <p className="tiny faint">For nutrition from things like protein powder, log them in the diary under Supplements so they count towards your totals.</p>
        <button className="btn primary block" disabled={!edit.name?.trim()} onClick={async () => { await db.supplements.put({ id: edit.id ?? uid(), createdAt: Date.now(), ...edit, name: edit.name!.trim() } as Supplement); setEdit(null) }}>Save</button>
        {edit.id && <button className="btn danger block" onClick={async () => { await db.supplements.delete(edit.id!); setEdit(null) }}><Trash2 size={16} /> Delete</button>}
      </Sheet>}
    </div>
  )
}

function SettingsPage() {
  const { profile: p, toast } = useApp()
  const nav = useNavigate()
  const set = (patch: Partial<typeof p>) => saveProfile(patch)
  const zones = useMemo(() => { try { return (Intl as unknown as { supportedValuesOf: (k: string) => string[] }).supportedValuesOf('timeZone') } catch { return ['Europe/London', 'UTC'] } }, [])
  return (
    <div className="page">
      <Back title="Units and profile" />
      <div className="card">
        <Field label="Name"><input className="input" defaultValue={p.name} onBlur={e => set({ name: e.target.value })} /></Field>
        <button className="li" style={{ padding: '10px 0' }} onClick={() => nav('/profile/personalise/appearance')}><span className="main"><span className="title">Appearance</span><span className="meta">Theme, colours, text size and motion</span></span><ChevronRight size={18} className="faint" /></button>
      </div>
      <div className="card">
        <Field label="Body weight"><Seg value={p.units.weight} onChange={v => set({ units: { ...p.units, weight: v } })} options={[{ value: 'kg', label: 'kg' }, { value: 'st', label: 'st & lb' }, { value: 'lb', label: 'lb' }]} /></Field>
        <Field label="Height"><Seg value={p.units.height} onChange={v => set({ units: { ...p.units, height: v } })} options={[{ value: 'cm', label: 'cm' }, { value: 'ftin', label: 'ft & in' }]} /></Field>
        <Field label="Measurements"><Seg value={p.units.length} onChange={v => set({ units: { ...p.units, length: v } })} options={[{ value: 'cm', label: 'cm' }, { value: 'in', label: 'in' }]} /></Field>
        <Field label="Energy"><Seg value={p.units.energy} onChange={v => set({ units: { ...p.units, energy: v } })} options={[{ value: 'kcal', label: 'kcal' }, { value: 'kj', label: 'kJ' }]} /></Field>
        <Field label="Time zone (sets when your day starts)"><select className="input" value={p.timeZone} onChange={e => set({ timeZone: e.target.value })}>{zones.map(z => <option key={z} value={z}>{z}</option>)}</select></Field>
        <Field label="Currency (meal budgets)"><select className="input" value={p.currency} onChange={e => set({ currency: e.target.value })}>{['GBP', 'EUR', 'USD', 'AUD', 'CAD'].map(c => <option key={c}>{c}</option>)}</select></Field>
      </div>
      <div className="card">
        <h3>Daily goals</h3>
        <div className="grid2">
          <NumInput label="Steps" value={p.stepGoal} onChange={v => v && set({ stepGoal: v })} min={500} max={50000} />
          <NumInput label="Water (ml)" value={p.waterGoalMl} onChange={v => v && set({ waterGoalMl: v })} min={250} max={10000} />
          <NumInput label="Sleep (h)" value={p.sleepGoalH} onChange={v => v && set({ sleepGoalH: v })} min={4} max={12} />
          <NumInput label="Workouts / week" value={p.trainingGoalPerWeek} onChange={v => v && set({ trainingGoalPerWeek: v })} min={1} max={14} />
        </div>
      </div>
      <div className="card">
        <h3>Progression</h3>
        <NumInput label="Deload after this many sessions below the rep range" value={p.progression.stallSessions} onChange={v => v && set({ progression: { ...p.progression, stallSessions: v } })} min={1} max={10} />
        <NumInput label="Deload size (%)" value={Math.round(p.progression.deloadPct * 100)} onChange={v => v != null && set({ progression: { ...p.progression, deloadPct: v / 100 } })} min={0} max={50} />
        <p className="small muted">Effort ratings (RIR or RPE), rest timer and set display are in You → Personalise → Workouts.</p>
        <p className="tiny faint">Per-exercise load increments can be set on custom exercises. Built-in: barbell 2.5 kg, dumbbell 2 kg, machine/cable 2.5 kg.</p>
      </div>
      <div className="card">
        <h3>Diet</h3>
        <div className="row wrap">{['Vegetarian', 'Vegan', 'Pescatarian', 'Halal', 'Kosher', 'Gluten-free', 'Dairy-free', 'Nut allergy'].map(d => <button key={d} className="chip" aria-pressed={p.dietary.includes(d)} onClick={() => set({ dietary: p.dietary.includes(d) ? p.dietary.filter(x => x !== d) : [...p.dietary, d] })}>{d}</button>)}</div>
        {p.sex === 'female' && <label className="row"><input type="checkbox" checked={!!p.tracksCycle} onChange={e => set({ tracksCycle: e.target.checked })} /><span className="small">Note cycle day in check-ins</span></label>}
      </div>
      <button className="btn" onClick={() => toast('Settings save automatically')}>Done</button>
    </div>
  )
}

const NOTE_LABEL: Record<keyof NotificationPrefs['categories'], string> = { meals: 'Log meals', protein: 'Protein check', water: 'Water', weighin: 'Morning weigh-in', workout: 'Scheduled workout', rest: 'Rest timer finished', steps: 'Step goal', sleep: 'Wind-down / sleep', supplements: 'Supplements', weekly: 'Weekly report and check-in' }
function Notifications() {
  const { settings, toast } = useApp()
  const n = settings.notifications
  const [perm, setPerm] = useState(typeof Notification !== 'undefined' ? Notification.permission : 'unsupported')
  const save = (patch: Partial<NotificationPrefs>) => saveSettings({ notifications: { ...n, ...patch } })
  return (
    <div className="page">
      <Back title="Notifications" />
      <div className="card">
        <label className="row between"><b>Allow reminders</b><input type="checkbox" checked={n.enabled} onChange={async e => {
          if (e.target.checked && typeof Notification !== 'undefined' && Notification.permission === 'default') { const r = await Notification.requestPermission(); setPerm(r); if (r !== 'granted') { toast('Notifications were not allowed'); return } }
          save({ enabled: e.target.checked })
        }} /></label>
        <p className="tiny muted">Permission: {perm}. Reminders are checked while the app is open, and when you come back to it. If it's in the background and notifications are allowed (iPhone: add the app to your Home Screen first), they appear as notifications; otherwise they show inside the app. A web app can't wake itself when fully closed: that needs a push server or the native app build. Reminders only fire when something is still to do, for example the weigh-in reminder stops once you've weighed in.</p>
        <div className="grid2"><Field label="Quiet from"><input className="input" type="time" value={n.quietStart} onChange={e => save({ quietStart: e.target.value })} /></Field><Field label="Quiet until"><input className="input" type="time" value={n.quietEnd} onChange={e => save({ quietEnd: e.target.value })} /></Field></div>
        <NumInput label="Maximum reminders per day" value={n.maxPerDay} onChange={v => v && save({ maxPerDay: v })} min={1} max={20} />
      </div>
      <div className="list">{(Object.keys(n.categories) as (keyof NotificationPrefs['categories'])[]).map(k => (
        <div key={k} className="li"><span className="main"><span className="title">{NOTE_LABEL[k]}</span></span>
          {n.categories[k].time !== undefined && <input className="input" type="time" style={{ width: 110 }} aria-label={`${NOTE_LABEL[k]} time`} value={n.categories[k].time} onChange={e => save({ categories: { ...n.categories, [k]: { ...n.categories[k], time: e.target.value } } })} />}
          <input type="checkbox" aria-label={NOTE_LABEL[k]} checked={n.categories[k].on} onChange={e => save({ categories: { ...n.categories, [k]: { ...n.categories[k], on: e.target.checked } } })} />
        </div>))}</div>
    </div>
  )
}

function Integrations() {
  const nav = useNavigate()
  const rows: { name: string; status: string; good?: boolean; body: string; action?: [string, string] }[] = [
    { name: 'Apple Health / Apple Watch', status: 'Shortcut sync or export', good: true, action: ['Sync with a Shortcut', '/profile/data/import/shortcut'], body: 'Works now on iPhone: a free Shortcut brings in the last 14 days of steps, distance, active energy, sleep, resting heart rate, HRV and weight in two taps, with nothing to reinstall. For your full history, export from the Health app and import steps, active energy, sleep, resting heart rate, HRV, weight and cardio workouts. Re-import any time; anything already here is skipped. Live sync needs HealthKit, which only native iPhone apps can use. The project includes an iPhone build you can install from a Mac with Xcode (see ios-setup in the project); with a free Apple ID it has to be reinstalled every 7 days.' },
    { name: 'Fitbit', status: 'Via Apple Health', good: true, action: ['Sync with a Shortcut', '/profile/data/import/shortcut'], body: 'The old Fitbit Web API was switched off on 2 November 2026. On iPhone, the Google Health app can now sync Fitbit steps, distance, heart rate, sleep and workouts into Apple Health (Google Health → Connections → Apps and services → Apple Health), and the Shortcut sync or the Apple Health import brings them in here. A direct connection would use the new Google Health API, which needs a Google Cloud project, an OAuth client, Google\'s review of the health data scopes for anyone other than test users, and a small server to keep sign-in tokens safe. That isn\'t built.' },
    { name: 'Google Health Connect', status: 'Needs the Android app build', body: 'Android only. Same import path as Apple Health via the Health Connect API on Android 14+.' },
    { name: 'Strong and MyFitnessPal', status: 'Import ready', good: true, action: ['Import from other apps', '/profile/data/import'], body: 'One-off imports from their official export files, with preview, duplicate skipping and undo.' },
    { name: 'Open Food Facts', status: 'Built in + live', good: true, body: 'About 144,000 UK products (supermarket own brands and branded foods) are built into the app, so they search instantly and barcodes work offline; newer products come from the live database. Only products with a complete, self-consistent nutrition label are included. Data © Open Food Facts contributors, under the Open Database Licence (ODbL); the built-in copy is available under the same licence.' },
    { name: 'UK CoFID (McCance & Widdowson)', status: 'Built in', good: true, body: "The UK government's Composition of Foods Integrated Dataset (2021): 1,359 generic UK foods, raw and cooked. Contains public sector information licensed under the Open Government Licence v3.0." },
    { name: 'USDA FoodData Central', status: 'Built in', good: true, body: 'About 13,500 generic foods from the US Department of Agriculture (Foundation Foods, SR Legacy and the FNDDS survey foods, which have many cooked forms such as grilled, roasted or fried), with household portions. Public domain (CC0). These are US analyses, marked (US) in search.' },
    { name: 'Anthropic (Claude)', status: 'Add your key in AI coach', body: 'Powers the coach chat and photo/text meal estimates. In production this runs through a server so no key lives on the phone.' },
    { name: 'Cloud sync and backup', status: 'Not set up', body: 'Your data is stored on this device and survives restarts. The sync design targets Supabase (Postgres, UK/EU region) with row-level security; it needs an account to be created before it can be switched on. Until then, use Export regularly.' },
  ]
  return <div className="page"><Back title="Integrations" /><HealthConnectCard />{rows.map(r => <div key={r.name} className="card"><div className="cardhead"><b>{r.name}</b><span className={`tag ${r.good ? 'good' : ''}`}>{r.status}</span></div><p className="small muted">{r.body}</p>{r.action && <button className="btn sm" onClick={() => nav(r.action![1])}>{r.action[0]}</button>}</div>)}</div>
}

function AiSettings() {
  const { settings, toast } = useApp()
  const [key, setKey] = useState(settings.ai.apiKey ?? '')
  return (
    <div className="page">
      <Back title="AI assistant" />
      <div className="card">
        <p className="small">The coach answers questions using your logged data (read-only) and can estimate meals from photos or descriptions. It never changes your targets or logs on its own.</p>
        <Field label="Anthropic API key" hint="Stored only on this device. Requests go directly from your device to Anthropic. Get a key at console.anthropic.com."><input className="input" type="password" autoComplete="off" value={key} onChange={e => setKey(e.target.value)} placeholder="sk-ant-…" /></Field>
        <Field label="Model"><select className="input" value={settings.ai.model} onChange={e => saveSettings({ ai: { ...settings.ai, model: e.target.value } })}><option value={DEFAULT_MODEL}>Claude Opus 5.5 (best)</option><option value="claude-sonnet-5-5">Claude Sonnet 5.5 (faster, cheaper)</option><option value="claude-haiku-5-5">Claude Haiku 5.5 (fastest)</option></select></Field>
        <label className="row"><input type="checkbox" checked={settings.ai.allowDataAccess} onChange={e => saveSettings({ ai: { ...settings.ai, allowDataAccess: e.target.checked } })} /><span className="small">Let the coach read my logged data to answer questions</span></label>
        <div className="grid2"><button className="btn primary" onClick={async () => { await saveSettings({ ai: { ...settings.ai, apiKey: key.trim() || undefined } }); toast(key.trim() ? 'Key saved on this device' : 'Key removed') }}>Save key</button>{settings.ai.apiKey && <button className="btn danger" onClick={async () => { setKey(''); await saveSettings({ ai: { ...settings.ai, apiKey: undefined } }); toast('Key removed') }}>Remove key</button>}</div>
      </div>
      <p className="tiny faint">Without a key, the coach still answers common questions (today's calories, protein left, weight trend, last time on an exercise) directly from your data.</p>
    </div>
  )
}

function DataPage() {
  const { toast } = useApp()
  const nav = useNavigate()
  const [text, setText] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [typed, setTyped] = useState('')
  const download = (name: string, body: string, type: string) => {
    try {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([body], { type })); a.download = name; document.body.appendChild(a); a.click(); a.remove()
    } catch { /* sandboxed */ }
    setText(body)
  }
  return (
    <div className="page">
      <Back title="Data" />
      <div className="card">
        <h3>Export</h3>
        <p className="small muted">Everything you've logged, in an open format. Progress photos stay on the device and aren't included in the file.</p>
        <div className="grid2">
          <button className="btn" onClick={async () => download(`fitness-export-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(await exportAll(), null, 1), 'application/json')}>Full export (JSON)</button>
          <button className="btn" onClick={async () => download('food-diary.csv', diaryCsv(await db.entries.orderBy('date').toArray()), 'text/csv')}>Food diary (CSV)</button>
          <button className="btn" onClick={async () => download('weights.csv', csvOf((await db.weights.orderBy('date').toArray()).map(w => ({ date: w.date, kg: w.kg, note: w.note ?? '' }))), 'text/csv')}>Weights (CSV)</button>
          <button className="btn" onClick={async () => { const lib = new Map((await db.exercises.toArray()).map(e => [e.id, e.name])); download('workouts.csv', csvOf((await db.sessions.where('status').equals('completed').toArray()).flatMap(s => s.exercises.flatMap(e => e.sets.map((st, i) => ({ date: s.date, workout: s.name, exercise: lib.get(e.exerciseId) ?? e.exerciseId, set: i + 1, type: st.type, kg: st.kg, reps: st.reps, rir: st.rir ?? '' }))))), 'text/csv') }}>Workouts (CSV)</button>
        </div>
        {text && <><textarea className="input" readOnly value={text.slice(0, 200000)} style={{ fontFamily: 'ui-monospace, monospace', fontSize: 12, minHeight: 140 }} aria-label="Exported data" /><button className="btn sm" onClick={() => navigator.clipboard?.writeText(text).then(() => toast('Copied'), () => toast('Copy not allowed here'))}>Copy</button></>}
      </div>
      <button className="card li" style={{ padding: 16 }} onClick={() => nav('/profile/data/import')}><span className="icon-badge"><Upload size={18} /></span><span className="main"><span className="title">Import from Strong or MyFitnessPal</span><span className="meta">Workouts, food diary, weight and measurements. Preview first, undo any time.</span></span><ChevronRight size={18} className="faint" /></button>
      <button className="card li" style={{ padding: 16 }} onClick={() => nav('/workout/recover')}><span className="icon-badge"><RotateCcw size={18} /></span><span className="main"><span className="title">Find missing routines</span><span className="meta">Bring back a routine from a backup or your account.</span></span><ChevronRight size={18} className="faint" /></button>
      <Backups download={download} />
      <ProblemLog />
      <div className="card">
        <h3>Restore from a file</h3>
        <p className="small muted">Restore a full JSON export (or a downloaded backup) from this app. Existing records with the same IDs are replaced; nothing else is removed.</p>
        <label className="btn">Choose file<input type="file" accept="application/json" hidden onChange={async e => { const f = e.target.files?.[0]; if (!f) return; try { await importAll(JSON.parse(await f.text())); toast('Import complete') } catch (err) { toast((err as Error).message) } }} /></label>
      </div>
      <div className="card" style={{ borderColor: 'color-mix(in srgb, var(--bad) 40%, transparent)' }}>
        <h3>Delete all data</h3>
        <p className="small muted">Permanently removes your profile, logs, photos and settings from this device. This can't be undone; export first if you might want it back.</p>
        <button className="btn danger" onClick={() => setConfirm(true)}><Trash2 size={16} /> Delete everything</button>
      </div>
      <p className="tiny faint">Your data is processed on your device. Under UK GDPR you can access (export), correct (edit) and erase (delete) it at any time. Nothing is sent anywhere except food searches to Open Food Facts and, if you add a key, AI requests to Anthropic.</p>
      {confirm && <Sheet title="Delete all data?" onClose={() => setConfirm(false)}>
        <p>Type <b>DELETE</b> to confirm.</p>
        <input className="input" value={typed} onChange={e => setTyped(e.target.value)} aria-label="Type DELETE to confirm" />
        <button className="btn danger block" disabled={typed !== 'DELETE'} onClick={async () => { localStorage.clear(); await deleteEverything(); location.reload() }}>Permanently delete</button>
      </Sheet>}
    </div>
  )
}

function About() {
  return (
    <div className="page">
      <Back title="How the maths works" />
      {[
        ['Trend weight', 'Each day\'s weigh-ins are averaged, then smoothed with an exponential moving average (10% weight on each new day, adjusted for gaps). Water, salt, carbs and digestion move the scale by a kilo or two day to day; the trend line shows the underlying direction.'],
        ['Starting estimate', 'BMR uses the Mifflin–St Jeor equation (or Katch–McArdle if you enter a measured body-fat percentage). Maintenance starts as BMR × an activity factor from your steps and training. This is only a starting guess; formulas are commonly off by 10% or more for individuals.'],
        ['Adaptive expenditure', 'Every day, the app looks at the last 28 days: your average logged intake and the slope of your weight. Energy balance says expenditure ≈ intake − (weight change × ~7,700 kcal/kg). That window value is blended slowly into your running estimate (max 50 kcal a day), weighted by how much data supports it. With fewer than 10 logged days or 5 weigh-ins, it stays on the formula. Days you mark as incompletely logged are left out, because missing food makes expenditure look lower than it is.'],
        ['Weekly check-ins', 'Once a week the app compares your target with what your expenditure and goal rate imply. It suggests a change only with moderate or high confidence, at least 80% of days logged, and caps changes at 200 kcal a week. You decide whether to accept.'],
        ['Macros', 'Protein is set from g/kg of body weight (capped at a BMI-27.5 reference weight for higher body weights), fat from your preferred share with a 0.6 g/kg floor, and carbohydrate fills the remaining energy at 4/4/9 kcal per gram.'],
        ['Strength', 'Volume is load × reps over completed working sets (warm-ups excluded). Estimated 1RM uses Epley on sets of 12 reps or fewer. Progression uses double progression: reach the top of your rep range on every set, then add the smallest sensible increment. Repeatedly missing the bottom of the range triggers a small deload; low recovery holds the weight.'],
        ['Limits', 'All of these are estimates. 7,700 kcal/kg assumes mostly fat tissue; early weight loss includes more water and glycogen. Logging accuracy matters more than any formula. Nothing here is medical advice.'],
      ].map(([h, b]) => <Fragment key={h}><div className="card"><h3>{h}</h3><p className="small">{b}</p></div></Fragment>)}
    </div>
  )
}

const KIND_LABEL = { daily: 'Daily', 'pre-update': 'App update', manual: 'Made by you', 'pre-restore': 'Before a restore' } as const
/** Automatic and manual backups kept on this device, with restore and download. */
function Backups({ download }: { download: (name: string, body: string, type: string) => void }) {
  const { toast } = useApp()
  const list = useLiveQuery(() => listBackups(), [], undefined)
  const [restore, setRestore] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const fmt = (t: number) => new Date(t).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  const sum = (c: Record<string, number>) => Object.values(c).reduce((a, b) => a + b, 0)
  return <div className="card" aria-label="Backups">
    <h3>Backups on this device</h3>
    <p className="small muted">A full copy of your data is saved automatically once a day and whenever the app updates (the last 7 daily and 3 update copies are kept). Photos aren't included. Restoring saves a copy of your current data first, so it can be undone.</p>
    <button className="btn" disabled={busy} onClick={async () => { setBusy(true); try { await takeBackup('manual'); toast('Backup saved') } finally { setBusy(false) } }}>Back up now</button>
    {list && !list.length && <p className="small faint">No backups yet.</p>}
    {list?.map(b => <div key={b.id} className="clash">
      <div className="row" style={{ gap: 8 }}><span className="grow small"><b>{fmt(b.at)}</b> · {KIND_LABEL[b.kind]}</span><span className="tiny faint">{sum(b.counts)} items · {Math.max(1, Math.round(b.bytes / 1024))} KB</span></div>
      <div className="row" style={{ gap: 8, marginTop: 6 }}>
        <button className="btn sm" disabled={busy} onClick={() => setRestore(b.id)}>Restore</button>
        <button className="btn sm" disabled={busy} onClick={async () => { const f = await backupFile(b.id); download(f.name, f.body, 'application/json') }}>Download</button>
      </div>
    </div>)}
    {restore && <Sheet title="Restore this backup?" onClose={() => setRestore(null)}>
      <p className="small">Your data goes back to how it was on {fmt(list?.find(b => b.id === restore)?.at ?? 0)}. Anything added since then is removed from the app, but a copy of everything as it is now is saved first ("Before a restore"), so you can switch back.</p>
      <button className="btn primary block" disabled={busy} onClick={async () => { setBusy(true); try { await restoreBackup(restore); toast('Backup restored'); setRestore(null) } catch (e) { toast((e as Error).message) } finally { setBusy(false) } }}>Restore</button>
    </Sheet>}
  </div>
}

let problemCache: { raw: string | null; list: ReturnType<typeof problems> } = { raw: null, list: [] }
const problemSnapshot = () => { const raw = localStorage.getItem('problem-log'); if (raw !== problemCache.raw) problemCache = { raw, list: problems() }; return problemCache.list }
/** What went wrong recently, kept only on this device, to copy into a bug report. */
function ProblemLog() {
  const { toast } = useApp()
  const list = useSyncExternalStore(onProblems, problemSnapshot)
  const [open, setOpen] = useState(false)
  const text = () => list.map(p => `${new Date(p.at).toISOString()} [${p.kind}] ${p.message}${p.where ? ` @ ${p.where}` : ''} (build ${p.build})`).join('\n')
  return <div className="card" aria-label="Problem log">
    <div className="cardhead"><h3>Problem log</h3><span className={`tag ${list.length ? 'warn' : 'good'}`}>{list.length ? `${list.length}` : 'None'}</span></div>
    <p className="small muted">Errors the app ran into, kept on this device only (the last 50) so you can share them if something goes wrong. Nothing is sent automatically.</p>
    {!!list.length && <div className="row" style={{ gap: 8 }}>
      <button className="btn sm" onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Show'}</button>
      <button className="btn sm" onClick={() => navigator.clipboard?.writeText(text()).then(() => toast('Copied'), () => toast('Copy not allowed here'))}>Copy</button>
      <button className="btn sm" onClick={() => { clearProblems(); toast('Cleared') }}>Clear</button>
    </div>}
    {open && <pre className="tiny" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxHeight: 240, overflow: 'auto' }}>{text()}</pre>}
  </div>
}

/** The latest time the user re-entered their details, and a way to do it again. */
function BaselineCard() {
  const { profile: p } = useApp()
  const nav = useNavigate()
  const last = p.baselines?.[p.baselines.length - 1]
  return <div className="card" aria-label="Starting point">
    <h3>Starting point</h3>
    {last ? <p className="small muted">Details last updated {new Date(last.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}{last.weightKg ? ` at ${fmtWeight(last.weightKg, p.units.weight, 1)}` : ''}{last.previousTarget && last.calorieTarget && last.previousTarget !== last.calorieTarget ? `; target moved from ${last.previousTarget.toLocaleString('en-GB')} to ${last.calorieTarget.toLocaleString('en-GB')} kcal` : ''}. Earlier logs are unchanged.</p>
      : <p className="small muted">Targets come from the details you gave when you set up the app. If your weight, activity or goal has changed, update them to get fresh targets.</p>}
    <button className="btn sm" onClick={() => nav('/update-details')}>Update your details</button>
  </div>
}
