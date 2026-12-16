// Cloud sync for signed-in users. The app stays local-first: every write lands in IndexedDB at once,
// changed keys queue in db.syncq, and this module uploads them and pulls other devices' changes.
// Server side: one `records` table with Row Level Security, so each account only ever sees its own rows.
import { db, isUserExercise, setDirtyListener, SYNC_TABLES, untracked } from '../db/db'
import { authFetch, currentSession, onAuthChange } from './auth'

export type SyncState = { status: 'off' | 'idle' | 'syncing' | 'error' | 'offline'; lastSync?: number; pending: number; message?: string }
let state: SyncState = { status: 'off', pending: 0 }
const listeners = new Set<() => void>()
export const syncState = () => state
export function onSyncChange(l: () => void) { listeners.add(l); return () => { listeners.delete(l) } }
function set(p: Partial<SyncState>) { state = { ...state, ...p }; for (const l of listeners) l() }

const OWNER_KEY = 'data-owner'
const pulledKey = (uid: string) => `sync-pulled:${uid}`
export const deviceOwner = () => localStorage.getItem(OWNER_KEY)

// ---- queue -------------------------------------------------------------------------------------
let buffer: { t: string; k: string }[] = []
let flushT: number | undefined, pushT: number | undefined
function queue(t: string, keys: string[]) {
  for (const k of keys) buffer.push({ t, k })
  clearTimeout(flushT); flushT = window.setTimeout(flush, 200)
}
async function flush() {
  const b = buffer; buffer = []
  if (!b.length) return
  const at = Date.now()
  await db.syncq.bulkPut(b.map(x => ({ ...x, at })))
  set({ pending: await db.syncq.count() })
  if (signedInOwner()) { clearTimeout(pushT); pushT = window.setTimeout(() => void syncNow(), 2500) }
}
const signedInOwner = () => { const s = currentSession(); return s && deviceOwner() === s.user.id ? s : null }

/** Queue every row of every synced table (first upload of a device's existing data). */
export async function queueEverything() {
  const at = Date.now()
  for (const t of SYNC_TABLES) {
    const keys = await db.table(t).toCollection().primaryKeys()
    await db.syncq.bulkPut(keys.map(k => ({ t, k: String(k), at })))
  }
  set({ pending: await db.syncq.count() })
}

// ---- push / pull -------------------------------------------------------------------------------
async function push(uid: string) {
  for (;;) {
    const batch = await db.syncq.orderBy('at').limit(200).toArray()
    if (!batch.length) return
    const all = await Promise.all(batch.map(async q => {
      const v = await db.table(q.t).get(keyOf(q.t, q.k))
      // built-in exercises the user hasn't touched are part of the app, not their data: don't upload them
      if (q.t === 'exercises' && v && !isUserExercise(v)) return null
      return { user_id: uid, tbl: q.t, id: q.k, data: v ?? null, deleted: v == null }
    }))
    const rows = all.filter(Boolean)
    if (rows.length) {
    const res = await authFetch('/rest/v1/records?on_conflict=user_id,tbl,id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(rows) })
    if (!res.ok) throw new Error(`Upload failed (${res.status})`)
    }
    // remove only entries that didn't change again while uploading
    await db.transaction('rw', db.syncq, async () => {
      for (const q of batch) { const cur = await db.syncq.get([q.t, q.k]); if (cur && cur.at === q.at) await db.syncq.delete([q.t, q.k]) }
    })
    set({ pending: await db.syncq.count() })
  }
}

// keys are stored as strings remotely; every synced table uses string keys
const keyOf = (_t: string, k: string) => k

async function pull(uid: string) {
  let since = localStorage.getItem(pulledKey(uid)) ?? '1970-01-01T00:00:00Z'
  for (;;) {
    const res = await authFetch(`/rest/v1/records?select=tbl,id,data,deleted,updated_at&updated_at=gt.${encodeURIComponent(since)}&order=updated_at.asc&limit=500`)
    if (!res.ok) throw new Error(`Download failed (${res.status})`)
    const rows = (await res.json()) as { tbl: string; id: string; data: unknown; deleted: boolean; updated_at: string }[]
    if (!rows.length) return
    const pending = new Set((await db.syncq.toArray()).map(q => `${q.t}\u0000${q.k}`))
    await untracked([...SYNC_TABLES], async () => {
      for (const r of rows) {
        if (!(SYNC_TABLES as readonly string[]).includes(r.tbl)) continue
        if (pending.has(`${r.tbl}\u0000${r.id}`)) continue // a newer local change will upload over it
        if (r.deleted || r.data == null) await db.table(r.tbl).delete(r.id)
        else await db.table(r.tbl).put(r.data)
      }
    })
    since = rows[rows.length - 1].updated_at
    localStorage.setItem(pulledKey(uid), since)
    if (rows.length < 500) return
  }
}

let running: Promise<void> | null = null
/** Upload queued changes, then download changes from other devices. */
export function syncNow(): Promise<void> {
  const s = signedInOwner()
  if (!s) { set({ status: currentSession() ? 'idle' : 'off' }); return Promise.resolve() }
  running ??= (async () => {
    set({ status: 'syncing', message: undefined })
    try {
      await flush()
      await push(s.user.id)
      await pull(s.user.id)
      set({ status: 'idle', lastSync: Date.now(), pending: await db.syncq.count() })
      localStorage.setItem('sync-last', String(Date.now()))
    } catch (e) {
      set({ status: navigator.onLine === false ? 'offline' : 'error', message: e instanceof Error ? e.message : String(e) })
    } finally { running = null }
  })()
  return running
}

// ---- device ownership --------------------------------------------------------------------------
/**
 * Decide what happens to the data already on this device when someone signs in.
 * - nobody owns it yet: it becomes this account's data and uploads;
 * - it's this account's: carry on;
 * - it belongs to another account: the caller must ask before it's replaced (returns 'other').
 */
export function deviceStatusFor(uid: string): 'adopt' | 'same' | 'other' {
  const o = deviceOwner()
  return !o ? 'adopt' : o === uid ? 'same' : 'other'
}
export async function adoptDevice(uid: string) {
  localStorage.setItem(OWNER_KEY, uid)
  localStorage.removeItem(pulledKey(uid))
  await queueEverything()
  await syncNow()
}
/** Remove another account's data from this device (photos included) so the new account starts clean. */
export async function wipeDeviceFor(uid: string) {
  await untracked([...SYNC_TABLES, 'photos', 'media', 'syncq', 'undo', 'chat'], async () => {
    for (const t of [...SYNC_TABLES, 'photos', 'media', 'syncq', 'undo', 'chat']) await db.table(t).clear()
  })
  localStorage.setItem(OWNER_KEY, uid)
  localStorage.removeItem(pulledKey(uid))
  await syncNow()
}
/** Forget the link between this device and an account (after deleting it, or choosing not to keep data). */
export async function forgetDevice(removeData: boolean) {
  if (removeData) await untracked([...SYNC_TABLES, 'photos', 'media', 'syncq', 'undo', 'chat'], async () => { for (const t of [...SYNC_TABLES, 'photos', 'media', 'syncq', 'undo', 'chat']) await db.table(t).clear() })
  localStorage.removeItem(OWNER_KEY)
}

let started = false
/** Wire the change queue and background sync. Safe to call more than once. */
export function startSync() {
  if (started) return
  started = true
  setDirtyListener(queue)
  void db.syncq.count().then(n => set({ pending: n, lastSync: Number(localStorage.getItem('sync-last')) || undefined }))
  const kick = () => { if (document.visibilityState === 'visible') void syncNow() }
  document.addEventListener('visibilitychange', kick)
  window.addEventListener('online', kick)
  window.setInterval(kick, 5 * 60_000)
  onAuthChange(() => { if (!currentSession()) set({ status: 'off' }) })
  kick()
}
