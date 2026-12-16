import 'fake-indexeddb/auto'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { db, setDirtyListener, untracked, useDatabase } from '../../src/db/db'
import * as repo from '../../src/db/repo'
import { ALL_EXERCISES, RETIRED_EXERCISES } from '../../src/data/library'
import { EQUIPMENT_BY_ID, EQUIPMENT_CATALOGUE } from '../../src/data/equipment'
import { loadCatalogue, type Catalogue } from '../../src/data/catalogue'
import { searchExercises } from '../../src/features/workout/search'
import type { Exercise } from '../../src/core/types'

const store = new Map<string, string>()
;(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) }

const MUSCLES = new Set(['chest', 'front-delts', 'side-delts', 'rear-delts', 'lats', 'upper-back', 'traps', 'lower-back', 'biceps', 'triceps', 'forearms', 'abs', 'obliques', 'glutes', 'quads', 'hamstrings', 'adductors', 'abductors', 'calves', 'cardio'])
let cat: Catalogue
beforeAll(async () => { cat = await loadCatalogue() })

describe('exercise catalogue data', () => {
  it('has at least 1,300 exercises with no duplicate ids or names', () => {
    const all = [...ALL_EXERCISES, ...cat.exercises]
    expect(all.length).toBe(cat.counts.total)
    expect(all.length).toBeGreaterThanOrEqual(1300)
    expect(new Set(all.map(e => e.id)).size).toBe(all.length)
    expect(new Set(all.map(e => e.name.toLowerCase())).size).toBe(all.length)
    for (const id of Object.keys(RETIRED_EXERCISES)) expect(all.some(e => e.id === id)).toBe(false)
  })
  it('every record is complete and valid', () => {
    for (const e of cat.exercises) {
      expect(e.primary.length, e.id).toBeGreaterThan(0)
      for (const m of [...e.primary, ...e.secondary]) expect(MUSCLES.has(m), `${e.id}: ${m}`).toBe(true)
      expect(e.instructions.length, e.id).toBeGreaterThan(0)
      expect(e.level, e.id).toMatch(/beginner|intermediate|advanced/)
      expect(e.kind, e.id).toBeTruthy()
      expect(e.goals?.length, e.id).toBeGreaterThan(0)
      for (const q of e.equipmentIds ?? []) expect(EQUIPMENT_BY_ID[q], `${e.id}: ${q}`).toBeTruthy()
      expect(['authored', 'free-exercise-db']).toContain(e.source)
    }
  })
  it('covers every area the brief lists', () => {
    const all = [...ALL_EXERCISES, ...cat.exercises]
    const has = (f: (e: Exercise) => boolean) => all.filter(f).length
    for (const m of ['chest', 'lats', 'upper-back', 'front-delts', 'side-delts', 'rear-delts', 'biceps', 'triceps', 'quads', 'hamstrings', 'glutes', 'calves', 'abs', 'obliques']) expect(has(e => e.primary.includes(m as never)), m).toBeGreaterThan(10)
    for (const k of ['olympic', 'plyometric', 'stretching', 'mobility', 'cardio', 'conditioning', 'strongman']) expect(has(e => e.kind === k), k).toBeGreaterThan(15)
    for (const t of ['band', 'kettlebell', 'bodyweight', 'smith', 'machine', 'cable']) expect(has(e => e.equipment === t), t).toBeGreaterThan(20)
    expect(has(e => (e.equipmentIds ?? []).includes('suspension-trainer'))).toBeGreaterThan(10)
  })
  it('equipment catalogue has at least 250 distinct items', () => {
    expect(EQUIPMENT_CATALOGUE.length).toBeGreaterThanOrEqual(250)
    expect(new Set(EQUIPMENT_CATALOGUE.map(e => e.id)).size).toBe(EQUIPMENT_CATALOGUE.length)
    expect(new Set(EQUIPMENT_CATALOGUE.map(e => e.name.toLowerCase())).size).toBe(EQUIPMENT_CATALOGUE.length)
  })
  it('search finds exercises by other apps’ names', () => {
    const all = [...ALL_EXERCISES.map(e => ({ ...e, ...cat.corePatches[e.id] })), ...cat.exercises]
    expect(searchExercises(all, 'Incline Bench Press (Plate Loaded Machine)')[0].id).toBe('pl-incline-chest-press')
    expect(searchExercises(all, 'Standing Machine Lat Raise')[0].id).toBe('standing-machine-lateral-raise')
    expect(searchExercises(all, 'side lateral raise')[0].id).toBe('lateral-raise')
  })
})

describe('catalogue seeding', () => {
  let n = 0
  const dirty: string[] = []
  beforeEach(async () => { store.clear(); dirty.length = 0; setDirtyListener((t, ks) => { for (const k of ks) dirty.push(`${t}:${k}`) }); useDatabase('cat-' + n++); await repo.ensureSeeded(); await repo.whenCatalogueReady() })

  it('adds the catalogue without queueing built-ins for upload', async () => {
    expect(await db.exercises.count()).toBe(cat.counts.total)
    expect(dirty.filter(d => d.startsWith('exercises:'))).toEqual([])
  })
  it('keeps what the user set and never overwrites custom exercises', async () => {
    await db.exercises.update('bench-press', { favourite: true, loadIncrementKg: 1.25 })
    await db.exercises.put({ ...(await db.exercises.get('fx-air-bike')) ?? cat.exercises[0], id: 'mine', name: 'My move', custom: true, source: undefined })
    expect(dirty).toContain('exercises:bench-press')
    await repo.ensureCatalogue(true)
    const b = await db.exercises.get('bench-press')
    expect(b?.favourite).toBe(true)
    expect(b?.loadIncrementKg).toBe(1.25)
    expect(b?.aliases).toContain('Barbell Bench Press - Medium Grip')
    expect((await db.exercises.get('mine'))?.name).toBe('My move')
  })
  it('removes a retired duplicate only when nothing uses it', async () => {
    useDatabase('cat-retire-' + n++)
    await db.exercises.put({ ...ALL_EXERCISES.find(e => e.id === 'lunge')!, id: 'walking-lunge' })
    await repo.ensureSeeded(); await repo.whenCatalogueReady()
    expect(await db.exercises.get('walking-lunge')).toBeUndefined()
    useDatabase('cat-retire-' + n++)
    await db.exercises.put({ ...ALL_EXERCISES.find(e => e.id === 'lunge')!, id: 'walking-lunge' })
    await db.templates.put({ id: 't', name: 'T', exercises: [{ key: 'k', exerciseId: 'walking-lunge', sets: [], restSec: 60 }], createdAt: 0, updatedAt: 0 })
    store.clear(); await repo.ensureSeeded(); await repo.whenCatalogueReady()
    expect(await db.exercises.get('walking-lunge')).toBeTruthy()
  })
  it('a write the user makes during an untracked transaction is still recorded', async () => {
    dirty.length = 0
    let release!: () => void
    const gate = new Promise<void>(r => { release = r })
    const bg = untracked(['weights'], async () => { await db.weights.put({ id: 'srv', date: '2026-12-01', kg: 80, at: 1 } as never); await gate })
    const user = db.entries.put({ id: 'user-entry', date: '2026-12-16' } as never)
    await user; release(); await bg
    expect(dirty).toContain('entries:user-entry')
    expect(dirty).not.toContain('weights:srv')
  })
})
