import { useEffect, useState, useSyncExternalStore } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ChevronLeft, CloudOff, Copy, LogOut, RefreshCw, Server, ShieldCheck, Trash2, UserRound } from 'lucide-react'
import { useApp } from '../../app/ctx'
import { backendConfig, deleteAccount, passwordProblems, setBackendConfig, signOut, updateEmail, updatePassword, validEmail } from '../../services/auth'
import { dismissConflict, forgetDevice, listConflicts, onSyncChange, restoreConflict, syncNow, syncState, type Conflict } from '../../services/sync'
import { Field, Sheet, Toggle } from '../../ui/kit'
import { PasswordInput, useAuth } from './AuthScreen'
import schemaSql from '../../../docs/supabase/schema.sql?raw'

function useSync() { return useSyncExternalStore(onSyncChange, syncState) }
const ago = (t?: number) => { if (!t) return 'never'; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago` }

export default function Account() {
  const nav = useNavigate()
  const { toast } = useApp()
  const { session, configured } = useAuth()
  const sync = useSync()
  const [params, setParams] = useSearchParams()
  const reset = params.get('reset') === '1'
  const welcome = params.get('welcome')
  const [sheet, setSheet] = useState<null | 'password' | 'email' | 'signout' | 'delete' | 'server'>(reset ? 'password' : null)

  return (
    <div className="page">
      <header className="pagehead"><button className="iconbtn" aria-label="Back" onClick={() => nav('/profile')}><ChevronLeft /></button><h2 className="grow">Account</h2></header>
      {welcome && <p className="note" role="status">{welcome === 'email_change' ? 'Your new email address is confirmed.' : 'Your email is confirmed. Welcome!'}</p>}

      {!configured && <div className="card">
        <div className="row" style={{ gap: 10 }}><span className="icon-badge"><CloudOff size={18} /></span><div><h3>Accounts aren't switched on yet</h3><span className="small muted">Everything is saved on this device only.</span></div></div>
        <p className="small">Accounts add sign-in, backup and sync across your devices. They need a free Supabase project (no card needed). Once it exists, enter its address and public key under Server below, or send them to Claude to build into the app.</p>
        <button className="btn" onClick={() => setSheet('server')}><Server size={16} /> Server settings</button>
      </div>}

      {configured && session && <>
        <div className="card">
          <div className="row" style={{ gap: 10 }}><span className="icon-badge"><UserRound size={18} /></span><div className="grow"><h3 style={{ wordBreak: 'break-all' }}>{session.user.email}</h3><span className="small muted">{session.user.emailConfirmed ? 'Email confirmed' : 'Email not confirmed yet'}</span></div></div>
        </div>
        <div className="card">
          <div className="cardhead"><span className="label">Sync</span><span className={`tag ${sync.status === 'error' ? 'warn' : sync.status === 'idle' ? 'good' : ''}`}>{{ off: 'Off', idle: 'Up to date', syncing: 'Syncing…', error: 'Problem', offline: 'Offline' }[sync.status]}</span></div>
          <p className="small muted">Last synced {ago(sync.lastSync)}{sync.pending ? ` · ${sync.pending} change${sync.pending === 1 ? '' : 's'} waiting to upload` : ''}. Changes save on this device first, so the app works offline and uploads when you're back online.</p>
          {sync.message && <p className="small" role="alert">{sync.message}</p>}
          <button className="btn" disabled={sync.status === 'syncing'} onClick={async () => { await syncNow(); toast(syncState().status === 'idle' ? 'Synced' : 'Sync didn\'t finish; it will retry') }}><RefreshCw size={16} /> Sync now</button>
          <p className="tiny faint">Progress photos and exercise photos stay on this device only.</p>
        </div>
        {!!sync.conflicts && <Clashes />}
        <div className="list">
          <button className="li" onClick={() => setSheet('email')}><span className="main"><span className="title">Change email</span></span></button>
          <button className="li" onClick={() => setSheet('password')}><span className="main"><span className="title">Change password</span></span></button>
          <button className="li" onClick={() => setSheet('signout')}><LogOut size={18} /><span className="main"><span className="title">Sign out</span></span></button>
          <button className="li danger" onClick={() => setSheet('delete')}><Trash2 size={18} /><span className="main"><span className="title">Delete account</span></span></button>
        </div>
      </>}
      {configured && <button className="btn sm" onClick={() => setSheet('server')}><Server size={14} /> Server settings</button>}
      <p className="tiny faint"><ShieldCheck size={12} /> Sign-in is handled by Supabase Auth: passwords are hashed by the server and never stored in the app. Your rows in the database are protected by row-level security, so the server only returns data to the account that owns it.</p>

      {sheet === 'password' && <PasswordSheet forced={reset} onClose={() => { setSheet(null); if (reset) setParams({}, { replace: true }) }} />}
      {sheet === 'email' && <EmailSheet onClose={() => setSheet(null)} />}
      {sheet === 'signout' && <SignOutSheet onClose={() => setSheet(null)} />}
      {sheet === 'delete' && <DeleteSheet email={session?.user.email ?? ''} onClose={() => setSheet(null)} />}
      {sheet === 'server' && <ServerSheet onClose={() => setSheet(null)} />}
    </div>
  )
}

function PasswordSheet({ onClose, forced }: { onClose: () => void; forced: boolean }) {
  const { toast } = useApp()
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState('')
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  const p = passwordProblems(pw)
  return <Sheet title={forced ? 'Choose a new password' : 'Change password'} onClose={onClose}>
    <PasswordInput id="new-pw" label="New password" value={pw} onChange={setPw} autoComplete="new-password" />
    <p className={`tiny ${p.length ? 'faint' : 'good'}`}>{p.length ? `Needs ${p.join(', ')}.` : 'Strong enough.'}</p>
    <PasswordInput id="new-pw2" label="Confirm new password" value={pw2} onChange={setPw2} autoComplete="new-password" />
    {err && <p className="autherr" role="alert">{err}</p>}
    <button className="btn primary block" disabled={busy || !!p.length || pw !== pw2} onClick={async () => { setBusy(true); setErr(''); try { await updatePassword(pw); toast('Password changed'); onClose() } catch (e) { setErr(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) } }}>Save password</button>
  </Sheet>
}

function EmailSheet({ onClose }: { onClose: () => void }) {
  const [email, setEmail] = useState(''); const [err, setErr] = useState(''); const [sent, setSent] = useState(false)
  return <Sheet title="Change email" onClose={onClose}>
    {sent ? <p className="small">Check both your old and new inboxes. The change finishes when you open the confirmation link.</p> : <>
      <Field label="New email"><input className="input" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></Field>
      {err && <p className="autherr" role="alert">{err}</p>}
      <button className="btn primary block" disabled={!validEmail(email)} onClick={async () => { setErr(''); try { await updateEmail(email); setSent(true) } catch (e) { setErr(e instanceof Error ? e.message : String(e)) } }}>Send confirmation</button>
    </>}
  </Sheet>
}

function SignOutSheet({ onClose }: { onClose: () => void }) {
  const [keep, setKeep] = useState(true)
  const [busy, setBusy] = useState(false)
  const sync = useSync()
  return <Sheet title="Sign out?" onClose={onClose}>
    {sync.pending > 0 && <p className="note warn">{sync.pending} change{sync.pending === 1 ? ' hasn\'t' : 's haven\'t'} uploaded yet. Sync first so you don't lose {sync.pending === 1 ? 'it' : 'them'} on other devices.</p>}
    <Toggle label="Keep my data on this device" hint="Turn off on a shared device: your data is removed from it (it stays in your account)." checked={keep} onChange={setKeep} />
    <button className="btn primary block" disabled={busy} onClick={async () => { setBusy(true); await syncNow().catch(() => {}); if (!keep) await forgetDevice(true); await signOut() }}>Sign out</button>
  </Sheet>
}

function DeleteSheet({ email, onClose }: { email: string; onClose: () => void }) {
  const [typed, setTyped] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  return <Sheet title="Delete account" onClose={onClose}>
    <p className="small">This permanently deletes <b>{email}</b> and everything stored in it on the server. It can't be undone. Data on this device is removed too.</p>
    <p className="small">Export a copy first from Settings → Your data if you might want it later.</p>
    <Field label='Type DELETE to confirm'><input className="input" value={typed} onChange={e => setTyped(e.target.value)} autoCapitalize="characters" /></Field>
    {err && <p className="autherr" role="alert">{err}</p>}
    <button className="btn danger block" disabled={typed !== 'DELETE' || busy} onClick={async () => { setBusy(true); setErr(''); try { await deleteAccount(); await forgetDevice(true) } catch (e) { setErr(e instanceof Error ? e.message : String(e)); setBusy(false) } }}>Delete my account</button>
  </Sheet>
}

function ServerSheet({ onClose }: { onClose: () => void }) {
  const { toast } = useApp()
  const c = backendConfig()
  const [url, setUrl] = useState(c?.url ?? ''); const [key, setKey] = useState(c?.key ?? '')
  const ok = /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url.trim().replace(/\/+$/, '')) && key.trim().length > 20
  const looksSecret = /^sb_secret_|service_role/.test(key) || (() => { try { return JSON.parse(atob(key.split('.')[1])).role === 'service_role' } catch { return false } })()
  return <Sheet title="Server settings" onClose={onClose}>
    <p className="small muted">From your Supabase project: Project Settings → API. Use the <b>Project URL</b> and the <b>publishable</b> (or anon) key. Never paste a secret or service_role key into an app.</p>
    <Field label="Project URL"><input className="input" placeholder="https://xxxx.supabase.co" value={url} onChange={e => setUrl(e.target.value)} autoCapitalize="none" spellCheck={false} /></Field>
    <Field label="Publishable key"><input className="input" placeholder="sb_publishable_…" value={key} onChange={e => setKey(e.target.value)} autoCapitalize="none" spellCheck={false} /></Field>
    {looksSecret && <p className="autherr" role="alert">That's a secret key. Use the publishable key instead.</p>}
    <button className="btn primary block" disabled={!ok || looksSecret} onClick={() => { setBackendConfig({ url, key }); toast('Server saved'); onClose() }}>Save</button>
    <details><summary className="small">Database setup (run once)</summary>
      <p className="tiny muted">In Supabase: SQL Editor → New query → paste → Run.</p>
      <button className="btn sm" onClick={async () => { await navigator.clipboard.writeText(schemaSql).catch(() => {}); toast('Setup SQL copied') }}><Copy size={14} /> Copy setup SQL</button>
      <pre className="tiny" style={{ whiteSpace: 'pre-wrap', maxHeight: 200, overflow: 'auto' }}>{schemaSql}</pre>
    </details>
    {localStorage.getItem('backend-config') && <button className="btn sm" onClick={() => { setBackendConfig(null); onClose() }}>Remove server from this device</button>}
  </Sheet>
}

const TABLE_NAMES: Record<string, string> = {
  profile: 'Profile', settings: 'Settings', foods: 'Food', entries: 'Diary entry', recipes: 'Recipe', meals: 'Saved meal', weights: 'Weigh-in',
  measurements: 'Measurement', water: 'Water', activity: 'Activity day', cardio: 'Cardio', wellness: 'Wellness check-in', exercises: 'Exercise',
  templates: 'Routine', programmes: 'Programme', sessions: 'Workout', supplements: 'Supplement', supplementLogs: 'Supplement log', mealPlan: 'Meal plan',
  shopping: 'Shopping item', checkins: 'Coaching check-in', habits: 'Habit', dayStatus: 'Day status', imports: 'Import',
}
/** One line saying what the clashing row is, from fields most rows have. */
export function describeRow(tbl: string, data: unknown, deleted: boolean) {
  const d = (data ?? {}) as Record<string, unknown>
  const what = [d.name, d.title, d.date].find(v => typeof v === 'string' && v) as string | undefined
  return `${TABLE_NAMES[tbl] ?? tbl}${what ? `: ${what}` : ''}${deleted ? ' (deleted)' : ''}`
}
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/** Changes that weren't applied because a newer version had already been saved from another device. */
function Clashes() {
  const { toast } = useApp()
  const [list, setList] = useState<Conflict[] | null>(null)
  const [busy, setBusy] = useState(false)
  const load = () => listConflicts().then(setList, () => setList([]))
  useEffect(() => { void load() }, [])
  const act = async (c: Conflict, keepMine: boolean) => {
    setBusy(true)
    try { if (keepMine) await restoreConflict(c); else await dismissConflict(c); toast(keepMine ? 'That version is back and synced' : 'Kept the current version'); await load() }
    catch (e) { toast(e instanceof Error ? e.message : String(e)) }
    finally { setBusy(false) }
  }
  return <div className="card" aria-label="Sync clashes">
    <div className="cardhead"><span className="label">Clashes to check</span><span className="tag warn">{list?.length ?? '…'}</span></div>
    <p className="small muted">These changes were saved on a device after a newer version had already been saved on another one. Nothing was overwritten: the newer version is in use, and each change below is kept until you decide.</p>
    {list?.map(c => <div key={c.tbl + c.id + c.created_at} className="clash">
      <div className="small"><b>{describeRow(c.tbl, c.data, c.deleted)}</b></div>
      <div className="tiny faint">Refused {when(c.created_at)}; the version in use was saved {when(c.server_at)}</div>
      <div className="row" style={{ gap: 8, marginTop: 6 }}>
        <button className="btn sm" disabled={busy} onClick={() => act(c, false)}>Keep current</button>
        <button className="btn sm" disabled={busy} onClick={() => act(c, true)}>Use this version</button>
      </div>
    </div>)}
  </div>
}
