// Finding and restoring routines that have gone missing (for example one deleted by mistake, or one that
// never reached this device). Looks in three places, without changing anything until the user restores:
//  1. Strong (and other) import records: which routines an import added and are no longer here;
//  2. on-device backups (daily, before updates, manual): the newest copy of each missing routine;
//  3. the account (signed in): a copy the server still has, or when the server recorded it as deleted.
// Restoring puts back exactly the copy found (same id, exercises, sets, weights, rest and notes) and any
// of the user's own exercises it needs that are also missing. Nothing else is touched.
import { db, type ImportBatch } from '../db/db'
import type { Exercise, WorkoutTemplate } from '../core/types'
import { authFetch, currentSession } from './auth'

export interface MissingRoutine {
  id: string
  name: string
  template?: WorkoutTemplate
  /** custom exercises the copy refers to that aren't on this device any more */
  exercises: Exercise[]
  from?: { kind: 'backup' | 'account'; at: number; label: string }
  /** the import that originally added it, if any */
  importBatch?: Pick<ImportBatch, 'id' | 'source' | 'at' | 'fileName'>
  /** when the account recorded it as deleted (signed in only) */
  deletedAt?: number
}

export interface RecoveryReport { missing: MissingRoutine[]; checked: string[]; account: 'checked' | 'signed-out' | 'failed' }

const fmt = (t: number) => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/** Imported routines that are gone: cheap check (no backups opened) for the Workouts page. */
export async function missingImportedRoutineIds(): Promise<string[]> {
  const batches = await db.imports.toArray()
  const ids = batches.flatMap(b => b.ids.templates ?? [])
  if (!ids.length) return []
  const have = await db.templates.bulkGet(ids)
  return ids.filter((_, i) => !have[i])
}

export async function findMissingRoutines(): Promise<RecoveryReport> {
  const current = await db.templates.toArray()
  const haveId = new Set(current.map(t => t.id))
  const haveName = new Set(current.map(t => t.name.trim().toLowerCase()))
  const haveEx = new Set((await db.exercises.toCollection().primaryKeys()) as string[])
  const batches = await db.imports.toArray()
  const batchOf = new Map<string, ImportBatch>()
  for (const b of batches) for (const id of b.ids.templates ?? []) batchOf.set(id, b)

  const found = new Map<string, MissingRoutine>()
  const checked: string[] = []
  const consider = (t: WorkoutTemplate, exLib: Map<string, Exercise>, from: MissingRoutine['from']) => {
    if (haveId.has(t.id) || found.has(t.id)) return
    // a routine of the same name is here (re-created or re-imported): not missing
    if (haveName.has(t.name.trim().toLowerCase())) return
    const exercises = [...new Set(t.exercises.map(e => e.exerciseId))].filter(id => !haveEx.has(id)).map(id => exLib.get(id)).filter((e): e is Exercise => !!e)
    const b = batchOf.get(t.id)
    found.set(t.id, { id: t.id, name: t.name, template: t, exercises, from, importBatch: b && { id: b.id, source: b.source, at: b.at, fileName: b.fileName } })
  }

  // backups, newest first: the newest copy of each routine wins
  const backups = await db.backups.orderBy('at').reverse().toArray()
  for (const snap of backups) {
    checked.push(`${snap.kind === 'daily' ? 'Daily' : snap.kind === 'pre-update' ? 'Before-update' : snap.kind === 'manual' ? 'Manual' : 'Before-restore'} backup, ${fmt(snap.at)}`)
    let data: Record<string, unknown[]>
    try { data = JSON.parse(snap.data) } catch { continue }
    const exLib = new Map(((data.exercises ?? []) as Exercise[]).map(e => [e.id, e]))
    for (const t of (data.templates ?? []) as WorkoutTemplate[]) consider(t, exLib, { kind: 'backup', at: snap.at, label: `backup from ${fmt(snap.at)}` })
  }

  // the account
  let account: RecoveryReport['account'] = currentSession() ? 'checked' : 'signed-out'
  if (currentSession()) {
    try {
      const res = await authFetch('/rest/v1/records?select=id,data,deleted,updated_at&tbl=eq.templates&limit=1000')
      if (!res.ok) throw new Error(String(res.status))
      const rows = (await res.json()) as { id: string; data: WorkoutTemplate | null; deleted: boolean; updated_at: string }[]
      checked.push('Your account')
      const exRes = await authFetch('/rest/v1/records?select=id,data&tbl=eq.exercises&deleted=eq.false&limit=5000')
      const exLib = new Map(exRes.ok ? ((await exRes.json()) as { id: string; data: Exercise }[]).map(r => [r.id, r.data]) : [])
      for (const r of rows) {
        const at = Date.parse(r.updated_at)
        if (!r.deleted && r.data) consider(r.data, exLib, { kind: 'account', at, label: 'your account' })
        else if (found.has(r.id)) found.get(r.id)!.deletedAt = at
        else if (batchOf.has(r.id) && !haveId.has(r.id)) {
          const b = batchOf.get(r.id)!
          found.set(r.id, { id: r.id, name: '', exercises: [], deletedAt: at, importBatch: { id: b.id, source: b.source, at: b.at, fileName: b.fileName } })
        }
      }
    } catch { account = 'failed' }
  }

  // imported routines with no copy anywhere: still reported, so the user knows to re-import them
  for (const [id, b] of batchOf) if (!haveId.has(id) && !found.has(id)) found.set(id, { id, name: '', exercises: [], importBatch: { id: b.id, source: b.source, at: b.at, fileName: b.fileName } })

  const missing = [...found.values()].sort((a, b) => (b.from?.at ?? 0) - (a.from?.at ?? 0))
  return { missing, checked, account }
}

/** Put one missing routine back exactly as it was found. */
export async function restoreRoutine(m: MissingRoutine): Promise<WorkoutTemplate> {
  if (!m.template) throw new Error('No copy of this routine was found to restore')
  const t = m.template
  await db.transaction('rw', db.templates, db.exercises, async () => {
    if (await db.templates.get(t.id)) throw new Error(`${t.name} is already back`)
    const clash = (await db.templates.toArray()).find(x => x.name.trim().toLowerCase() === t.name.trim().toLowerCase())
    if (clash) throw new Error(`You already have a routine called ${clash.name}`)
    for (const e of m.exercises) if (!(await db.exercises.get(e.id))) await db.exercises.put(e)
    await db.templates.put({ ...t, updatedAt: Date.now() })
  })
  return t
}
