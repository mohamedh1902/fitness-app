// Synthetic fixture built from the documented Strong CSV layout (not a real export).
import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, useDatabase } from '../../src/db/db'
import * as repo from '../../src/db/repo'
import { parseStrong, strongRoutines, cleanRoutineName, matchExercise } from '../../src/core/importers/strong'
import { applyStrongRoutines, planStrongRoutines, routineNameClashes, undoImport, type ExerciseChoice } from '../../src/db/importers'

const store = new Map<string, string>()
;(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) }
const CSV = readFileSync(new URL('../fixtures/strong-routines.csv', import.meta.url), 'utf8')
let n = 0

describe('Strong routines', () => {
  beforeEach(async () => { store.clear(); useDatabase('strong-rt-' + n++); await repo.ensureSeeded(); await repo.whenCatalogueReady() })

  it('cleans routine names', () => {
    expect(cleanRoutineName('Chest/Shoulders Day 1')).toBe('Chest / Shoulders')
    expect(cleanRoutineName('Legs  - day 3')).toBe('Legs')
    expect(cleanRoutineName('Day 2')).toBe('Day 2')
  })

  it('groups repeats, keeps empty sets and reads rest timers', () => {
    const p = parseStrong(CSV)
    const rs = strongRoutines(p)
    expect(rs.map(r => r.suggestedName)).toEqual(['Push / Pull', 'Lower'])
    const pp = rs[0]
    expect(pp.sessions).toBe(2)
    expect(pp.latest.date).toBe('2026-11-08')
    expect(pp.latest.exercises.map(e => e.name)).toEqual(['Bench Press (Barbell)', 'Fancy Cable Thing', 'Hanging Leg Raise'])
    expect(pp.latest.exercises[0].restSec).toBe(150)
    expect(pp.latest.exercises[2].sets[0].empty).toBe(true)
    // history import still leaves the empty set out
    expect(p.workouts.find(w => w.date === '2026-11-08')!.exercises.some(e => e.name === 'Hanging Leg Raise')).toBe(false)
  })

  it('plans a routine from the latest session with sets, weights, rest and notes', () => {
    const r = strongRoutines(parseStrong(CSV))[0]
    const ids = { 'Bench Press (Barbell)': 'a', 'Fancy Cable Thing': 'b', 'Hanging Leg Raise': 'c' }
    const [t] = planStrongRoutines([{ routine: r, name: 'Push / Pull' }], 'kg', ids, 'batch', 1)
    expect(t.exercises).toHaveLength(3)
    expect(t.exercises[0].sets).toEqual([
      { type: 'warmup', repMin: 10, repMax: 10, targetKg: 40 },
      { type: 'working', repMin: 8, repMax: 8, targetKg: 70 },
      { type: 'working', repMin: 7, repMax: 7, targetKg: 70 },
    ])
    expect(t.exercises[0].restSec).toBe(150)
    expect(t.exercises[0].notes).toBe('pause reps')
    expect(t.exercises[2].sets[0]).toMatchObject({ repMin: 8, repMax: 12 })
    expect(t.exercises[2].notes).toMatch(/placeholder/)
    expect(t.notes).toMatch(/Push\/Pull Day 1/)
    expect(t.notes).toMatch(/logged 2 times/)
  })

  it('imports, refuses duplicate names, and undo removes only unedited routines', async () => {
    const p = parseStrong(CSV)
    const rs = strongRoutines(p)
    const lib = await db.exercises.toArray()
    const mapping: Record<string, ExerciseChoice> = {}
    for (const name of p.exerciseNames.concat('Hanging Leg Raise')) {
      const m = matchExercise(name, lib)
      mapping[name] = m ? { kind: 'existing', id: m.id } : { kind: 'new' }
    }
    expect(mapping['Fancy Cable Thing']).toEqual({ kind: 'new' })
    const before = await db.templates.count()
    const chosen = rs.map(r => ({ routine: r, name: r.suggestedName }))
    const b = await applyStrongRoutines({ fileName: 'x.csv', unit: 'kg', mapping, chosen })
    expect(await db.templates.count()).toBe(before + 2)
    expect(b.counts.routines).toBe(2)
    const custom = await db.exercises.where('name').equals('Fancy Cable Thing').toArray()
    expect(custom).toHaveLength(1)
    expect(await routineNameClashes(['push / pull', 'Other'])).toEqual(new Set(['push / pull']))
    await expect(applyStrongRoutines({ fileName: 'x.csv', unit: 'kg', mapping, chosen })).rejects.toThrow(/already have a routine/)
    await expect(applyStrongRoutines({ fileName: 'x.csv', unit: 'kg', mapping, chosen: [{ routine: rs[0], name: 'A' }, { routine: rs[1], name: 'a' }] })).rejects.toThrow(/same name/)
    // no programme started
    expect(await db.programmes.count()).toBe(0)
    // the user edits one routine; undo keeps it (and the custom exercise it uses)
    const lower = (await db.templates.toArray()).find(t => t.name === 'Lower')!
    await db.templates.update(lower.id, { updatedAt: lower.updatedAt + 1 })
    await undoImport(b.id)
    const left = await db.templates.toArray()
    expect(left.some(t => t.name === 'Lower')).toBe(true)
    expect(left.some(t => t.name === 'Push / Pull')).toBe(false)
    expect(await db.exercises.where('name').equals('Fancy Cable Thing').count()).toBe(0)
  })
})
