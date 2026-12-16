// Apple Health "Export All Health Data" (Health app → profile picture → Export All Health Data) gives
// export.zip containing apple_health_export/export.xml. The XML can be hundreds of MB, so it is streamed:
// the ZIP is inflated chunk by chunk and each line is scanned for <Record …> / <Workout …> opening tags.
// Anything synced into Apple Health by other apps (e.g. Fitbit via the Google Health app) is included.
// The raw export is NOT de-duplicated across sources (iPhone + Watch + another app can all record steps),
// so daily totals use the single source with the highest total for that day, as an approximation of what
// the Health app shows.
import { Unzip, UnzipInflate } from 'fflate'
import type { CardioSession } from '../types'

export interface HealthDay { steps?: number; distanceKm?: number; activeKcal?: number; sleepHours?: number; restingHr?: number; hrvMs?: number }
export interface HealthWorkout { date: string; startedAt: string; type: CardioSession['type']; rawType: string; durationMin: number; distanceKm?: number; kcal?: number; source: string }
export interface HealthParse {
  days: Record<string, HealthDay>
  weights: { date: string; kg: number; at: string }[]
  workouts: HealthWorkout[]
  skippedWorkouts: Record<string, number> // strength/other workouts without set data
  sources: string[]
  records: number
  issues: string[]
}

const ATTR = /(\w+)="([^"]*)"/g
const attrs = (line: string) => { const o: Record<string, string> = {}; let m: RegExpExecArray | null; ATTR.lastIndex = 0; while ((m = ATTR.exec(line))) o[m[1]] = m[2]; return o }
const dateOf = (s: string) => s.slice(0, 10)
const unesc = (s: string) => s.replace(/&amp;/g, '&').replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
const toMs = (s: string) => Date.parse(s.replace(' ', 'T').replace(' ', ''))

const WORKOUT: Record<string, CardioSession['type']> = {
  Running: 'run', Walking: 'walk', Hiking: 'walk', Cycling: 'cycle', HandCycling: 'cycle', Swimming: 'swim', Rowing: 'row', Elliptical: 'elliptical',
  HighIntensityIntervalTraining: 'hiit', MixedCardio: 'hiit', CrossTraining: 'hiit', StairClimbing: 'other', Stairs: 'other', Soccer: 'sport', Tennis: 'sport',
  Basketball: 'sport', Badminton: 'sport', Golf: 'sport', Squash: 'sport', Rugby: 'sport', Cricket: 'sport', Dance: 'other', Yoga: 'other', Pilates: 'other',
}
const NOT_CARDIO = new Set(['TraditionalStrengthTraining', 'FunctionalStrengthTraining', 'CoreTraining', 'Flexibility', 'Cooldown', 'MindAndBody', 'PreparationAndRecovery'])

export class HealthAccumulator {
  // per day → per source → value
  private sums: Record<'steps' | 'dist' | 'kcal' | 'sleep', Map<string, Map<string, number>>> = { steps: new Map(), dist: new Map(), kcal: new Map(), sleep: new Map() }
  private avgs: Record<'rhr' | 'hrv', Map<string, [number, number]>> = { rhr: new Map(), hrv: new Map() }
  private weights = new Map<string, { kg: number; at: string }>()
  private workouts: HealthWorkout[] = []
  private skipped: Record<string, number> = {}
  private sources = new Set<string>()
  records = 0

  private add(kind: keyof HealthAccumulator['sums'], day: string, src: string, v: number) {
    let d = this.sums[kind].get(day); if (!d) this.sums[kind].set(day, d = new Map())
    d.set(src, (d.get(src) ?? 0) + v)
  }
  private avg(kind: 'rhr' | 'hrv', day: string, v: number) { const a = this.avgs[kind].get(day) ?? [0, 0]; this.avgs[kind].set(day, [a[0] + v, a[1] + 1]) }

  line(line: string) {
    const r = line.indexOf('<Record '), w = line.indexOf('<Workout ')
    if (r < 0 && w < 0) return
    const a = attrs(line.slice(r >= 0 ? r : w))
    const src = unesc(a.sourceName ?? 'Unknown')
    if (w >= 0 && r < 0) return this.workout(a, src)
    const t = a.type ?? '', v = Number(a.value), day = dateOf(a.startDate ?? '')
    if (!day) return
    this.records++
    switch (t) {
      case 'HKQuantityTypeIdentifierStepCount': this.sources.add(src); return this.add('steps', day, src, v)
      case 'HKQuantityTypeIdentifierDistanceWalkingRunning': return this.add('dist', day, src, a.unit === 'mi' ? v * 1.609344 : a.unit === 'm' ? v / 1000 : v)
      case 'HKQuantityTypeIdentifierActiveEnergyBurned': return this.add('kcal', day, src, a.unit === 'kJ' ? v / 4.184 : a.unit === 'Cal' || a.unit === 'kcal' ? v : v)
      case 'HKQuantityTypeIdentifierRestingHeartRate': return this.avg('rhr', day, v)
      case 'HKQuantityTypeIdentifierHeartRateVariabilitySDNN': return this.avg('hrv', day, v)
      case 'HKQuantityTypeIdentifierBodyMass': {
        const kg = a.unit === 'lb' ? v * 0.45359237 : a.unit === 'g' ? v / 1000 : a.unit === 'st' ? v * 6.35029318 : v
        const prev = this.weights.get(day)
        if (kg > 20 && kg < 400 && (!prev || a.startDate < prev.at)) this.weights.set(day, { kg: Math.round(kg * 100) / 100, at: a.startDate })
        return
      }
      case 'HKCategoryTypeIdentifierSleepAnalysis': {
        if (!/Asleep/.test(a.value ?? '')) return // InBed and Awake don't count as sleep
        const h = (toMs(a.endDate) - toMs(a.startDate)) / 3_600_000
        if (h > 0 && h < 24) this.add('sleep', dateOf(a.endDate), src, h) // sleep belongs to the morning you wake up
        return
      }
    }
  }

  private workout(a: Record<string, string>, src: string) {
    const raw = (a.workoutActivityType ?? '').replace('HKWorkoutActivityType', '')
    const day = dateOf(a.startDate ?? ''); if (!day) return
    if (NOT_CARDIO.has(raw)) { this.skipped[raw] = (this.skipped[raw] ?? 0) + 1; return }
    const dur = Number(a.duration), unit = a.durationUnit ?? 'min'
    const durationMin = unit === 'min' ? dur : unit === 's' ? dur / 60 : unit === 'hr' || unit === 'h' ? dur * 60 : dur
    const dist = a.totalDistance ? Number(a.totalDistance) * (a.totalDistanceUnit === 'mi' ? 1.609344 : a.totalDistanceUnit === 'm' ? 0.001 : 1) : undefined
    const kcal = a.totalEnergyBurned ? Number(a.totalEnergyBurned) / (a.totalEnergyBurnedUnit === 'kJ' ? 4.184 : 1) : undefined
    this.workouts.push({ date: day, startedAt: a.startDate, type: WORKOUT[raw] ?? 'other', rawType: raw.replace(/([a-z])([A-Z])/g, '$1 $2'), durationMin: Math.round(durationMin), distanceKm: dist ? Math.round(dist * 100) / 100 : undefined, kcal: kcal ? Math.round(kcal) : undefined, source: src })
  }

  result(): HealthParse {
    const days: Record<string, HealthDay> = {}
    const day = (d: string) => (days[d] ??= {})
    const best = (m: Map<string, number>) => Math.max(...m.values())
    for (const [d, m] of this.sums.steps) day(d).steps = Math.round(best(m))
    for (const [d, m] of this.sums.dist) day(d).distanceKm = Math.round(best(m) * 100) / 100
    for (const [d, m] of this.sums.kcal) day(d).activeKcal = Math.round(best(m))
    for (const [d, m] of this.sums.sleep) day(d).sleepHours = Math.round(best(m) * 10) / 10
    for (const [d, [s, n]] of this.avgs.rhr) day(d).restingHr = Math.round(s / n)
    for (const [d, [s, n]] of this.avgs.hrv) day(d).hrvMs = Math.round(s / n)
    const issues: string[] = []
    if (this.sources.size > 1) issues.push(`Steps come from ${this.sources.size} sources (${[...this.sources].slice(0, 4).join(', ')}${this.sources.size > 4 ? '…' : ''}). The export doesn't remove overlaps, so each day uses the source with the highest count. Totals can differ slightly from the Health app.`)
    if (!this.records && !this.workouts.length) issues.push('No health records were found. Make sure this is the export.zip (or export.xml) from the Health app.')
    // Same workout can be recorded by two apps: keep one per start minute and type.
    const seen = new Set<string>(); const workouts = this.workouts.filter(w => { const k = `${w.startedAt.slice(0, 16)}|${w.type}`; if (seen.has(k)) return false; seen.add(k); return true })
    return { days, weights: [...this.weights].map(([date, w]) => ({ date, ...w })).sort((a, b) => (a.date < b.date ? -1 : 1)), workouts, skippedWorkouts: this.skipped, sources: [...this.sources], records: this.records, issues }
  }
}

/** Stream text lines from a byte stream into the accumulator. */
async function feed(stream: ReadableStream<Uint8Array>, acc: HealthAccumulator) {
  const dec = new TextDecoder(); let rest = ''
  const reader = stream.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    const text = rest + dec.decode(value, { stream: true })
    const lines = text.split('\n'); rest = lines.pop() ?? ''
    for (const l of lines) acc.line(l)
  }
  if (rest) acc.line(rest + dec.decode())
}

const isExportXml = (name: string) => /\.xml$/i.test(name) && !/cda/i.test(name) && !name.includes('__MACOSX')

/** Accepts export.zip or the export.xml inside it. onProgress gets 0–1 of the file read. */
export async function parseAppleHealth(file: Blob & { name?: string }, onProgress?: (f: number) => void): Promise<HealthParse> {
  const acc = new HealthAccumulator()
  const head = new Uint8Array(await file.slice(0, 2).arrayBuffer())
  const zip = head[0] === 0x50 && head[1] === 0x4b
  if (!zip) { await feed(progressStream(file, onProgress), acc); return acc.result() }
  // ZIP: inflate the XML entry as a stream of chunks, without holding the whole file in memory.
  let found = false
  const dec = new TextDecoder(); let rest = ''
  let failed: Error | undefined
  const uz = new Unzip(f => {
    if (!isExportXml(f.name) || found) return
    found = true
    f.ondata = (err, chunk, final) => {
      if (err) { failed = err; return }
      const text = rest + dec.decode(chunk, { stream: !final })
      const lines = text.split('\n'); rest = final ? '' : lines.pop() ?? ''
      for (const l of lines) acc.line(l)
    }
    f.start()
  })
  uz.register(UnzipInflate)
  const reader = progressStream(file, onProgress).getReader()
  for (;;) {
    const { done, value } = await reader.read()
    uz.push(done ? new Uint8Array(0) : value, done)
    if (done) break
    if (failed) throw failed
  }
  if (failed) throw failed
  const r = acc.result()
  if (!found) r.issues.unshift('This ZIP has no export.xml in it. Use the export.zip from the Health app.')
  return r
}

function progressStream(file: Blob, onProgress?: (f: number) => void): ReadableStream<Uint8Array> {
  const size = file.size || 1, CH = 4 * 1024 * 1024
  let pos = 0
  return new ReadableStream({
    async pull(c) {
      if (pos >= file.size) { c.close(); return }
      const buf = new Uint8Array(await file.slice(pos, pos + CH).arrayBuffer())
      pos += buf.length; onProgress?.(pos / size); c.enqueue(buf)
      await new Promise(r => setTimeout(r, 0)) // let the progress bar paint
    },
  })
}
