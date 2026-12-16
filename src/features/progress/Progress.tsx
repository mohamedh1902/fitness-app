import { Fragment, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Camera, Plus, Trash2, Activity as ActivityIcon, HeartPulse } from 'lucide-react'
import { useApp } from '../../app/ctx'
import { db, uid } from '../../db/db'
import { deleteWeight, intakeDays } from '../../db/repo'
import { addDays, dateRange, daysBetween, formatDay, type DateKey } from '../../core/dates'
import { dailyWeights, trendSeries } from '../../core/trend'
import { macroSplit, sum } from '../../core/nutrition'
import { e1rmHistory, muscleSets, sessionStats, weeklyVolumeSeries, detectPrs } from '../../core/workout'
import type { Exercise, Muscle, WorkoutSession } from '../../core/types'
import { fmtLength, fmtLoad, fmtWeight, weightFromKg, cmToIn, inToCm } from '../../core/units'
import { MUSCLE_LABEL } from '../../data/exercises'
import { Chart, Legend } from '../../ui/charts'
import { Chips, Confirm, Empty, Field, NumInput, Seg, Sheet } from '../../ui/kit'
import { CardioSheet, CheckinSheet, StepsSheet, WeightSheet } from '../sheets'

type Tab = 'weight' | 'body' | 'nutrition' | 'strength' | 'activity' | 'wellness'
type Range = '7' | '30' | '90' | '180' | '365' | 'custom'

export default function Progress() {
  const { today, prefs } = useApp()
  const [params, setParams] = useSearchParams()
  const TABS: Tab[] = ['weight', 'body', 'nutrition', 'strength', 'activity', 'wellness']
  const tab: Tab = TABS.includes(params.get('tab') as Tab) ? (params.get('tab') as Tab) : 'weight'
  const setTab = (t: Tab) => setParams({ tab: t }, { replace: true })
  const [range, setRange] = useState<Range>(() => ({ '1W': '7', '1M': '30', '3M': '90', '6M': '180', '1Y': '365' } as const)[prefs.charts.defaultRange] ?? '30')
  const [custom, setCustom] = useState({ from: addDays(today, -29), to: today })
  const from = range === 'custom' ? custom.from : addDays(today, -(Number(range) - 1))
  const to = range === 'custom' ? custom.to : today
  const p = { from, to, days: daysBetween(from, to) + 1 }
  return (
    <div className="page">
      <header className="pagehead"><h1>Progress</h1></header>
      <Chips value={tab} onChange={setTab} label="Section" options={[{ value: 'weight', label: 'Weight' }, { value: 'body', label: 'Body' }, { value: 'nutrition', label: 'Nutrition' }, { value: 'strength', label: 'Strength' }, { value: 'activity', label: 'Activity' }, { value: 'wellness', label: 'Wellness' }]} />
      <Seg value={range} onChange={setRange} label="Date range" options={[{ value: '7', label: '1W' }, { value: '30', label: '1M' }, { value: '90', label: '3M' }, { value: '180', label: '6M' }, { value: '365', label: '1Y' }, { value: 'custom', label: '…' }]} />
      {range === 'custom' && <div className="grid2"><Field label="From"><input className="input" type="date" value={custom.from} max={custom.to} onChange={e => setCustom({ ...custom, from: e.target.value })} /></Field><Field label="To"><input className="input" type="date" value={custom.to} min={custom.from} max={today} onChange={e => setCustom({ ...custom, to: e.target.value })} /></Field></div>}
      {tab === 'weight' && <WeightTab {...p} />}
      {tab === 'body' && <BodyTab {...p} />}
      {tab === 'nutrition' && <NutritionTab {...p} />}
      {tab === 'strength' && <StrengthTab {...p} />}
      {tab === 'activity' && <ActivityTab {...p} />}
      {tab === 'wellness' && <WellnessTab {...p} />}
    </div>
  )
}

interface P { from: DateKey; to: DateKey; days: number }
const short = (d: DateKey) => formatDay(d, { day: 'numeric', month: 'short' })
const idx = (from: DateKey) => (d: DateKey) => daysBetween(from, d)
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined)
function Delta({ now, prev, unit, invert, dp = 0 }: { now?: number; prev?: number; unit: string; invert?: boolean; dp?: number }) {
  const { prefs } = useApp()
  if (now == null || prev == null || prefs.charts.comparison === 'none') return null
  const d = now - prev
  const good = invert ? d < 0 : d > 0
  return <span className={`tag ${Math.abs(d) < 10 ** -dp ? '' : good ? 'good' : 'warn'}`}>{d >= 0 ? '+' : '−'}{Math.abs(d).toFixed(dp)} {unit} vs previous</span>
}

function WeightTab({ from, to, days }: P) {
  const { profile, targets, prefs } = useApp()
  const cp = prefs.charts
  const weights = useLiveQuery(() => db.weights.toArray(), [], [])
  const intake = useLiveQuery(() => intakeDays(addDays(from, -1), to), [from, to], [])
  const [sheet, setSheet] = useState(false)
  const [del, setDel] = useState<string | null>(null)
  const wu = profile.units.weight
  const series = useMemo(() => trendSeries(weights, to).filter(p => p.date >= from), [weights, from, to])
  const x = idx(from)
  const conv = (kg?: number) => (kg == null ? undefined : weightFromKg(kg, wu))
  const exp = targets.expenditure
  const expPts = exp?.series.filter(p => p.date >= from && p.date <= to) ?? []
  const prevSeries = trendSeries(weights, addDays(from, -1)).filter(p => p.date >= addDays(from, -days))
  const changeNow = series.length > 1 ? series[series.length - 1].trend - series[0].trend : undefined
  const changePrev = prevSeries.length > 1 ? prevSeries[prevSeries.length - 1].trend - prevSeries[0].trend : undefined
  const st = targets.stats
  const list = [...weights].sort((a, b) => b.at - a.at).slice(0, 30)
  const daily = dailyWeights(weights)
  const startKg = daily[0]?.kg

  return <>
    <div className="card">
      <div className="cardhead"><span className="label">Weight</span><button className="btn sm" onClick={() => setSheet(true)}><Plus size={16} /> Log</button></div>
      {series.length ? <>
        <div className="row between"><div><div className="tiny muted">Trend weight</div><div className="big num">{fmtWeight(st.trend, wu)}</div></div><div className="right"><div className="tiny muted">Change in period</div><div className="mid num">{changeNow != null ? `${changeNow > 0 ? '+' : '−'}${fmtWeight(Math.abs(changeNow), wu)}` : '—'}</div><Delta now={changeNow} prev={changePrev} unit={wu === 'kg' ? 'kg' : 'lb'} dp={1} invert={profile.goal === 'lose'} /></div></div>
        <Chart ariaLabel="Scale weight and trend weight" series={[...(cp.scaleDots || !cp.trendLine ? [{ name: 'Scale', color: 'var(--ink3)', kind: 'dots' as const, points: series.map(p => ({ x: x(p.date), y: conv(p.scale) })) }] : []), ...(cp.trendLine ? [{ name: 'Trend', color: 'var(--accent)', points: series.map(p => ({ x: x(p.date), y: conv(p.trend) })) }] : [])]} xLabel={i => short(addDays(from, i))} yFmt={v => v.toFixed(1)} target={profile.goalWeightKg ? { y: conv(profile.goalWeightKg)!, label: 'goal' } : undefined} />
        {cp.detail === 'detailed' && <Legend items={[...(cp.scaleDots || !cp.trendLine ? [{ name: 'Daily weigh-ins', color: 'var(--ink3)' }] : []), ...(cp.trendLine ? [{ name: 'Trend (smoothed)', color: 'var(--accent)' }] : [])]} />}
      </> : <Empty title="No weigh-ins yet" body="Weigh in a few times a week; the trend line separates real change from water swings." />}
    </div>
    {st.latest && <div className="card"><dl className="kv">
      <dt>Latest weigh-in</dt><dd>{fmtWeight(st.latest.kg, wu)} ({short(st.latest.date)})</dd>
      <dt>7-day average</dt><dd>{fmtWeight(st.avg7, wu)}</dd>
      <dt>30-day average</dt><dd>{fmtWeight(st.avg30, wu)}</dd>
      <dt>Rate (last 3 weeks)</dt><dd>{st.weeklyRateKg != null ? `${st.weeklyRateKg > 0 ? '+' : '−'}${fmtWeight(Math.abs(st.weeklyRateKg), wu, 2)}/wk` : 'needs 7+ days'}</dd>
      <dt>Target rate</dt><dd>{profile.rateKgPerWeek === 0 ? 'maintain' : `${profile.rateKgPerWeek > 0 ? '+' : '−'}${fmtWeight(Math.abs(profile.rateKgPerWeek), wu, 2)}/wk`}</dd>
      {profile.goalWeightKg && startKg && st.trend && <><dt>Goal progress</dt><dd>{Math.round(Math.min(1, Math.abs(startKg - st.trend) / Math.max(0.01, Math.abs(startKg - profile.goalWeightKg))) * 100)}% · {fmtWeight(Math.abs(st.trend - profile.goalWeightKg), wu)} to go</dd></>}
      <dt>Est. maintenance</dt><dd>{exp ? `${exp.estimate.toLocaleString('en-GB')} kcal` : '—'} {exp && <span className="est">{exp.confidence === 'insufficient' ? 'formula' : exp.confidence}</span>}</dd>
    </dl><p className="tiny faint">Day-to-day weight moves with water, salt, carbs, digestion and (for some) the menstrual cycle. The trend line responds slowly on purpose, so one heavy morning barely moves it.</p></div>}
    {(expPts.length > 0 || intake.length > 0) && <div className="card">
      <span className="label small muted">Intake vs estimated expenditure</span>
      <Chart ariaLabel="Calorie intake and estimated expenditure" series={[{ name: 'Intake', color: 'var(--kcal)', kind: 'bars', points: dateRange(from, to).map(d => ({ x: x(d), y: intake.find(i => i.date === d)?.kcal })) }, { name: 'Expenditure', color: 'var(--accent)', points: expPts.map(p => ({ x: x(p.date), y: p.estimate })) }]} xLabel={i => short(addDays(from, i))} />
      <Legend items={[{ name: 'Logged intake (complete days)', color: 'var(--kcal)' }, { name: 'Estimated expenditure', color: 'var(--accent)' }]} />
    </div>}
    {list.length > 0 && <><div className="section-title">Weigh-ins</div><div className="list">{list.map(w => <div key={w.id} className="li"><span className="main"><span className="title num">{fmtWeight(w.kg, wu, 1)}</span><span className="meta">{formatDay(w.date)}{w.note ? ` · ${w.note}` : ''}</span></span><button className="iconbtn" aria-label="Delete weigh-in" onClick={() => setDel(w.id)}><Trash2 size={16} /></button></div>)}</div></>}
    {sheet && <WeightSheet onClose={() => setSheet(false)} />}
    {del && <Confirm title="Delete this weigh-in?" onConfirm={() => deleteWeight(del)} onClose={() => setDel(null)} />}
  </>
}

const SITES = ['Waist', 'Chest', 'Hips', 'Arms', 'Thighs', 'Neck']
function BodyTab({ from, to }: P) {
  const { profile, today, toast } = useApp()
  const lu = profile.units.length
  const meas = useLiveQuery(() => db.measurements.toArray(), [], [])
  const photos = useLiveQuery(() => db.photos.orderBy('date').toArray(), [], [])
  const [site, setSite] = useState('Waist')
  const [adding, setAdding] = useState(false)
  const [compare, setCompare] = useState<string[]>([])
  const urls = useMemo(() => new Map(photos.map(p => [p.id, URL.createObjectURL(p.blob)])), [photos])
  const sites = [...new Set([...SITES, ...meas.map(m => m.site)])]
  const pts = meas.filter(m => m.site === site && m.date >= from && m.date <= to).sort((a, b) => (a.date < b.date ? -1 : 1))
  const x = idx(from)
  return <>
    <div className="card">
      <div className="cardhead"><span className="label">Measurements</span><button className="btn sm" onClick={() => setAdding(true)}><Plus size={16} /> Log</button></div>
      <Chips value={site} onChange={setSite} options={sites.map(s => ({ value: s, label: s }))} label="Measurement site" />
      {pts.length ? <Chart ariaLabel={`${site} measurements`} series={[{ name: site, color: 'var(--accent)', points: pts.map(m => ({ x: x(m.date), y: lu === 'in' ? cmToIn(m.cm) : m.cm })) }]} xLabel={i => short(addDays(from, i))} yFmt={v => v.toFixed(1)} /> : <p className="small muted">No {site.toLowerCase()} measurements in this period.</p>}
      {pts.length > 1 && <p className="small">Change: <b>{fmtLength(pts[pts.length - 1].cm - pts[0].cm, lu)}</b></p>}
    </div>
    <div className="card">
      <div className="cardhead"><span className="label">Progress photos</span><label className="btn sm"><Camera size={16} /> Add<input type="file" accept="image/*" hidden onChange={async e => { const f = e.target.files?.[0]; if (!f) return; await db.photos.add({ id: uid(), date: today, pose: 'front', blob: f, createdAt: Date.now() }); toast('Photo saved on this device') }} /></label></div>
      {photos.length ? <>
        <p className="tiny muted">Tap two photos to compare. Photos stay on this device.</p>
        <div className="photo-grid">{photos.map(p => <button key={p.id} style={{ padding: 0, border: compare.includes(p.id) ? '3px solid var(--accent)' : 0, borderRadius: 14, background: 'none' }} aria-pressed={compare.includes(p.id)} aria-label={`Photo from ${formatDay(p.date)}`} onClick={() => setCompare(c => (c.includes(p.id) ? c.filter(x => x !== p.id) : [...c, p.id].slice(-2)))}><img src={urls.get(p.id)} alt="" /><span className="tiny muted">{short(p.date)}</span></button>)}</div>
        {compare.length === 2 && <div className="compare">{compare.map(id => { const p = photos.find(x => x.id === id)!; return <figure key={id} style={{ margin: 0 }}><img src={urls.get(id)} alt={`Progress ${p.date}`} /><figcaption className="tiny center">{formatDay(p.date)}</figcaption></figure> })}</div>}
        {compare.length > 0 && <button className="btn sm danger" onClick={async () => { await db.photos.bulkDelete(compare); setCompare([]); toast('Photo deleted') }}>Delete selected</button>}
      </> : <p className="small muted">Photos in similar light and pose are the best way to see change the scale misses.</p>}
    </div>
    <p className="tiny faint">Body-fat percentage isn't estimated from these numbers: tape and photo estimates aren't reliable enough to present as measurements.</p>
    {adding && <MeasureSheet sites={sites} onClose={() => setAdding(false)} />}
  </>
}

function MeasureSheet({ sites, onClose }: { sites: string[]; onClose: () => void }) {
  const { profile, today, toast } = useApp()
  const lu = profile.units.length
  const [vals, setVals] = useState<Record<string, number | undefined>>({})
  const [custom, setCustom] = useState('')
  const [date, setDate] = useState(today)
  const all = custom.trim() ? [...sites, custom.trim()] : sites
  return (
    <Sheet title="Log measurements" onClose={onClose}>
      <Field label="Date"><input className="input" type="date" value={date} max={today} onChange={e => setDate(e.target.value)} /></Field>
      <div className="grid2">{all.map(s => <NumInput key={s} label={s} value={vals[s]} onChange={v => setVals({ ...vals, [s]: v })} suffix={lu} min={1} max={300} />)}</div>
      <Field label="Add another site"><input className="input" value={custom} placeholder="e.g. Calf" onChange={e => setCustom(e.target.value)} /></Field>
      <button className="btn primary block" onClick={async () => {
        const rows = Object.entries(vals).filter(([, v]) => v).map(([site, v]) => ({ id: uid(), date, site, cm: lu === 'in' ? inToCm(v!) : v! }))
        await db.measurements.bulkAdd(rows); toast(`${rows.length} measurement${rows.length === 1 ? '' : 's'} saved`); onClose()
      }}>Save</button>
    </Sheet>
  )
}

function NutritionTab({ from, to, days }: P) {
  const { targets } = useApp()
  const entries = useLiveQuery(() => db.entries.where('date').between(addDays(from, -days), to, true, true).toArray(), [from, to, days], [])
  const cur = entries.filter(e => e.date >= from)
  const prev = entries.filter(e => e.date < from)
  const byDay = (es: typeof entries) => { const m = new Map<string, typeof entries>(); for (const e of es) m.set(e.date, [...(m.get(e.date) ?? []), e]); return m }
  const dm = byDay(cur), pm = byDay(prev)
  const dayTotals = dateRange(from, to).map(d => ({ d, n: dm.has(d) ? sum(dm.get(d)!.map(e => e.nutrients)) : undefined }))
  const logged = dayTotals.filter(t => t.n)
  const a = (k: 'kcal' | 'protein' | 'fibre' | 'carbs' | 'fat') => avg(logged.map(t => t.n![k] ?? 0))
  const pa = (k: 'kcal' | 'protein') => avg([...pm.values()].map(es => sum(es.map(e => e.nutrients))[k]))
  const total = sum(cur.map(e => e.nutrients))
  const split = macroSplit(total)
  const within = logged.filter(t => Math.abs(t.n!.kcal - targets.calories) <= targets.calories * 0.1).length
  const freq = new Map<string, number>()
  for (const e of cur) if (e.source !== 'quick') freq.set(e.name, (freq.get(e.name) ?? 0) + 1)
  const top = [...freq.entries()].sort((x, y) => y[1] - x[1]).slice(0, 8)
  const micros = new Map<string, number>()
  for (const t of logged) for (const [k, v] of Object.entries(t.n!.micros ?? {})) micros.set(k, (micros.get(k) ?? 0) + v)
  const x = idx(from)
  if (!logged.length) return <Empty title="No food logged in this period" body="Your averages, macro split and consistency appear here." />
  return <>
    <div className="grid2">
      <div className="card"><div className="tiny muted">Avg calories</div><div className="mid num">{Math.round(a('kcal')!)}</div><Delta now={a('kcal')} prev={pa('kcal')} unit="kcal" /></div>
      <div className="card"><div className="tiny muted">Avg protein</div><div className="mid num">{Math.round(a('protein')!)} g</div><Delta now={a('protein')} prev={pa('protein')} unit="g" /></div>
    </div>
    <div className="card">
      <span className="label small muted">Daily calories</span>
      <Chart ariaLabel="Daily calories" series={[{ name: 'kcal', color: 'var(--kcal)', kind: 'bars', points: dayTotals.map(t => ({ x: x(t.d), y: t.n?.kcal })) }]} target={{ y: targets.calories, label: 'target' }} xLabel={i => short(addDays(from, i))} />
    </div>
    <div className="card">
      <span className="label small muted">Protein per day (g)</span>
      <Chart ariaLabel="Daily protein" series={[{ name: 'protein', color: 'var(--protein)', kind: 'bars', points: dayTotals.map(t => ({ x: x(t.d), y: t.n?.protein })) }]} target={{ y: targets.macros.protein, label: 'target' }} xLabel={i => short(addDays(from, i))} />
    </div>
    <div className="card">
      <span className="label small muted">Macro split (share of calories)</span>
      <div className="bar" style={{ height: 14, display: 'flex' }} role="img" aria-label={`Protein ${Math.round(split.protein * 100)}%, carbs ${Math.round(split.carbs * 100)}%, fat ${Math.round(split.fat * 100)}%`}>
        <i style={{ width: `${split.protein * 100}%`, ['--c' as string]: 'var(--protein)', borderRadius: 0 }} /><i style={{ width: `${split.carbs * 100}%`, ['--c' as string]: 'var(--carbs)', borderRadius: 0 }} /><i style={{ width: `${split.fat * 100}%`, ['--c' as string]: 'var(--fat)', borderRadius: 0 }} />
      </div>
      <Legend items={[{ name: `Protein ${Math.round(split.protein * 100)}%`, color: 'var(--protein)' }, { name: `Carbs ${Math.round(split.carbs * 100)}%`, color: 'var(--carbs)' }, { name: `Fat ${Math.round(split.fat * 100)}%`, color: 'var(--fat)' }]} />
      <dl className="kv"><dt>Avg carbs / fat</dt><dd>{Math.round(a('carbs')!)} g / {Math.round(a('fat')!)} g</dd><dt>Avg fibre</dt><dd>{Math.round(a('fibre') ?? 0)} g (target {targets.macros.fibre} g)</dd><dt>Days logged</dt><dd>{logged.length} of {days}</dd><dt>Days within ±10% of target</dt><dd>{within} of {logged.length}</dd></dl>
    </div>
    {top.length > 0 && <div className="card"><span className="label small muted">Most logged foods</span>{top.map(([n, c]) => <div key={n} className="row between small"><span>{n}</span><span className="num muted">{c}×</span></div>)}</div>}
    {micros.size > 0 && <div className="card"><span className="label small muted">Micronutrients (daily average, where product data includes them)</span><dl className="kv">{[...micros.entries()].map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd>{(v / logged.length).toFixed(1)} mg</dd></Fragment>)}</dl><p className="tiny faint">Many products don't list micronutrients, so these are lower bounds.</p></div>}
  </>
}

function StrengthTab({ from, to, days }: P) {
  const { profile, today, prefs } = useApp()
  const lib = useLiveQuery(async () => new Map((await db.exercises.toArray()).map(e => [e.id, e])), [], new Map<string, Exercise>())
  const sessions = useLiveQuery(() => db.sessions.where('status').equals('completed').toArray(), [], [] as WorkoutSession[])
  const used = [...new Set(sessions.flatMap(s => s.exercises.map(e => e.exerciseId)))].filter(id => lib.has(id) && lib.get(id)!.equipment !== 'cardio')
  const [ex, setEx] = useState<string>('')
  const exId = ex || used[0]
  const inRange = sessions.filter(s => s.date >= from && s.date <= to)
  const prevRange = sessions.filter(s => s.date >= addDays(from, -days) && s.date < from)
  const hist = exId ? e1rmHistory(exId, inRange) : []
  const weeks = weeklyVolumeSeries(sessions, lib, Math.max(2, Math.ceil(days / 7)), to)
  const ms = muscleSets(sessions, lib, addDays(today, -6), today)
  const wu = profile.units.weight
  const vol = (ss: WorkoutSession[]) => ss.reduce((a, s) => a + sessionStats(s, lib).volume, 0)
  const prs = inRange.flatMap(s => detectPrs(s, sessions).map(p => ({ ...p, date: s.date })))
  if (!sessions.length) return <Empty title="No workouts logged yet" body="Strength trends, personal records and muscle volume appear after your first sessions." />
  return <>
    <div className="grid2">
      <div className="card"><div className="tiny muted">Workouts</div><div className="mid num">{inRange.length}</div><Delta now={inRange.length} prev={prevRange.length} unit="" /></div>
      <div className="card"><div className="tiny muted">Volume</div><div className="mid num">{(vol(inRange) / 1000).toFixed(1)}t</div><Delta now={vol(inRange) / 1000} prev={vol(prevRange) / 1000} unit="t" dp={1} /></div>
    </div>
    <div className="card">
      <span className="label small muted">Weekly volume (kg) and sessions</span>
      <Chart ariaLabel="Weekly volume" height={150} series={[{ name: 'Volume', color: 'var(--accent)', kind: prefs.charts.volumeChart === 'line' ? undefined : 'bars', points: weeks.map((w, i) => ({ x: i, y: w.volume })) }]} xLabel={i => short(weeks[i].week)} yFmt={v => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v)))} />
    </div>
    {used.length > 0 && <div className="card">
      <Field label="Exercise"><select className="input" value={exId} onChange={e => setEx(e.target.value)}>{used.map(id => <option key={id} value={id}>{lib.get(id)?.name}</option>)}</select></Field>
      {hist.length ? <Chart ariaLabel="Estimated one rep max" series={[{ name: 'e1RM', color: 'var(--accent)', points: hist.map((h, i) => ({ x: i, y: h.e1rm || undefined })) }, { name: 'Top set', color: 'var(--ink3)', kind: 'dots', points: hist.map((h, i) => ({ x: i, y: h.topKg || undefined })) }]} xLabel={i => short(hist[i].date)} yFmt={v => fmtLoad(Math.round(v), wu)} /> : <p className="small muted">Not trained in this period.</p>}
      <Legend items={[{ name: 'Estimated 1RM', color: 'var(--accent)' }, { name: 'Heaviest set', color: 'var(--ink3)' }]} />
    </div>}
    <div className="card">
      <span className="label small muted">Hard sets per muscle, last 7 days</span>
      {[...ms.entries()].filter(([m]) => m !== 'cardio').sort((a, b) => b[1] - a[1]).map(([m, v]) => (
        <div key={m} className="stack" style={{ gap: 3 }}><div className="row between small"><span>{MUSCLE_LABEL[m as Muscle]}</span><span className="num muted">{v}</span></div><div className="bar"><i style={{ width: `${Math.min(100, (v / 20) * 100)}%`, ['--c' as string]: v < 6 ? 'var(--warn)' : 'var(--accent)' }} /></div></div>
      ))}
      <p className="tiny faint">Secondary muscles count as half a set. Roughly 10–20 hard sets per muscle per week suits most people building muscle.</p>
    </div>
    {prs.length > 0 && <div className="card"><span className="label small muted">Records in this period</span>{prs.slice(-12).reverse().map((p, i) => <div key={i} className="row between small"><span>{lib.get(p.exerciseId)?.name}</span><span className="muted">{p.label}</span></div>)}</div>}
  </>
}

function ActivityTab({ from, to, days }: P) {
  const { profile } = useApp()
  const act = useLiveQuery(() => db.activity.where('date').between(addDays(from, -days), to, true, true).toArray(), [from, to, days], [])
  const cardio = useLiveQuery(() => db.cardio.where('date').between(from, to, true, true).reverse().sortBy('date'), [from, to], [])
  const [sheet, setSheet] = useState<'steps' | 'cardio' | null>(null)
  const x = idx(from)
  const cur = act.filter(a => a.date >= from), prev = act.filter(a => a.date < from)
  const aSteps = avg(cur.map(a => a.steps ?? 0).filter(Boolean)), pSteps = avg(prev.map(a => a.steps ?? 0).filter(Boolean))
  const goalDays = cur.filter(a => (a.steps ?? 0) >= profile.stepGoal).length
  return <>
    <div className="row"><button className="btn sm grow" onClick={() => setSheet('steps')}><ActivityIcon size={16} /> Log steps</button><button className="btn sm grow" onClick={() => setSheet('cardio')}><Plus size={16} /> Log cardio</button></div>
    <div className="grid2">
      <div className="card"><div className="tiny muted">Avg steps</div><div className="mid num">{aSteps ? Math.round(aSteps).toLocaleString('en-GB') : '—'}</div><Delta now={aSteps} prev={pSteps} unit="" /></div>
      <div className="card"><div className="tiny muted">Step goal hit</div><div className="mid num">{goalDays}/{cur.length || 0}</div><span className="tiny muted">days with data</span></div>
    </div>
    <div className="card"><span className="label small muted">Steps</span><Chart ariaLabel="Daily steps" series={[{ name: 'Steps', color: 'var(--good)', kind: 'bars', points: dateRange(from, to).map(d => ({ x: x(d), y: cur.find(a => a.date === d)?.steps })) }]} target={{ y: profile.stepGoal, label: 'goal' }} xLabel={i => short(addDays(from, i))} yFmt={v => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))} /></div>
    <div className="card"><span className="label small muted">Cardio</span>
      {cardio.length ? cardio.map(c => <div key={c.id} className="row between small"><span>{formatDay(c.date)} · {c.type}</span><span className="num muted">{c.durationMin} min{c.distanceKm ? ` · ${c.distanceKm} km` : ''}{c.kcal ? ` · ${c.kcal} kcal` : ''}</span></div>) : <p className="small muted">No cardio logged in this period.</p>}
      <p className="tiny muted">Total: {cardio.reduce((a, c) => a + c.durationMin, 0)} min · {cardio.reduce((a, c) => a + (c.distanceKm ?? 0), 0).toFixed(1)} km</p>
    </div>
    <p className="tiny faint">Apple Health, Apple Watch and Google Health Connect import need the native app build (see You → Integrations). Imported sessions carry their source ID, so they're never counted twice.</p>
    {sheet === 'steps' && <StepsSheet onClose={() => setSheet(null)} />}
    {sheet === 'cardio' && <CardioSheet onClose={() => setSheet(null)} />}
  </>
}

function WellnessTab({ from, to, days }: P) {
  const rows = useLiveQuery(() => db.wellness.where('date').between(addDays(from, -days), to, true, true).toArray(), [from, to, days], [])
  const [sheet, setSheet] = useState(false)
  const x = idx(from)
  const cur = rows.filter(r => r.date >= from), prev = rows.filter(r => r.date < from)
  const s = (k: 'sleepHours' | 'restingHr' | 'energy' | 'fatigue' | 'stress', rs = cur) => avg(rs.map(r => r[k]).filter((v): v is number => v != null))
  return <>
    <button className="btn block" onClick={() => setSheet(true)}><HeartPulse size={18} /> Today's check-in</button>
    {!cur.length ? <Empty title="No check-ins in this period" body="A 30-second daily check-in builds your personal baseline for sleep, heart rate and energy." /> : <>
      <div className="grid2">
        <div className="card"><div className="tiny muted">Avg sleep</div><div className="mid num">{s('sleepHours')?.toFixed(1) ?? '—'} h</div><Delta now={s('sleepHours')} prev={s('sleepHours', prev)} unit="h" dp={1} /></div>
        <div className="card"><div className="tiny muted">Avg resting HR</div><div className="mid num">{s('restingHr') ? Math.round(s('restingHr')!) : '—'}</div><Delta now={s('restingHr')} prev={s('restingHr', prev)} unit="bpm" invert /></div>
      </div>
      <div className="card"><span className="label small muted">Sleep (hours)</span><Chart ariaLabel="Sleep hours" series={[{ name: 'Sleep', color: 'var(--fat)', kind: 'bars', points: dateRange(from, to).map(d => ({ x: x(d), y: cur.find(r => r.date === d)?.sleepHours })) }]} xLabel={i => short(addDays(from, i))} yFmt={v => v.toFixed(0)} /></div>
      <div className="card"><span className="label small muted">Energy, stress and fatigue (1–5)</span><Chart ariaLabel="Energy, stress and fatigue" series={[{ name: 'Energy', color: 'var(--good)', points: dateRange(from, to).map(d => ({ x: x(d), y: cur.find(r => r.date === d)?.energy })) }, { name: 'Stress', color: 'var(--bad)', points: dateRange(from, to).map(d => ({ x: x(d), y: cur.find(r => r.date === d)?.stress })) }, { name: 'Fatigue', color: 'var(--carbs)', points: dateRange(from, to).map(d => ({ x: x(d), y: cur.find(r => r.date === d)?.fatigue })) }]} xLabel={i => short(addDays(from, i))} yFmt={v => v.toFixed(0)} /><Legend items={[{ name: 'Energy', color: 'var(--good)' }, { name: 'Stress', color: 'var(--bad)' }, { name: 'Fatigue', color: 'var(--carbs)' }]} /></div>
      {cur.some(r => r.restingHr) && <div className="card"><span className="label small muted">Resting heart rate</span><Chart ariaLabel="Resting heart rate" series={[{ name: 'RHR', color: 'var(--protein)', points: dateRange(from, to).map(d => ({ x: x(d), y: cur.find(r => r.date === d)?.restingHr })) }]} xLabel={i => short(addDays(from, i))} /></div>}
    </>}
    <p className="tiny faint">Wellness trends are self-reported estimates, not clinical measurements, and aren't used to diagnose anything.</p>
    {sheet && <CheckinSheet onClose={() => setSheet(false)} />}
  </>
}
