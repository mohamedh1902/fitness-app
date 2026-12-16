// Sample files are constructed from the documented MyFitnessPal export layout (not real user exports).
import { describe, expect, it } from 'vitest'
import 'fake-indexeddb/auto'
import { zipSync, strToU8 } from 'fflate'
import { parseMfp, classify, guessWeightUnit, slotFor } from '../../src/core/importers/mfp'
import { applyMfp, planMfp, undoImport, mfpToKg, cardioType } from '../../src/db/importers'
import { db } from '../../src/db/db'

export const NUTRITION = `Date,Meal,Calories,Fat (g),Saturated Fat,Polyunsaturated Fat,Monounsaturated Fat,Trans Fat,Cholesterol,Sodium (mg),Potassium,Carbohydrates (g),Fiber,Sugar,Protein (g),Vitamin A,Vitamin C,Calcium,Iron,Note
2024-01-02,Breakfast,420,12,4,1,3,0,180,600,300,55,6,12,22,10,4,15,8,
2024-01-02,Lunch,650.5,20,6,2,8,0,60,900,500,70,8,9,45,5,20,10,12,
2024-01-02,Snacks,150,5,2,0,1,0,0,100,0,20,2,15,5,0,0,0,0,
2024-01-03,Dinner,800,30,10,0,0,0,0,1200,0,80,5,10,50,0,0,0,0,"pasta night"
`
export const MEASURE = `Date,Weight,Waist
2024-01-02,180.4,
2024-01-03,179.8,86
2024-01-03,179.6,86
`
export const EXERCISE = `Date,Exercise,Type,Exercise Calories,Exercise Minutes,Sets,Reps Per Set,Pounds,Steps,Note
2024-01-02,"Running (jogging), 6 mph",Cardiovascular,450,40,,,,,
2024-01-03,Bench Press,Strength,0,0,3,8,135,,
`
const zip = () => zipSync({ 'File-Export-2024/Nutrition-Summary-2024-01-01-to-2024-01-31.csv': strToU8(NUTRITION), 'File-Export-2024/Measurement-Summary-2024-01-01-to-2024-01-31.csv': strToU8(MEASURE), 'File-Export-2024/Exercise-Summary-2024-01-01-to-2024-01-31.csv': strToU8(EXERCISE) })

describe('MyFitnessPal export', () => {
  it('reads every CSV in the ZIP by its header', () => {
    const p = parseMfp([{ name: 'export.zip', data: zip() }])
    expect(p.files.map(f => f.kind).sort()).toEqual(['exercise', 'measurements', 'nutrition'])
    expect(p.foods).toHaveLength(4)
    const b = p.foods[0]
    expect(b).toMatchObject({ date: '2024-01-02', slot: 'breakfast', kind: 'meal-total', name: 'Breakfast (MyFitnessPal total)' })
    expect(b.nutrients).toMatchObject({ kcal: 420, protein: 22, carbs: 55, fat: 12, fibre: 6, sugar: 12, satFat: 4, sodium: 600, salt: 1.5 })
    expect(b.nutrients.micros).toEqual({ cholesterol: 180, potassium: 300 })
    expect(p.foods[3].note).toBe('pasta night')
    expect(p.notImported.join()).toMatch(/Vitamin A/)
    expect(p.weights).toEqual([{ date: '2024-01-02', value: 180.4 }, { date: '2024-01-03', value: 179.6 }])
    expect(p.measurements).toEqual([{ date: '2024-01-03', site: 'Waist', value: 86 }])
    expect(p.exercises).toHaveLength(2)
  })
  it('flags files it does not recognise', () => {
    const p = parseMfp([{ name: 'other.csv', data: strToU8('a,b\n1,2\n') }])
    expect(p.issues[0]).toMatch(/don't look like a MyFitnessPal export|doesn't|None of these/)
  })
  it('classifies food-level files', () => {
    expect(classify(['Date', 'Meal', 'Food Name', 'Calories'])).toBe('foods')
    expect(slotFor('Meal 5')).toBe('snacks')
    expect(slotFor('Dinner')).toBe('dinner')
    expect(guessWeightUnit([180, 181])).toBe('lb')
    expect(guessWeightUnit([82, 81])).toBe('kg')
    expect(mfpToKg(12, 'st')).toBe(76.2)
    expect(cardioType('Running (jogging), 6 mph')).toBe('run')
  })
  it('imports, skips duplicates on a second run, and undoes cleanly', async () => {
    await db.delete(); await db.open()
    const mine = { id: 'mine', date: '2024-01-02', at: 1, kg: 81 }
    await db.weights.add(mine)
    const p = parseMfp([{ name: 'export.zip', data: zip() }])
    const plan = await planMfp(p)
    expect(plan.dupWeights).toBe(1) // 2 Jan already has the user's own weigh-in
    expect(plan.strengthRows).toBe(1)
    const opts = { fileName: 'export.zip', weightUnit: 'lb' as const, lengthUnit: 'cm' as const, include: { foods: true, weights: true, measurements: true, cardio: true } }
    const b = await applyMfp(plan, opts)
    expect(b.counts).toMatchObject({ foodEntries: 4, weights: 1, measurements: 1, cardio: 1 })
    expect((await db.weights.get('mine'))?.kg).toBe(81) // untouched
    expect((await db.weights.where('date').equals('2024-01-03').first())?.kg).toBe(81.47)
    const again = await planMfp(p)
    expect([again.foods.length, again.weights.length, again.measurements.length, again.cardio.length]).toEqual([0, 0, 0, 0])
    await undoImport(b.id)
    expect(await db.entries.count()).toBe(0)
    expect(await db.weights.count()).toBe(1)
    expect(await db.cardio.count()).toBe(0)
    expect(await db.measurements.count()).toBe(0)
    expect(await db.imports.count()).toBe(0)
  })
})
