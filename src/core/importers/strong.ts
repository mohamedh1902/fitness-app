// Strong app CSV export (Settings → Export data → CSV in the Strong app).
// Known columns: Date, Workout Name, Duration, Exercise Name, Set Order, Weight, Reps, Distance, Seconds,
// Notes, Workout Notes, RPE; older exports may add Weight Unit / Distance Unit, and some locales use ';'.
// Set Order may be a number or W (warm-up), D (drop set), F (failure); "Rest Timer" rows are skipped.
// Strong doesn't publish a formal spec, so the parser accepts variations and reports anything it skips.
import { col, num, parseCsv } from '../csv'
import type { Exercise, SetType } from '../types'

export interface StrongSet { type: SetType; weight: number; unit?: 'kg' | 'lb'; reps: number; distance?: number; seconds?: number; rpe?: number; note?: string; /** logged with no weight, reps, distance or time */ empty?: boolean }
export interface StrongExercise { name: string; sets: StrongSet[]; /** from the Rest Timer rows that follow its sets */ restSec?: number }
export interface StrongWorkout { key: string; name: string; date: string; time: string; startedAt: number; durationMin?: number; notes?: string; exercises: StrongExercise[] }
export interface StrongParse {
  workouts: StrongWorkout[]
  /** every workout as logged, including empty sets (used to rebuild routines; history import uses `workouts`) */
  allWorkouts: StrongWorkout[]
  exerciseNames: string[]
  unit: 'kg' | 'lb' | 'unknown' // from a Weight Unit column, if present
  counts: { workouts: number; exercises: number; sets: number; rows: number }
  skipped: { restTimers: number; distanceOrTimeSets: number; badRows: number; emptySets: number }
  issues: string[]
}

const pad = (n: number) => String(n).padStart(2, '0')

/** 2023-05-14 18:32:10 | 2023-05-14 18:32 | 2023-05-14T18:32:10 | 14/05/2023 18:32 | 05/14/2023 6:32 PM */
export function parseStrongDate(v: string): { date: string; time: string; ts: number } | undefined {
  const t = v.trim()
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/)
  let y: number, mo: number, d: number, h = 0, mi = 0, s = 0
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; h = +(m[4] ?? 0); mi = +(m[5] ?? 0); s = +(m[6] ?? 0) }
  else {
    m = t.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?)?/i)
    if (!m) return undefined
    // dd/mm/yyyy unless the first part can only be a month-day ordering (second part > 12)
    const a = +m[1], b = +m[2]
    if (b > 12) { mo = a; d = b } else { d = a; mo = b }
    y = +m[3]; h = +(m[4] ?? 0); mi = +(m[5] ?? 0); s = +(m[6] ?? 0)
    if (m[7]) { const pm = m[7].toUpperCase() === 'PM'; if (pm && h < 12) h += 12; if (!pm && h === 12) h = 0 }
  }
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return undefined
  return { date: `${y}-${pad(mo)}-${pad(d)}`, time: `${pad(h)}:${pad(mi)}`, ts: new Date(y, mo - 1, d, h, mi, s).getTime() }
}

/** "1h 5m", "45m", "1:05:00", "3900" (seconds) → minutes */
export function parseDuration(v: string | undefined): number | undefined {
  if (!v?.trim()) return undefined
  const t = v.trim()
  const hm = t.match(/(?:(\d+)\s*h)?\s*(?:(\d+)\s*m(?:in)?)?\s*(?:(\d+)\s*s)?/i)
  if (hm && (hm[1] || hm[2] || hm[3])) return (+(hm[1] ?? 0)) * 60 + +(hm[2] ?? 0) + Math.round(+(hm[3] ?? 0) / 60)
  const c = t.split(':').map(Number)
  if (c.length >= 2 && c.every(Number.isFinite)) return c.length === 3 ? c[0] * 60 + c[1] : c[0]
  const n = num(t)
  return n != null ? Math.round(n / 60) : undefined
}

export function parseStrong(text: string): StrongParse {
  const { headers, rows } = parseCsv(text)
  const C = {
    date: col(headers, 'Date'), name: col(headers, 'Workout Name', 'Workout'), dur: col(headers, 'Duration', 'Workout Duration'),
    ex: col(headers, 'Exercise Name', 'Exercise'), order: col(headers, 'Set Order', 'Set'), w: col(headers, 'Weight', 'Weight (kg)', 'Weight (lb)', 'Weight (lbs)'),
    reps: col(headers, 'Reps'), dist: col(headers, 'Distance'), sec: col(headers, 'Seconds', 'Duration (s)'), notes: col(headers, 'Notes'),
    wnotes: col(headers, 'Workout Notes'), rpe: col(headers, 'RPE'), unit: col(headers, 'Weight Unit'),
  }
  const issues: string[] = []
  if (!C.date || !C.ex || !C.w || !C.reps) {
    return { workouts: [], allWorkouts: [], exerciseNames: [], unit: 'unknown', counts: { workouts: 0, exercises: 0, sets: 0, rows: rows.length }, skipped: { restTimers: 0, distanceOrTimeSets: 0, badRows: rows.length, emptySets: 0 }, issues: ['This doesn\'t look like a Strong export: it needs Date, Exercise Name, Weight and Reps columns.'] }
  }
  const headerUnit = /\(lbs?\)/i.test(C.w) ? 'lb' : /\(kg\)/i.test(C.w) ? 'kg' : undefined
  const units = new Set<string>()
  const skipped = { restTimers: 0, distanceOrTimeSets: 0, badRows: 0, emptySets: 0 }
  const byKey = new Map<string, StrongWorkout>()
  for (const r of rows) {
    const order = (r[C.order ?? ''] ?? '').trim()
    if (/rest\s*timer/i.test(order) || /rest\s*timer/i.test(r[C.ex] ?? '')) {
      skipped.restTimers++
      // a rest timer row belongs to the exercise it follows: keep its length for routines
      const when = parseStrongDate(r[C.date] ?? ''), exName = (r[C.ex] ?? '').trim(), secs = num(r[C.sec ?? ''])
      const w = when && byKey.get(`${when.date} ${when.time}|${(r[C.name ?? ''] ?? '').trim() || 'Workout'}`)
      const ex = w?.exercises.find(e => e.name === exName)
      if (ex && secs && secs > 0) ex.restSec = Math.round(secs)
      continue
    }
    const when = parseStrongDate(r[C.date] ?? '')
    const exName = (r[C.ex] ?? '').trim()
    if (!when || !exName) { skipped.badRows++; continue }
    const wName = (r[C.name ?? ''] ?? '').trim() || 'Workout'
    const key = `${when.date} ${when.time}|${wName}`
    let w = byKey.get(key)
    if (!w) {
      w = { key, name: wName, date: when.date, time: when.time, startedAt: when.ts, durationMin: parseDuration(r[C.dur ?? '']), notes: (r[C.wnotes ?? ''] ?? '').trim() || undefined, exercises: [] }
      byKey.set(key, w)
    }
    let ex = w.exercises[w.exercises.length - 1]
    if (!ex || ex.name !== exName) { ex = w.exercises.find(e => e.name === exName) ?? { name: exName, sets: [] }; if (!w.exercises.includes(ex)) w.exercises.push(ex) }
    const weight = num(r[C.w]) ?? 0, reps = num(r[C.reps]) ?? 0
    const distance = num(r[C.dist ?? '']), seconds = num(r[C.sec ?? ''])
    const rowUnit = C.unit && r[C.unit] ? (/lb/i.test(r[C.unit]) ? 'lb' : 'kg') : undefined
    if (rowUnit) units.add(rowUnit)
    const type: SetType = /^w/i.test(order) ? 'warmup' : /^d/i.test(order) ? 'drop' : /^f/i.test(order) ? 'failure' : 'working'
    if (!reps && !weight) {
      if ((distance ?? 0) > 0 || (seconds ?? 0) > 0) skipped.distanceOrTimeSets++
      else { skipped.emptySets++; ex.sets.push({ type, weight: 0, reps: 0, empty: true, note: (r[C.notes ?? ''] ?? '').trim() || undefined }) }
      continue
    }
    ex.sets.push({ type, weight, unit: rowUnit, reps: Math.round(reps), distance, seconds, rpe: num(r[C.rpe ?? '']), note: (r[C.notes ?? ''] ?? '').trim() || undefined })
  }
  const allWorkouts = [...byKey.values()].sort((a, b) => a.startedAt - b.startedAt)
  // history keeps only sets that were actually logged
  const workouts = allWorkouts.map(w => ({ ...w, exercises: w.exercises.map(e => ({ ...e, sets: e.sets.filter(s => !s.empty) })).filter(e => e.sets.length) })).filter(w => w.exercises.length)
  const unit = units.size === 1 ? ([...units][0] === 'lb' ? 'lb' : 'kg') : headerUnit ?? 'unknown'
  if (units.size > 1) issues.push('The file mixes kg and lb. Each set is converted using its own unit.')
  if (skipped.distanceOrTimeSets) issues.push(`${skipped.distanceOrTimeSets} distance or timed ${skipped.distanceOrTimeSets === 1 ? 'set' : 'sets'} (cardio, planks) ${skipped.distanceOrTimeSets === 1 ? 'isn\'t' : 'aren\'t'} imported as strength sets.`)
  if (skipped.badRows) issues.push(`${skipped.badRows} rows had no readable date or exercise and were skipped.`)
  const exerciseNames = [...new Set(workouts.flatMap(w => w.exercises.map(e => e.name)))].sort()
  return { workouts, allWorkouts, exerciseNames, unit, counts: { workouts: workouts.length, exercises: exerciseNames.length, sets: workouts.reduce((a, w) => a + w.exercises.reduce((b, e) => b + e.sets.length, 0), 0), rows: rows.length }, skipped, issues }
}

// ── Exercise matching

/** Strong's catalogue names (as commonly exported) that differ from ours. Others match by name. */
const ALIAS: Record<string, string> = {
  'squat barbell': 'squat', 'back squat barbell': 'squat', 'deadlift barbell': 'deadlift', 'overhead press barbell': 'ohp', 'strict military press barbell': 'ohp',
  'pull up': 'pull-up', 'chin up': 'chin-up', 'pull up assisted': 'assisted-pull-up', 'bent over row barbell': 'barbell-row', 'bent over one arm row dumbbell': 'db-row',
  'lat pulldown cable': 'lat-pulldown', 'seated row cable': 'seated-cable-row', 'bicep curl barbell': 'barbell-curl', 'bicep curl dumbbell': 'db-curl', 'bicep curl cable': 'cable-curl',
  'ez bar curl': 'ez-curl', 'hammer curl dumbbell': 'hammer-curl', 'preacher curl barbell': 'fx-preacher-curl', 'preacher curl machine': 'preacher-curl', 'triceps pushdown cable straight bar': 'tricep-pushdown', 'triceps pushdown cable': 'tricep-pushdown',
  'triceps extension cable': 'overhead-tricep-extension', 'triceps extension dumbbell': 'overhead-tricep-extension', 'skullcrusher barbell': 'skull-crusher', 'skull crusher barbell': 'skull-crusher',
  'lateral raise dumbbell': 'lateral-raise', 'lateral raise cable': 'cable-lateral-raise', 'lateral raise machine': 'machine-lateral-raise', 'reverse fly dumbbell': 'db-rear-delt-fly', 'reverse fly machine': 'rear-delt-fly',
  'face pull cable': 'face-pull', 'shrug dumbbell': 'shrug', 'shrug barbell': 'barbell-shrug', 'leg press': 'leg-press', 'leg press machine': 'leg-press', 'leg extension machine': 'leg-extension',
  'lying leg curl machine': 'leg-curl', 'seated leg curl machine': 'seated-leg-curl', 'romanian deadlift barbell': 'rdl', 'romanian deadlift dumbbell': 'db-rdl', 'hip thrust barbell': 'hip-thrust',
  'glute bridge': 'glute-bridge', 'incline bench press barbell': 'incline-bench-press', 'incline bench press smith machine': 'smith-incline-press', 'incline bench press dumbbell': 'incline-db-press', 'bench press dumbbell': 'db-bench-press',
  'shoulder press dumbbell': 'db-shoulder-press', 'seated overhead press dumbbell': 'db-shoulder-press', 'shoulder press machine': 'machine-shoulder-press', 'chest press machine': 'machine-chest-press',
  'cable crossover': 'cable-fly', 'chest fly dumbbell': 'db-fly', 'chest fly machine': 'pec-deck', 'standing calf raise machine': 'standing-calf-raise', 'standing calf raise dumbbell': 'standing-calf-raise',
  'seated calf raise machine': 'seated-calf-raise', 'goblet squat kettlebell': 'goblet-squat', 'goblet squat dumbbell': 'goblet-squat', 'front squat barbell': 'front-squat', 'hack squat': 'hack-squat',
  'hack squat machine': 'hack-squat', 'bulgarian split squat': 'bulgarian-split-squat', 'bulgarian split squat dumbbell': 'bulgarian-split-squat', 'lunge dumbbell': 'lunge', 'walking lunge dumbbell': 'lunge',
  'push up': 'push-up', 'triceps dip': 'dip', 'chest dip': 'dip', 'hanging leg raise': 'hanging-leg-raise', 'cable crunch': 'cable-crunch', 'crunch cable': 'cable-crunch', 'ab wheel': 'ab-wheel',
  't bar row': 't-bar-row', 'trap bar deadlift': 'trap-bar-deadlift', 'good morning barbell': 'good-morning', 'back extension': 'back-extension', 'hip abductor machine': 'hip-abduction', 'hip adductor machine': 'hip-adduction',
  'kettlebell swing': 'kb-swing', 'farmers walk': 'farmers-carry', 'plank': 'plank', 'running treadmill': 'treadmill', 'cycling indoor': 'bike', 'rowing machine': 'rower', 'elliptical trainer': 'elliptical',
  'straight arm pulldown cable': 'straight-arm-pulldown', 'close grip bench press barbell': 'close-grip-bench', 'wrist curl barbell': 'wrist-curl', 'incline curl dumbbell': 'incline-db-curl',
}

export const normName = (s: string) => s.toLowerCase().replace(/[()\-–,/]/g, ' ').replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim()
const STOP = new Set(['the', 'a', 'with', 'on', 'of'])
const EQUIP_WORDS = new Set(['cable', 'dumbbell', 'barbell', 'machine', 'smith', 'band', 'kettlebell', 'plate', 'loaded', 'ez', 'bar', 'trap', 'landmine', 'suspension', 'ball', 'lying', 'seated', 'standing', 'kneeling', 'incline', 'decline'])
const POSITION_WORDS = new Set(['incline', 'decline', 'seated', 'standing', 'lying', 'kneeling', 'single', 'one'])
const tokens = (s: string) => new Set(normName(s).split(' ').filter(t => t && !STOP.has(t)).map(t => t.replace(/s$/, '')))

export interface Match { id: string; how: 'name' | 'alias' | 'similar' }

/** Suggest a library exercise for an imported name. Undefined = keep as a new custom exercise. */
export function matchExercise(name: string, lib: Exercise[]): Match | undefined {
  const n = normName(name)
  const byName = lib.find(e => normName(e.name) === n)
  if (byName) return { id: byName.id, how: 'name' }
  // other names: catalogue aliases include the names other apps use (e.g. Strong's)
  const byAlias = lib.find(e => !e.custom && e.aliases?.some(a => normName(a) === n))
  if (byAlias) return { id: byAlias.id, how: 'alias' }
  const alias = ALIAS[n]
  if (alias && lib.some(e => e.id === alias)) return { id: alias, how: 'alias' }
  const a = tokens(name)
  let best: { id: string; score: number } | undefined
  for (const e of lib) {
    const b = tokens(e.name)
    // a loose match must not add equipment or a position the original name doesn't mention (a "chest fly" isn't a "cable fly")
    if ([...b].some(t => EQUIP_WORDS.has(t) && !a.has(t))) continue
    // nor drop a position the original does mention ("Incline bench press (Smith)" isn't the flat one)
    if ([...a].some(t => POSITION_WORDS.has(t) && !b.has(t))) continue
    const inter = [...a].filter(t => b.has(t)).length
    const score = inter / (a.size + b.size - inter)
    if (!best || score > best.score) best = { id: e.id, score }
  }
  return best && best.score >= 0.6 ? { id: best.id, how: 'similar' } : undefined
}


// ── Routines (templates) rebuilt from logged workouts

export interface StrongRoutine {
  key: string
  /** the workout name in Strong, as logged most recently */
  sourceName: string
  suggestedName: string
  sessions: number
  firstDate: string
  lastDate: string
  /** the most recent session: the routine is rebuilt from this one */
  latest: StrongWorkout
}

/** "Chest/Shoulders Day 1" → "Chest / Shoulders" */
export function cleanRoutineName(name: string) {
  return name.replace(/\s+/g, ' ').trim().replace(/\s*[-–:]?\s*\bday\s*\d+\s*$/i, '').replace(/\s*\/\s*/g, ' / ').trim() || name.trim()
}

/** Workouts grouped by name (repeats of the same routine), newest first. Exercises with no sets at all
 * (planned in Strong but never logged) are kept, because a routine should list them. */
export function strongRoutines(p: Pick<StrongParse, 'allWorkouts'>): StrongRoutine[] {
  const g = new Map<string, StrongWorkout[]>()
  for (const w of p.allWorkouts) {
    const k = w.name.replace(/\s+/g, ' ').trim().toLowerCase()
    g.set(k, [...(g.get(k) ?? []), w])
  }
  return [...g.entries()].map(([key, ws]) => {
    const sorted = [...ws].sort((a, b) => a.startedAt - b.startedAt)
    const latest = sorted[sorted.length - 1]
    return { key, sourceName: latest.name.replace(/\s+/g, ' ').trim(), suggestedName: cleanRoutineName(latest.name), sessions: ws.length, firstDate: sorted[0].date, lastDate: latest.date, latest }
  }).sort((a, b) => b.latest.startedAt - a.latest.startedAt)
}
