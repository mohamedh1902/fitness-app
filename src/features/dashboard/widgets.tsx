import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Activity, Bike, CalendarDays, Dumbbell, Flame, HeartPulse, Lightbulb, Moon, NotebookPen, Plus, Ruler, Sparkles, Target, Trophy, Utensils } from 'lucide-react'
import { useApp } from '../../app/ctx'
import { db } from '../../db/db'
import { sum } from '../../core/nutrition'
import { addDays, dateRange, daysBetween, formatDay, startOfWeek, type DateKey } from '../../core/dates'
import { energyLabel, energyValue, fmtLength, fmtWeight } from '../../core/units'
import { trendSeries } from '../../core/trend'
import { detectPrs, sessionStats, trainingInsights, weeklyVolumeSeries } from '../../core/workout'
import type { MealSlot, WorkoutSession } from '../../core/types'
import type { DashboardCard } from '../../core/prefs'
import { Chart } from '../../ui/charts'
import { Bar, Ring, Sheet, Toggle, haptic } from '../../ui/kit'
import { AddFoodSheet } from '../food/AddFood'
import { MEAL_LABEL } from '../food/FoodDetail'
import { scheduledOn, useLib } from '../workout/shared'
import { CardioSheet, CheckinSheet, StepsSheet } from '../sheets'
import { WIDGET } from '../labels'

export interface WidgetProps { card: DashboardCard; half: boolean }

const short = (d: DateKey) => formatDay(d, { day: 'numeric', month: 'short' })
const fmt = (n: number) => Math.round(n).toLocaleString('en-GB')
const fmtFormat = (card: DashboardCard) => card.format ?? WIDGET.get(card.id)?.formats?.[0]?.id

function Head({ icon, title, right }: { icon?: ReactNode; title: string; right?: ReactNode }) {
  return <div className="cardhead"><span className="label">{icon}{title}</span>{right}</div>
}

/** A card that opens somewhere when tapped. */
function TapCard({ to, label, children }: { to: string; label: string; children: ReactNode }) {
  const nav = useNavigate()
  return <button className="card tap" onClick={() => nav(to)} aria-label={label}>{children}</button>
}

function useEntries(from: DateKey, to: DateKey) {
  return useLiveQuery(() => db.entries.where('date').between(from, to, true, true).toArray(), [from, to], [])
}

function useCompletedSessions(limit = 200) {
  return useLiveQuery(async () => (await db.sessions.orderBy('startedAt').reverse().limit(limit).toArray()).filter(s => s.status === 'completed'), [limit], [] as WorkoutSession[])
}

// ---- nutrition ----------------------------------------------------------------------------

const MACRO_META = {
  protein: { name: 'Protein', color: 'var(--protein)' },
  carbs: { name: 'Carbs', color: 'var(--carbs)' },
  fat: { name: 'Fat', color: 'var(--fat)' },
  fibre: { name: 'Fibre', color: 'var(--good)' },
} as const

function Macro({ card, half, k }: WidgetProps & { k: keyof typeof MACRO_META }) {
  const { today, targets } = useApp()
  const entries = useEntries(today, today)
  const n = sum(entries.map(e => e.nutrients))
  const value = (k === 'fibre' ? n.fibre ?? 0 : n[k])
  const target = targets.macros[k]
  const meta = MACRO_META[k]
  const f = fmtFormat(card)
  const left = target - value
  return (
    <TapCard to="/food" label={`${meta.name}: ${Math.round(value)} of ${target} grams. Open food diary`}>
      <Head title={meta.name} right={!half ? <span className="tag">{target} g target</span> : undefined} />
      {f === 'ring' ? (
        <div className="row" style={{ gap: 14 }}>
          <Ring value={value} max={target} size={half ? 72 : 88} stroke={9} color={meta.color} label={`${meta.name} progress`}><b className="num">{Math.round(value)}</b><span className="tiny muted">g</span></Ring>
          <div className="stack" style={{ gap: 2 }}><span className="small muted">{left >= 0 ? `${Math.round(left)} g left` : `${Math.round(-left)} g over`}</span>{!half && <span className="tiny muted">{Math.round((value / Math.max(1, target)) * 100)}% of target</span>}</div>
        </div>
      ) : f === 'bar' ? (
        <div className="stack" style={{ gap: 6 }}>
          <div className="num"><b className="mid">{Math.round(value)}</b> <span className="muted small">/ {target} g</span></div>
          <Bar value={value} max={target} color={meta.color} label={`${meta.name} progress`} />
        </div>
      ) : (
        <div><div className="big num" style={{ color: meta.color }}>{Math.round(value)}<span className="small muted"> g</span></div><div className="tiny muted">{left >= 0 ? `${Math.round(left)} g left of ${target}` : `${Math.round(-left)} g over ${target}`}</div></div>
      )}
    </TapCard>
  )
}

function MealDiary({ card }: WidgetProps) {
  const { today, prefs, profile } = useApp()
  const nav = useNavigate()
  const entries = useEntries(today, today)
  const eu = profile.units.energy
  const meals = prefs.nutrition.meals.filter(m => m.visible)
  const f = fmtFormat(card)
  const [logging, setLogging] = useState<MealSlot | null>(null)
  const logOn = new Set(f === 'meals' ? card.logMeals ?? [] : [])
  const total = <span className="small muted num">{energyValue(sum(entries.map(e => e.nutrients)).kcal, eu).toLocaleString('en-GB')} {energyLabel(eu)}</span>
  const mealLine = (id: string) => { const xs = entries.filter(e => e.meal === id); return xs.length ? `${energyValue(sum(xs.map(e => e.nutrients)).kcal, eu).toLocaleString('en-GB')} ${energyLabel(eu)} · ${xs.length} item${xs.length === 1 ? '' : 's'}` : '—' }
  const label = (m: { id: string; label: string }) => m.label || MEAL_LABEL[m.id as keyof typeof MEAL_LABEL]
  // with Log buttons the card can't be one big button (buttons can't sit inside a button): the title and each
  // meal open the diary, and Log opens food search for that meal right here
  if (logOn.size) return (
    <div className="card mealdiary" data-testid="mealdiary-log">
      <button className="wtitle-btn" onClick={() => nav('/food')} aria-label="Meal diary. Open food diary"><Head icon={<Utensils size={16} />} title="Meal diary" right={total} /></button>
      <div className="stack" style={{ gap: 2 }}>
        {meals.map(m => <div key={m.id} className="row between small meal-row">
          <button className="meal-open" onClick={() => nav('/food')}><span>{label(m)}</span><span className="num muted">{mealLine(m.id)}</span></button>
          {logOn.has(m.id) && <button className="btn sm log-btn" aria-label={`Log food to ${label(m)}`} onClick={() => { haptic('light'); setLogging(m.id as MealSlot) }}><Plus size={14} /> Log</button>}
        </div>)}
      </div>
      {logging && <AddFoodSheet date={today} meal={logging} onClose={() => setLogging(null)} />}
    </div>
  )
  return (
    <TapCard to="/food" label="Meal diary. Open food diary">
      <Head icon={<Utensils size={16} />} title="Meal diary" right={total} />
      {!entries.length ? <p className="small muted">Nothing logged yet today.</p> : f === 'items' ? (
        <div className="stack" style={{ gap: 4 }}>
          {[...entries].sort((a, b) => b.loggedAt - a.loggedAt).slice(0, 6).map(e => <div key={e.id} className="row between small"><span className="ellipsis">{e.name}</span><span className="num muted">{energyValue(e.nutrients.kcal, eu).toLocaleString('en-GB')}</span></div>)}
        </div>
      ) : (
        <div className="stack" style={{ gap: 4 }}>
          {meals.map(m => <div key={m.id} className="row between small"><span>{label(m)}</span><span className="num muted">{mealLine(m.id)}</span></div>)}
        </div>
      )}
    </TapCard>
  )
}

/** Which meals show a Log button on the meal diary widget (edited from Home's edit mode or Settings > Dashboard). */
export function MealLogButtonsSheet({ card, onChange, onClose }: { card: DashboardCard; onChange: (logMeals: string[]) => void; onClose: () => void }) {
  const { prefs } = useApp()
  const meals = prefs.nutrition.meals.filter(m => m.visible)
  const on = new Set(card.logMeals ?? [])
  const any = on.size > 0
  const label = (m: { id: string; label: string }) => m.label || MEAL_LABEL[m.id as keyof typeof MEAL_LABEL]
  return (
    <Sheet title="Log buttons" onClose={onClose}>
      <p className="small muted">A Log button next to a meal opens food search for that meal, so you don't have to pick it again.</p>
      <div className="list">
        <div className="li"><Toggle label="Show Log buttons" checked={any} onChange={v => { haptic('selection'); onChange(v ? meals.map(m => m.id) : []) }} /></div>
      </div>
      {any && <><div className="section-title">Meals with a button</div><div className="list">{meals.map(m => <div key={m.id} className="li"><Toggle label={label(m)} checked={on.has(m.id)} onChange={v => { haptic('selection'); onChange(meals.map(x => x.id).filter(id => (id === m.id ? v : on.has(id)))) }} /></div>)}</div></>}
      {any && (card.format ?? 'meals') !== 'meals' && <p className="note">Log buttons show when the widget displays By meal.</p>}
      <button className="btn primary" onClick={onClose}>Done</button>
    </Sheet>
  )
}

// ---- body ---------------------------------------------------------------------------------

function WeightTrend({ card }: WidgetProps) {
  const { today, profile } = useApp()
  const f = fmtFormat(card)
  const days = f === '90' ? 90 : 30
  const from = addDays(today, -(days - 1))
  const weights = useLiveQuery(() => db.weights.where('date').between(addDays(from, -60), today, true, true).toArray(), [from, today], [])
  const series = useMemo(() => trendSeries(weights, today).filter(p => p.date >= from), [weights, today, from])
  const wu = profile.units.weight
  const conv = (kg: number) => (wu === 'lb' ? kg * 2.20462 : kg)
  const first = series[0]?.trend, last = series[series.length - 1]?.trend
  return (
    <TapCard to="/progress?tab=weight" label="Weight trend. Open weight tracking">
      <Head title="Weight trend" right={<span className="tiny muted">{f === 'number' ? 'last 30 days' : `${days} days`}</span>} />
      {series.length < 2 ? <p className="small muted">Log your weight on a few days to see a trend.</p> : f === 'number' ? (
        <div className="grid2">
          <div><div className="tiny muted">Trend now</div><div className="mid num">{fmtWeight(last, wu)}</div></div>
          <div><div className="tiny muted">Change</div><div className="mid num">{last! - first! > 0 ? '+' : last! - first! < 0 ? '−' : ''}{fmtWeight(Math.abs(last! - first!), wu)}</div></div>
        </div>
      ) : (
        <Chart height={120} ariaLabel="Trend weight" series={[{ name: 'Scale', color: 'var(--ink3)', kind: 'dots', points: series.map(p => ({ x: daysBetween(from, p.date), y: p.scale != null ? conv(p.scale) : undefined })) }, { name: 'Trend', color: 'var(--accent)', points: series.map(p => ({ x: daysBetween(from, p.date), y: conv(p.trend) })) }]} xLabel={i => short(addDays(from, i))} yFmt={v => v.toFixed(1)} />
      )}
    </TapCard>
  )
}

function Goal({ half }: WidgetProps) {
  const { profile, targets } = useApp()
  const nav = useNavigate()
  const w = targets.stats
  const wu = profile.units.weight
  const goal = profile.goalWeightKg
  if (goal == null) return <div className="card"><Head icon={<Target size={16} />} title="Goal" /><p className="small muted">No goal weight set.</p><button className="btn sm" onClick={() => nav('/profile/targets')}>Set a goal</button></div>
  if (w.trend == null) return <div className="card"><Head icon={<Target size={16} />} title="Goal" /><p className="small muted">Goal {fmtWeight(goal, wu)}. Log your weight to track progress.</p></div>
  const toGo = w.trend - goal
  const rate = w.weekChangeKg
  const heading = rate != null && Math.abs(rate) >= 0.05 && Math.sign(rate) === -Math.sign(toGo)
  const weeks = heading ? Math.abs(toGo / rate!) : undefined
  return (
    <TapCard to="/progress?tab=weight" label="Goal weight progress">
      <Head icon={<Target size={16} />} title="Goal" right={!half ? <span className="tag">{fmtWeight(goal, wu)}</span> : undefined} />
      <div className="mid num">{Math.abs(toGo) < 0.1 ? 'At goal' : `${fmtWeight(Math.abs(toGo), wu)} to go`}</div>
      <span className="tiny muted">{Math.abs(toGo) < 0.1 ? 'Your trend weight is at your goal.' : weeks != null ? `About ${weeks < 1 ? 'a week' : `${Math.round(weeks)} weeks`} at this week's trend (estimate).` : 'Your trend is not moving towards the goal this week.'}</span>
    </TapCard>
  )
}

function ProgressChart({ card }: WidgetProps) {
  const { today, profile, targets } = useApp()
  const f = fmtFormat(card) ?? 'weight'
  const from = addDays(today, -13)
  const days = dateRange(from, today)
  const weights = useLiveQuery(() => db.weights.where('date').between(addDays(from, -60), today, true, true).toArray(), [from, today], [])
  const entries = useEntries(from, today)
  const act = useLiveQuery(() => db.activity.where('date').between(from, today, true, true).toArray(), [from, today], [])
  const x = (d: DateKey) => daysBetween(from, d)
  const eu = profile.units.energy
  let chart: ReactNode
  let title = 'Weight'
  let empty = false
  if (f === 'weight') {
    const s = trendSeries(weights, today).filter(p => p.date >= from)
    const conv = (kg: number) => (profile.units.weight === 'lb' ? kg * 2.20462 : kg)
    empty = s.length < 2
    chart = <Chart height={120} ariaLabel="Weight, last 14 days" series={[{ name: 'Trend', color: 'var(--accent)', points: s.map(p => ({ x: x(p.date), y: conv(p.trend) })) }]} xLabel={i => short(addDays(from, i))} yFmt={v => v.toFixed(1)} />
  } else if (f === 'steps') {
    title = 'Steps'
    empty = !act.some(a => a.steps)
    chart = <Chart height={120} ariaLabel="Steps, last 14 days" series={[{ name: 'Steps', color: 'var(--good)', kind: 'bars', points: days.map(d => ({ x: x(d), y: act.find(a => a.date === d)?.steps })) }]} target={{ y: profile.stepGoal, label: 'goal' }} zeroBased xLabel={i => short(addDays(from, i))} yFmt={v => (v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(Math.round(v)))} />
  } else {
    const key = f === 'protein' ? 'protein' : 'kcal'
    title = f === 'protein' ? 'Protein' : 'Calories'
    empty = !entries.length
    const pts = days.map(d => { const xs = entries.filter(e => e.date === d); return { x: x(d), y: xs.length ? (key === 'kcal' ? energyValue(sum(xs.map(e => e.nutrients)).kcal, eu) : sum(xs.map(e => e.nutrients)).protein) : undefined } })
    chart = <Chart height={120} ariaLabel={`${title}, last 14 days`} series={[{ name: title, color: key === 'kcal' ? 'var(--kcal)' : 'var(--protein)', kind: 'bars', points: pts }]} target={{ y: key === 'kcal' ? energyValue(targets.calories, eu) : targets.macros.protein, label: 'target' }} zeroBased xLabel={i => short(addDays(from, i))} />
  }
  return (
    <div className="card">
      <Head title={`${title}, 14 days`} />
      {empty ? <p className="small muted">Not enough {title.toLowerCase()} data in the last 14 days.</p> : chart}
    </div>
  )
}

function Measurements() {
  const { profile } = useApp()
  const meas = useLiveQuery(() => db.measurements.toArray(), [], [])
  const sites = [...new Set(meas.map(m => m.site))]
  const rows = sites.map(site => {
    const xs = meas.filter(m => m.site === site).sort((a, b) => (a.date < b.date ? -1 : 1))
    const last = xs[xs.length - 1], prev = xs.length > 1 ? xs[xs.length - 2] : undefined
    return { site, last, delta: prev ? last.cm - prev.cm : undefined }
  }).sort((a, b) => (a.last.date < b.last.date ? 1 : -1)).slice(0, 5)
  return (
    <TapCard to="/progress?tab=body" label="Body measurements. Open measurements">
      <Head icon={<Ruler size={16} />} title="Measurements" />
      {!rows.length ? <p className="small muted">Add tape measurements on the Body tab to track them here.</p> : (
        <div className="stack" style={{ gap: 4 }}>
          {rows.map(r => <div key={r.site} className="row between small"><span>{r.site}</span><span className="num">{fmtLength(r.last.cm, profile.units.length)}{r.delta != null && <span className="muted"> ({r.delta > 0 ? '+' : r.delta < 0 ? '−' : '±'}{fmtLength(Math.abs(r.delta), profile.units.length)})</span>} <span className="tiny muted">{short(r.last.date)}</span></span></div>)}
        </div>
      )}
    </TapCard>
  )
}

// ---- workout ------------------------------------------------------------------------------

function Upcoming() {
  const { today } = useApp()
  const nav = useNavigate()
  const programme = useLiveQuery(() => db.programmes.filter(p => !!p.active && !p.archived).first())
  const templates = useLiveQuery(async () => new Map((await db.templates.toArray()).map(t => [t.id, t])), [], new Map())
  const days = dateRange(today, addDays(today, 6))
  return (
    <div className="card">
      <Head icon={<CalendarDays size={16} />} title="Upcoming workouts" right={<button className="btn sm" onClick={() => nav('/workout')}>Plan</button>} />
      {!programme ? <p className="small muted">No active programme. Make one in Workouts to see your week here.</p> : (
        <div className="stack" style={{ gap: 4 }}>
          {days.map(d => { const id = scheduledOn(programme, d); const t = id ? templates.get(id) : undefined; return <div key={d} className="row between small"><span className={d === today ? '' : 'muted'}>{d === today ? 'Today' : formatDay(d, { weekday: 'short', day: 'numeric' })}</span><span>{t ? <b>{t.name}</b> : <span className="faint">Rest</span>}</span></div> })}
        </div>
      )}
    </div>
  )
}

function TrainWeek({ half }: WidgetProps) {
  const { today, profile } = useApp()
  const lib = useLib()
  const from = startOfWeek(today)
  const sessions = useLiveQuery(() => db.sessions.where('date').between(from, today, true, true).toArray(), [from, today], [])
  const done = sessions.filter(s => s.status === 'completed')
  const st = done.map(s => sessionStats(s, lib))
  const sets = st.reduce((a, s) => a + s.sets, 0), vol = st.reduce((a, s) => a + s.volume, 0)
  const week = dateRange(from, addDays(from, 6))
  return (
    <TapCard to="/workout" label="Weekly training. Open workouts">
      <Head icon={<Dumbbell size={16} />} title="This week" right={<span className="small muted num">{done.length}/{profile.trainingGoalPerWeek} sessions</span>} />
      <div className="row" style={{ gap: 6, justifyContent: 'space-between' }} aria-label="Days trained this week">
        {week.map(d => { const did = done.some(s => s.date === d); return <span key={d} className="stack center" style={{ gap: 2 }}><span className="tiny faint">{formatDay(d, { weekday: 'narrow' })}</span><span aria-label={`${formatDay(d, { weekday: 'long' })}: ${did ? 'trained' : d > today ? 'upcoming' : 'no session'}`} style={{ width: 14, height: 14, borderRadius: 7, background: did ? 'var(--accent)' : 'var(--line)', outline: d === today ? '2px solid var(--accent)' : undefined, outlineOffset: 1 }} /></span> })}
      </div>
      {!half && <div className="grid2"><div><div className="tiny muted">Working sets</div><b className="num">{sets}</b></div><div><div className="tiny muted">Volume</div><b className="num">{vol >= 1000 ? `${Math.round(vol / 100) / 10} t` : `${fmt(vol)} kg`}</b></div></div>}
    </TapCard>
  )
}

function Recent() {
  const nav = useNavigate()
  const lib = useLib()
  const sessions = useCompletedSessions(20).slice(0, 3)
  return (
    <div className="card">
      <Head icon={<Dumbbell size={16} />} title="Recent workouts" right={<button className="btn sm" onClick={() => nav('/workout/history')}>History</button>} />
      {!sessions.length ? <p className="small muted">Finished workouts show here.</p> : (
        <div className="stack" style={{ gap: 2 }}>
          {sessions.map(s => { const st = sessionStats(s, lib); return <button key={s.id} className="row between small" style={{ background: 'none', border: 0, padding: '4px 0', textAlign: 'left' }} onClick={() => nav(`/workout/session/${s.id}`)}><span><b>{s.name}</b> <span className="muted">{short(s.date)}</span></span><span className="muted num">{st.durationMin != null ? `${st.durationMin} min · ` : ''}{st.sets} sets</span></button> })}
        </div>
      )}
    </div>
  )
}

function Prs() {
  const lib = useLib()
  const sessions = useCompletedSessions(120)
  const prs = useMemo(() => sessions.slice(0, 10).flatMap(s => detectPrs(s, sessions).filter(p => p.kind === 'e1rm' || p.kind === 'weight').map(p => ({ ...p, date: s.date }))).slice(0, 4), [sessions])
  return (
    <TapCard to="/workout/history" label="Personal records. Open workout history">
      <Head icon={<Trophy size={16} />} title="Personal records" />
      {!prs.length ? <p className="small muted">Records you set in workouts show here.</p> : (
        <div className="stack" style={{ gap: 4 }}>{prs.map((p, i) => <div key={i} className="row between small"><span className="ellipsis"><Trophy size={13} color="var(--carbs)" /> {lib.get(p.exerciseId)?.name ?? 'Exercise'}</span><span className="muted">{p.label} · {short(p.date)}</span></div>)}</div>
      )}
    </TapCard>
  )
}

function Volume({ card }: WidgetProps) {
  const { today } = useApp()
  const lib = useLib()
  const sessions = useCompletedSessions(200)
  const weeks = weeklyVolumeSeries(sessions, lib, 8, today)
  const f = fmtFormat(card)
  const k = (v: number) => (v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(Math.round(v)))
  const now = weeks[weeks.length - 1], prev = weeks[weeks.length - 2]
  return (
    <TapCard to="/progress?tab=strength" label="Training volume. Open progress">
      <Head title="Training volume" right={<span className="tiny muted">kg per week</span>} />
      {!sessions.length ? <p className="small muted">Log workouts to see weekly volume.</p> : f === 'number' ? (
        <div className="grid2">
          <div><div className="tiny muted">This week</div><div className="mid num">{k(now.volume)}</div></div>
          <div><div className="tiny muted">Last week</div><div className="mid num">{k(prev.volume)}</div></div>
        </div>
      ) : <Chart height={110} ariaLabel="Weekly training volume" series={[{ name: 'Volume', color: 'var(--accent)', kind: 'bars', points: weeks.map((w, i) => ({ x: i, y: w.volume })) }]} xLabel={i => short(weeks[i].week)} yFmt={k} zeroBased />}
    </TapCard>
  )
}

// ---- activity -----------------------------------------------------------------------------

function useActivityWeek() {
  const { today } = useApp()
  const from = addDays(today, -6)
  return { from, rows: useLiveQuery(() => db.activity.where('date').between(from, today, true, true).toArray(), [from, today], []) }
}

function Steps({ card, half }: WidgetProps) {
  const { today, profile } = useApp()
  const [sheet, setSheet] = useState(false)
  const { from, rows } = useActivityWeek()
  const steps = rows.find(r => r.date === today)?.steps
  const f = fmtFormat(card)
  return <>
    <button className="card tap" onClick={() => setSheet(true)} aria-label="Steps. Edit today's steps">
      <Head icon={<Activity size={16} />} title="Steps" right={!half ? <span className="tag">{fmt(profile.stepGoal)} goal</span> : undefined} />
      {f === 'week' ? (
        rows.some(r => r.steps) ? <Chart height={100} ariaLabel="Steps, last 7 days" series={[{ name: 'Steps', color: 'var(--good)', kind: 'bars', points: dateRange(from, today).map((d, i) => ({ x: i, y: rows.find(r => r.date === d)?.steps })) }]} target={{ y: profile.stepGoal, label: 'goal' }} zeroBased xLabel={i => formatDay(addDays(from, i), { weekday: 'narrow' })} yFmt={v => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(Math.round(v)))} /> : <p className="small muted">No steps recorded this week.</p>
      ) : f === 'number' ? (
        <div><div className="big num">{steps != null ? fmt(steps) : '—'}</div><div className="tiny muted">{steps != null ? `${Math.round((steps / profile.stepGoal) * 100)}% of goal` : 'Not recorded today'}</div></div>
      ) : (
        <div className="row" style={{ gap: 12 }}>
          <Ring value={steps ?? 0} max={profile.stepGoal} size={half ? 64 : 80} stroke={8} color="var(--good)" label="Steps progress"><Activity size={16} /></Ring>
          <div><div className="num"><b>{steps != null ? fmt(steps) : '—'}</b></div><div className="tiny muted">{steps != null ? `${Math.round((steps / profile.stepGoal) * 100)}%` : 'tap to add'}</div></div>
        </div>
      )}
    </button>
    {sheet && <StepsSheet onClose={() => setSheet(false)} />}
  </>
}

function Distance() {
  const { today } = useApp()
  const { from, rows } = useActivityWeek()
  const cardio = useLiveQuery(() => db.cardio.where('date').between(from, today, true, true).toArray(), [from, today], [])
  const todayKm = rows.find(r => r.date === today)?.distanceKm
  const weekKm = rows.reduce((a, r) => a + (r.distanceKm ?? 0), 0)
  const cardioKm = cardio.reduce((a, c) => a + (c.distanceKm ?? 0), 0)
  return (
    <TapCard to="/progress?tab=activity" label="Distance. Open activity">
      <Head title="Distance" />
      <div className="mid num">{todayKm != null ? `${todayKm} km` : '—'}</div>
      <span className="tiny muted">{weekKm || cardioKm ? `7 days: ${Math.round(weekKm * 10) / 10} km${cardioKm ? ` · cardio ${Math.round(cardioKm * 10) / 10} km` : ''}` : 'No distance recorded this week'}</span>
    </TapCard>
  )
}

function ActiveKcal() {
  const { today, profile } = useApp()
  const { rows } = useActivityWeek()
  const eu = profile.units.energy
  const v = rows.find(r => r.date === today)?.activeKcal
  const days = rows.filter(r => r.activeKcal != null)
  const avg = days.length ? days.reduce((a, r) => a + r.activeKcal!, 0) / days.length : undefined
  return (
    <TapCard to="/progress?tab=activity" label="Active energy. Open activity">
      <Head icon={<Flame size={16} />} title="Active energy" />
      <div className="mid num">{v != null ? `${energyValue(v, eu).toLocaleString('en-GB')} ${energyLabel(eu)}` : '—'}</div>
      <span className="tiny muted">{avg != null ? `7-day average ${energyValue(avg, eu).toLocaleString('en-GB')}` : 'From Apple Health sync or entered by you'}</span>
    </TapCard>
  )
}

function Cardio() {
  const { today } = useApp()
  const [sheet, setSheet] = useState(false)
  const from = startOfWeek(today)
  const xs = useLiveQuery(() => db.cardio.where('date').between(from, today, true, true).toArray(), [from, today], [])
  const mins = xs.reduce((a, c) => a + c.durationMin, 0)
  return <div className="card">
    <Head icon={<Bike size={16} />} title="Cardio this week" right={<button className="btn sm" onClick={() => setSheet(true)}><Plus size={14} /> Log</button>} />
    {!xs.length ? <p className="small muted">No cardio logged this week.</p> : <>
      <div className="small"><b className="num">{xs.length}</b> session{xs.length === 1 ? '' : 's'} · <b className="num">{Math.round(mins)}</b> min</div>
      <div className="stack" style={{ gap: 2 }}>{[...xs].sort((a, b) => b.createdAt - a.createdAt).slice(0, 3).map(c => <div key={c.id} className="row between small"><span style={{ textTransform: 'capitalize' }}>{c.type}</span><span className="muted num">{short(c.date)} · {Math.round(c.durationMin)} min{c.distanceKm ? ` · ${c.distanceKm} km` : ''}</span></div>)}</div>
    </>}
    {sheet && <CardioSheet onClose={() => setSheet(false)} />}
  </div>
}

// ---- wellness -----------------------------------------------------------------------------

function useCheckins(days: number) {
  const { today } = useApp()
  const from = addDays(today, -(days - 1))
  return { from, rows: useLiveQuery(() => db.wellness.where('date').between(from, today, true, true).toArray(), [from, today], []) }
}

function Sleep({ card }: WidgetProps) {
  const { today } = useApp()
  const { from, rows } = useCheckins(14)
  const last = [...rows].filter(r => r.sleepHours != null).sort((a, b) => (a.date < b.date ? 1 : -1))[0]
  const wk = rows.filter(r => r.sleepHours != null && r.date > addDays(today, -7))
  const avg = wk.length ? wk.reduce((a, r) => a + r.sleepHours!, 0) / wk.length : undefined
  const f = fmtFormat(card)
  return (
    <TapCard to="/progress?tab=wellness" label="Sleep. Open recovery and wellness">
      <Head icon={<Moon size={16} />} title="Sleep" />
      {!last ? <p className="small muted">No sleep recorded in the last 2 weeks.</p> : f === 'chart' ? (
        <Chart height={100} ariaLabel="Sleep hours, last 14 days" series={[{ name: 'Sleep', color: 'var(--accent)', kind: 'bars', points: dateRange(from, today).map((d, i) => ({ x: i, y: rows.find(r => r.date === d)?.sleepHours })) }]} zeroBased xLabel={i => short(addDays(from, i))} yFmt={v => v.toFixed(0)} />
      ) : <>
        <div className="mid num">{hm(last.sleepHours!)}</div>
        <span className="tiny muted">{last.date === today ? 'Last night' : short(last.date)}{avg != null ? ` · 7-day avg ${hm(avg)}` : ''}</span>
      </>}
    </TapCard>
  )
}
const hm = (h: number) => `${Math.floor(h)} h ${String(Math.round((h % 1) * 60)).padStart(2, '0')} m`

function RestingHr({ card }: WidgetProps) {
  const { today } = useApp()
  const { from, rows } = useCheckins(30)
  const xs = rows.filter(r => r.restingHr != null).sort((a, b) => (a.date < b.date ? -1 : 1))
  const last = xs[xs.length - 1]
  const base = xs.length >= 5 ? xs.reduce((a, r) => a + r.restingHr!, 0) / xs.length : undefined
  const f = fmtFormat(card)
  return (
    <TapCard to="/progress?tab=wellness" label="Resting heart rate. Open recovery and wellness">
      <Head icon={<HeartPulse size={16} />} title="Resting HR" />
      {!last ? <p className="small muted">No resting heart rate in the last 30 days.</p> : f === 'chart' ? (
        <Chart height={100} ariaLabel="Resting heart rate, last 30 days" series={[{ name: 'Resting HR', color: 'var(--bad)', points: xs.map(r => ({ x: daysBetween(from, r.date), y: r.restingHr })) }]} xLabel={i => short(addDays(from, i))} />
      ) : <>
        <div className="mid num">{last.restingHr} <span className="small muted">bpm</span></div>
        <span className="tiny muted">{last.date === today ? 'Today' : short(last.date)}{base != null ? ` · 30-day avg ${Math.round(base)}` : ''}</span>
      </>}
    </TapCard>
  )
}

function Checkin({ half }: WidgetProps) {
  const { today } = useApp()
  const [sheet, setSheet] = useState(false)
  const c = useLiveQuery(() => db.wellness.get(today), [today])
  const items: [string, number | undefined][] = c ? [['Energy', c.energy], ['Mood', c.mood], ['Stress', c.stress], ['Soreness', c.soreness], ['Sleep quality', c.sleepQuality]] : []
  const shown = items.filter(([, v]) => v != null)
  return <>
    <button className="card tap" onClick={() => setSheet(true)} aria-label={c ? "Edit today's check-in" : 'Daily check-in'}>
      <Head icon={<HeartPulse size={16} />} title="Check-in" right={c ? <span className="tag good">done</span> : undefined} />
      {!shown.length ? <div className={half ? 'stack' : 'row between'}><span className="small muted">How are you today?</span><span className="btn sm primary">Check in</span></div> : (
        <div className={half ? 'stack' : 'grid3'} style={{ gap: 6 }}>{shown.map(([k, v]) => <div key={k}><div className="tiny muted">{k}</div><b className="num">{v}/5</b></div>)}</div>
      )}
    </button>
    {sheet && <CheckinSheet onClose={() => setSheet(false)} />}
  </>
}

// ---- other --------------------------------------------------------------------------------

function Insights() {
  const { today, targets } = useApp()
  const lib = useLib()
  const sessions = useCompletedSessions(200)
  const from = addDays(today, -7)
  const entries = useEntries(from, addDays(today, -1))
  const lines: { text: string; tone: string }[] = []
  const days = [...new Set(entries.map(e => e.date))]
  if (days.length >= 3) {
    const totals = days.map(d => sum(entries.filter(e => e.date === d).map(e => e.nutrients)))
    const avg = totals.reduce((a, t) => a + t.kcal, 0) / totals.length
    const hit = totals.filter(t => t.protein >= targets.macros.protein * 0.9).length
    lines.push({ text: `Over your last ${days.length} logged days you averaged ${fmt(avg)} kcal against a ${fmt(targets.calories)} kcal target.`, tone: Math.abs(avg - targets.calories) <= targets.calories * 0.1 ? 'good' : '' })
    lines.push({ text: `You reached your protein target on ${hit} of ${days.length} logged days.`, tone: hit >= days.length * 0.7 ? 'good' : 'warn' })
  }
  for (const i of trainingInsights(sessions, lib, today).slice(0, 3)) lines.push({ text: i.text, tone: i.severity === 'positive' ? 'good' : i.severity === 'attention' ? 'warn' : '' })
  return (
    <div className="card">
      <Head icon={<Lightbulb size={16} />} title="Insights" right={<span className="tiny muted">from your logs</span>} />
      {!lines.length ? <p className="small muted">Log food for a few days or a few workouts and patterns will show here.</p> : <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 4 }}>{lines.slice(0, 4).map(l => <li key={l.text} className="small">{l.text}</li>)}</ul>}
      <button className="btn sm" onClick={() => window.dispatchEvent(new Event('open-coach'))}><Sparkles size={14} /> Ask the AI assistant</button>
    </div>
  )
}

function Goals() {
  const { today, targets, profile } = useApp()
  const entries = useEntries(today, today)
  const act = useLiveQuery(() => db.activity.get(today), [today])
  const water = useLiveQuery(() => db.water.where('date').equals(today).toArray(), [today], [])
  const from = startOfWeek(today)
  const sessions = useLiveQuery(() => db.sessions.where('date').between(from, today, true, true).toArray(), [from, today], [])
  const n = sum(entries.map(e => e.nutrients))
  const eu = profile.units.energy
  const rows: [string, number, number, string, string][] = [
    ['Calories', n.kcal, targets.calories, `${energyValue(n.kcal, eu).toLocaleString('en-GB')} / ${energyValue(targets.calories, eu).toLocaleString('en-GB')} ${energyLabel(eu)}`, 'var(--kcal)'],
    ['Protein', n.protein, targets.macros.protein, `${Math.round(n.protein)} / ${targets.macros.protein} g`, 'var(--protein)'],
    ['Steps', act?.steps ?? 0, profile.stepGoal, `${fmt(act?.steps ?? 0)} / ${fmt(profile.stepGoal)}`, 'var(--good)'],
    ['Water', water.reduce((a, w) => a + w.ml, 0), profile.waterGoalMl, `${(water.reduce((a, w) => a + w.ml, 0) / 1000).toFixed(1)} / ${(profile.waterGoalMl / 1000).toFixed(1)} L`, 'var(--water)'],
    ['Workouts this week', sessions.filter(s => s.status === 'completed').length, profile.trainingGoalPerWeek, `${sessions.filter(s => s.status === 'completed').length} / ${profile.trainingGoalPerWeek}`, 'var(--accent)'],
  ]
  return (
    <div className="card">
      <Head icon={<Target size={16} />} title="Goals" />
      <div className="stack" style={{ gap: 8 }}>
        {rows.map(([k, v, max, txt, col]) => <div key={k} className="stack" style={{ gap: 3 }}><div className="row between small"><span>{k}</span><span className="num muted">{txt}</span></div><Bar value={Math.min(v, max)} max={Math.max(1, max)} color={col} label={`${k} progress`} /></div>)}
      </div>
    </div>
  )
}

function Streaks() {
  const { today } = useApp()
  const foodDays = useLiveQuery(async () => new Set((await db.entries.orderBy('date').uniqueKeys()) as string[]), [], new Set<string>())
  const checkDays = useLiveQuery(async () => new Set((await db.wellness.toCollection().primaryKeys()) as string[]), [], new Set<string>())
  const sessionDays = useLiveQuery(async () => (await db.sessions.toArray()).filter(s => s.status === 'completed').map(s => s.date), [], [] as string[])
  const dayStreak = (set: Set<string>) => { let d = set.has(today) ? today : addDays(today, -1); let n = 0; while (set.has(d)) { n++; d = addDays(d, -1) } return n }
  const weeks = new Set(sessionDays.map(startOfWeek))
  let wk = weeks.has(startOfWeek(today)) ? startOfWeek(today) : addDays(startOfWeek(today), -7); let wn = 0
  while (weeks.has(wk)) { wn++; wk = addDays(wk, -7) }
  const items: [string, number, string][] = [['Food logged', dayStreak(foodDays), 'days'], ['Check-ins', dayStreak(checkDays), 'days'], ['Training', wn, 'weeks']]
  return (
    <div className="card">
      <Head icon={<Flame size={16} />} title="Streaks" />
      <div className="grid3 center">{items.map(([k, v, u]) => <div key={k}><div className="mid num">{v}</div><div className="tiny muted">{u}</div><div className="tiny">{k}</div></div>)}</div>
    </div>
  )
}

function WeeklySummary({ card }: WidgetProps) {
  const { today, targets, profile } = useApp()
  const last = fmtFormat(card) === 'last'
  const from = last ? addDays(startOfWeek(today), -7) : startOfWeek(today)
  const to = last ? addDays(from, 6) : today
  const entries = useEntries(from, to)
  const act = useLiveQuery(() => db.activity.where('date').between(from, to, true, true).toArray(), [from, to], [])
  const sessions = useLiveQuery(() => db.sessions.where('date').between(from, to, true, true).toArray(), [from, to], [])
  const weights = useLiveQuery(() => db.weights.where('date').between(addDays(from, -60), to, true, true).toArray(), [from, to], [])
  const days = [...new Set(entries.map(e => e.date))]
  const totals = days.map(d => sum(entries.filter(e => e.date === d).map(e => e.nutrients)))
  const avgKcal = totals.length ? totals.reduce((a, t) => a + t.kcal, 0) / totals.length : undefined
  const avgP = totals.length ? totals.reduce((a, t) => a + t.protein, 0) / totals.length : undefined
  const stepsDays = act.filter(a => a.steps != null)
  const avgSteps = stepsDays.length ? stepsDays.reduce((a, s) => a + s.steps!, 0) / stepsDays.length : undefined
  const tr = trendSeries(weights, to)
  const start = tr.filter(p => p.date < from).pop()?.trend ?? tr.find(p => p.date >= from)?.trend
  const end = tr.filter(p => p.date <= to).pop()?.trend
  const change = start != null && end != null && tr.filter(p => p.scale != null && p.date <= to).length >= 2 && tr.some(p => p.date >= from && p.scale != null) ? end - start : undefined
  const eu = profile.units.energy
  return (
    <div className="card">
      <Head icon={<NotebookPen size={16} />} title={last ? 'Last week' : 'This week'} right={<span className="tiny muted">{short(from)} – {short(to)}</span>} />
      <div className="grid2" style={{ rowGap: 10 }}>
        <div><div className="tiny muted">Average intake</div><b className="num">{avgKcal != null ? `${energyValue(avgKcal, eu).toLocaleString('en-GB')} ${energyLabel(eu)}` : '—'}</b><div className="tiny faint">{days.length} day{days.length === 1 ? '' : 's'} logged · target {energyValue(targets.calories, eu).toLocaleString('en-GB')}</div></div>
        <div><div className="tiny muted">Average protein</div><b className="num">{avgP != null ? `${Math.round(avgP)} g` : '—'}</b></div>
        <div><div className="tiny muted">Workouts</div><b className="num">{sessions.filter(s => s.status === 'completed').length}</b></div>
        <div><div className="tiny muted">Trend weight</div><b className="num">{change != null ? `${change > 0 ? '+' : change < 0 ? '−' : ''}${fmtWeight(Math.abs(change), profile.units.weight)}` : '—'}</b></div>
        <div><div className="tiny muted">Average steps</div><b className="num">{avgSteps != null ? fmt(avgSteps) : '—'}</b></div>
      </div>
    </div>
  )
}

function Notes() {
  const { prefs, setPrefs } = useApp()
  const [text, setText] = useState(prefs.dashboard.notes ?? '')
  const saved = useRef(text)
  useEffect(() => { if (prefs.dashboard.notes !== saved.current) { saved.current = prefs.dashboard.notes ?? ''; setText(saved.current) } }, [prefs.dashboard.notes])
  const save = (v: string) => { if (v === saved.current) return; saved.current = v; void setPrefs(p => ({ ...p, dashboard: { ...p.dashboard, notes: v } })) }
  useEffect(() => { const t = setTimeout(() => save(text), 800); return () => clearTimeout(t) })
  return (
    <div className="card">
      <Head icon={<NotebookPen size={16} />} title="Notes" />
      <textarea className="input" aria-label="Dashboard notes" rows={3} placeholder="A reminder, a focus for the week…" value={text} onChange={e => setText(e.target.value)} onBlur={() => save(text)} style={{ resize: 'vertical', minHeight: 70 }} />
    </div>
  )
}

export const WIDGET_COMPONENTS: Record<string, (p: WidgetProps) => ReactNode> = {
  protein: p => <Macro {...p} k="protein" />,
  carbs: p => <Macro {...p} k="carbs" />,
  fat: p => <Macro {...p} k="fat" />,
  fibre: p => <Macro {...p} k="fibre" />,
  mealdiary: p => <MealDiary {...p} />,
  weighttrend: p => <WeightTrend {...p} />,
  goal: p => <Goal {...p} />,
  progresschart: p => <ProgressChart {...p} />,
  measurements: () => <Measurements />,
  upcoming: () => <Upcoming />,
  trainweek: p => <TrainWeek {...p} />,
  recent: () => <Recent />,
  prs: () => <Prs />,
  volume: p => <Volume {...p} />,
  steps: p => <Steps {...p} />,
  distance: () => <Distance />,
  activekcal: () => <ActiveKcal />,
  cardio: () => <Cardio />,
  sleep: p => <Sleep {...p} />,
  restinghr: p => <RestingHr {...p} />,
  checkin: p => <Checkin {...p} />,
  insights: () => <Insights />,
  goals: () => <Goals />,
  streaks: () => <Streaks />,
  weeklysummary: p => <WeeklySummary {...p} />,
  notes: () => <Notes />,
}
