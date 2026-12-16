// Accounts through Supabase Auth (GoTrue REST API), called with fetch: no SDK dependency.
// Passwords go straight to Supabase over HTTPS and are hashed there (bcrypt); the app never stores them.
// Only the public project URL and publishable/anon key live in the app. Data access is checked on the
// server by Row Level Security (see docs/supabase/schema.sql), not by this code.

export interface BackendConfig { url: string; key: string }
export interface AuthUser { id: string; email: string; emailConfirmed: boolean; createdAt?: string }
export interface Session { accessToken: string; refreshToken: string; expiresAt: number; user: AuthUser }

const CFG_KEY = 'backend-config'
const SESSION_KEY = 'auth-session'

/** Server settings: baked in at build time, or set on this device (Account → Server). */
export function backendConfig(): BackendConfig | null {
  try {
    const local = JSON.parse(localStorage.getItem(CFG_KEY) ?? 'null') as BackendConfig | null
    if (local?.url && local.key) return local
  } catch { /* ignore */ }
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
  const key = import.meta.env.VITE_SUPABASE_KEY as string | undefined
  return url && key ? { url: url.replace(/\/+$/, ''), key } : null
}
export function setBackendConfig(c: BackendConfig | null) {
  if (c) localStorage.setItem(CFG_KEY, JSON.stringify({ url: c.url.trim().replace(/\/+$/, ''), key: c.key.trim() }))
  else localStorage.removeItem(CFG_KEY)
  emit()
}

export class AuthError extends Error {
  status: number
  code?: string
  constructor(message: string, status = 0, code?: string) { super(message); this.status = status; this.code = code }
}

// ---- session store ---------------------------------------------------------------------------
let session: Session | null = (() => { try { return JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') } catch { return null } })()
let expiredNotice = false
const listeners = new Set<() => void>()
function emit() { for (const l of listeners) l() }
export function onAuthChange(l: () => void) { listeners.add(l); return () => { listeners.delete(l) } }
export const currentSession = () => session
export const sessionExpired = () => expiredNotice
function setSession(s: Session | null, expired = false) {
  session = s; expiredNotice = expired
  if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s)); else localStorage.removeItem(SESSION_KEY)
  emit()
}

const toUser = (u: Record<string, unknown>): AuthUser => ({ id: String(u.id), email: String(u.email ?? ''), emailConfirmed: !!(u.email_confirmed_at ?? u.confirmed_at), createdAt: u.created_at as string | undefined })
function toSession(r: Record<string, unknown>): Session {
  const expiresAt = typeof r.expires_at === 'number' ? r.expires_at * 1000 : Date.now() + Number(r.expires_in ?? 3600) * 1000
  return { accessToken: String(r.access_token), refreshToken: String(r.refresh_token), expiresAt, user: toUser(r.user as Record<string, unknown>) }
}

function cfg() { const c = backendConfig(); if (!c) throw new AuthError('Accounts are not set up yet.'); return c }
/** Where email links send people back to: this app, wherever it is hosted. */
export const appUrl = () => location.origin + location.pathname

async function call(path: string, init: RequestInit & { token?: string } = {}) {
  const c = cfg()
  let res: Response
  try {
    res = await fetch(c.url + path, { ...init, headers: { apikey: c.key, 'Content-Type': 'application/json', ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}), ...(init.headers ?? {}) } })
  } catch { throw new AuthError('Can\'t reach the server. Check your connection and try again.') }
  const text = await res.text()
  const body = text ? (() => { try { return JSON.parse(text) } catch { return { message: text } } })() : {}
  if (!res.ok) throw new AuthError(friendly(body, res.status), res.status, body.error_code ?? body.code ?? body.error)
  return body
}
function friendly(b: Record<string, string>, status: number) {
  const code = b.error_code ?? b.code ?? b.error ?? ''
  const msg = b.msg ?? b.message ?? b.error_description ?? ''
  if (code === 'invalid_credentials' || /invalid login/i.test(msg)) return 'Email or password is wrong.'
  if (code === 'email_not_confirmed' || /not confirmed/i.test(msg)) return 'Confirm your email first. Check your inbox for the link.'
  if (code === 'user_already_exists' || /already registered/i.test(msg)) return 'There is already an account with this email. Sign in instead.'
  if (code === 'weak_password' || /password/i.test(msg) && /weak|short|least/i.test(msg)) return 'Choose a stronger password: at least 8 characters with letters and numbers.'
  if (code === 'over_email_send_rate_limit' || status === 429) return 'Too many attempts. Wait a minute and try again.'
  if (code === 'same_password') return 'The new password must be different from the old one.'
  return msg || `Something went wrong (${status}).`
}

// ---- flows -------------------------------------------------------------------------------------
export const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim())
export function passwordProblems(p: string): string[] {
  const out: string[] = []
  if (p.length < 8) out.push('at least 8 characters')
  if (!/[a-z]/i.test(p)) out.push('a letter')
  if (!/\d/.test(p)) out.push('a number')
  return out
}

/** Create an account. Returns 'confirm' when Supabase sends a verification email first. */
export async function signUp(email: string, password: string): Promise<'signed-in' | 'confirm'> {
  const r = await call(`/auth/v1/signup?redirect_to=${encodeURIComponent(appUrl())}`, { method: 'POST', body: JSON.stringify({ email: email.trim(), password }) })
  if (r.access_token) { setSession(toSession(r)); return 'signed-in' }
  return 'confirm'
}
export async function signIn(email: string, password: string) {
  const r = await call('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email: email.trim(), password }) })
  setSession(toSession(r))
}
export async function sendPasswordReset(email: string) {
  await call(`/auth/v1/recover?redirect_to=${encodeURIComponent(appUrl())}`, { method: 'POST', body: JSON.stringify({ email: email.trim() }) })
}
export async function resendConfirmation(email: string) {
  await call(`/auth/v1/resend?redirect_to=${encodeURIComponent(appUrl())}`, { method: 'POST', body: JSON.stringify({ type: 'signup', email: email.trim() }) })
}
export async function signOut() {
  const s = session
  setSession(null)
  if (s) await call('/auth/v1/logout', { method: 'POST', token: s.accessToken }).catch(() => {}) // revokes the refresh token server-side
}

let refreshing: Promise<Session | null> | null = null
/** Exchange the refresh token for a new access token. Signs out only when the server rejects it. */
export function refreshSession(): Promise<Session | null> {
  if (!session) return Promise.resolve(null)
  refreshing ??= (async () => {
    try {
      const r = await call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: session!.refreshToken }) })
      setSession(toSession(r)); return session
    } catch (e) {
      if (e instanceof AuthError && e.status >= 400 && e.status < 500) { setSession(null, true); return null } // revoked or expired
      return session // offline: keep working locally
    } finally { refreshing = null }
  })()
  return refreshing
}

/** A valid access token, refreshed when within a minute of expiring. */
export async function accessToken(): Promise<string | null> {
  if (!session) return null
  if (session.expiresAt - Date.now() < 60_000) await refreshSession()
  return session?.accessToken ?? null
}

/** Authenticated request to the Supabase REST API; retries once after a refresh on 401. */
export async function authFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const c = cfg()
  const go = async () => {
    const t = await accessToken()
    if (!t) throw new AuthError('Signed out', 401)
    return fetch(c.url + path, { ...init, headers: { apikey: c.key, Authorization: `Bearer ${t}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) } })
  }
  let res = await go()
  if (res.status === 401) { await refreshSession(); res = await go() }
  return res
}

export async function updatePassword(password: string) {
  const t = await accessToken(); if (!t) throw new AuthError('Sign in again first.', 401)
  const r = await call('/auth/v1/user', { method: 'PUT', token: t, body: JSON.stringify({ password }) })
  if (session) setSession({ ...session, user: toUser(r) })
}
export async function updateEmail(email: string) {
  const t = await accessToken(); if (!t) throw new AuthError('Sign in again first.', 401)
  await call(`/auth/v1/user?redirect_to=${encodeURIComponent(appUrl())}`, { method: 'PUT', token: t, body: JSON.stringify({ email: email.trim() }) })
}
/** Check the session with the server (also picks up email confirmation). */
export async function fetchUser() {
  const t = await accessToken(); if (!t) return null
  try {
    const r = await call('/auth/v1/user', { token: t })
    if (session) setSession({ ...session, user: toUser(r) })
    return session?.user ?? null
  } catch (e) {
    if (e instanceof AuthError && (e.status === 401 || e.status === 403)) { const s = await refreshSession(); return s?.user ?? null }
    return session?.user ?? null
  }
}
/** Permanently delete the account and its cloud data (server function delete_account, see schema.sql). */
export async function deleteAccount() {
  const res = await authFetch('/rest/v1/rpc/delete_account', { method: 'POST', body: '{}' })
  if (!res.ok) throw new AuthError(`Couldn't delete the account (${res.status}). Try again.`, res.status)
  setSession(null)
}

/**
 * Email links (confirm, reset password, change email) come back as #access_token=…&type=… .
 * Read them before the router sees the hash, store the session, and route to the right screen.
 */
export function consumeAuthRedirect(): 'recovery' | 'signup' | 'email_change' | 'error' | null {
  const h = location.hash.replace(/^#\/?/, '')
  if (!/(^|&)(access_token|error_description|error)=/.test(h)) return null
  const p = new URLSearchParams(h)
  let kind: 'recovery' | 'signup' | 'email_change' | 'error' = 'error'
  if (p.get('access_token') && p.get('refresh_token')) {
    try {
      const claims = JSON.parse(atob(p.get('access_token')!.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
      setSession({ accessToken: p.get('access_token')!, refreshToken: p.get('refresh_token')!, expiresAt: Number(p.get('expires_at') ?? 0) * 1000 || Date.now() + Number(p.get('expires_in') ?? 3600) * 1000, user: { id: claims.sub, email: claims.email ?? '', emailConfirmed: true } })
      const t = p.get('type')
      kind = t === 'recovery' ? 'recovery' : t === 'email_change' ? 'email_change' : 'signup'
    } catch { kind = 'error' }
  } else sessionStorage.setItem('auth-error', p.get('error_description') ?? p.get('error') ?? 'The link is invalid or has expired.')
  history.replaceState(null, '', location.pathname + location.search + (kind === 'recovery' ? '#/profile/account?reset=1' : kind === 'email_change' ? '#/profile/account?welcome=email_change' : '#/'))
  window.dispatchEvent(new PopStateEvent('popstate')) // let a running router see the new location
  return kind
}

/** For tests. */
export function _resetAuthForTests() { session = null; expiredNotice = false; listeners.clear() }
