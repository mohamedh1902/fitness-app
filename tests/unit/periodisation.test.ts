import { describe, expect, test } from 'vitest'
import { applyWeekTarget, presetWeeks, programmeWeek, warmupRamp, weekTargetFor } from '../../src/core/periodisation'
import type { Programme, TemplateExercise } from '../../src/core/types'

const ex: TemplateExercise = { key: 'a', exerciseId: 'bench-press', restSec: 120, sets: [
  { type: 'warmup', repMin: 10, repMax: 10, targetKg: 40 },
  { type: 'working', repMin: 6, repMax: 8, targetKg: 80 },
  { type: 'working', repMin: 6, repMax: 8, targetKg: 80 },
  { type: 'working', repMin: 6, repMax: 8, targetKg: 80 },
] }
const prog = (p: Partial<Programme>): Programme => ({ id: 'p', name: 'P', schedule: {}, active: true, createdAt: 0, startDate: '2026-12-01', ...p })

describe('periodisation', () => {
  test('linear builds effort and load, deloads in the last week', () => {
    const w = presetWeeks('linear', 6)
    expect(w).toHaveLength(6)
    expect(w[0].rir).toBeGreaterThan(w[4].rir)
    expect(w[4].loadPct).toBeGreaterThan(w[0].loadPct)
    expect(w[5].deload).toBe(true)
  })
  test('undulating rotates heavy, volume, moderate', () => {
    expect(presetWeeks('undulating', 3).map(w => w.note)).toEqual(['Heavy', 'Volume', 'Moderate'])
  })
  test('applies RIR, load and extra sets to working sets only', () => {
    const [out] = applyWeekTarget([ex], { rir: 1, setsDelta: 1, loadPct: 105 })
    expect(out.sets.filter(s => s.type === 'working')).toHaveLength(4)
    expect(out.sets[0]).toEqual(ex.sets[0])
    expect(out.sets[1].targetKg).toBe(83.75)
    expect(out.sets[1].targetRir).toBe(1)
  })
  test('removing sets never drops the last working set', () => {
    const [out] = applyWeekTarget([ex], { rir: 4, setsDelta: -5, loadPct: 90 })
    expect(out.sets.filter(s => s.type === 'working')).toHaveLength(1)
  })
  test('week counting and target lookup', () => {
    expect(programmeWeek(prog({}), '2026-12-01')).toBe(1)
    expect(programmeWeek(prog({}), '2026-12-08')).toBe(2)
    expect(programmeWeek(prog({ pausedDays: 7 }), '2026-12-08')).toBe(1)
    expect(weekTargetFor(prog({}), '2026-12-08')).toBeUndefined()
    const t = weekTargetFor(prog({ periodisation: 'linear', weeks: 6 }), '2026-12-08')
    expect(t?.week).toBe(2)
    expect(weekTargetFor(prog({ periodisation: 'linear', weeks: 6 }), '2027-03-01')?.deload).toBe(true) // past the end stays on the last week
  })
  test('warm-up ramp scales from the working load', () => {
    const r = warmupRamp(3, 100, 8)
    expect(r.map(s => s.targetKg)).toEqual([45, 65, 85])
    expect(r.every(s => s.type === 'warmup')).toBe(true)
  })
})
