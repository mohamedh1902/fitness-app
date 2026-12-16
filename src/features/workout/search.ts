import type { Exercise } from '../../core/types'
import { EQUIPMENT_LABEL, EXERCISES, MUSCLE_LABEL } from '../../data/exercises'
import { movementOf } from '../../data/library'
import { EQUIPMENT_BY_ID } from '../../data/equipment'

/** The classic lifts most people search for rank ahead of variations. */
const CORE = new Set(EXERCISES.map(e => e.id))
const norm = (s: string) => s.toLowerCase().replace(/[()[\],/]+/g, ' ').replace(/\s+/g, ' ').trim()
const SYN: Record<string, string> = { db: 'dumbbell', bb: 'barbell', kb: 'kettlebell', delts: 'delt', shoulder: 'delt', pecs: 'chest', legs: 'quads', tris: 'triceps', bis: 'biceps', hammies: 'hamstrings', glute: 'glutes', tricep: 'triceps', bicep: 'biceps', lat: 'lateral', flyes: 'fly', flys: 'fly' }

// cached per exercise object: searching 1,400 exercises on every keystroke stays cheap
const cache = new WeakMap<Exercise, { hay: string; names: string[] }>()
const SORTED = new WeakMap<Exercise[], Exercise[]>()
function index(e: Exercise) {
  let c = cache.get(e)
  if (!c) {
    const names = [e.name, ...(e.aliases ?? [])].map(norm)
    const hay = [...names, ...e.primary.map(m => MUSCLE_LABEL[m]), ...e.secondary.map(m => MUSCLE_LABEL[m]), EQUIPMENT_LABEL[e.equipment], ...(e.equipmentIds ?? []).map(i => EQUIPMENT_BY_ID[i]?.name ?? ''),
      ...movementOf(e), e.category, e.kind ?? '', e.level ?? '', ...(e.goals ?? [])].join(' ').toLowerCase()
    c = { hay, names }
    cache.set(e, c)
  }
  return c
}
const words = (q: string) => norm(q).split(' ').filter(Boolean).map(w => SYN[w] ?? w)
const has = (text: string, w: string) => text.includes(w) || (w === 'lateral' && text.includes('lat '))

/** Search by name, other names, muscle, equipment (general or specific), movement, type, level and goal.
 * Exact names first, then names containing every word, then other matches; the app's own classic lifts and
 * the user's custom exercises rank ahead of variations from the wider catalogue. */
export function searchExercises(all: Exercise[], q: string) {
  const t = words(q)
  if (!t.length) { let s = SORTED.get(all); if (!s) { s = [...all].sort((a, b) => a.name.localeCompare(b.name, 'en-GB')); SORTED.set(all, s) } return s }
  const full = norm(q)
  return all.map(e => {
    const { hay, names } = index(e)
    if (!t.every(w => has(hay, w))) return null
    const exact = names.includes(full)
    const inName = names.some(n => t.every(w => has(n + ' ', w)))
    const score = (exact ? 0 : inName ? 2 : 4) + (CORE.has(e.id) || e.custom ? 0 : 1)
    return { e, score }
  }).filter(Boolean).sort((a, b) => a!.score - b!.score || a!.e.name.length - b!.e.name.length || a!.e.name.localeCompare(b!.e.name)).map(x => x!.e)
}
