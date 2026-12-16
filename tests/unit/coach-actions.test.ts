import { describe, expect, it } from 'vitest'
import { parseAction, quickCommand } from '../../src/services/coachActions'

describe('coach actions', () => {
  it('validates proposals', () => {
    expect(parseAction({ kind: 'log_water', ml: 500 })).toEqual({ kind: 'log_water', ml: 500 })
    expect(parseAction({ kind: 'log_water', ml: 90000 })).toMatch(/between/)
    expect(parseAction({ kind: 'log_weight', kg: '82.456' })).toEqual({ kind: 'log_weight', kg: 82.46 })
    expect(parseAction({ kind: 'set_calorie_target', kcal: 500 })).toMatch(/between/)
    expect(parseAction({ kind: 'log_food_estimate', name: 'Toast', meal: 'brunch', kcal: 200, protein: 6, carbs: 30, fat: 5 })).toMatchObject({ meal: 'snacks', kcal: 200 })
    expect(parseAction({ kind: 'log_food_estimate', name: '', kcal: 200 })).toMatch(/name/)
    expect(parseAction({ kind: 'delete_everything' })).toMatch(/Unknown/)
  })
  it('recognises simple commands offline', () => {
    expect(quickCommand('log 500 ml water')).toEqual({ kind: 'log_water', ml: 500 })
    expect(quickCommand('add 1.5 l of water')).toEqual({ kind: 'log_water', ml: 1500 })
    expect(quickCommand('log weight 82.4 kg')).toEqual({ kind: 'log_weight', kg: 82.4 })
    expect(quickCommand('I weighed 180 lb')).toEqual({ kind: 'log_weight', kg: 81.65 })
    expect(quickCommand('start a workout')).toEqual({ kind: 'start_workout' })
    expect(quickCommand('how much protein left?')).toBeUndefined()
  })
})
