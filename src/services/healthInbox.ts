// Automatic Apple Health sync: an iPhone Shortcuts automation posts the "Fitness Health Sync" lines to the
// server (ingest_health) in the background; they wait in this account's inbox until the app syncs, then are
// applied here with the usual rules (your own entries win; older data never replaces newer) and cleared.
import { parseShortcutText } from '../core/importers/shortcutHealth'
import { writeActivity, writeWeights, writeWellness } from './healthSync'
import { authFetch, backendConfig, currentSession } from './auth'

export const INBOX_TABLE = 'healthInbox'
const LAST = 'health-auto:last'
export interface AutoLast { at: number; received: number; days: number; wellness: number; weights: number }
export const lastAuto = (): AutoLast | undefined => { try { return JSON.parse(localStorage.getItem(LAST) ?? 'null') ?? undefined } catch { return undefined } }

export interface InboxRow { tbl: string; id: string; data: { lines?: string; at?: number } | null; deleted: boolean }

/** Applies parked Health data, oldest first, then removes it from the server. */
export async function processInbox(rows: InboxRow[]) {
  const live = rows.filter(r => !r.deleted && r.data?.lines).sort((a, b) => (a.data!.at ?? 0) - (b.data!.at ?? 0))
  if (!live.length) return
  let days = 0, wellness = 0, weights = 0, received = 0
  for (const r of live) {
    const p = parseShortcutText(r.data!.lines!)
    const at = r.data!.at ?? Date.now()
    days += await writeActivity(p.activity, at)
    wellness += await writeWellness(p.wellness)
    weights += await writeWeights(p.weights)
    received = Math.max(received, at)
    await authFetch(`/rest/v1/records?tbl=eq.${INBOX_TABLE}&id=eq.${encodeURIComponent(r.id)}`, { method: 'DELETE' }).catch(() => {})
  }
  const l: AutoLast = { at: Date.now(), received, days, wellness, weights }
  localStorage.setItem(LAST, JSON.stringify(l))
  window.dispatchEvent(new Event('health-auto'))
}

/** Makes (or replaces) this account's private sync key; the old one stops working. */
export async function createSyncKey(): Promise<string> {
  const res = await authFetch('/rest/v1/rpc/create_ingest_key', { method: 'POST', body: '{}' })
  if (res.status === 404) throw new Error('The server hasn’t been updated for automatic sync yet (migration 003 needs running).')
  if (!res.ok) throw new Error(`Couldn't make a key (${res.status})`)
  return (await res.json()) as string
}
export async function revokeSyncKey() {
  // Supabase refuses a DELETE without a filter (safeupdate), so name this account's row
  const me = currentSession()?.user.id
  if (!me) throw new Error('Sign in first')
  const res = await authFetch(`/rest/v1/ingest_keys?user_id=eq.${encodeURIComponent(me)}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } })
  if (!res.ok && res.status !== 404) throw new Error(`Couldn't turn it off (${res.status})`)
}
export async function syncKeyStatus(): Promise<{ on: boolean; lastUsed?: string; available: boolean }> {
  const res = await authFetch('/rest/v1/ingest_keys?select=created_at,last_used_at')
  if (res.status === 404) return { on: false, available: false }
  if (!res.ok) throw new Error(`Couldn't check (${res.status})`)
  const rows = (await res.json()) as { created_at: string; last_used_at: string | null }[]
  return { on: rows.length > 0, lastUsed: rows[0]?.last_used_at ?? undefined, available: true }
}
/** What the Shortcut's "Get Contents of URL" action needs. The publishable key is meant to be public. */
export function ingestEndpoint() {
  const c = backendConfig()
  return c ? { url: `${c.url.replace(/\/$/, '')}/rest/v1/rpc/ingest_health`, apikey: c.key } : null
}
