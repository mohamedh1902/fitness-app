import { describe, expect, it } from 'vitest'
import { pauseProgramme, programmeProgress, resumeProgramme, upcoming } from '../../src/core/programme'
import type { Programme, WorkoutSession } from '../../src/core/types'

// 2026-12-07 is a Monday
const prog: Programme = { id: 'p', name: 'PPL', schedule: { 1: 'push', 3: 'pull', 5: 'legs' }, active: true, createdAt: 0, weeks: 6, startDate: '2026-12-07' }
const sess = (date: string, templateId: string): WorkoutSession => ({ id: date, date, templateId, status: 'completed', name: templateId, startedAt: 0, exercises: [] } as unknown as WorkoutSession)

describe('programme progress', () => {
  it('counts week, planned and completed sessions', () => {
    const r = programmeProgress(prog, [sess('2026-12-07', 'push'), sess('2026-12-11', 'legs'), sess('2026-12-14', 'push')], '2026-12-16')
    expect(r.week).toBe(2)
    expect(r.planned).toBe(4) // Mon, Wed, Fri, Mon (Wed 16th is today and not done yet)
    expect(r.completed).toBe(3)
    expect(r.adherence).toBeCloseTo(0.75)
  })
  it('today counts once done', () => {
    const r = programmeProgress(prog, [sess('2026-12-16', 'pull')], '2026-12-16')
    expect(r.planned).toBe(5)
    expect(r.completed).toBe(1)
  })
  it('pause stops planning and stretches the week count', () => {
    const paused = pauseProgramme(prog, '2026-12-10')
    const r = programmeProgress(paused, [], '2026-12-30')
    expect(r.planned).toBe(2) // Mon 7 and Wed 9 only
    expect(r.week).toBe(1)
    expect(upcoming(paused, '2026-12-30')).toEqual([])
    const resumed = resumeProgramme(paused, '2026-12-30')
    expect(resumed.pausedDays).toBe(20)
    expect(programmeProgress(resumed, [], '2026-12-30').week).toBe(1)
  })
  it('lists upcoming sessions', () => {
    expect(upcoming(prog, '2026-12-16', 7).map(u => u.templateId)).toEqual(['pull', 'legs', 'push'])
  })
})
