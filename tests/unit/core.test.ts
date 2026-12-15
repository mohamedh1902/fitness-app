import { describe, expect, it } from 'vitest'
import { addDays, ageFrom, dateKey, daysBetween, startOfWeek } from '../../src/core/dates'
import { cmToFtIn, fmtWeight, ftInToCm, kcalToKj, kgToLb, kgToStLb, lbToKg, weightToKg } from '../../src/core/units'
import { energyConsistency, normaliseSalt, recipeNutrition, scale, sum, validatePer100, entryAmount } from '../../src/core/nutrition'
import { activityFactor, bmr, bmrMifflin, calorieTarget, clampRate, defaultMacroSettings, macroTargets } from '../../src/core/energy'
import { dailyWeights, trendSeries, weightStats } from '../../src/core/trend'
import { estimateExpenditure } from '../../src/core/expenditure'

describe('dates', () => {
  it('uses the local calendar day in the given time zone', () => {
    const at = new Date('2026-06-30T23:30:00Z') // 00:30 BST on 1 July
    expect(dateKey(at, 'Europe/London')).toBe('2026-07-01')
    expect(dateKey(at, 'UTC')).toBe('2026-06-30')
    expect(dateKey(new Date('2026-12-31T23:30:00Z'), 'Europe/London')).toBe('2026-12-31') // GMT in winter
  })
  it('adds days across month and DST boundaries', () => {
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(daysBetween('2026-01-01', '2026-03-01')).toBe(59)
  })
  it('weeks start on Monday', () => {
    expect(startOfWeek('2026-12-15')).toBe('2026-12-14') // Tue → Mon
    expect(startOfWeek('2026-12-20')).toBe('2026-12-14') // Sun → Mon
  })
  it('computes age correctly around birthdays', () => {
    expect(ageFrom('1990-12-16', '2026-12-15')).toBe(35)
    expect(ageFrom('1990-12-15', '2026-12-15')).toBe(36)
  })
})

describe('units', () => {
  it('converts weight both ways', () => {
    expect(kgToLb(100)).toBeCloseTo(220.462, 3)
    expect(lbToKg(kgToLb(83.4))).toBeCloseTo(83.4, 9)
    expect(kgToStLb(80)).toEqual({ st: 12, lb: 8.4 })
    expect(weightToKg(12 + 8.4 / 14, 'st')).toBeCloseTo(80, 1)
    expect(fmtWeight(80, 'st')).toBe('12 st 8.4 lb')
  })
  it('converts height and energy', () => {
    expect(cmToFtIn(180)).toEqual({ ft: 5, inch: 10.9 })
    expect(ftInToCm(6, 0)).toBeCloseTo(182.88, 2)
    expect(kcalToKj(100)).toBeCloseTo(418.4, 5)
  })
})

describe('nutrition maths', () => {
  const oats = { kcal: 375, protein: 11, carbs: 60, fat: 8, fibre: 9, sugar: 1, salt: 0.01 }
  it('scales per-100 g values to servings', () => {
    const n = scale(oats, 40)
    expect(n.kcal).toBeCloseTo(150, 9)
    expect(n.protein).toBeCloseTo(4.4, 9)
    expect(n.fibre).toBeCloseTo(3.6, 9)
    expect(entryAmount({ label: '1 bowl', grams: 40 }, 1.5)).toBe(60)
    expect(() => entryAmount({ label: 'x', grams: 40 }, 0)).toThrow()
  })
  it('keeps missing values missing rather than zero', () => {
    const n = scale({ kcal: 100, protein: 1, carbs: 1, fat: 1 }, 50)
    expect(n.fibre).toBeUndefined()
    expect(sum([n, scale(oats, 100)]).fibre).toBe(9)
  })
  it('derives salt from sodium (UK labels)', () => {
    expect(normaliseSalt({ kcal: 0, protein: 0, carbs: 0, fat: 0, sodium: 400 }).salt).toBeCloseTo(1, 9)
  })
  it('flags impossible label values', () => {
    expect(validatePer100({ kcal: 950, protein: 0, carbs: 0, fat: 100 }, 'g')).toHaveLength(1)
    expect(validatePer100({ kcal: 300, protein: 50, carbs: 50, fat: 10 }, 'g').join()).toMatch(/more than 100/)
    expect(validatePer100({ kcal: 375, protein: 11, carbs: 60, fat: 8, sugar: 70 }, 'g').join()).toMatch(/Sugars/)
    expect(validatePer100(oats, 'g')).toEqual([])
  })
  it('checks energy against macros', () => {
    expect(energyConsistency(oats).ok).toBe(true)
    expect(energyConsistency({ kcal: 100, protein: 20, carbs: 50, fat: 20 }).ok).toBe(false)
  })
  it('computes recipe per serving and per 100 g using cooked weight', () => {
    const r = recipeNutrition({
      servings: 4,
      cookedWeightG: 1200,
      ingredients: [
        { name: 'rice', grams: 300, basis: 'g', per100: { kcal: 350, protein: 7, carbs: 78, fat: 1 } },
        { name: 'chicken', grams: 600, basis: 'g', per100: { kcal: 110, protein: 24, carbs: 0, fat: 1.5 } },
      ],
    })
    expect(r.total.kcal).toBeCloseTo(1050 + 660, 9)
    expect(r.perServing.kcal).toBeCloseTo(427.5, 9)
    expect(r.perServing.protein).toBeCloseTo((21 + 144) / 4, 9)
    expect(r.per100.kcal).toBeCloseTo(1710 / 12, 9)
    expect(r.servingWeightG).toBe(300)
    const raw = recipeNutrition({ servings: 2, ingredients: [{ name: 'x', grams: 200, basis: 'g', per100: { kcal: 100, protein: 10, carbs: 10, fat: 2 } }] })
    expect(raw.per100.kcal).toBeCloseTo(100, 9)
    expect(() => recipeNutrition({ servings: 0, ingredients: [] })).toThrow()
  })
})

describe('energy and targets', () => {
  it('Mifflin–St Jeor matches the published equation', () => {
    expect(bmrMifflin({ sex: 'male', weightKg: 80, heightCm: 180, age: 30 })).toBe(800 + 1125 - 150 + 5)
    expect(bmrMifflin({ sex: 'female', weightKg: 65, heightCm: 165, age: 40 })).toBeCloseTo(650 + 1031.25 - 200 - 161, 9)
  })
  it('uses Katch–McArdle only with a measured body fat', () => {
    expect(bmr({ weightKg: 80, heightCm: 180, age: 30, sex: 'male', bodyFatPct: 15 }).value).toBeCloseTo(370 + 21.6 * 68, 9)
    expect(() => bmr({ weightKg: 0, heightCm: 180, age: 30 })).toThrow()
  })
  it('activity factor grows with steps and training', () => {
    expect(activityFactor(3000, 0)).toBe(1.2)
    expect(activityFactor(11000, 4)).toBe(1.6)
  })
  it('clamps unsafe rates and respects calorie floors', () => {
    expect(clampRate(-2, 80).rate).toBeCloseTo(-0.8, 9)
    const t = calorieTarget(2500, -0.5, 80, 'male')
    expect(t.target).toBe(Math.round((2500 - 550) / 10) * 10)
    expect(calorieTarget(1500, -0.6, 60, 'female').target).toBe(1200)
  })
  it('macros add up to the calorie target', () => {
    const s = defaultMacroSettings()
    const m = macroTargets(2200, 80, s, 180)
    expect(m.protein).toBe(144)
    expect(Math.abs(m.protein * 4 + m.carbs * 4 + m.fat * 9 - 2200)).toBeLessThan(10)
    const keto = macroTargets(2000, 80, { ...s, preset: 'keto' }, 180)
    expect(keto.carbs).toBe(30)
    expect(Math.abs(keto.protein * 4 + keto.carbs * 4 + keto.fat * 9 - 2000)).toBeLessThan(10)
    const ratio = macroTargets(2000, 80, { ...s, mode: 'ratio', proteinPct: 30, carbPct: 40, fatPct: 30 })
    expect(ratio).toMatchObject({ protein: 150, carbs: 200, fat: 67 })
    expect(() => macroTargets(2000, 80, { ...s, mode: 'ratio', proteinPct: 30, carbPct: 30, fatPct: 30 })).toThrow()
  })
  it('caps protein reference weight at high BMI', () => {
    const m = macroTargets(2400, 130, defaultMacroSettings(), 175)
    expect(m.protein).toBe(Math.round(1.8 * 27.5 * 1.75 * 1.75))
  })
  it('handles very low calories without negative macros', () => {
    const m = macroTargets(900, 90, defaultMacroSettings(), 180)
    expect(m.carbs).toBeGreaterThanOrEqual(0)
    expect(m.fat).toBeGreaterThanOrEqual(0)
    expect(m.notes.length).toBeGreaterThan(0)
  })
})

describe('trend weight', () => {
  it('averages multiple weigh-ins on one day', () => {
    expect(dailyWeights([{ date: '2026-01-01', kg: 80 }, { date: '2026-01-01', kg: 81 }])).toEqual([{ date: '2026-01-01', kg: 80.5, count: 2 }])
  })
  it('barely reacts to a single water-weight spike', () => {
    const e = Array.from({ length: 10 }, (_, i) => ({ date: addDays('2026-01-01', i), kg: 80 }))
    e.push({ date: '2026-01-11', kg: 82 })
    const s = trendSeries(e)
    expect(s[s.length - 1].trend).toBeCloseTo(80.2, 6)
  })
  it('treats gaps as elapsed time', () => {
    const s = trendSeries([{ date: '2026-01-01', kg: 80 }, { date: '2026-01-11', kg: 79 }])
    expect(s).toHaveLength(11)
    expect(s[10].trend).toBeCloseTo(80 - (1 - 0.9 ** 10), 6)
    expect(s[5].scale).toBeUndefined()
  })
  it('reports weekly rate and averages', () => {
    const e = Array.from({ length: 35 }, (_, i) => ({ date: addDays('2026-01-01', i), kg: 90 - i * (0.5 / 7) }))
    const st = weightStats(e, addDays('2026-01-01', 34))
    expect(st.weeklyRateKg!).toBeCloseTo(-0.5, 1)
    expect(st.avg7!).toBeCloseTo(90 - 31 * (0.5 / 7), 6)
    expect(st.daysOfData).toBe(35)
  })
})

describe('adaptive expenditure', () => {
  // deterministic pseudo-random noise
  function rng(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296 } }
  function simulate(trueTdee: number, intakeKcal: number, days: number, startKg: number, noiseKg = 0.6, logEvery = 1) {
    const r = rng(42)
    const intake = [] as { date: string; kcal: number }[]
    const weights = [] as { date: string; kg: number }[]
    let kg = startKg
    for (let i = 0; i < days; i++) {
      const date = addDays('2026-01-01', i)
      const eaten = intakeKcal + (r() - 0.5) * 400
      if (i % logEvery === 0) intake.push({ date, kcal: eaten })
      kg += (eaten - trueTdee) / 7700
      weights.push({ date, kg: kg + (r() - 0.5) * 2 * noiseKg })
    }
    return { intake, weights, today: addDays('2026-01-01', days - 1) }
  }
  it('does not adjust with insufficient data', () => {
    const { intake, weights, today } = simulate(2600, 2100, 6, 85)
    const r = estimateExpenditure(intake, weights, 2300, today)
    expect(r.estimate).toBe(2300)
    expect(r.confidence).toBe('insufficient')
    expect(r.needs.length).toBeGreaterThan(0)
  })
  it('converges towards true expenditure from a wrong formula estimate', () => {
    const { intake, weights, today } = simulate(2600, 2100, 56, 85)
    const r = estimateExpenditure(intake, weights, 2250, today)
    expect(Math.abs(r.estimate - 2600)).toBeLessThan(150)
    expect(['moderate', 'high']).toContain(r.confidence)
  })
  it('moves gradually, never jumping on a few days', () => {
    const { intake, weights, today } = simulate(3000, 2000, 60, 90)
    const r = estimateExpenditure(intake, weights, 2200, today)
    for (let i = 1; i < r.series.length; i++) expect(Math.abs(r.series[i].estimate - r.series[i - 1].estimate)).toBeLessThanOrEqual(50.0001)
  })
  it('works for a gaining user too', () => {
    const { intake, weights, today } = simulate(2400, 2800, 56, 70)
    const r = estimateExpenditure(intake, weights, 2700, today)
    expect(Math.abs(r.estimate - 2400)).toBeLessThan(150)
  })
})

import { fmtWeight as fw } from '../../src/core/units'
describe('stone formatting', () => {
  it('shows small changes in pounds only', () => { expect(fw(-0.36, 'st')).toBe('−0.8 lb') })
  it('carries 14 lb into a stone', () => { expect(fw(6.35 * 13 - 0.01, 'st')).toBe('13 st 0 lb') })
  it('formats body weight', () => { expect(fw(84.4, 'st')).toBe('13 st 4.1 lb') })
})
