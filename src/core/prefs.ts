// User preferences for look, layout and behaviour. Stored inside the settings row, merged over
// defaults on every read, so older saved settings keep working and new options appear with
// sensible values (no database migration needed).

export type ThemeMode = 'system' | 'light' | 'dark'
export type PaletteId = 'indigo' | 'midnight' | 'graphite' | 'ocean' | 'emerald' | 'burgundy' | 'purple' | 'mono' | 'custom'
export type Surface = 'neutral' | 'cool' | 'warm' | 'deep'
export type Motion = 'full' | 'subtle' | 'off'
export type HapticLevel = 'off' | 'light' | 'normal' | 'strong'
export type MacroKey = 'protein' | 'carbs' | 'fat'
export type NutrientKey = 'kcal' | 'protein' | 'carbs' | 'fat' | 'fibre' | 'sugar' | 'satFat' | 'salt'
export type TabId = 'home' | 'food' | 'workout' | 'progress' | 'profile'
export type QuickActionId = 'food' | 'scan' | 'weight' | 'workout' | 'exercise' | 'water' | 'activity' | 'quick-cal' | 'steps' | 'checkin' | 'ai-food' | 'coach' | 'search'
export type RangeId = '1W' | '1M' | '3M' | '6M' | '1Y'

export interface DashboardCard {
  id: string; visible: boolean; size?: 'full' | 'half'; format?: string
  /** meal diary: meals that show a Log button (none = no buttons) */
  logMeals?: string[]
}

export interface Prefs {
  appearance: {
    theme: ThemeMode
    palette: PaletteId
    customAccent: string
    surface: Surface
    fontScale: number // 0.9–1.3
    density: 'compact' | 'comfortable'
    cardStyle: 'rounded' | 'soft' | 'minimal'
    motion: Motion
    haptics: HapticLevel
  }
  dashboard: {
    layout: 'stack' | 'grid'
    compact: boolean
    shortcuts: QuickActionId[]
    showShortcuts: boolean
    /** Free-text note shown by the Notes widget. */
    notes?: string
    /** The last layout the user arranged themselves, restored by the Custom preset. */
    customLayout?: DashboardCard[]
    /** Which preset the current layout came from ('custom' once edited). */
    preset?: string
    /** Arrangements the user saved by name. */
    saved?: { id: string; name: string; cards: DashboardCard[]; at: number }[]
  }
  navigation: {
    startPage: TabId
    tabOrder: TabId[] // legacy: the bottom tab bar was replaced by the side menu
    hiddenTabs: TabId[] // legacy
    fabActions: QuickActionId[]
    coachButton?: boolean // floating coach button (default on)
    edgeSwipe?: boolean // swipe from the left edge opens the side menu (default on)
    homeHold?: boolean // press and hold the + button to go Home (default on)
    homeSwipe?: boolean // swipe in from the right edge to go Home (default on)
  }
  workout: {
    defaultRestSec: number
    repMin: number
    repMax: number
    showPrevious: boolean
    showWarmups: boolean
    effort: 'none' | 'rir' | 'rpe'
    autoRest: boolean
    timerSound: boolean
    timerHaptic: boolean
    layout: 'comfortable' | 'compact'
    showImages: boolean
  }
  nutrition: {
    macroOrder: MacroKey[]
    macroDisplay: 'grams' | 'percent' | 'both'
    calorieDisplay: 'remaining' | 'eaten'
    diaryLayout: 'detailed' | 'compact'
    meals: { id: string; label: string; visible: boolean }[]
    favouritesFirst: boolean
    prominent: NutrientKey[]
    showMicros: boolean
  }
  charts: {
    defaultRange: RangeId
    trendLine: boolean
    scaleDots: boolean
    comparison: 'previous' | 'none'
    volumeChart: 'bars' | 'line'
    detail: 'simple' | 'detailed'
  }
}

export const MEAL_IDS = ['breakfast', 'lunch', 'dinner', 'snacks', 'drinks', 'supplements'] as const

export function defaultPrefs(): Prefs {
  return {
    appearance: { theme: 'system', palette: 'indigo', customAccent: '#5b5bd6', surface: 'neutral', fontScale: 1, density: 'comfortable', cardStyle: 'rounded', motion: 'full', haptics: 'normal' },
    dashboard: { layout: 'stack', compact: false, shortcuts: ['food', 'scan', 'weight', 'workout'], showShortcuts: true },
    navigation: { startPage: 'home', tabOrder: ['home', 'food', 'workout', 'progress', 'profile'], hiddenTabs: [], fabActions: ['food', 'scan', 'weight', 'workout', 'exercise', 'water', 'activity', 'quick-cal'] },
    workout: { defaultRestSec: 120, repMin: 8, repMax: 12, showPrevious: true, showWarmups: true, effort: 'rir', autoRest: true, timerSound: true, timerHaptic: true, layout: 'comfortable', showImages: true },
    nutrition: {
      macroOrder: ['protein', 'carbs', 'fat'], macroDisplay: 'grams', calorieDisplay: 'remaining', diaryLayout: 'detailed',
      meals: [
        { id: 'breakfast', label: 'Breakfast', visible: true }, { id: 'lunch', label: 'Lunch', visible: true }, { id: 'dinner', label: 'Dinner', visible: true },
        { id: 'snacks', label: 'Snacks', visible: true }, { id: 'drinks', label: 'Drinks', visible: true }, { id: 'supplements', label: 'Supplements', visible: true },
      ],
      favouritesFirst: true, prominent: ['kcal', 'protein', 'carbs', 'fat'], showMicros: true,
    },
    charts: { defaultRange: '1M', trendLine: true, scaleDots: true, comparison: 'previous', volumeChart: 'bars', detail: 'detailed' },
  }
}

/** Deep-merge saved prefs over defaults, keeping arrays and unknown keys sane. */
export function mergePrefs(saved: unknown): Prefs {
  const d = defaultPrefs()
  if (!saved || typeof saved !== 'object') return d
  const s = saved as Partial<Record<keyof Prefs, Record<string, unknown>>>
  const out = { ...d } as Record<string, unknown>
  for (const k of Object.keys(d) as (keyof Prefs)[]) out[k] = { ...d[k], ...(s[k] ?? {}) }
  const p = out as unknown as Prefs
  // meals: keep the user's labels/visibility, add any missing ids
  const known = new Map(p.nutrition.meals.map(m => [m.id, m]))
  p.nutrition.meals = [...p.nutrition.meals.filter(m => MEAL_IDS.includes(m.id as never)), ...d.nutrition.meals.filter(m => !known.has(m.id))]
  // tab order must contain every tab exactly once
  const tabs = d.navigation.tabOrder
  p.navigation.tabOrder = [...new Set([...p.navigation.tabOrder.filter(t => tabs.includes(t)), ...tabs])]
  p.navigation.hiddenTabs = p.navigation.hiddenTabs.filter(t => t !== 'home' && t !== 'profile')
  // the old five-action default becomes the new eight-action default; a customised list is kept
  if (p.navigation.fabActions.join() === 'food,scan,weight,workout,water') p.navigation.fabActions = d.navigation.fabActions
  p.appearance.fontScale = Math.min(1.3, Math.max(0.85, Number(p.appearance.fontScale) || 1))
  return p
}

// ---- palettes -------------------------------------------------------------------------------

export interface Palette { id: PaletteId; name: string; light: string; dark: string; surface: Surface; note: string }

export const PALETTES: Palette[] = [
  { id: 'indigo', name: 'Indigo', light: '#5b5bd6', dark: '#8b8cf7', surface: 'neutral', note: 'Default' },
  { id: 'midnight', name: 'Midnight', light: '#2f4fd8', dark: '#7d9bff', surface: 'deep', note: 'Deep navy surfaces' },
  { id: 'graphite', name: 'Graphite', light: '#3a3f4b', dark: '#c9ced8', surface: 'cool', note: 'Quiet and neutral' },
  { id: 'ocean', name: 'Ocean', light: '#0a7ea4', dark: '#4cc3e8', surface: 'cool', note: 'Fresh blue' },
  { id: 'emerald', name: 'Emerald', light: '#0f8a5f', dark: '#3fd19a', surface: 'neutral', note: 'Calm green' },
  { id: 'burgundy', name: 'Burgundy', light: '#9b1d42', dark: '#f27a9c', surface: 'warm', note: 'Rich red' },
  { id: 'purple', name: 'Purple', light: '#7a3fd1', dark: '#b892ff', surface: 'neutral', note: 'Vivid violet' },
  { id: 'mono', name: 'Monochrome', light: '#111111', dark: '#f2f2f2', surface: 'neutral', note: 'Black and white' },
]

const SURFACES: Record<Surface, { light: Record<string, string>; dark: Record<string, string> }> = {
  neutral: {
    // clean and understated (MacroFactor-like): soft grey page, flat white cards; true black at night
    light: { bg: '#f4f4f6', card: '#ffffff', card2: '#efeff3', line: 'rgba(0,0,0,.06)', line2: 'rgba(0,0,0,.11)' },
    dark: { bg: '#000000', card: '#121214', card2: '#1c1c1f', line: 'rgba(255,255,255,.08)', line2: 'rgba(255,255,255,.13)' },
  },
  cool: {
    light: { bg: '#eef2f6', card: '#ffffff', card2: '#e4eaf1', line: 'rgba(15,35,60,.08)', line2: 'rgba(15,35,60,.14)' },
    dark: { bg: '#0a0e13', card: '#131a22', card2: '#1c2530', line: 'rgba(200,225,255,.07)', line2: 'rgba(200,225,255,.13)' },
  },
  warm: {
    light: { bg: '#f6f2ef', card: '#ffffff', card2: '#efe8e3', line: 'rgba(60,30,15,.08)', line2: 'rgba(60,30,15,.14)' },
    dark: { bg: '#100c0b', card: '#1c1614', card2: '#271f1c', line: 'rgba(255,230,215,.07)', line2: 'rgba(255,230,215,.13)' },
  },
  deep: {
    light: { bg: '#eef0f8', card: '#ffffff', card2: '#e3e7f4', line: 'rgba(20,30,80,.08)', line2: 'rgba(20,30,80,.14)' },
    dark: { bg: '#070a18', card: '#0f1530', card2: '#182042', line: 'rgba(190,205,255,.08)', line2: 'rgba(190,205,255,.14)' },
  },
}

// ---- colour maths (WCAG) --------------------------------------------------------------------

export function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return null
  let h = m[1]
  if (h.length === 3) h = h.split('').map(c => c + c).join('')
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}
const rgbToHex = (r: number, g: number, b: number) => '#' + [r, g, b].map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')
function lum([r, g, b]: [number, number, number]) {
  const f = (c: number) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}
export function contrast(a: string, b: string): number {
  const x = hexToRgb(a), y = hexToRgb(b)
  if (!x || !y) return 1
  const [l1, l2] = [lum(x), lum(y)].sort((p, q) => q - p)
  return (l1 + 0.05) / (l2 + 0.05)
}
function mix(a: string, b: string, t: number) {
  const x = hexToRgb(a)!, y = hexToRgb(b)!
  return rgbToHex(x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t)
}
/** Nudge a colour towards black or white until it reaches the contrast ratio against bg. */
export function ensureContrast(fg: string, bg: string, ratio: number): string {
  if (!hexToRgb(fg)) return fg
  if (contrast(fg, bg) >= ratio) return fg
  const towards = lum(hexToRgb(bg)!) > 0.4 ? '#000000' : '#ffffff'
  for (let t = 0.05; t <= 1; t += 0.05) { const c = mix(fg, towards, t); if (contrast(c, bg) >= ratio) return c }
  return towards
}
export const bestInk = (bg: string) => (contrast('#ffffff', bg) >= contrast('#0b0c0f', bg) ? '#ffffff' : '#0b0c0f')

/** CSS variables for the chosen look in one scheme. Accent is adjusted to stay readable. */
export function themeVars(a: Prefs['appearance'], scheme: 'light' | 'dark'): Record<string, string> {
  const pal = PALETTES.find(p => p.id === a.palette)
  const surface = a.palette === 'custom' ? a.surface : (pal?.surface ?? 'neutral')
  const s = SURFACES[surface][scheme]
  let accent = a.palette === 'custom' ? (hexToRgb(a.customAccent) ? a.customAccent : '#5b5bd6') : (scheme === 'light' ? pal!.light : pal!.dark)
  if (a.palette === 'custom' && scheme === 'dark') accent = ensureContrast(mix(accent, '#ffffff', 0.25), s.card, 3)
  accent = ensureContrast(accent, s.card, 3) // UI components need 3:1 against cards (WCAG 1.4.11)
  const softAlpha = scheme === 'light' ? 0.12 : 0.18
  const [r, g, b] = hexToRgb(accent)!
  return {
    '--bg': s.bg, '--card': s.card, '--card2': s.card2, '--line': s.line, '--line2': s.line2,
    '--accent': accent, '--accent-ink': bestInk(accent), '--accent-soft': `rgba(${r},${g},${b},${softAlpha})`,
    // link/text uses of the accent need 4.5:1 against the page
    '--accent-text': ensureContrast(accent, s.bg, 4.5),
  }
}
