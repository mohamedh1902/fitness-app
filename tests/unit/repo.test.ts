import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { useDatabase, db } from '../../src/db/db'
import * as repo from '../../src/db/repo'
import type { FoodItem } from '../../src/core/types'
import { detectPrs, sessionStats } from '../../src/core/workout'
import { EXERCISES } from '../../src/data/exercises'
import { weightStats } from '../../src/core/trend'

let n = 0
beforeEach(async () => { useDatabase('test-' + n++); await repo.ensureSeeded() })

const oats: FoodItem = { id: 'oats', name: 'Porridge oats', source: 'custom', basis: 'g', per100: { kcal: 375, protein: 11, carbs: 60, fat: 8, fibre: 9 }, servings: [{ label: '1 bowl (40 g)', grams: 40 }], createdAt: 0, updatedAt: 0 }

describe('nutrition journey', () => {
  it('log, change serving, edit, delete, undo and totals', async () => {
    await repo.upsertFood(oats)
    const e = await repo.logFood(oats, oats.servings[0], 1, 'breakfast', '2026-12-15')
    expect(e.nutrients.kcal).toBeCloseTo(150, 9)
    const edited = await repo.updateEntry(e.id, { servingCount: 1.5 })
    expect(edited.grams).toBe(60)
    expect(edited.nutrients.kcal).toBeCloseTo(225, 9)
    expect(edited.nutrients.protein).toBeCloseTo(6.6, 9)
    await repo.updateEntry(e.id, { serving: { label: '1 g', grams: 1 }, servingCount: 80 })
    expect((await repo.dayTotals('2026-12-15')).kcal).toBeCloseTo(300, 9)
    await repo.logFood(oats, { label: '100 g', grams: 100 }, 1, 'snacks', '2026-12-15')
    expect((await repo.dayTotals('2026-12-15')).kcal).toBeCloseTo(675, 9)
    await repo.deleteEntries([e.id])
    expect((await repo.dayTotals('2026-12-15')).kcal).toBeCloseTo(375, 9)
    expect(await repo.undoLast()).toMatch(/Deleted/)
    expect((await repo.dayTotals('2026-12-15')).kcal).toBeCloseTo(675, 9)
    await expect(repo.updateEntry(e.id, { servingCount: 0 })).rejects.toThrow()
  })
  it('copies a meal to another day and keeps the original', async () => {
    await repo.logFood(oats, oats.servings[0], 1, 'breakfast', '2026-12-14')
    const src = await repo.dayEntries('2026-12-14')
    await repo.copyEntries(src, '2026-12-15')
    expect((await repo.dayEntries('2026-12-15'))[0].meal).toBe('breakfast')
    expect(await repo.dayEntries('2026-12-14')).toHaveLength(1)
  })
  it('does not overwrite a user-corrected food with database data', async () => {
    await repo.upsertFood({ ...oats, id: 'mine', barcode: '123', source: 'custom' })
    const r = await repo.upsertFood({ ...oats, id: 'off', barcode: '123', source: 'off', per100: { ...oats.per100, kcal: 999 } })
    expect(r.per100.kcal).toBe(375)
  })
  it('lists recent foods', async () => {
    await repo.upsertFood(oats)
    await repo.logFood(oats, oats.servings[0], 1, 'breakfast', repo.today())
    await repo.logFood(oats, oats.servings[0], 1, 'breakfast', repo.today())
    const r = await repo.recentFoods()
    expect(r[0]).toMatchObject({ key: 'oats', count: 2 })
  })
  it('intake days ignore partial days and excluded days', async () => {
    await repo.logFood(oats, { label: '100 g', grams: 100 }, 6, 'lunch', '2026-12-01')
    await repo.logFood(oats, { label: '100 g', grams: 100 }, 1, 'lunch', '2026-12-02')
    await repo.logFood(oats, { label: '100 g', grams: 100 }, 6, 'lunch', '2026-12-03')
    await db.dayStatus.put({ date: '2026-12-03', excluded: true })
    expect(await repo.intakeDays('2026-12-01', '2026-12-31')).toEqual([{ date: '2026-12-01', kcal: 2250 }])
  })
})

describe('recipes', () => {
  it('saves, calculates per serving and logs like a food', async () => {
    const r = await repo.saveRecipe({ name: 'Chilli', servings: 4, cookedWeightG: 1600, ingredients: [
      { name: 'Beef mince 5%', grams: 500, basis: 'g', per100: { kcal: 137, protein: 21, carbs: 0, fat: 5.5 } },
      { name: 'Kidney beans', grams: 400, basis: 'g', per100: { kcal: 100, protein: 7, carbs: 14, fat: 0.5 } },
    ] })
    const food = (await db.foods.get(r.foodId!))!
    expect(food.source).toBe('recipe')
    expect(food.servings[0].grams).toBe(400)
    const e = await repo.logFood(food, food.servings[0], 1, 'dinner', '2026-12-15')
    expect(e.nutrients.kcal).toBeCloseTo((685 + 400) / 4, 6)
    expect(e.nutrients.protein).toBeCloseTo((105 + 28) / 4, 6)
    // edit servings: per-serving updates, food stays linked
    await repo.saveRecipe({ ...r, servings: 5 })
    const f2 = (await db.foods.get(r.foodId!))!
    expect(f2.servings[0].grams).toBe(320)
    await expect(repo.saveRecipe({ name: '', servings: 1, ingredients: [] })).rejects.toThrow()
  })
  it('saved meals log every item', async () => {
    await repo.logFood(oats, oats.servings[0], 1, 'breakfast', '2026-12-14')
    const m = await repo.saveMeal('Usual breakfast', await repo.dayEntries('2026-12-14'))
    await repo.logItems(m.items, '2026-12-15', 'breakfast')
    expect((await repo.dayTotals('2026-12-15')).kcal).toBeCloseTo(150, 9)
  })
})

describe('weight', () => {
  it('stores weigh-ins and supports multiple per day', async () => {
    await repo.addWeight(80, '2026-12-14')
    await repo.addWeight(81, '2026-12-14')
    await repo.addWeight(80.2, '2026-12-15')
    const st = weightStats(await db.weights.toArray(), '2026-12-15')
    expect(st.daysOfData).toBe(2)
    expect(st.latest?.kg).toBe(80.2)
    await expect(repo.addWeight(5, '2026-12-15')).rejects.toThrow()
  })
})

describe('workouts', () => {
  it('creates from a template, logs, finishes and finds PRs', async () => {
    const lib = new Map(EXERCISES.map(e => [e.id, e]))
    const t = { id: 't1', name: 'Push', createdAt: 0, updatedAt: 0, exercises: [{ key: 'a', exerciseId: 'bench-press', restSec: 150, sets: [{ type: 'warmup' as const, repMin: 8, repMax: 8 }, { type: 'working' as const, repMin: 6, repMax: 8, targetKg: 80 }, { type: 'working' as const, repMin: 6, repMax: 8, targetKg: 80 }] }] }
    await db.templates.put(t)
    const s1 = await repo.startWorkout(t, '2026-12-01')
    expect(await repo.startWorkout(t)).toMatchObject({ id: s1.id }) // only one active session
    s1.exercises[0].sets = s1.exercises[0].sets.map((st, i) => ({ ...st, kg: i === 0 ? 40 : 80, reps: 8, done: true }))
    const f1 = await repo.finishWorkout(s1)
    expect(sessionStats(f1, lib).volume).toBe(80 * 16)
    const s2 = await repo.startWorkout(t, '2026-12-04')
    s2.exercises[0].sets = s2.exercises[0].sets.map((st, i) => ({ ...st, kg: i === 0 ? 40 : 82.5, reps: i === 2 ? 0 : 7, done: i < 2 }))
    const f2 = await repo.finishWorkout(s2)
    expect(f2.exercises[0].sets).toHaveLength(2) // unfinished set dropped
    const prs = detectPrs(f2, await db.sessions.toArray())
    expect(prs.map(p => p.kind)).toContain('weight')
    const copy = await repo.duplicateTemplate('t1')
    expect(copy?.name).toBe('Push (copy)')
  })
})

describe('data rights', () => {
  it('exports without secrets and deletes everything', async () => {
    await repo.saveSettings({ ai: { provider: 'anthropic', model: 'x', allowDataAccess: true, apiKey: 'sk-secret' } })
    await repo.addWeight(80, '2026-12-14')
    const ex = await repo.exportAll()
    expect(JSON.stringify(ex)).not.toContain('sk-secret')
    expect((ex.weights as unknown[]).length).toBe(1)
    await repo.deleteEverything()
    expect(await db.weights.count()).toBe(0)
  })
  it('round-trips an export', async () => {
    await repo.addWeight(80, '2026-12-14')
    const ex = await repo.exportAll()
    await repo.deleteEverything()
    await repo.importAll(ex)
    expect(await db.weights.count()).toBe(1)
    await expect(repo.importAll({ foo: 1 })).rejects.toThrow()
  })
})
