import type { DateKey } from './dates'
import type { UnitPrefs } from './units'

export type Sex = 'male' | 'female'
export type GoalType = 'lose' | 'maintain' | 'gain' | 'recomp'
export type DietPreset = 'balanced' | 'low-carb' | 'high-carb' | 'keto' | 'low-fat'
export type MacroMode = 'auto' | 'ratio' | 'manual'

export interface MacroSettings {
  mode: MacroMode
  preset: DietPreset
  proteinGPerKg: number // used when mode = auto
  fatPct: number // used by ratio mode (carbs fill remainder)
  carbPct: number
  proteinPct: number
  manual?: { protein: number; carbs: number; fat: number }
  fibreG: number
}

export interface Baseline {
  at: number
  date: DateKey
  weightKg?: number
  bodyFatPct?: number
  bmr?: number
  tdee?: number
  previousTarget?: number
  calorieTarget?: number
  protein?: number; carbs?: number; fat?: number
}

export interface Profile {
  id: 'me'
  name?: string
  sex?: Sex
  birthDate?: DateKey
  heightCm?: number
  goalWeightKg?: number
  bodyFatPct?: number // only when user has a measured value (DEXA, etc.)
  bodyFatMethod?: string
  stepsPerDay?: number
  trainingDaysPerWeek?: number
  trainingType?: 'strength' | 'cardio' | 'mixed' | 'none'
  goal: GoalType
  rateKgPerWeek: number // signed: negative = loss
  dietary: string[] // vegetarian, vegan, pescatarian, halal, gluten-free, dairy-free …
  macros: MacroSettings
  calorieTarget?: number // the active daily target (set at onboarding, changed only by the user)
  targetMode: 'coached' | 'manual'
  progression: { deloadPct: number; stallSessions: number; useRir: boolean }
  stepGoal: number
  waterGoalMl: number
  sleepGoalH: number
  trainingGoalPerWeek: number
  units: UnitPrefs
  theme: 'system' | 'light' | 'dark'
  timeZone: string
  currency: string
  tracksCycle?: boolean
  /** Each time the user re-entered their details: a fresh starting point for targets. Earlier logs are never changed. */
  baselines?: Baseline[]
  onboarded: boolean
  createdAt: number
  updatedAt: number
}

export interface Nutrients {
  kcal: number
  protein: number
  carbs: number
  fat: number
  fibre?: number
  sugar?: number
  satFat?: number
  salt?: number // g
  sodium?: number // mg
  micros?: Record<string, number>
}

export interface Serving {
  label: string // e.g. "1 slice", "100 g", "1 can (330 ml)"
  grams: number // grams (or ml for liquids) in one serving
}

export type FoodSource = 'off' | 'custom' | 'cofid' | 'usda' | 'recipe' | 'ai' | 'quick' | 'mfp'

export interface FoodItem {
  id: string
  name: string
  brand?: string
  barcode?: string
  source: FoodSource
  basis: 'g' | 'ml'
  per100: Nutrients
  servings: Serving[]
  incomplete?: boolean // some core values missing from the source
  favourite?: boolean
  recipeId?: string
  externalId?: string
  imageUrl?: string
  createdAt: number
  updatedAt: number
}

export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snacks' | 'drinks' | 'supplements'
export const MEAL_SLOTS: MealSlot[] = ['breakfast', 'lunch', 'dinner', 'snacks', 'drinks', 'supplements']

export interface FoodEntry {
  id: string
  date: DateKey
  meal: MealSlot
  foodId?: string
  name: string
  brand?: string
  grams: number // total amount (g or ml) logged
  servingLabel: string
  servingGrams: number
  servingCount: number
  basis: 'g' | 'ml'
  per100?: Nutrients // snapshot for recalculation on edit
  nutrients: Nutrients // totals for this entry
  estimated: boolean // AI or quick-add estimates
  source: FoodSource
  loggedAt: number
  importId?: string
  updatedAt: number
}

export interface RecipeIngredient {
  foodId?: string
  name: string
  grams: number
  basis: 'g' | 'ml'
  per100: Nutrients
}

export interface Recipe {
  id: string
  name: string
  servings: number
  cookedWeightG?: number
  ingredients: RecipeIngredient[]
  notes?: string
  foodId?: string // linked FoodItem for logging
  createdAt: number
  updatedAt: number
}

export interface MealTemplateItem {
  foodId?: string
  name: string
  brand?: string
  grams: number
  servingLabel: string
  servingGrams: number
  servingCount: number
  basis: 'g' | 'ml'
  per100?: Nutrients
  nutrients: Nutrients
  estimated: boolean
  source: FoodSource
}

export interface MealTemplate {
  id: string
  name: string
  items: MealTemplateItem[]
  createdAt: number
  updatedAt: number
}

export interface WeightEntry {
  id: string
  date: DateKey
  at: number
  kg: number
  note?: string
  importId?: string
}

export interface Measurement {
  id: string
  date: DateKey
  site: string
  cm: number
}

export interface ProgressPhoto {
  id: string
  date: DateKey
  pose: 'front' | 'side' | 'back' | 'other'
  blob: Blob
  createdAt: number
}

export interface WaterLog { id: string; date: DateKey; ml: number; at: number }

export interface ActivityDay {
  date: DateKey
  steps?: number
  distanceKm?: number
  activeKcal?: number
  source: 'manual' | 'apple-health' | 'health-connect' | 'mfp' | 'strong'
  updatedAt: number
  importId?: string
}

export interface CardioSession {
  id: string
  date: DateKey
  type: 'walk' | 'run' | 'cycle' | 'swim' | 'row' | 'elliptical' | 'hiit' | 'sport' | 'other'
  durationMin: number
  distanceKm?: number
  kcal?: number // as reported by device, or user
  avgHr?: number
  source: 'manual' | 'apple-health' | 'health-connect' | 'mfp' | 'strong'
  externalId?: string // for de-duplication of imports
  notes?: string
  createdAt: number
}

export interface WellnessCheckin {
  date: DateKey
  sleepHours?: number
  sleepQuality?: number // 1–5
  restingHr?: number
  hrvMs?: number
  stress?: number // 1–5 (5 = very stressed)
  energy?: number // 1–5
  soreness?: number // 1–5
  mood?: number // 1–5
  fatigue?: number // 1–5
  cycleDay?: number
  notes?: string
  updatedAt: number
  importId?: string
  /** Values that came from automatic Apple Health sync, so a later run may refresh them (a value you type is never touched). */
  healthFields?: HealthWellnessField[]
}
export type HealthWellnessField = 'sleepHours' | 'restingHr' | 'hrvMs'

export type Equipment = 'barbell' | 'dumbbell' | 'machine' | 'cable' | 'bodyweight' | 'band' | 'kettlebell' | 'smith' | 'ez-bar' | 'cardio' | 'other'
export type Muscle =
  | 'chest' | 'front-delts' | 'side-delts' | 'rear-delts' | 'lats' | 'upper-back' | 'traps' | 'lower-back'
  | 'biceps' | 'triceps' | 'forearms' | 'abs' | 'obliques' | 'glutes' | 'quads' | 'hamstrings' | 'adductors' | 'abductors' | 'calves' | 'cardio'

export type Movement = 'push' | 'pull' | 'squat' | 'hinge' | 'lunge' | 'isolation' | 'compound' | 'core' | 'cardio' | 'carry' | 'mobility'

export interface Exercise {
  id: string
  name: string
  primary: Muscle[]
  secondary: Muscle[]
  equipment: Equipment
  category: string // push, pull, legs, core, cardio, or a custom category
  instructions: string[]
  mistakes: string[]
  alternatives: string[] // exercise ids
  loadIncrementKg?: number
  defaultRestSec: number
  bodyweight?: boolean
  custom?: boolean
  favourite?: boolean
  createdAt?: number
  /** movement patterns for filtering; derived for older built-ins when missing */
  movement?: Movement[]
  /** demonstration figure id (src/ui/figure/patterns.ts) */
  pattern?: string
  /** one-line summary shown on cards */
  description?: string
  /** other names people search for (e.g. the name another app uses) */
  aliases?: string[]
  level?: ExerciseLevel
  kind?: ExerciseKind
  goals?: ExerciseGoal[]
  /** specific equipment from the equipment catalogue (src/data/equipment.ts); any one of them will do */
  equipmentIds?: string[]
  /** where a built-in exercise came from: the app's own library, authored variants, or the public-domain dataset */
  source?: 'core' | 'authored' | 'free-exercise-db'
}
export type ExerciseLevel = 'beginner' | 'intermediate' | 'advanced'
export type ExerciseKind = 'strength' | 'powerlifting' | 'olympic' | 'plyometric' | 'strongman' | 'conditioning' | 'cardio' | 'mobility' | 'stretching'
export type ExerciseGoal = 'strength' | 'hypertrophy' | 'power' | 'endurance' | 'conditioning' | 'fat-loss' | 'mobility'

export type SetType = 'warmup' | 'working' | 'drop' | 'failure' | 'myo'

export interface TemplateSet { type: SetType; repMin: number; repMax: number; targetKg?: number; targetRir?: number; targetRpe?: number }

/** How the app suggests the next load for an exercise. */
export type Progression = 'double' | 'linear' | 'rir' | 'none'
export type Periodisation = 'static' | 'linear' | 'reverse' | 'undulating' | 'custom'
/** One week of a programme block: effort target, set change and load change against the routine as written. */
export interface WeekTarget { rir: number; setsDelta: number; loadPct: number; deload?: boolean; note?: string }

export interface TemplateExercise {
  key: string
  exerciseId: string
  sets: TemplateSet[]
  restSec: number
  notes?: string
  group?: string // same group label = superset/circuit
  groupKind?: 'superset' | 'circuit'
  progression?: Progression
  warmupSets?: number // ramp-up sets added before the first working set when the workout starts
}

export interface WorkoutTemplate {
  id: string
  name: string
  notes?: string
  /** set when the routine came from an import, so the import can be undone */
  importId?: string
  source?: 'strong'
  exercises: TemplateExercise[]
  createdAt: number
  updatedAt: number
}

export interface Programme {
  id: string
  name: string
  /** weekday 0..6 (Sun..Sat) → template id */
  schedule: Record<number, string | undefined>
  active: boolean
  createdAt: number
  weeks?: number // planned length; open-ended when missing
  startDate?: DateKey // first day of week 1
  paused?: boolean // paused programmes schedule nothing until resumed
  pausedOn?: DateKey
  pausedDays?: number // total days spent paused (pushes the end date back)
  description?: string
  icon?: string
  colour?: string
  archived?: boolean
  /** training days in cycle order (template ids); schedule maps them onto weekdays */
  days?: string[]
  periodisation?: Periodisation
  weekTargets?: WeekTarget[]
}

export interface LoggedSet {
  id: string
  type: SetType
  kg: number
  reps: number
  rpe?: number
  rir?: number
  done: boolean
  completedAt?: number
  target?: { repMin: number; repMax: number; kg?: number; rir?: number; rpe?: number }
}

export interface SessionExercise {
  key: string
  exerciseId: string
  sets: LoggedSet[]
  restSec: number
  notes?: string
  group?: string
  groupKind?: 'superset' | 'circuit'
  progression?: Progression
  skipped?: boolean
}

export interface WorkoutSession {
  id: string
  templateId?: string
  name: string
  date: DateKey
  startedAt: number
  endedAt?: number
  status: 'active' | 'completed'
  exercises: SessionExercise[]
  notes?: string
  bodyweightKg?: number
  updatedAt: number
  source?: 'strong' // imported sessions keep where they came from
  importId?: string
  pausedAt?: number // set while the workout timer is paused
  pausedMs?: number // total paused time, excluded from duration
}

export interface Supplement {
  id: string
  name: string
  dose: number
  unit: string
  times: string[] // "08:00"
  frequency: 'daily' | 'training-days' | 'weekly' | 'as-needed'
  per?: Nutrients // per dose, if it contributes nutrition (e.g. protein powder)
  active: boolean
  createdAt: number
}

export interface SupplementLog { id: string; date: DateKey; supplementId: string; at: number }

export interface MealPlanItem {
  id: string
  date: DateKey
  meal: MealSlot
  item: MealTemplateItem
}

export interface ShoppingItem { id: string; name: string; qty: number; unit: string; checked: boolean; source?: string; createdAt: number }

export interface CoachingCheckin {
  id: string
  date: DateKey
  expenditure: number
  confidence: string
  previousTarget: number
  suggestedTarget: number
  accepted: boolean
  reason: string
  createdAt: number
}

export interface Habit {
  id: string
  kind: 'protein' | 'calories' | 'steps' | 'water' | 'sleep' | 'training' | 'weigh-in' | 'cardio' | 'checkin'
  label: string
  enabled: boolean
}

export interface NotificationPrefs {
  enabled: boolean
  categories: Record<'meals' | 'protein' | 'water' | 'weighin' | 'workout' | 'rest' | 'steps' | 'sleep' | 'supplements' | 'weekly', { on: boolean; time?: string }>
  quietStart: string
  quietEnd: string
  maxPerDay: number
}

export interface AppSettings {
  id: 'settings'
  dashboardCards: { id: string; visible: boolean; size?: 'full' | 'half'; format?: string; logMeals?: string[] }[]
  notifications: NotificationPrefs
  ai: { provider: 'anthropic'; apiKey?: string; model: string; allowDataAccess: boolean }
  integrations: { appleHealth: 'not-available' | 'connected' | 'off'; healthConnect: 'not-available' | 'connected' | 'off' }
  lastBackupAt?: number
  /** Look, layout and behaviour preferences; see core/prefs.ts. Partial when saved by an older version. */
  prefs?: unknown
}

export const DEFAULT_DASHBOARD = ['summary', 'nutrition', 'macros', 'water', 'weight', 'workout', 'activity', 'wellness'].map(id => ({ id, visible: true }))
