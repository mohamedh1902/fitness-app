import type { Exercise } from '../core/types'

// The extended exercise catalogue (see scripts/build-catalogue.mjs). It is about 1 MB, so it is loaded
// on demand, once, and copied into IndexedDB; after that the app reads it from the database like any
// other exercise and works offline.
export interface Catalogue {
  version: number
  counts: { core: number; authored: number; freeExerciseDb: number; total: number }
  corePatches: Record<string, Pick<Exercise, 'aliases' | 'equipmentIds' | 'kind' | 'goals' | 'source'>>
  exercises: Exercise[]
}

export const CATALOGUE_VERSION = 1
export async function loadCatalogue(): Promise<Catalogue> {
  const m = await import('./catalogue.json')
  return (m.default ?? m) as unknown as Catalogue
}
