import type { Exercise, Movement } from '../core/types'
import { EXERCISES } from './exercises'
import { MORE_EXERCISES } from './exercisesMore'

const SQUAT = /squat|leg press|hack|pistol|step.?up|sissy/i
const LUNGE = /lunge|split|step.?up|bulgarian/i
const HINGE = /deadlift|rdl|romanian|good morning|hip thrust|bridge|swing|back extension|hyperextension|pull.?through|clean|snatch/i
const CARRY = /carry|farmer|suitcase|yoke/i

// nearest demonstration figure for moves without their own; the rest show a muscle map instead
const FIGURE_FIX: Record<string, string> = { 'landmine-press': 'ohp', 'db-pullover': 'skull', 'oblique-crunch': 'twist', 'kb-clean-press': 'ohp', 'jump-rope': 'run', 'ski-erg': 'straight-arm' }

/** Built-in ids that duplicated another built-in and are no longer offered. Rows already on a device
 * stay if any workout or routine uses them, so history still resolves. */
export const RETIRED_EXERCISES: Record<string, string> = { 'walking-lunge': 'lunge', 'machine-preacher-curl': 'preacher-curl' }

/** Every built-in exercise: the original set plus the Phase 3 additions (ids never collide). */
export const ALL_EXERCISES: Exercise[] = (() => {
  const seen = new Set([...EXERCISES.map(e => e.id), ...Object.keys(RETIRED_EXERCISES)])
  const more = MORE_EXERCISES.filter(e => !seen.has(e.id)).map(e => (FIGURE_FIX[e.id] ? { ...e, pattern: FIGURE_FIX[e.id] } : e))
  return [...EXERCISES.map(e => ({ ...e, movement: movementOf(e), source: 'core' as const })), ...more.map(e => ({ ...e, source: 'core' as const }))]
})()

/** Movement patterns for an exercise. Uses the stored value when present, otherwise derives it
 * from muscles, category and name, so older saved and custom exercises filter correctly too. */
export function movementOf(ex: Pick<Exercise, 'name' | 'primary' | 'secondary' | 'category' | 'equipment'> & { movement?: Movement[] }): Movement[] {
  if (ex.movement?.length) return ex.movement
  const out = new Set<Movement>()
  const n = ex.name
  if (ex.category === 'cardio' || ex.equipment === 'cardio') { out.add('cardio'); return [...out] }
  if (ex.category === 'mobility') { out.add('mobility'); return [...out] }
  if (CARRY.test(n)) { out.add('carry'); out.add('compound') }
  if (LUNGE.test(n)) out.add('lunge')
  else if (SQUAT.test(n)) out.add('squat')
  if (HINGE.test(n)) out.add('hinge')
  if (ex.category === 'core' || ex.primary.some(m => m === 'abs' || m === 'obliques')) out.add('core')
  if (ex.category === 'push' || /press|push|dip|fly|raise|extension|pushdown/i.test(n) && !/leg|back extension|calf/i.test(n)) {
    if (!out.has('squat') && !out.has('hinge') && !out.has('core')) out.add('push')
  }
  if (ex.category === 'pull' || /row|pull|chin|curl|shrug|face pull/i.test(n) && !/leg curl|pull.?through/i.test(n)) {
    if (!out.has('hinge') && !/leg|hamstring/i.test(n)) out.add('pull')
  }
  const compound = ex.primary.length + ex.secondary.length >= 3 || out.has('squat') || out.has('lunge') || (out.has('hinge') && !/extension/i.test(n))
  out.add(compound ? 'compound' : 'isolation')
  return [...out]
}
