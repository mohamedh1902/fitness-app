import { describe, expect, it } from 'vitest'
import { detectPrs, e1rm, exerciseRecords, muscleSets, sessionStats, suggestNext, trainingInsights } from '../../src/core/workout'
import { readiness } from '../../src/core/wellness'
import { weeklyCheckin } from '../../src/core/coaching'
import { defaultMacroSettings } from '../../src/core/energy'
import type { Exercise, LoggedSet, Profile, WorkoutSession } from '../../src/core/types'
import { UK_UNITS } from '../../src/core/units'
import { addDays } from '../../src/core/dates'

const bench: Exercise = { id: 'bench', name: 'Bench press', primary: ['chest'], secondary: ['triceps', 'front-delts'], equipment: 'barbell', category: 'push', instructions: [], mistakes: [], alternatives: [], defaultRestSec: 150 }
const row: Exercise = { id: 'row', name: 'Barbell row', primary: ['lats', 'upper-back'], secondary: ['biceps'], equipment: 'barbell', category: 'pull', instructions: [], mistakes: [], alternatives: [], defaultRestSec: 120 }
const lib = new Map([[bench.id, bench], [row.id, row]])
let n = 0
const set = (kg: number, reps: number, type: LoggedSet['type'] = 'working', done = true): LoggedSet => ({ id: `s${n++}`, type, kg, reps, done })
const sess = (date: string, sets: LoggedSet[], ex = 'bench', i = 0): WorkoutSession => ({
  id: `w${date}${ex}${i}`, name: 'W', date, startedAt: Date.parse(date) + i, endedAt: Date.parse(date) + 3600000, status: 'completed', updatedAt: 0,
  exercises: [{ key: 'k', exerciseId: ex, sets, restSec: 120 }],
})

describe('strength maths', () => {
  it('Epley e1RM, limited to ≤12 reps', () => {
    expect(e1rm(100, 1)).toBe(100)
    expect(e1rm(100, 10)).toBeCloseTo(133.33, 2)
    expect(e1rm(100, 15)).toBeUndefined()
  })
  it('volume ignores warm-ups and unfinished sets', () => {
    const s = sess('2026-01-01', [set(40, 10, 'warmup'), set(80, 8), set(80, 7), set(80, 6, 'working', false)])
    expect(sessionStats(s, lib)).toMatchObject({ volume: 80 * 15, sets: 2, reps: 15, durationMin: 60 })
  })
  it('records PRs only against earlier sessions', () => {
    const a = sess('2026-01-01', [set(80, 8), set(80, 8)])
    const b = sess('2026-01-04', [set(82.5, 8), set(80, 9)])
    expect(detectPrs(a, [a])).toEqual([])
    const hits = detectPrs(b, [a, b]).map(h => h.kind)
    expect(hits).toEqual(expect.arrayContaining(['weight', 'e1rm', 'reps', 'set-volume', 'session-volume']))
    const rec = exerciseRecords('bench', [a, b])
    expect(rec.heaviest?.kg).toBe(82.5)
    expect(rec.repsAtWeight.get(80)?.reps).toBe(9)
  })
  it('double progression: add weight at top of range', () => {
    const plan = [{ type: 'working' as const, repMin: 6, repMax: 8 }, { type: 'working' as const, repMin: 6, repMax: 8 }]
    const rule = { incrementKg: 2.5, deloadPct: 0.1, stallSessions: 3 }
    const top = suggestNext('bench', plan, [sess('2026-01-01', [set(80, 8), set(80, 8)])], rule)
    expect(top[0]).toMatchObject({ kg: 82.5, reps: 6, action: 'increase-weight' })
    const mid = suggestNext('bench', plan, [sess('2026-01-01', [set(80, 8), set(80, 6)])], rule)
    expect(mid.map(s => s.reps)).toEqual([8, 7])
    expect(mid[0].action).toBe('increase-reps')
    const low = suggestNext('bench', plan, [sess('2026-01-01', [set(80, 8), set(80, 5)])], rule)
    expect(low[0].action).toBe('repeat')
    const tired = suggestNext('bench', plan, [sess('2026-01-01', [set(80, 8), set(80, 8)])], rule, { lowReadiness: true })
    expect(tired[0]).toMatchObject({ kg: 80, action: 'hold' })
    const stalled = suggestNext('bench', plan, [1, 2, 3].map(i => sess(addDays('2026-01-01', i * 3), [set(80, 5), set(80, 4)])), rule)
    expect(stalled[0]).toMatchObject({ kg: 72.5, action: 'deload' })
    expect(suggestNext('bench', plan, [], rule)[0].action).toBe('new')
  })
  it('linear, RIR-based and off progression schemes', () => {
    const plan = [{ type: 'working' as const, repMin: 5, repMax: 5, targetRir: 2 }, { type: 'working' as const, repMin: 5, repMax: 5, targetRir: 2 }]
    const rule = { incrementKg: 2.5, deloadPct: 0.1, stallSessions: 3 }
    expect(suggestNext('bench', plan, [sess('2026-01-01', [set(100, 5), set(100, 5)])], rule, { scheme: 'linear' })[0]).toMatchObject({ kg: 102.5, action: 'increase-weight' })
    expect(suggestNext('bench', plan, [sess('2026-01-01', [set(100, 5), set(100, 4)])], rule, { scheme: 'linear' })[0]).toMatchObject({ kg: 100, action: 'repeat' })
    const easy = suggestNext('bench', plan, [sess('2026-01-01', [{ ...set(100, 5), rir: 4 }, { ...set(100, 5), rir: 4 }])], rule, { scheme: 'rir' })
    expect(easy[0]).toMatchObject({ kg: 102.5, action: 'increase-weight' })
    expect(easy[0].reason).toMatch(/reps in reserve/)
    const veryEasy = suggestNext('bench', plan, [sess('2026-01-01', [{ ...set(100, 5), rir: 5 }, { ...set(100, 5), rir: 5 }])], rule, { scheme: 'rir' })
    expect(veryEasy[0].kg).toBe(105)
    const onTarget = suggestNext('bench', plan, [sess('2026-01-01', [{ ...set(100, 5), rir: 2 }, { ...set(100, 5), rpe: 8 }])], rule, { scheme: 'rir' })
    expect(onTarget[0]).toMatchObject({ kg: 100, action: 'repeat' })
    const hard = suggestNext('bench', plan, [sess('2026-01-01', [{ ...set(100, 4), rir: 0 }, { ...set(100, 3), rir: 0 }])], rule, { scheme: 'rir' })
    expect(hard[0]).toMatchObject({ kg: 95, action: 'deload' })
    // no RIR logged: falls back to double progression
    expect(suggestNext('bench', plan, [sess('2026-01-01', [set(100, 5), set(100, 5)])], rule, { scheme: 'rir' })[0].action).toBe('increase-weight')
    expect(suggestNext('bench', plan, [sess('2026-01-01', [set(100, 5)])], rule, { scheme: 'none' })).toEqual([])
  })
  it('counts sets per muscle', () => {
    const m = muscleSets([sess('2026-01-01', [set(80, 8), set(80, 8)])], lib, '2026-01-01', '2026-01-07')
    expect(m.get('chest')).toBe(2)
    expect(m.get('triceps')).toBe(1)
  })
  it('flags push/pull imbalance from real data', () => {
    const today = '2026-02-01'
    const ss = [0, 2, 4, 6, 8].map(d => sess(addDays(today, -d), [set(80, 8), set(80, 8), set(80, 8)], 'bench', d))
    ss.push(sess(addDays(today, -3), [set(60, 10)], 'row'))
    const ins = trainingInsights(ss, lib, today)
    expect(ins.some(i => i.kind === 'balance')).toBe(true)
  })
})

describe('wellness', () => {
  it('needs at least 3 inputs and compares with personal baseline', () => {
    const base = Array.from({ length: 7 }, (_, i) => ({ date: addDays('2026-01-01', i), sleepHours: 8, restingHr: 55, updatedAt: 0 }))
    expect(readiness('2026-01-08', [...base, { date: '2026-01-08', sleepHours: 8, updatedAt: 0 }]).score).toBeUndefined()
    const r = readiness('2026-01-08', [...base, { date: '2026-01-08', sleepHours: 6, restingHr: 62, energy: 2, updatedAt: 0 }])
    expect(r.score).toBeLessThan(45)
    expect(r.notes.join(' ')).toMatch(/2.0 h less/)
    expect(r.notes.join(' ')).toMatch(/7 bpm/)
  })
})

describe('weekly coaching', () => {
  const p: Profile = { id: 'me', goal: 'lose', rateKgPerWeek: -0.5, dietary: [], macros: defaultMacroSettings(), stepGoal: 10000, waterGoalMl: 2500, sleepGoalH: 8, trainingGoalPerWeek: 4, units: UK_UNITS, theme: 'system', timeZone: 'Europe/London', currency: 'GBP', onboarded: true, createdAt: 0, updatedAt: 0, sex: 'male', heightCm: 180 }
  const w = { trend: 85, weeklyRateKg: -0.1, daysOfData: 40 }
  it('holds when data is insufficient', () => {
    const s = weeklyCheckin(p, { estimate: 2500, prior: 2500, confidence: 'insufficient', series: [], needs: ['Weigh in'] }, w, 2000, 1)
    expect(s.status).toBe('hold')
    expect(s.suggestedTarget).toBe(2000)
  })
  it('holds when logging is patchy', () => {
    const s = weeklyCheckin(p, { estimate: 2300, prior: 2500, confidence: 'high', series: [], needs: [] }, w, 2000, 0.6)
    expect(s.status).toBe('hold')
  })
  it('caps adjustments to 200 kcal per week', () => {
    const s = weeklyCheckin(p, { estimate: 2100, prior: 2500, confidence: 'high', series: [], needs: [] }, w, 2000, 1)
    expect(s.suggestedTarget).toBe(1800)
    expect(s.status).toBe('adjust')
  })
  it('reports on-track for small differences', () => {
    const s = weeklyCheckin(p, { estimate: 2560, prior: 2500, confidence: 'high', series: [], needs: [] }, w, 2010, 1)
    expect(s.status).toBe('on-track')
  })
})
