import { describe, expect, it } from 'vitest'
import { dueReminders, inQuiet, type ReminderData } from '../../src/services/reminders'
import { defaultSettings } from '../../src/db/repo'

const s = defaultSettings(); s.notifications.enabled = true
const p = { waterGoalMl: 2500, stepGoal: 8000 }
const t = { macros: { protein: 150 } } as never
const base: ReminderData = { minutes: 8 * 60, weekday: 3, entries: [], weighedToday: false, waterMl: 0, workoutDone: false, supplementsDue: [] }

describe('reminders', () => {
  it('fires only when due and something is still to do', () => {
    expect(dueReminders(s, p, t, base, []).map(r => r.key)).toEqual(['weighin'])
    expect(dueReminders(s, p, t, { ...base, weighedToday: true }, [])).toEqual([])
    expect(dueReminders(s, p, t, { ...base, minutes: 7 * 60 }, [])).toEqual([])
  })
  it('respects fired, quiet hours, disabled and the daily cap', () => {
    expect(dueReminders(s, p, t, base, ['weighin'])).toEqual([])
    expect(dueReminders(s, p, t, { ...base, minutes: 23 * 60 }, [])).toEqual([])
    expect(dueReminders({ ...s, notifications: { ...s.notifications, enabled: false } }, p, t, base, [])).toEqual([])
    const late = { ...base, minutes: 17 * 60 + 30, workoutScheduled: 'Push' }
    expect(dueReminders(s, p, t, late, []).map(r => r.key)).toEqual(['weighin', 'workout'])
    expect(dueReminders({ ...s, notifications: { ...s.notifications, maxPerDay: 2 } }, p, t, late, ['x'])).toHaveLength(1)
  })
  it('quiet hours across midnight', () => {
    expect(inQuiet(23 * 60, '22:00', '07:00')).toBe(true)
    expect(inQuiet(6 * 60, '22:00', '07:00')).toBe(true)
    expect(inQuiet(12 * 60, '22:00', '07:00')).toBe(false)
  })
})
