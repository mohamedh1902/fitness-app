// On-device backups: full copies of the user's data kept in IndexedDB, taken automatically once a day and
// when the app updates, or on request. Restoring first takes a copy of the current data, so a restore can
// itself be undone. Photos and exercise clips are large and stay out of backups (they are never deleted by a
// restore either). Backups live on this device only; signed-in users also have their data in their account.
import { db, isUserExercise, uid, type BackupSnapshot } from '../db/db'

export const APP_BUILD: string = typeof __APP_BUILD__ === 'string' ? __APP_BUILD__ : 'dev'
/** Tables never copied: bookkeeping, device-only blobs, and the chat (kept as it is). */
const SKIP = new Set(['undo', 'syncq', 'syncmeta', 'backups', 'photos', 'media', 'chat'])
const KEEP: Record<BackupSnapshot['kind'], number> = { daily: 7, 'pre-update': 3, manual: 5, 'pre-restore': 3 }
const DAY = 24 * 3600_000

async function collect() {
  const data: Record<string, unknown[]> = {}
  const counts: Record<string, number> = {}
  for (const t of db.tables) {
    if (SKIP.has(t.name)) continue
    let rows = await t.toArray()
    // the built-in library is part of the app; only the user's own or edited exercises are their data
    if (t.name === 'exercises') rows = rows.filter(isUserExercise)
    // the AI key is a secret: never copied into a backup
    if (t.name === 'settings') rows = rows.map(s => ({ ...s, ai: s.ai ? { ...s.ai, apiKey: undefined } : s.ai }))
    data[t.name] = rows
    if (rows.length) counts[t.name] = rows.length
  }
  return { data, counts }
}

export async function takeBackup(kind: BackupSnapshot['kind']): Promise<BackupSnapshot> {
  const { data, counts } = await collect()
  const json = JSON.stringify(data)
  const snap: BackupSnapshot = { id: uid(), at: Date.now(), kind, appVersion: APP_BUILD, dbVersion: db.verno, counts, bytes: json.length, data: json }
  await db.backups.put(snap)
  await prune(kind)
  return snap
}

async function prune(kind: BackupSnapshot['kind']) {
  const all = await db.backups.where('kind').equals(kind).sortBy('at')
  const extra = all.length - KEEP[kind]
  if (extra > 0) await db.backups.bulkDelete(all.slice(0, extra).map(b => b.id))
}

/** List backups without their (large) contents, newest first. */
export async function listBackups(): Promise<Omit<BackupSnapshot, 'data'>[]> {
  const out: Omit<BackupSnapshot, 'data'>[] = []
  await db.backups.orderBy('at').reverse().each(({ data: _d, ...b }) => { out.push(b) })
  return out
}

/**
 * Put the data back as it was in a backup. A copy of the current data is taken first ('pre-restore').
 * Tables in the backup are replaced; the built-in exercise library, photos, clips, chat and the AI key stay.
 * Signed in, the restored state syncs to the account like any other change.
 */
export async function restoreBackup(id: string) {
  const snap = await db.backups.get(id)
  if (!snap) throw new Error('That backup no longer exists')
  const data = JSON.parse(snap.data) as Record<string, unknown[]>
  await takeBackup('pre-restore')
  const tables = db.tables.filter(t => !SKIP.has(t.name) && Array.isArray(data[t.name]))
  const key = (await db.settings.get('settings'))?.ai?.apiKey
  await db.transaction('rw', tables, async () => {
    for (const t of tables) {
      const rows = data[t.name]
      if (t.name === 'exercises') {
        // remove the user's own exercises that the backup doesn't have, then put the backup's back
        const mine = (await t.toArray()).filter(isUserExercise).map(e => (e as { id: string }).id)
        const keep = new Set(rows.map(r => (r as { id: string }).id))
        await t.bulkDelete(mine.filter(x => !keep.has(x)))
      } else await t.clear()
      if (t.name === 'settings' && key) rows.forEach(r => { const s = r as { ai?: { apiKey?: string } }; if (s.ai) s.ai.apiKey = key })
      await t.bulkPut(rows)
    }
  })
}

export async function backupFile(id: string) {
  const snap = await db.backups.get(id)
  if (!snap) throw new Error('That backup no longer exists')
  return { name: `fitness-backup-${new Date(snap.at).toISOString().slice(0, 16).replace(':', '')}.json`, body: JSON.stringify({ app: 'Fitness app export', version: 1, exportedAt: new Date(snap.at).toISOString(), backupKind: snap.kind, ...JSON.parse(snap.data) }) }
}

/** Once a day, and the first time a new version of the app runs. Never throws. */
export async function autoBackup() {
  try {
    const profile = await db.profile.get('me')
    if (!profile?.onboarded) return
    const last = localStorage.getItem('app-build')
    if (last && last !== APP_BUILD) await takeBackup('pre-update')
    localStorage.setItem('app-build', APP_BUILD)
    const newest = (await db.backups.where('kind').equals('daily').sortBy('at')).pop()
    if (!newest || Date.now() - newest.at > DAY - 3600_000) await takeBackup('daily')
  } catch (e) { console.warn('Automatic backup failed', e) }
}
