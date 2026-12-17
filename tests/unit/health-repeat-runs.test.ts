// Many automatic Health runs a day send overlapping data: each run carries whole-day totals for the last few
// days. Applying them must replace, never add up, and must never touch values the user typed.
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, useDatabase } from '../../src/db/db'
import { parseShortcutText } from '../../src/core/importers/shortcutHealth'
import { writeActivity, writeWellness } from '../../src/services/healthSync'

let n = 0
const run = async (text: string, at: number) => {
  const p = parseShortcutText(text)
  return { act: await writeActivity(p.activity, at), well: await writeWellness(p.wellness) }
}
const lines = (steps: number, sleepEnd: string) => [
  'steps|2026-12-14|9,000', 'steps|2026-12-15|7,000', `steps|2026-12-16|${steps}`,
  // the same night reported twice (phone + Fitbit), overlapping
  `sleep|2026-12-15 23:00|${sleepEnd}|Core`, `sleep|2026-12-15 23:30|${sleepEnd}|Core`,
  'resting|2026-12-16|58',
].join('\n')

describe('repeat automatic runs', () => {
  beforeEach(() => { useDatabase('repeat-' + n++) })

  it('48 overlapping runs a day give the same totals as one run, with the latest value winning', async () => {
    for (let i = 0; i < 48; i++) await run(lines(100 * (i + 1), '2026-12-16 06:00'), 1_000 + i)
    expect((await db.activity.get('2026-12-15'))?.steps).toBe(7000)
    expect((await db.activity.get('2026-12-16'))?.steps).toBe(4800) // latest run, not a sum of 48
    expect((await db.wellness.get('2026-12-16'))?.sleepHours).toBe(7) // overlapping samples merged, not doubled
  })

  it('an unchanged run writes nothing (no extra sync traffic)', async () => {
    await run(lines(500, '2026-12-16 06:00'), 1)
    expect(await run(lines(500, '2026-12-16 06:00'), 2)).toEqual({ act: 0, well: 0 })
  })

  it('an early run with a partial night is corrected by a later run', async () => {
    await run(lines(10, '2026-12-16 03:00'), 1)
    expect((await db.wellness.get('2026-12-16'))?.sleepHours).toBe(4)
    await run(lines(10, '2026-12-16 06:30'), 2)
    expect((await db.wellness.get('2026-12-16'))?.sleepHours).toBe(7.5)
  })

  it('values typed in the check-in are kept; Health still refreshes the ones it supplied', async () => {
    await db.wellness.put({ date: '2026-12-16', restingHr: 61, mood: 4, updatedAt: 0 })
    await run(lines(10, '2026-12-16 03:00'), 1)
    await run(lines(10, '2026-12-16 06:30'), 2)
    const w = await db.wellness.get('2026-12-16')
    expect(w).toMatchObject({ restingHr: 61, mood: 4, sleepHours: 7.5, healthFields: ['sleepHours'] })
  })

  it('an older run arriving late never replaces newer totals', async () => {
    await run(lines(5000, '2026-12-16 06:00'), 200)
    await run(lines(300, '2026-12-16 06:00'), 100)
    expect((await db.activity.get('2026-12-16'))?.steps).toBe(5000)
  })
})
