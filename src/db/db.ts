import Dexie, { type DBCore, type Middleware, type Table } from 'dexie'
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
/** A full copy of the user's data kept on this device (daily, before updates, or on request). */
export interface BackupSnapshot { id: string; at: number; kind: 'daily' | 'pre-update' | 'manual' | 'pre-restore'; appVersion: string; dbVersion: number; counts: Record<string, number>; bytes: number; data: string }
export interface ChatMessage { id: string; role: 'user' | 'assistant'; text: string; at: number; tools?: string[]; actions?: import('../services/coachActions').ProposedAction[] }

/** Tables that sync to the account. Photos and media stay on the device (large files, and private). */
export const SYNC_TABLES = ['profile', 'settings', 'foods', 'entries', 'recipes', 'meals', 'weights', 'measurements', 'water', 'activity', 'cardio', 'wellness', 'exercises', 'templates', 'programmes', 'sessions', 'supplements', 'supplementLogs', 'mealPlan', 'shopping', 'checkins', 'habits', 'dayStatus', 'imports'] as const
const SYNCED = new Set<string>(SYNC_TABLES)
// Writes made inside untracked() are not queued for upload (changes that came from the server, built-in
// data, wiping a device). Marked per IndexedDB transaction, so a write the user makes at the same moment
// in another transaction is still recorded. (An earlier global on/off flag could miss those.)
const UNTRACKED = new WeakSet<object>()
export function untracked<T>(tables: string[], fn: () => Promise<T>): Promise<T> {
  return db.transaction('rw', tables.map(t => db.table(t)), async () => {
    const tx = Dexie.currentTransaction as unknown as { idbtrans?: object } | null
    if (tx?.idbtrans) UNTRACKED.add(tx.idbtrans)
    return fn()
  })
}
/** Built-in exercises upload only once the user has made them theirs (custom, favourite, own load step). */
export const isUserExercise = (v: unknown) => {
  const e = v as Partial<Exercise> | null | undefined
  return !!e && (!!e.custom || e.favourite !== undefined || e.loadIncrementKg !== undefined)
}
let onDirty: ((t: string, keys: string[]) => void) | null = null
export function setDirtyListener(f: typeof onDirty) { onDirty = f }

// Records the primary keys of every write to a synced table. What gets uploaded is always the row as it
// is now (or a deletion if it's gone), so recording a key twice, or for a write that later failed, is harmless.
const changeTracker: Middleware<DBCore> = {
  stack: 'dbcore', name: 'sync-tracker',
  create: down => ({
    ...down,
    table: name => {
      const t = down.table(name)
      if (!SYNCED.has(name)) return t
      return {
        ...t,
        mutate: async req => {
          const tracking = !UNTRACKED.has(req.trans as object)
          let keys: unknown[] = []
          if (tracking && req.type === 'deleteRange') {
            keys = (await t.query({ trans: req.trans, values: false, query: { index: t.schema.primaryKey, range: req.range } })).result
          }
          const res = await t.mutate(req)
          if (!tracking || !onDirty) return res
          if (req.type === 'delete') keys = req.keys
          else if (req.type === 'add' || req.type === 'put') {
            keys = req.keys ?? res.results ?? req.values.map(v => t.schema.primaryKey.extractKey?.(v))
            if (name === 'exercises') keys = keys.filter((_, i) => isUserExercise(req.values[i]))
          }
          const ks = keys.filter(k => k != null).map(k => String(k))
          if (ks.length) onDirty(name, ks)
          return res
        },
      }
    },
  }),
}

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
  syncq!: Table<{ t: string; k: string; at: number }, [string, string]>
  syncmeta!: Table<{ t: string; k: string; at: string }, [string, string]>
  backups!: Table<BackupSnapshot, string>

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
    // v3 (phase 3): additive only. Queue of changed rows waiting to upload to the user's account.
    this.version(3).stores({ syncq: '[t+k], at' })
    // v4 (phase 4): additive only. The server version each synced row was last seen at (so an upload can be
    // refused instead of overwriting a newer change from another device), and on-device backup snapshots.
    this.version(4).stores({ syncmeta: '[t+k]', backups: 'id, at, kind' })
    this.use(changeTracker)
  }
}

export let db = new FitDB()

/** For tests: swap the database instance. */
export function useDatabase(name: string) {
  db = new FitDB(name)
  return db
}

export const uid = () => (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36))
