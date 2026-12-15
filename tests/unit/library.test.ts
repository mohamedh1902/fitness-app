import { describe, expect, it } from 'vitest'
import { EXERCISES } from '../../src/data/exercises'
describe('exercise library', () => {
  it('has unique ids and valid alternatives', () => {
    const ids = new Set(EXERCISES.map(e => e.id))
    expect(ids.size).toBe(EXERCISES.length)
    for (const e of EXERCISES) for (const a of e.alternatives) expect(ids.has(a), `${e.id} → ${a}`).toBe(true)
    expect(EXERCISES.length).toBeGreaterThan(80)
  })
})
