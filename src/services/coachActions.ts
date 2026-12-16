// Actions the coach can PROPOSE. Nothing here runs until the person taps Confirm on the card in the chat.
// Every proposal is validated before it is shown, and again before it runs.
import { db, uid } from '../db/db'
import { addWeight, quickAdd, saveProfile, startWorkout } from '../db/repo'
import type { MealSlot } from '../core/types'
import { MEAL_SLOTS } from '../core/types'

export type CoachAction =
  | { kind: 'log_water'; ml: number }
  | { kind: 'log_weight'; kg: number }
  | { kind: 'log_food_estimate'; name: string; meal: MealSlot; kcal: number; protein: number; carbs: number; fat: number }
  | { kind: 'start_workout'; routine?: string }
  | { kind: 'set_calorie_target'; kcal: number }

export interface ProposedAction { id: string; action: CoachAction; status: 'pending' | 'done' | 'dismissed'; result?: string }

const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(+v) ? +v : NaN)

/** Turn untrusted model/tool input into a valid action, or explain why not. */
export function parseAction(i: Record<string, unknown>): CoachAction | string {
  switch (i.kind) {
    case 'log_water': { const ml = Math.round(n(i.ml)); return ml >= 50 && ml <= 3000 ? { kind: 'log_water', ml } : 'Water must be between 50 and 3000 ml.' }
    case 'log_weight': { const kg = Math.round(n(i.kg) * 100) / 100; return kg >= 20 && kg <= 400 ? { kind: 'log_weight', kg } : 'Weight must be between 20 and 400 kg.' }
    case 'log_food_estimate': {
      const meal = MEAL_SLOTS.includes(i.meal as MealSlot) ? (i.meal as MealSlot) : 'snacks'
      const v = { kcal: n(i.kcal), protein: n(i.protein ?? 0), carbs: n(i.carbs ?? 0), fat: n(i.fat ?? 0) }
      if (!(typeof i.name === 'string' && i.name.trim())) return 'A food estimate needs a name.'
      if (!(v.kcal >= 0 && v.kcal <= 5000) || [v.protein, v.carbs, v.fat].some(x => !(x >= 0 && x <= 500))) return 'Those nutrition numbers are out of range.'
      return { kind: 'log_food_estimate', name: i.name.trim().slice(0, 80), meal, kcal: Math.round(v.kcal), protein: Math.round(v.protein), carbs: Math.round(v.carbs), fat: Math.round(v.fat) }
    }
    case 'start_workout': return { kind: 'start_workout', routine: typeof i.routine === 'string' && i.routine.trim() ? i.routine.trim() : undefined }
    case 'set_calorie_target': { const kcal = Math.round(n(i.kcal)); return kcal >= 1200 && kcal <= 6000 ? { kind: 'set_calorie_target', kcal } : 'Calorie targets must be between 1200 and 6000 kcal.' }
    default: return `Unknown action "${String(i.kind)}".`
  }
}

export function describe(a: CoachAction, fmtKg: (kg: number) => string, mealLabel: (m: MealSlot) => string): { title: string; detail?: string } {
  switch (a.kind) {
    case 'log_water': return { title: `Log ${a.ml} ml of water`, detail: 'Added to today.' }
    case 'log_weight': return { title: `Log weight: ${fmtKg(a.kg)}`, detail: 'Added as today\'s weigh-in.' }
    case 'log_food_estimate': return { title: `Add "${a.name}" to ${mealLabel(a.meal)}`, detail: `${a.kcal} kcal · P ${a.protein} g · C ${a.carbs} g · F ${a.fat} g. Saved as an estimate, which you can edit in the diary.` }
    case 'start_workout': return { title: a.routine ? `Start workout: ${a.routine}` : 'Start an empty workout' }
    case 'set_calorie_target': return { title: `Change your calorie target to ${a.kcal} kcal`, detail: 'This replaces your current daily target. You can change it back in You → Targets.' }
  }
}

/** Runs a confirmed action. Returns a short result and, for workouts, where to go next. */
export async function execute(a: CoachAction, today: string): Promise<{ result: string; go?: string }> {
  const v = parseAction(a as unknown as Record<string, unknown>)
  if (typeof v === 'string') throw new Error(v)
  switch (v.kind) {
    case 'log_water': await db.water.add({ id: uid(), date: today, ml: v.ml, at: Date.now() }); return { result: `Logged ${v.ml} ml of water.` }
    case 'log_weight': await addWeight(v.kg, today, 'Logged from coach'); return { result: 'Weigh-in logged.' }
    case 'log_food_estimate': await quickAdd(today, v.meal, { kcal: v.kcal, protein: v.protein, carbs: v.carbs, fat: v.fat }, v.name); return { result: `Added ${v.name} (estimate).` }
    case 'start_workout': {
      const t = v.routine ? (await db.templates.toArray()).find(x => x.name.toLowerCase() === v.routine!.toLowerCase()) ?? (await db.templates.toArray()).find(x => x.name.toLowerCase().includes(v.routine!.toLowerCase())) : undefined
      if (v.routine && !t) throw new Error(`No routine called "${v.routine}".`)
      await startWorkout(t)
      return { result: `Started ${t?.name ?? 'a workout'}.`, go: '/live' }
    }
    case 'set_calorie_target': await saveProfile({ calorieTarget: v.kcal }); return { result: `Calorie target set to ${v.kcal} kcal.` }
  }
}

/** Offline: recognise simple commands without AI. They still need confirming. */
export function quickCommand(q: string): CoachAction | undefined {
  const s = q.toLowerCase()
  let m = s.match(/(?:log|add|drank|had)\s+(\d+(?:\.\d+)?)\s*(ml|l|litres?|liters?)\b.*water|water.*?(\d+(?:\.\d+)?)\s*(ml|l)\b/)
  if (m) { const v = +(m[1] ?? m[3]), u = m[2] ?? m[4]; const ml = u.startsWith('l') && u !== 'ml' ? v * 1000 : v; const a = parseAction({ kind: 'log_water', ml }); return typeof a === 'string' ? undefined : a }
  m = s.match(/(?:log|add|record)\s+(?:my\s+)?weight\s+(?:of\s+)?(\d+(?:\.\d+)?)\s*(kg|lb|lbs)?|(?:i\s+)?weigh(?:ed)?\s+(\d+(?:\.\d+)?)\s*(kg|lb|lbs)/)
  if (m) { const v = +(m[1] ?? m[3]), u = m[2] ?? m[4] ?? 'kg'; const a = parseAction({ kind: 'log_weight', kg: u.startsWith('lb') ? v * 0.45359237 : v }); return typeof a === 'string' ? undefined : a }
  if (/^(start|begin)\b.*(workout|session|training)/.test(s)) return { kind: 'start_workout' }
  return undefined
}

export const PROPOSE_TOOL = {
  name: 'propose_action',
  description: 'Propose ONE change for the user to confirm: log water, log a weigh-in, add an estimated food entry, start a workout, or change the daily calorie target. Nothing happens until the user taps Confirm on a card. Only propose when the user asked for it or clearly agreed. Never call this for a calorie target change unless the user explicitly asked to change their target.',
  input_schema: {
    type: 'object', additionalProperties: false, required: ['kind'],
    properties: {
      kind: { type: 'string', enum: ['log_water', 'log_weight', 'log_food_estimate', 'start_workout', 'set_calorie_target'] },
      ml: { type: 'number', description: 'log_water: millilitres' },
      kg: { type: 'number', description: 'log_weight: kilograms (convert from lb or stone first)' },
      name: { type: 'string', description: 'log_food_estimate: short food name' },
      meal: { type: 'string', enum: ['breakfast', 'lunch', 'dinner', 'snacks', 'drinks'] },
      kcal: { type: 'number', description: 'log_food_estimate: total kcal; set_calorie_target: new daily target' },
      protein: { type: 'number' }, carbs: { type: 'number' }, fat: { type: 'number' },
      routine: { type: 'string', description: 'start_workout: routine name, or omit for an empty workout' },
    },
  },
}
