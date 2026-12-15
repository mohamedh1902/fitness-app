import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Activity, Droplet, Dumbbell, HeartPulse, Moon, Plus, Scale, Settings2, Footprints, Minus } from 'lucide-react'
import { useApp } from '../app/ctx'
import { db } from '../db/db'
import { startWorkout } from '../db/repo'
import { sum } from '../core/nutrition'
import { addDays, formatDay, weekday } from '../core/dates'
import { energyLabel, energyValue, fmtWeight } from '../core/units'
import { readiness } from '../core/wellness'
import { Bar, MacroBar, Ring } from '../ui/kit'
import { CheckinSheet, StepsSheet, WeightSheet, useWater } from './sheets'

export function Home() {
  const { profile, today, targets, settings } = useApp()
  const nav = useNavigate()
  const [sheet, setSheet] = useState<'weight' | 'steps' | 'checkin' | null>(null)
  const entries = useLiveQuery(() => db.entries.where('date').equals(today).toArray(), [today], [])
  const activity = useLiveQuery(() => db.activity.get(today), [today])
  const cardio = useLiveQuery(() => db.cardio.where('date').equals(today).toArray(), [today], [])
  const checkins = useLiveQuery(() => db.wellness.where('date').between(addDays(today, -15), today, true, true).toArray(), [today], [])
  const programme = useLiveQuery(() => db.programmes.filter(p => p.active).first())
  const todaysTplId = programme?.schedule[weekday(today)]
  const tpl = useLiveQuery(() => (todaysTplId ? db.templates.get(todaysTplId) : undefined), [todaysTplId])
  const sessionsToday = useLiveQuery(() => db.sessions.where('date').equals(today).toArray(), [today], [])
  const water = useWater({ date: today })
  const firstW = useLiveQuery(() => db.weights.orderBy('date').first())

  const n = sum(entries.map(e => e.nutrients))
  const m = targets.macros
  const kcalTarget = targets.calories
  const remaining = kcalTarget - n.kcal
  const eu = profile.units.energy
  const w = targets.stats
  const ready = readiness(today, checkins)
  const todayCheckin = checkins.find(c => c.date === today)
  const done = sessionsToday.filter(s => s.status === 'completed')
  const exerciseMin = cardio.reduce((a, c) => a + c.durationMin, 0) + done.reduce((a, s) => a + (s.endedAt ? (s.endedAt - s.startedAt) / 60000 : 0), 0)

  // Smart summary: facts only, from logged data
  const lines: string[] = []
  if (entries.length) {
    lines.push(`You've had ${Math.round(n.protein)} g of your ${m.protein} g protein target.`)
    lines.push(remaining >= 0 ? `${energyValue(remaining, eu).toLocaleString('en-GB')} ${energyLabel(eu)} remaining today.` : `${energyValue(-remaining, eu).toLocaleString('en-GB')} ${energyLabel(eu)} over today's target.`)
  } else lines.push('Nothing logged yet today.')
  if (w.weekChangeKg != null) lines.push(`Trend weight ${w.weekChangeKg <= 0 ? 'down' : 'up'} ${fmtWeight(Math.abs(w.weekChangeKg), profile.units.weight, 1)} this week.`)
  if (activity?.steps != null) lines.push(`${activity.steps.toLocaleString('en-GB')} of ${profile.stepGoal.toLocaleString('en-GB')} steps.`)
  if (tpl && !done.length) lines.push(`${tpl.name} is scheduled today.`)
  if (done.length) lines.push(`Trained today: ${done.map(s => s.name).join(', ')}.`)

  const cards: Record<string, React.ReactNode> = {
    summary: (
      <div className="card" key="summary">
        <div className="cardhead"><span className="label">Today</span><span className="tiny faint">{formatDay(today, { weekday: 'long', day: 'numeric', month: 'long' })}</span></div>
        <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 4 }}>{lines.map(l => <li key={l}>{l}</li>)}</ul>
        {targets.missing.length > 0 && <button className="note warn" style={{ textAlign: 'left', border: 0 }} onClick={() => nav('/profile/targets')}>Add your {targets.missing.join(', ')} to personalise targets.</button>}
      </div>
    ),
    nutrition: (
      <button className="card tap" key="nutrition" onClick={() => nav('/food')} aria-label="Open food diary">
        <div className="cardhead"><span className="label">Calories</span><span className="tag">{energyValue(kcalTarget, eu).toLocaleString('en-GB')} {energyLabel(eu)} target</span></div>
        <div className="row" style={{ gap: 18 }}>
          <Ring value={n.kcal} max={kcalTarget} color="var(--kcal)" size={124} label={`${Math.round(n.kcal)} of ${kcalTarget} calories eaten`}>
            <div className="mid num">{energyValue(Math.abs(remaining), eu).toLocaleString('en-GB')}</div>
            <div className="tiny muted">{remaining >= 0 ? 'left' : 'over'}</div>
          </Ring>
          <div className="stack grow">
            <div><div className="tiny muted">Eaten</div><div className="mid num">{energyValue(n.kcal, eu).toLocaleString('en-GB')}</div></div>
            <div><div className="tiny muted">Fibre</div><div className="num"><b>{Math.round(n.fibre ?? 0)}</b> / {m.fibre} g</div></div>
          </div>
        </div>
      </button>
    ),
    macros: (
      <button className="card tap" key="macros" onClick={() => nav('/food')} aria-label="Open food diary">
        <MacroBar name="Protein" value={n.protein} target={m.protein} color="var(--protein)" />
        <MacroBar name="Carbs" value={n.carbs} target={m.carbs} color="var(--carbs)" />
        <MacroBar name="Fat" value={n.fat} target={m.fat} color="var(--fat)" />
      </button>
    ),
    water: (
      <div className="card" key="water">
        <div className="cardhead"><span className="label"><Droplet size={16} color="var(--water)" /> Water</span><span className="num small muted">{+(water.total / 1000).toFixed(2)} / {+(water.goal / 1000).toFixed(2)} L</span></div>
        <Bar value={water.total} max={water.goal} color="var(--water)" label="Water intake" />
        <div className="row">
          <button className="btn sm" onClick={() => water.add(-250)} aria-label="Remove 250 ml" disabled={water.total < 250}><Minus size={16} /></button>
          <button className="btn sm grow" onClick={() => water.add(250)}>+ Glass 250 ml</button>
          <button className="btn sm grow" onClick={() => water.add(500)}>+ Bottle 500 ml</button>
        </div>
      </div>
    ),
    weight: (
      <div className="card" key="weight">
        <div className="cardhead"><button className="label" style={{ background: 'none', border: 0, padding: 0 }} onClick={() => nav('/progress')}><Scale size={16} /> Weight</button><button className="btn sm" onClick={() => setSheet('weight')}><Plus size={16} /> Log</button></div>
        {w.latest ? (
          <button className="grid3" style={{ background: 'none', border: 0, padding: 0, textAlign: 'left' }} onClick={() => nav('/progress')}>
            <div><div className="tiny muted">Trend</div><div className="mid num">{fmtWeight(w.trend, profile.units.weight)}</div></div>
            <div><div className="tiny muted">7-day avg</div><div className="num"><b>{fmtWeight(w.avg7, profile.units.weight)}</b></div></div>
            <div><div className="tiny muted">This week</div><div className="num"><b>{w.weekChangeKg != null ? `${w.weekChangeKg > 0 ? '+' : w.weekChangeKg < 0 ? '−' : ''}${fmtWeight(Math.abs(w.weekChangeKg), profile.units.weight)}` : '—'}</b></div></div>
          </button>
        ) : <p className="muted small">Log your weight to start a trend.</p>}
        {w.trend != null && profile.goalWeightKg != null && targets.stats.daysOfData > 0 && (() => {
          const startKg = firstW?.kg ?? w.trend
          const total = Math.abs(startKg - profile.goalWeightKg)
          const doneKg = Math.abs(startKg - w.trend)
          const pct = total > 0 ? Math.min(1, doneKg / total) : 1
          return <div className="stack"><Bar value={pct} max={1} label="Progress to goal weight" /><span className="tiny muted">Goal {fmtWeight(profile.goalWeightKg, profile.units.weight)} · {Math.round(pct * 100)}% of the way</span></div>
        })()}
      </div>
    ),
    workout: (
      <div className="card" key="workout">
        <div className="cardhead"><span className="label"><Dumbbell size={16} /> Training</span><button className="btn sm" onClick={() => nav('/workout')}>Plan</button></div>
        {done.length ? <p><b>Done:</b> {done.map(s => s.name).join(', ')}</p>
          : tpl ? <div className="row between"><div><div className="tiny muted">Scheduled</div><h3>{tpl.name}</h3><span className="small muted">{tpl.exercises.length} exercises</span></div><button className="btn primary" onClick={async () => { await startWorkout(tpl, today); nav('/live') }}>Start</button></div>
          : <div className="row between"><span className="muted small">{programme ? 'Rest day in your programme.' : 'No programme scheduled.'}</span><button className="btn" onClick={async () => { await startWorkout(undefined, today); nav('/live') }}>Quick start</button></div>}
      </div>
    ),
    activity: (
      <button className="card tap" key="activity" onClick={() => setSheet('steps')} aria-label="Edit today's activity">
        <div className="cardhead"><span className="label"><Footprints size={16} /> Activity</span><span className="tag">manual entry</span></div>
        <div className="row" style={{ gap: 16 }}>
          <Ring value={activity?.steps ?? 0} max={profile.stepGoal} size={72} stroke={8} color="var(--good)" label="Steps progress"><Activity size={18} /></Ring>
          <div className="grid3 grow">
            <div><div className="tiny muted">Steps</div><div className="num"><b>{activity?.steps?.toLocaleString('en-GB') ?? '—'}</b></div></div>
            <div><div className="tiny muted">Exercise</div><div className="num"><b>{Math.round(exerciseMin)} min</b></div></div>
            <div><div className="tiny muted">Distance</div><div className="num"><b>{activity?.distanceKm != null ? `${activity.distanceKm} km` : '—'}</b></div></div>
          </div>
        </div>
        {targets.expenditure && <span className="tiny muted">Estimated total expenditure: <b>{targets.expenditure.estimate.toLocaleString('en-GB')} kcal/day</b> ({targets.expenditure.confidence === 'insufficient' ? 'starting estimate' : `${targets.expenditure.confidence} confidence`}){activity?.activeKcal != null && ` · active energy from watch ${activity.activeKcal} kcal`}</span>}
      </button>
    ),
    wellness: (
      <button className="card tap" key="wellness" onClick={() => setSheet('checkin')} aria-label="Daily wellness check-in">
        <div className="cardhead"><span className="label"><HeartPulse size={16} /> Recovery</span>{ready.score != null && <span className="tag">estimate</span>}</div>
        {!todayCheckin ? <div className="row between"><span className="muted small">How are you today? 30-second check-in.</span><span className="btn sm primary">Check in</span></div> : (
          <div className="row" style={{ gap: 16 }}>
            {ready.score != null && <Ring value={ready.score} max={100} size={72} stroke={8} color={ready.score >= 70 ? 'var(--good)' : ready.score >= 45 ? 'var(--warn)' : 'var(--bad)'} label={`Readiness ${ready.score}`}><b className="num">{ready.score}</b></Ring>}
            <div className="stack grow">
              <b>{ready.label}</b>
              <span className="small muted row" style={{ gap: 10 }}>{todayCheckin.sleepHours != null && <span className="row" style={{ gap: 4 }}><Moon size={14} />{todayCheckin.sleepHours} h</span>}{todayCheckin.restingHr != null && <span>{todayCheckin.restingHr} bpm</span>}</span>
              {ready.notes.slice(0, 2).map(t => <span key={t} className="tiny muted">{t}</span>)}
            </div>
          </div>
        )}
      </button>
    ),
  }

  return (
    <div className="page">
      <header className="pagehead">
        <div><h1>{greeting()}{profile.name ? `, ${profile.name}` : ''}</h1></div>
        <button className="iconbtn" aria-label="Customise dashboard" onClick={() => nav('/profile/dashboard')}><Settings2 size={20} /></button>
      </header>
      {settings.dashboardCards.filter(c => c.visible).map(c => cards[c.id])}
      {sheet === 'weight' && <WeightSheet onClose={() => setSheet(null)} />}
      {sheet === 'steps' && <StepsSheet onClose={() => setSheet(null)} />}
      {sheet === 'checkin' && <CheckinSheet onClose={() => setSheet(null)} />}
    </div>
  )
}

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}
