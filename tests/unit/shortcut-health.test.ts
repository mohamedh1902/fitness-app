import { describe, expect, it } from 'vitest'
import { parseShortcutText, parseNum, parseWhen } from '../../src/core/importers/shortcutHealth'

describe('Shortcuts health text', () => {
  it('parses numbers and dates in phone formats', () => {
    expect(parseNum('8,532 steps')).toBe(8532)
    expect(parseNum('82,4 kg')).toBe(82.4)
    expect(parseNum('1 234')).toBe(1234)
    expect(parseNum('6.1 km')).toBe(6.1)
    expect(parseWhen('15 Dec 2026 at 07:31')).toMatchObject({ date: '2026-12-15' })
    expect(parseWhen('15/12/2026, 7:31 pm')?.date).toBe('2026-12-15')
    expect(parseWhen('Tuesday, 15 December 2026')?.date).toBe('2026-12-15')
  })
  it('builds days', () => {
    const p = parseShortcutText(`FITNESS-HEALTH v1
steps|2026-12-15|8,532
distance|2026-12-15|3.8 mi
active|2026-12-15|2093 kJ
resting|2026-12-15|58
hrv|2026-12-15|40 ms
hrv|2026-12-15|44 ms
weight|2026-12-15 19:00|82.9 kg
weight|2026-12-15 07:31|181 lb
sleep|2026-12-14 23:10|2026-12-15 03:10
sleep|2026-12-15 03:30|2026-12-15 06:40|Core
sleep|2026-12-15 03:30|2026-12-15 06:00|Asleep
sleep|2026-12-14 22:50|2026-12-15 06:50|In Bed
sleep|2026-12-15 03:10|2026-12-15 03:30|Awake
nonsense line`)
    expect(p.activity.get('2026-12-15')).toEqual({ steps: 8532, distanceKm: 6.12, activeKcal: 500 })
    expect(p.wellness.get('2026-12-15')).toEqual({ restingHr: 58, hrvMs: 42, sleepHours: 7.2 })
    expect(p.weights.get('2026-12-15')?.kg).toBe(82.1)
    expect(p.skipped).toEqual(['nonsense line'])
  })
  it('reads UTC ISO dates as local days and drops the partial oldest day', () => {
    const p = parseShortcutText('steps | 2026-12-02T02:16:59Z | 8104\n\nsteps | 2026-12-03T08:17:41Z | 11045\nsteps | 2026-12-04T00:00:00Z | 9000')
    expect([...p.activity.keys()]).toEqual(['2026-12-03', '2026-12-04'])
    expect(p.activity.get('2026-12-03')?.steps).toBe(11045)
  })
})
