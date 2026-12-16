export type WidgetGroup = 'Nutrition' | 'Body' | 'Workout' | 'Activity' | 'Wellness' | 'Other'

export interface WidgetInfo {
  id: string
  label: string
  group: WidgetGroup
  desc: string
  /** Display formats the widget can switch between; the first is the default. */
  formats?: { id: string; label: string }[]
  size?: 'full' | 'half'
}

const RING_BAR = [{ id: 'ring', label: 'Ring' }, { id: 'bar', label: 'Bar' }, { id: 'number', label: 'Number' }]

export const WIDGETS: WidgetInfo[] = [
  // Nutrition
  { id: 'nutrition', label: 'Calories', group: 'Nutrition', desc: 'Calories eaten and left against your target' },
  { id: 'macros', label: 'Macros', group: 'Nutrition', desc: 'Protein, carbs and fat against targets' },
  { id: 'protein', label: 'Protein', group: 'Nutrition', desc: 'Protein eaten today', formats: RING_BAR, size: 'half' },
  { id: 'carbs', label: 'Carbs', group: 'Nutrition', desc: 'Carbohydrate eaten today', formats: RING_BAR, size: 'half' },
  { id: 'fat', label: 'Fat', group: 'Nutrition', desc: 'Fat eaten today', formats: RING_BAR, size: 'half' },
  { id: 'fibre', label: 'Fibre', group: 'Nutrition', desc: 'Fibre eaten today', formats: RING_BAR, size: 'half' },
  { id: 'water', label: 'Water', group: 'Nutrition', desc: 'Water intake with quick add buttons' },
  { id: 'mealdiary', label: 'Meal diary', group: 'Nutrition', desc: "Today's meals at a glance", formats: [{ id: 'meals', label: 'By meal' }, { id: 'items', label: 'Recent items' }] },
  // Body
  { id: 'weight', label: 'Weight', group: 'Body', desc: 'Trend weight, 7-day average and weekly change' },
  { id: 'weighttrend', label: 'Weight trend', group: 'Body', desc: 'Trend weight chart', formats: [{ id: '30', label: '30 days' }, { id: '90', label: '90 days' }, { id: 'number', label: 'Numbers' }] },
  { id: 'goal', label: 'Goal', group: 'Body', desc: 'Distance to your goal weight at your current trend' },
  { id: 'progresschart', label: 'Progress chart', group: 'Body', desc: 'Two-week chart of a metric you choose', formats: [{ id: 'weight', label: 'Weight' }, { id: 'calories', label: 'Calories' }, { id: 'protein', label: 'Protein' }, { id: 'steps', label: 'Steps' }] },
  { id: 'measurements', label: 'Measurements', group: 'Body', desc: 'Latest body measurements and change' },
  // Workout
  { id: 'workout', label: "Today's workout", group: 'Workout', desc: "Today's scheduled routine with a start button" },
  { id: 'upcoming', label: 'Upcoming workouts', group: 'Workout', desc: 'The next seven days of your programme' },
  { id: 'trainweek', label: 'Weekly training', group: 'Workout', desc: 'Sessions, sets and volume this week' },
  { id: 'recent', label: 'Recent workouts', group: 'Workout', desc: 'Your last three sessions' },
  { id: 'prs', label: 'Personal records', group: 'Workout', desc: 'Records from recent sessions' },
  { id: 'volume', label: 'Training volume', group: 'Workout', desc: 'Weekly volume over eight weeks', formats: [{ id: 'chart', label: 'Chart' }, { id: 'number', label: 'Numbers' }] },
  // Activity
  { id: 'activity', label: 'Activity', group: 'Activity', desc: 'Steps, exercise minutes and distance' },
  { id: 'steps', label: 'Steps', group: 'Activity', desc: 'Steps against your daily goal', formats: [{ id: 'ring', label: 'Ring' }, { id: 'number', label: 'Number' }, { id: 'week', label: 'Week chart' }], size: 'half' },
  { id: 'distance', label: 'Distance', group: 'Activity', desc: 'Distance today and this week', size: 'half' },
  { id: 'activekcal', label: 'Active energy', group: 'Activity', desc: 'Active calories from your watch or entered by you', size: 'half' },
  { id: 'cardio', label: 'Cardio', group: 'Activity', desc: 'Cardio sessions this week' },
  // Wellness
  { id: 'wellness', label: 'Recovery', group: 'Wellness', desc: 'Readiness estimate from your check-ins' },
  { id: 'sleep', label: 'Sleep', group: 'Wellness', desc: 'Last night and your 7-day average', formats: [{ id: 'number', label: 'Numbers' }, { id: 'chart', label: 'Chart' }], size: 'half' },
  { id: 'restinghr', label: 'Resting heart rate', group: 'Wellness', desc: 'Latest resting heart rate against your baseline', formats: [{ id: 'number', label: 'Numbers' }, { id: 'chart', label: 'Chart' }], size: 'half' },
  { id: 'checkin', label: 'Check-in', group: 'Wellness', desc: "Today's energy, mood, stress and soreness" },
  // Other
  { id: 'summary', label: 'Daily summary', group: 'Other', desc: 'Plain facts about today from your logs' },
  { id: 'insights', label: 'AI insights', group: 'Other', desc: 'Patterns spotted in your logs, with a shortcut to ask the AI assistant' },
  { id: 'goals', label: 'Goals', group: 'Other', desc: "Today's targets and how close you are" },
  { id: 'streaks', label: 'Streaks', group: 'Other', desc: 'Days logged in a row, check-ins and training weeks' },
  { id: 'weeklysummary', label: 'Weekly summary', group: 'Other', desc: 'Averages for this week or last week', formats: [{ id: 'this', label: 'This week' }, { id: 'last', label: 'Last week' }] },
  { id: 'notes', label: 'Notes', group: 'Other', desc: 'A note to yourself on the dashboard' },
]

export const WIDGET = new Map(WIDGETS.map(w => [w.id, w]))
export const WIDGET_GROUPS: WidgetGroup[] = ['Nutrition', 'Body', 'Workout', 'Activity', 'Wellness', 'Other']

export const CARD_LABEL: Record<string, string> = { ...Object.fromEntries(WIDGETS.map(w => [w.id, w.label])), shortcuts: 'Shortcuts' }

type Card = { id: string; visible: boolean; size?: 'full' | 'half'; format?: string }
const c = (id: string, size?: 'half'): Card => ({ id, visible: true, ...(size ? { size } : {}) })

export const PRESETS: { id: string; label: string; desc: string; cards: Card[] }[] = [
  { id: 'minimal', label: 'Minimal', desc: 'Calories, weight and today', cards: [c('summary'), c('nutrition'), c('weight')] },
  { id: 'nutrition', label: 'Nutrition', desc: 'Calories, macros, water and meals', cards: [c('nutrition'), c('protein', 'half'), c('fibre', 'half'), c('macros'), c('water'), c('mealdiary'), c('weighttrend')] },
  { id: 'workout', label: 'Workout', desc: 'Training plan, volume and records', cards: [c('workout'), c('upcoming'), c('trainweek'), c('volume'), c('prs'), c('recent')] },
  { id: 'weightloss', label: 'Weight loss', desc: 'Calories, trend, goal and steps', cards: [c('nutrition'), c('weight'), c('weighttrend'), c('goal'), c('steps', 'half'), c('water', 'half'), c('macros'), c('weeklysummary')] },
  { id: 'performance', label: 'Performance', desc: 'Training, recovery, sleep and protein', cards: [c('workout'), c('wellness'), c('sleep', 'half'), c('restinghr', 'half'), c('trainweek'), c('volume'), c('protein', 'half'), c('steps', 'half'), c('prs')] },
  { id: 'complete', label: 'Complete', desc: 'Every widget', cards: WIDGETS.map(w => c(w.id, w.size === 'half' ? 'half' : undefined)) },
]
