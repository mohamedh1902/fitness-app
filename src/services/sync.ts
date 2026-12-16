// Cloud sync for signed-in users. The app stays local-first: every write lands in IndexedDB at once,
// changed keys queue in db.syncq, and this module uploads them and pulls other devices' changes.
// Server side: one `records` table with Row Level Security, so each account only ever sees its own rows.
import { db, isUserExercise, setDirtyListener, SYNC_TABLES, untracked } from '../db/db'
import { recordProblem } from './errors'
import { authFetch, currentSession, onAuthChange } from './auth'
import { INBOX_TABLE, processInbox, type InboxRow } from './healthInbox'

export type SyncState = { status: 'off' | 'idle' | 'syncing' | 'error' | 'offline'; lastSync?: number; pending: number; message?: string; conflicts?: number; newClashes?: number }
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
// Conflicts: every upload carries base_at, the server version of the row this device last saw. The server
// refuses an upload whose row changed after that (another device saved first) and keeps the refused copy in
// record_conflicts, so nothing is overwritten silently. This device then takes the newer server version and
// the user chooses, in Account, whether to bring theirs back. '-infinity' = never seen the row.
const NEVER = '-infinity'
// A server that hasn't had the clash-check update (docs/supabase/migrations/002) rejects base_at: fall back
// to the previous behaviour for this session rather than stop syncing.
let legacyServer = false
const seededKey = (uid: string) => `sync-meta-seeded:${uid}`
const metaOf = async (t: string, k: string) => (await db.syncmeta.get([t, k]))?.at
type Remote = { tbl: string; id: string; data: unknown; deleted: boolean; updated_at: string }

async function push(uid: string): Promise<number> {
  let clashes = 0
  for (;;) {
    const batch = await db.syncq.orderBy('at').limit(200).toArray()
    if (!batch.length) return clashes
    const all = await Promise.all(batch.map(async q => {
      const v = await db.table(q.t).get(keyOf(q.t, q.k))
      // built-in exercises the user hasn't touched are part of the app, not their data: don't upload them
      if (q.t === 'exercises' && v && !isUserExercise(v)) return null
      return { user_id: uid, tbl: q.t, id: q.k, data: v ?? null, deleted: v == null, base_at: (await metaOf(q.t, q.k)) ?? NEVER }
    }))
    const rows = all.filter(r => r != null)
    if (rows.length) {
      const send = (body: unknown[]) => authFetch('/rest/v1/records?on_conflict=user_id,tbl,id&select=tbl,id,updated_at', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=representation' }, body: JSON.stringify(body) })
      let res = legacyServer ? null : await send(rows)
      if (res && res.status === 400 && (await res.clone().text()).includes('base_at')) legacyServer = true // server not updated for clash checks yet
      if (legacyServer) res = await send(rows.map(({ base_at: _b, ...r }) => r))
      if (!res || !res.ok) throw new Error(`Upload failed (${res?.status})`)
      const saved = (await res.json()) as { tbl: string; id: string; updated_at: string }[]
      const ok = new Set(saved.map(r => `${r.tbl}\u0000${r.id}`))
      await db.syncmeta.bulkPut(saved.map(r => ({ t: r.tbl, k: r.id, at: r.updated_at })))
      const refused = rows.filter(r => !ok.has(`${r.tbl}\u0000${r.id}`))
      clashes += refused.length
      if (refused.length) await takeServerVersion(refused)
    }
    // remove only entries that didn't change again while uploading
    await db.transaction('rw', db.syncq, async () => {
      for (const q of batch) { const cur = await db.syncq.get([q.t, q.k]); if (cur && cur.at === q.at) await db.syncq.delete([q.t, q.k]) }
    })
    set({ pending: await db.syncq.count() })
  }
}

/** After a refused upload: show the newer server version here (this device's copy is kept in the conflict list). */
async function takeServerVersion(rows: { tbl: string; id: string }[]) {
  for (const r of rows) {
    const res = await authFetch(`/rest/v1/records?select=tbl,id,data,deleted,updated_at&tbl=eq.${encodeURIComponent(r.tbl)}&id=eq.${encodeURIComponent(r.id)}`)
    if (!res.ok) throw new Error(`Download failed (${res.status})`)
    await applyRemote((await res.json()) as Remote[], new Set())
  }
}

async function applyRemote(rows: Remote[], pending: Set<string>) {
  await untracked([...SYNC_TABLES, 'syncmeta'], async () => {
    for (const r of rows) {
      if (!(SYNC_TABLES as readonly string[]).includes(r.tbl)) continue
      if (pending.has(`${r.tbl}\u0000${r.id}`)) continue // a local change is waiting; its upload is checked against this version
      if (r.deleted || r.data == null) await db.table(r.tbl).delete(r.id)
      else await db.table(r.tbl).put(r.data)
      await db.syncmeta.put({ t: r.tbl, k: r.id, at: r.updated_at })
    }
  })
  // Health data parked by the background Shortcut: applied after the rows above (so a downloaded copy of a
  // day can't overwrite it), like a normal Apple Health sync, so it uploads to other devices; then cleared
  const inbox = rows.filter(r => r.tbl === INBOX_TABLE)
  if (inbox.length) await processInbox(inbox as InboxRow[]).catch(e => recordProblem('sync', e))
}

/**
 * Devices that synced before conflict checks existed know the server rows but have no versions recorded:
 * record them once, so their next edits aren't all treated as clashes. A fresh device skips this and
 * learns versions as it downloads.
 */
async function seedVersions(uid: string) {
  if (localStorage.getItem(seededKey(uid))) return
  if (localStorage.getItem(pulledKey(uid))) {
    let since = '1970-01-01T00:00:00Z'
    for (;;) {
      const res = await authFetch(`/rest/v1/records?select=tbl,id,updated_at&updated_at=gt.${encodeURIComponent(since)}&order=updated_at.asc&limit=1000`)
      if (!res.ok) throw new Error(`Download failed (${res.status})`)
      const rows = (await res.json()) as { tbl: string; id: string; updated_at: string }[]
      await db.syncmeta.bulkPut(rows.map(r => ({ t: r.tbl, k: r.id, at: r.updated_at })))
      if (rows.length < 1000) break
      since = rows[rows.length - 1].updated_at
    }
  }
  localStorage.setItem(seededKey(uid), '1')
}

// keys are stored as strings remotely; every synced table uses string keys
const keyOf = (_t: string, k: string) => k

async function pull(uid: string) {
  let since = localStorage.getItem(pulledKey(uid)) ?? '1970-01-01T00:00:00Z'
  for (;;) {
    const res = await authFetch(`/rest/v1/records?select=tbl,id,data,deleted,updated_at&updated_at=gt.${encodeURIComponent(since)}&order=updated_at.asc&limit=500`)
    if (!res.ok) throw new Error(`Download failed (${res.status})`)
    const rows = (await res.json()) as Remote[]
    if (!rows.length) return
    const pending = new Set((await db.syncq.toArray()).map(q => `${q.t}\u0000${q.k}`))
    await applyRemote(rows, pending)
    since = rows[rows.length - 1].updated_at
    localStorage.setItem(pulledKey(uid), since)
    if (rows.length < 500) return
  }
}

// ---- conflicts ---------------------------------------------------------------------------------
export type Conflict = { tbl: string; id: string; data: unknown; deleted: boolean; base_at: string | null; server_at: string; created_at: string }
const conflictFilter = (c: Pick<Conflict, 'tbl' | 'id' | 'created_at'>) => `tbl=eq.${encodeURIComponent(c.tbl)}&id=eq.${encodeURIComponent(c.id)}&created_at=eq.${encodeURIComponent(c.created_at)}`
/** Changes from this or another device that were refused because a newer version was already saved. */
export async function listConflicts(): Promise<Conflict[]> {
  const res = await authFetch('/rest/v1/record_conflicts?select=tbl,id,data,deleted,base_at,server_at,created_at&order=created_at.desc&limit=200')
  if (res.status === 404) return [] // server without the clash list yet
  if (!res.ok) throw new Error(`Couldn't load the clashes (${res.status})`)
  return (await res.json()) as Conflict[]
}
/** Keep the version that's in use now: forget the refused copy. */
export async function dismissConflict(c: Conflict) {
  const res = await authFetch(`/rest/v1/record_conflicts?${conflictFilter(c)}`, { method: 'DELETE' })
  if (!res.ok) throw new Error(`Couldn't remove it (${res.status})`)
  set({ conflicts: Math.max(0, (state.conflicts ?? 1) - 1) })
}
/** Bring the refused copy back: it becomes the newest version everywhere. */
export async function restoreConflict(c: Conflict) {
  if (!(SYNC_TABLES as readonly string[]).includes(c.tbl)) throw new Error('Unknown data type')
  await db.transaction('rw', db.table(c.tbl), async () => {
    if (c.deleted || c.data == null) await db.table(c.tbl).delete(c.id)
    else await db.table(c.tbl).put(c.data)
  })
  await flush()
  await syncNow()
  await dismissConflict(c)
}
export async function refreshConflictCount() {
  try { set({ conflicts: (await listConflicts()).length }) } catch { /* offline: keep the last count */ }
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
      await seedVersions(s.user.id)
      const clashes = await push(s.user.id)
      await pull(s.user.id)
      set({ status: 'idle', lastSync: Date.now(), pending: await db.syncq.count(), newClashes: clashes || undefined })
      if (clashes) await refreshConflictCount()
      localStorage.setItem('sync-last', String(Date.now()))
    } catch (e) {
      if (navigator.onLine !== false) recordProblem('sync', e)
      set({ status: navigator.onLine === false ? 'offline' : 'error', message: e instanceof Error ? e.message : String(e) })
    } finally { running = null }
  })()
  return running
}

// on-device tables that go with the account's data (backups hold a copy of it, so they go too)
const LOCAL_ONLY = ['photos', 'media', 'syncq', 'syncmeta', 'undo', 'chat', 'backups']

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
  localStorage.removeItem(seededKey(uid))
  await queueEverything()
  await syncNow()
}
/** Remove another account's data from this device (photos included) so the new account starts clean. */
export async function wipeDeviceFor(uid: string) {
  await untracked([...SYNC_TABLES, ...LOCAL_ONLY], async () => {
    for (const t of [...SYNC_TABLES, ...LOCAL_ONLY]) await db.table(t).clear()
  })
  localStorage.setItem(OWNER_KEY, uid)
  localStorage.removeItem(pulledKey(uid))
  localStorage.removeItem(seededKey(uid))
  await syncNow()
}
/** Forget the link between this device and an account (after deleting it, or choosing not to keep data). */
export async function forgetDevice(removeData: boolean) {
  if (removeData) await untracked([...SYNC_TABLES, ...LOCAL_ONLY], async () => { for (const t of [...SYNC_TABLES, ...LOCAL_ONLY]) await db.table(t).clear() })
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
  onAuthChange(() => { if (!currentSession()) set({ status: 'off', conflicts: undefined }) })
  kick()
  if (signedInOwner()) void refreshConflictCount()
}
