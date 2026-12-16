// One shared, live copy of the exercise library (about 1,400 rows) for every screen.
// Before this, each component ran its own live query, and Dexie deep-cloned the whole table for every
// one of them on every change (five times on the Workouts page alone). Now there is a single
// subscription, and every consumer gets the same array and map, so memoised work (search index,
// sorting) is reused until the library actually changes. Treat the results as read-only.
import { liveQuery, type Subscription } from 'dexie'
import { useSyncExternalStore } from 'react'
import type { Exercise } from '../core/types'
import { db } from './db'

export interface ExerciseSnapshot { list: Exercise[]; map: Map<string, Exercise> }
const EMPTY: ExerciseSnapshot = { list: [], map: new Map() }

let snap: ExerciseSnapshot | undefined
let sub: Subscription | undefined
let subDb: typeof db | undefined
const listeners = new Set<() => void>()

function ensure() {
  if (sub && subDb === db) return
  sub?.unsubscribe(); snap = undefined; subDb = db
  sub = liveQuery(() => db.exercises.toArray()).subscribe({
    next: list => { snap = { list, map: new Map(list.map(e => [e.id, e])) }; for (const l of listeners) l() },
    error: e => console.error('exercise library', e),
  })
}

function subscribe(l: () => void) {
  listeners.add(l); ensure()
  return () => {
    listeners.delete(l)
    // keep the subscription warm briefly so moving between screens doesn't re-read the table
    if (!listeners.size) setTimeout(() => { if (!listeners.size) { sub?.unsubscribe(); sub = undefined; snap = undefined } }, 30_000)
  }
}

/** The live library; undefined until the first read finishes. */
export function useExerciseSnapshot(): ExerciseSnapshot | undefined {
  return useSyncExternalStore(subscribe, () => { if (subDb !== db) ensure(); return snap })
}
export const useExerciseList = () => useExerciseSnapshot()?.list
export const useExerciseMap = () => (useExerciseSnapshot() ?? EMPTY).map
