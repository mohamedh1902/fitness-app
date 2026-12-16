import { addDays, dateKey, type DateKey } from '../core/dates'
import { defaultMacroSettings } from '../core/energy'
import { recipeNutrition, roundNutrients, scale, sum } from '../core/nutrition'
import type { WeekTarget,
  AppSettings, FoodEntry, FoodItem, MealSlot, MealTemplate, MealTemplateItem, Nutrients, Profile, Recipe, Serving,
  WorkoutSession, WorkoutTemplate, SessionExercise, LoggedSet, Exercise,
} from '../core/types'
import { DEFAULT_DASHBOARD } from '../core/types'
import { UK_UNITS } from '../core/units'
import { db, uid, untracked, type UndoRecord } from './db'
import { ALL_EXERCISES as EXERCISES, RETIRED_EXERCISES } from '../data/library'
import { CATALOGUE_VERSION, loadCatalogue } from '../data/catalogue'
import { applyWeekTarget, warmupRamp } from '../core/periodisation'

export function defaultProfile(): Profile {
  const now = Date.now()
  return {
    id: 'me', goal: 'maintain', rateKgPerWeek: 0, dietary: [], macros: defaultMacroSettings(), stepGoal: 8000, waterGoalMl: 2500,
    sleepGoalH: 8, trainingGoalPerWeek: 3, units: { ...UK_UNITS }, theme: 'system',
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/London', currency: 'GBP', onboarded: false,
    targetMode: 'coached', progression: { deloadPct: 0.1, stallSessions: 3, useRir: true }, createdAt: now, updatedAt: now,
  }
}

export function defaultSettings(): AppSettings {
  const cat = (on: boolean, time?: string) => ({ on, time })
  return {
    id: 'settings', dashboardCards: DEFAULT_DASHBOARD.map(c => ({ ...c })),
    notifications: {
      enabled: false, quietStart: '22:00', quietEnd: '07:00', maxPerDay: 4,
      categories: {
        meals: cat(false, '19:30'), protein: cat(false, '18:00'), water: cat(false), weighin: cat(true, '07:30'), workout: cat(true),
        rest: cat(true), steps: cat(false, '18:00'), sleep: cat(false, '22:30'), supplements: cat(false), weekly: cat(true, '09:00'),
      },
    },
    ai: { provider: 'anthropic', model: 'claude-sonnet-5-5', allowDataAccess: true },
    integrations: { appleHealth: 'not-available', healthConnect: 'not-available' },
  }
}

export async function getProfile(): Promise<Profile> {
  return (await db.profile.get('me')) ?? defaultProfile()
}
export async function saveProfile(patch: Partial<Profile>) {
  const p = await getProfile()
  await db.profile.put({ ...p, ...patch, id: 'me', updatedAt: Date.now() })
}
export async function getSettings(): Promise<AppSettings> {
  const s = await db.settings.get('settings')
  return s ? { ...defaultSettings(), ...s } : defaultSettings()
}
export async function saveSettings(patch: Partial<AppSettings>) {
  const s = await getSettings()
  await db.settings.put({ ...s, ...patch, id: 'settings' })
}

export async function ensureSeeded() {
  // add any new built-in exercises from app updates without touching user edits (adds only, never overwrites)
  await untracked(['exercises'], async () => {
    const ids = new Set(await db.exercises.toCollection().primaryKeys())
    const missing = EXERCISES.filter(e => !ids.has(e.id))
    if (missing.length) await db.exercises.bulkPut(missing)
  })
  // the extended catalogue is large: load it after the app is on screen
  catalogueReady = ensureCatalogue().catch(e => { console.warn('Exercise catalogue not loaded', e); return false })
}

const CATALOGUE_KEY = 'exercise-catalogue-version'
let catalogueReady: Promise<boolean> = Promise.resolve(false)
/** Resolves once the extended catalogue is in the database (true) or could not be loaded (false). */
export const whenCatalogueReady = () => catalogueReady

/** Copy the extended catalogue into the database. Safe to run repeatedly and at any time:
 * - adds catalogue exercises that are missing (never replaces a row that exists),
 * - adds search names, levels and equipment to built-in rows without touching anything the user set
 *   (name, notes, favourite, load step, rest and custom exercises are left alone),
 * - removes retired duplicate built-ins only if no workout or routine uses them. */
export async function ensureCatalogue(force = false): Promise<boolean> {
  if (!force && Number(localStorage.getItem(CATALOGUE_KEY)) >= CATALOGUE_VERSION && await db.exercises.count() >= 1000) return true
  const cat = await loadCatalogue()
  const used = new Set<string>()
  for (const t of await db.templates.toArray()) for (const x of t.exercises) used.add(x.exerciseId)
  await db.sessions.each(s => { for (const x of s.exercises) used.add(x.exerciseId) })
  await untracked(['exercises'], async () => {
    const existing = new Map((await db.exercises.toArray()).map(e => [e.id, e]))
    const add = cat.exercises.filter(e => !existing.has(e.id))
    if (add.length) await db.exercises.bulkPut(add)
    const patched: Exercise[] = []
    for (const [id, p] of Object.entries(cat.corePatches)) {
      const cur = existing.get(id)
      if (!cur || cur.custom) continue
      patched.push({ ...cur, aliases: p.aliases, equipmentIds: p.equipmentIds, kind: p.kind, goals: p.goals, source: 'core' })
    }
    for (const e of cat.exercises) {
      const cur = existing.get(e.id)
      if (!cur || cur.custom) continue
      patched.push({ ...e, favourite: cur.favourite, loadIncrementKg: cur.loadIncrementKg })
    }
    if (patched.length) await db.exercises.bulkPut(patched)
    const retire = Object.keys(RETIRED_EXERCISES).filter(id => existing.has(id) && !existing.get(id)!.custom && !used.has(id) && existing.get(id)!.favourite === undefined)
    if (retire.length) await db.exercises.bulkDelete(retire)
  })
  localStorage.setItem(CATALOGUE_KEY, String(cat.version))
  return true
}

export const today = (tz?: string) => dateKey(new Date(), tz)

// ---------- undo ----------
async function pushUndo(rec: Omit<UndoRecord, 'id' | 'at'>) {
  await db.undo.add({ ...rec, at: Date.now() })
  const n = await db.undo.count()
  if (n > 50) {
    const old = await db.undo.orderBy('at').limit(n - 50).primaryKeys()
    await db.undo.bulkDelete(old)
  }
}
export async function undoLast(): Promise<string | undefined> {
  const last = await db.undo.orderBy('at').last()
  if (!last) return undefined
  const table = db.table(last.table)
  await db.transaction('rw', table, db.undo, async () => {
    if (last.op === 'delete' || last.op === 'update') await table.bulkPut(last.rows)
    if (last.op === 'add') await table.bulkDelete((last.rows as { id: string }[]).map(r => r.id))
    await db.undo.delete(last.id!)
  })
  return last.label
}

// ---------- foods ----------
export async function upsertFood(f: FoodItem): Promise<FoodItem> {
  if (f.barcode) {
    const existing = await db.foods.where('barcode').equals(f.barcode).first()
    // never overwrite a user's own correction with database data
    if (existing && existing.source === 'custom' && f.source !== 'custom') return existing
    if (existing) f = { ...f, id: existing.id, favourite: existing.favourite, createdAt: existing.createdAt }
  } else {
    // reference foods (CoFID, USDA) have fixed ids: keep the user's favourite and first-use date
    const existing = await db.foods.get(f.id)
    if (existing) f = { ...f, favourite: existing.favourite, createdAt: existing.createdAt }
  }
  await db.foods.put(f)
  return f
}

export async function toggleFavourite(foodId: string) {
  const f = await db.foods.get(foodId)
  if (f) await db.foods.update(foodId, { favourite: !f.favourite, updatedAt: Date.now() })
}

export function buildEntry(food: Pick<FoodItem, 'id' | 'name' | 'brand' | 'basis' | 'per100' | 'source'>, serving: Serving, count: number, meal: MealSlot, date: DateKey, estimated = false): FoodEntry {
  if (!(count > 0)) throw new Error('Quantity must be more than zero')
  const grams = serving.grams * count
  const now = Date.now()
  return {
    id: uid(), date, meal, foodId: food.id, name: food.name, brand: food.brand, grams, servingLabel: serving.label, servingGrams: serving.grams,
    servingCount: count, basis: food.basis, per100: food.per100, nutrients: scale(food.per100, grams), estimated: estimated || food.source === 'ai',
    source: food.source, loggedAt: now, updatedAt: now,
  }
}

export async function logFood(food: FoodItem, serving: Serving, count: number, meal: MealSlot, date: DateKey) {
  const e = buildEntry(food, serving, count, meal, date)
  await db.entries.add(e)
  await pushUndo({ label: `Logged ${food.name}`, table: 'entries', rows: [e], op: 'add' })
  return e
}

export async function quickAdd(date: DateKey, meal: MealSlot, n: Nutrients, name = 'Quick add') {
  const now = Date.now()
  const e: FoodEntry = { id: uid(), date, meal, name, grams: 0, servingLabel: 'quick add', servingGrams: 0, servingCount: 1, basis: 'g', nutrients: n, estimated: true, source: 'quick', loggedAt: now, updatedAt: now }
  await db.entries.add(e)
  await pushUndo({ label: `Added ${name}`, table: 'entries', rows: [e], op: 'add' })
  return e
}

export async function updateEntry(id: string, patch: { servingCount?: number; serving?: Serving; meal?: MealSlot; date?: DateKey; nutrients?: Nutrients; name?: string }) {
  const e = await db.entries.get(id)
  if (!e) throw new Error('Entry not found')
  await pushUndo({ label: `Edited ${e.name}`, table: 'entries', rows: [e], op: 'update' })
  const next: FoodEntry = { ...e, updatedAt: Date.now() }
  if (patch.meal) next.meal = patch.meal
  if (patch.date) next.date = patch.date
  if (patch.name) next.name = patch.name
  if (patch.serving) { next.servingLabel = patch.serving.label; next.servingGrams = patch.serving.grams }
  if (patch.servingCount != null) {
    if (!(patch.servingCount > 0)) throw new Error('Quantity must be more than zero')
    next.servingCount = patch.servingCount
  }
  if (next.per100 && next.servingGrams > 0) {
    next.grams = next.servingGrams * next.servingCount
    next.nutrients = scale(next.per100, next.grams)
  } else if (patch.nutrients) next.nutrients = patch.nutrients
  await db.entries.put(next)
  return next
}

export async function deleteEntries(ids: string[]) {
  const rows = (await db.entries.bulkGet(ids)).filter(Boolean) as FoodEntry[]
  if (!rows.length) return
  await pushUndo({ label: rows.length === 1 ? `Deleted ${rows[0].name}` : `Deleted ${rows.length} entries`, table: 'entries', rows, op: 'delete' })
  await db.entries.bulkDelete(ids)
}

export async function copyEntries(entries: FoodEntry[], date: DateKey, meal?: MealSlot) {
  const now = Date.now()
  const copies = entries.map((e, i) => ({ ...e, id: uid(), date, meal: meal ?? e.meal, loggedAt: now + i, updatedAt: now }))
  await db.entries.bulkAdd(copies)
  await pushUndo({ label: `Copied ${copies.length} item${copies.length === 1 ? '' : 's'}`, table: 'entries', rows: copies, op: 'add' })
  return copies
}

export async function dayEntries(date: DateKey) {
  return db.entries.where('date').equals(date).toArray()
}

export async function dayTotals(date: DateKey) {
  return sum((await dayEntries(date)).map(e => e.nutrients))
}

/** Intake per day for days with entries (for expenditure maths), minus days the user excluded. */
export async function intakeDays(from: DateKey, to: DateKey) {
  const rows = await db.entries.where('date').between(from, to, true, true).toArray()
  const excluded = new Set((await db.dayStatus.toArray()).filter(d => d.excluded).map(d => d.date))
  const map = new Map<string, number>()
  for (const r of rows) map.set(r.date, (map.get(r.date) ?? 0) + r.nutrients.kcal)
  return [...map.entries()].filter(([d, k]) => k >= 800 && !excluded.has(d)).map(([date, kcal]) => ({ date, kcal })).sort((a, b) => (a.date < b.date ? -1 : 1))
}

export interface RecentFood { key: string; food?: FoodItem; entry: FoodEntry; count: number; lastAt: number }

/** Recently and frequently logged foods, newest first, de-duplicated. */
export async function recentFoods(limit = 30, days = 60): Promise<RecentFood[]> {
  const from = addDays(today(), -days)
  const rows = await db.entries.where('date').aboveOrEqual(from).toArray()
  const map = new Map<string, RecentFood>()
  for (const e of rows) {
    if (e.source === 'quick') continue
    const key = e.foodId ?? e.name
    const m = map.get(key)
    if (!m) map.set(key, { key, entry: e, count: 1, lastAt: e.loggedAt })
    else { m.count++; if (e.loggedAt > m.lastAt) { m.lastAt = e.loggedAt; m.entry = e } }
  }
  const list = [...map.values()].sort((a, b) => b.lastAt - a.lastAt).slice(0, limit)
  const foods = await db.foods.bulkGet(list.map(l => l.entry.foodId ?? ''))
  list.forEach((l, i) => (l.food = foods[i] ?? undefined))
  return list
}

// ---------- recipes and meals ----------
export async function saveRecipe(r: Omit<Recipe, 'createdAt' | 'updatedAt' | 'id'> & { id?: string }): Promise<Recipe> {
  if (!r.name.trim()) throw new Error('Give the recipe a name')
  if (!r.ingredients.length) throw new Error('Add at least one ingredient')
  const n = recipeNutrition(r)
  const now = Date.now()
  const id = r.id ?? uid()
  const existing = r.id ? await db.recipes.get(r.id) : undefined
  const foodId = existing?.foodId ?? uid()
  const recipe: Recipe = { ...r, id, foodId, createdAt: existing?.createdAt ?? now, updatedAt: now }
  const food: FoodItem = {
    id: foodId, name: r.name, source: 'recipe', basis: 'g', per100: roundPer100(n.per100), recipeId: id,
    servings: [{ label: '1 serving', grams: Math.round(n.servingWeightG * 10) / 10 }], createdAt: existing?.createdAt ?? now, updatedAt: now,
  }
  await db.transaction('rw', db.recipes, db.foods, async () => { await db.recipes.put(recipe); await db.foods.put(food) })
  return recipe
}

function roundPer100(n: Nutrients): Nutrients {
  // keep precision for maths; round only when displaying
  return { ...n }
}

export async function deleteRecipe(id: string) {
  const r = await db.recipes.get(id)
  if (!r) return
  await db.transaction('rw', db.recipes, db.foods, async () => {
    await db.recipes.delete(id)
    if (r.foodId) await db.foods.delete(r.foodId)
  })
}

export function entryToTemplateItem(e: FoodEntry): MealTemplateItem {
  return { foodId: e.foodId, name: e.name, brand: e.brand, grams: e.grams, servingLabel: e.servingLabel, servingGrams: e.servingGrams, servingCount: e.servingCount, basis: e.basis, per100: e.per100, nutrients: e.nutrients, estimated: e.estimated, source: e.source }
}

export async function saveMeal(name: string, entries: FoodEntry[], id?: string): Promise<MealTemplate> {
  if (!name.trim()) throw new Error('Name the meal')
  if (!entries.length) throw new Error('A saved meal needs at least one food')
  const now = Date.now()
  const m: MealTemplate = { id: id ?? uid(), name: name.trim(), items: entries.map(entryToTemplateItem), createdAt: now, updatedAt: now }
  await db.meals.put(m)
  return m
}

export async function logItems(items: MealTemplateItem[], date: DateKey, meal: MealSlot, label = 'meal') {
  const now = Date.now()
  const rows: FoodEntry[] = items.map((it, i) => ({ ...it, id: uid(), date, meal, loggedAt: now + i, updatedAt: now }))
  await db.entries.bulkAdd(rows)
  await pushUndo({ label: `Logged ${label}`, table: 'entries', rows, op: 'add' })
  return rows
}

// ---------- weight ----------
export async function addWeight(kg: number, date: DateKey, note?: string) {
  if (!(kg >= 20 && kg <= 400)) throw new Error('Enter a weight between 20 and 400 kg')
  const row = { id: uid(), date, at: Date.now(), kg, note }
  await db.weights.add(row)
  await pushUndo({ label: 'Logged weight', table: 'weights', rows: [row], op: 'add' })
  return row
}
export async function deleteWeight(id: string) {
  const r = await db.weights.get(id)
  if (!r) return
  await pushUndo({ label: 'Deleted weigh-in', table: 'weights', rows: [r], op: 'delete' })
  await db.weights.delete(id)
}

// ---------- workouts ----------
export async function startWorkout(template?: WorkoutTemplate, date = today(), week?: WeekTarget): Promise<WorkoutSession> {
  const active = await db.sessions.where('status').equals('active').first()
  if (active) return active
  const now = Date.now()
  const lastBw = (await db.weights.orderBy('at').last())?.kg
  const exs = applyWeekTarget(template?.exercises ?? [], week)
  const s: WorkoutSession = {
    id: uid(), templateId: template?.id, name: template?.name ?? 'Workout', date, startedAt: now, status: 'active', updatedAt: now, bodyweightKg: lastBw,
    exercises: exs.map(te => {
      const first = te.sets.find(x => x.type === 'working')
      const ramp = te.warmupSets && !te.sets.some(x => x.type === 'warmup') ? warmupRamp(te.warmupSets, first?.targetKg, first?.repMin ?? 8) : []
      return {
        key: uid(), exerciseId: te.exerciseId, restSec: te.restSec, notes: te.notes, group: te.group, groupKind: te.groupKind, progression: te.progression,
        sets: [...ramp, ...te.sets].map(ts => ({ id: uid(), type: ts.type, kg: ts.targetKg ?? 0, reps: 0, done: false, target: { repMin: ts.repMin, repMax: ts.repMax, kg: ts.targetKg, rir: ts.targetRir, rpe: ts.targetRpe } })),
      }
    }),
  }
  await db.sessions.put(s)
  return s
}

export async function saveSession(s: WorkoutSession) {
  await db.sessions.put({ ...s, updatedAt: Date.now() })
}

export async function finishWorkout(s: WorkoutSession) {
  // drop untouched sets so history only holds what happened
  const exercises: SessionExercise[] = s.exercises
    .map(e => ({ ...e, sets: e.sets.filter((st: LoggedSet) => st.done) }))
    .filter(e => e.sets.length > 0)
  const done: WorkoutSession = { ...s, exercises, status: 'completed', endedAt: s.endedAt ?? Date.now(), updatedAt: Date.now() }
  await db.sessions.put(done)
  return done
}

export async function deleteSession(id: string) {
  const r = await db.sessions.get(id)
  if (!r) return
  await pushUndo({ label: `Deleted ${r.name}`, table: 'sessions', rows: [r], op: 'delete' })
  await db.sessions.delete(id)
}

/** Delete a routine: undoable (Undo on the toast, or Workouts > Missing routines from a backup). Programme days
 * that used it become rest days (undo brings the routine back, not those days). */
export async function deleteTemplate(id: string) {
  const t = await db.templates.get(id)
  if (!t) return
  const programmes = await db.programmes.toArray()
  const touched = programmes.filter(p => Object.values(p.schedule).includes(id) || p.days?.includes(id))
  await db.transaction('rw', db.templates, db.programmes, db.undo, async () => {
    await pushUndo({ label: `Deleted ${t.name}`, table: 'templates', rows: [t], op: 'delete' })
    await db.templates.delete(id)
    for (const p of touched) {
      const schedule = Object.fromEntries(Object.entries(p.schedule).map(([k, v]) => [k, v === id ? undefined : v]))
      await db.programmes.put({ ...p, schedule, days: p.days?.filter(x => x !== id) })
    }
  })
}

export async function duplicateTemplate(id: string) {
  const t = await db.templates.get(id)
  if (!t) return
  const now = Date.now()
  const copy = { ...t, id: uid(), name: `${t.name} (copy)`, exercises: t.exercises.map(e => ({ ...e, key: uid() })), createdAt: now, updatedAt: now }
  await db.templates.put(copy)
  return copy
}

/** Template from a finished session (so any workout can become a routine). */
export async function templateFromSession(s: WorkoutSession, name: string) {
  const now = Date.now()
  const t: WorkoutTemplate = {
    id: uid(), name, createdAt: now, updatedAt: now,
    exercises: s.exercises.map(e => ({
      key: uid(), exerciseId: e.exerciseId, restSec: e.restSec, notes: e.notes, group: e.group,
      sets: e.sets.map(st => ({ type: st.type, repMin: st.target?.repMin ?? Math.max(1, st.reps - 2), repMax: st.target?.repMax ?? Math.max(1, st.reps), targetKg: st.kg || undefined })),
    })),
  }
  await db.templates.put(t)
  return t
}

// ---------- data rights ----------
/** Bookkeeping tables, not the user's data: never exported or restored. */
const NOT_EXPORTED = new Set(['undo', 'syncq', 'syncmeta', 'backups'])
export async function exportAll() {
  const out: Record<string, unknown> = { app: 'Fitness app export', version: 1, exportedAt: new Date().toISOString() }
  for (const t of db.tables) {
    if (NOT_EXPORTED.has(t.name)) continue
    if (t.name === 'photos') { out.photos = (await t.toArray()).map((p: { id: string; date: string; pose: string }) => ({ id: p.id, date: p.date, pose: p.pose, note: 'image not included in JSON export' })); continue }
    if (t.name === 'media') { out.media = (await t.toArray()).map(({ blob, ...m }: { blob?: Blob } & Record<string, unknown>) => ({ ...m, note: blob ? 'file not included in JSON export' : undefined })); continue }
    if (t.name === 'settings') { out.settings = (await t.toArray()).map((s: AppSettings) => ({ ...s, ai: { ...s.ai, apiKey: s.ai.apiKey ? '(removed)' : undefined } })); continue }
    out[t.name] = await t.toArray()
  }
  return out
}

export async function importAll(data: Record<string, unknown>) {
  if (data.app !== 'Fitness app export') throw new Error('This file is not an export from this app')
  await db.transaction('rw', db.tables, async () => {
    for (const t of db.tables) {
      const rows = data[t.name]
      if (!Array.isArray(rows) || t.name === 'photos' || t.name === 'settings' || NOT_EXPORTED.has(t.name)) continue
      if (t.name === 'media') { await t.bulkPut(rows.filter((r: { url?: string }) => r.url)); continue }
      await t.bulkPut(rows)
    }
  })
}

export async function deleteEverything() {
  await db.delete()
  await db.open()
}

export function csvOf(rows: Record<string, unknown>[]): string {
  if (!rows.length) return ''
  const cols = [...new Set(rows.flatMap(r => Object.keys(r)))]
  const esc = (v: unknown) => {
    const s = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return [cols.join(','), ...rows.map(r => cols.map(c => esc(r[c])).join(','))].join('\n')
}

export function diaryCsv(entries: FoodEntry[]) {
  return csvOf(entries.map(e => ({ date: e.date, meal: e.meal, food: e.name, brand: e.brand ?? '', amount: e.grams, unit: e.basis, ...roundNutrients(e.nutrients), estimated: e.estimated })))
}
