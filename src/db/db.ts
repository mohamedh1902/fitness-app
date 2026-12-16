import Dexie, { type Table } from 'dexie'
import type {
  ActivityDay, AppSettings, CardioSession, CoachingCheckin, Exercise, FoodEntry, FoodItem, Habit, MealPlanItem, MealTemplate,
  Measurement, Profile, Programme, ProgressPhoto, Recipe, ShoppingItem, Supplement, SupplementLog, WaterLog, WeightEntry,
  WellnessCheckin, WorkoutSession, WorkoutTemplate,
} from '../core/types'

export interface DayStatus { date: string; excluded: boolean } // days excluded from expenditure maths
export interface UndoRecord { id?: number; at: number; label: string; table: string; rows: unknown[]; op: 'delete' | 'update' | 'add' }
/** A photo or video attached to an exercise by the user. Licence and author are kept for anything not their own. */
export interface ExerciseMedia {
  id: string
  exerciseId: string
  kind: 'image' | 'video' | 'link'
  url?: string // remote media (must be licensed for this use)
  blob?: Blob // the user's own photo or clip, stored on this device
  title?: string
  licence: string // e.g. 'Own photo', 'CC BY-SA 4.0'
  author?: string
  sourceUrl?: string
  addedAt: number
}
/** One completed import (Strong, MyFitnessPal...): lets the user see and undo exactly what it added. */
export interface ImportBatch { id: string; source: 'strong' | 'mfp' | 'apple-health'; at: number; fileName: string; counts: Record<string, number>; ids: Record<string, string[]> }
export interface ChatMessage { id: string; role: 'user' | 'assistant'; text: string; at: number; tools?: string[]; actions?: import('../services/coachActions').ProposedAction[] }

export class FitDB extends Dexie {
  profile!: Table<Profile, string>
  settings!: Table<AppSettings, string>
  foods!: Table<FoodItem, string>
  entries!: Table<FoodEntry, string>
  recipes!: Table<Recipe, string>
  meals!: Table<MealTemplate, string>
  weights!: Table<WeightEntry, string>
  measurements!: Table<Measurement, string>
  photos!: Table<ProgressPhoto, string>
  water!: Table<WaterLog, string>
  activity!: Table<ActivityDay, string>
  cardio!: Table<CardioSession, string>
  wellness!: Table<WellnessCheckin, string>
  exercises!: Table<Exercise, string>
  templates!: Table<WorkoutTemplate, string>
  programmes!: Table<Programme, string>
  sessions!: Table<WorkoutSession, string>
  supplements!: Table<Supplement, string>
  supplementLogs!: Table<SupplementLog, string>
  mealPlan!: Table<MealPlanItem, string>
  shopping!: Table<ShoppingItem, string>
  checkins!: Table<CoachingCheckin, string>
  habits!: Table<Habit, string>
  dayStatus!: Table<DayStatus, string>
  undo!: Table<UndoRecord, number>
  chat!: Table<ChatMessage, string>
  media!: Table<ExerciseMedia, string>
  imports!: Table<ImportBatch, string>

  constructor(name = 'fitness-app') {
    super(name)
    this.version(1).stores({
      profile: 'id',
      settings: 'id',
      foods: 'id, name, barcode, source, favourite, updatedAt',
      entries: 'id, date, meal, foodId, [date+meal], loggedAt',
      recipes: 'id, name, updatedAt',
      meals: 'id, name',
      weights: 'id, date, at',
      measurements: 'id, date, site',
      photos: 'id, date',
      water: 'id, date',
      activity: 'date',
      cardio: 'id, date, externalId',
      wellness: 'date',
      exercises: 'id, name, category, equipment, favourite',
      templates: 'id, name, updatedAt',
      programmes: 'id, active',
      sessions: 'id, date, status, templateId, startedAt',
      supplements: 'id, active',
      supplementLogs: 'id, date, supplementId',
      mealPlan: 'id, date',
      shopping: 'id, checked, createdAt',
      checkins: 'id, date',
      habits: 'id',
      dayStatus: 'date',
      undo: '++id, at',
      chat: 'id, at',
    })
    // v2 (phase 2): additive only. New tables for exercise media and import history; nothing existing changes.
    this.version(2).stores({
      media: 'id, exerciseId, addedAt',
      imports: 'id, source, at',
    })
  }
}

export let db = new FitDB()

/** For tests: swap the database instance. */
export function useDatabase(name: string) {
  db = new FitDB(name)
  return db
}

export const uid = () => (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36))
