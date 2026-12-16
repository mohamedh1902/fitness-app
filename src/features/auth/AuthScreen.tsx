import { useState, useSyncExternalStore, type CSSProperties, type FormEvent } from 'react'
import { Eye, EyeOff, Mail, ShieldCheck } from 'lucide-react'
import { backendConfig, currentSession, onAuthChange, passwordProblems, resendConfirmation, sendPasswordReset, sessionExpired, signIn, signUp, validEmail } from '../../services/auth'
import { deviceStatusFor } from '../../services/sync'

/** Live auth state for components. */
export function useAuth() {
  const session = useSyncExternalStore(onAuthChange, currentSession)
  const expired = useSyncExternalStore(onAuthChange, sessionExpired)
  const configured = useSyncExternalStore(onAuthChange, () => !!backendConfig())
  return { session, expired, configured }
}

export function PasswordInput({ value, onChange, label, autoComplete, id }: { value: string; onChange: (v: string) => void; label: string; autoComplete: string; id: string }) {
  const [show, setShow] = useState(false)
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="pw">
        <input id={id} className="input" type={show ? 'text' : 'password'} value={value} onChange={e => onChange(e.target.value)} autoComplete={autoComplete} autoCapitalize="none" spellCheck={false} />
        <button type="button" className="iconbtn" aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show} onClick={() => setShow(!show)}>{show ? <EyeOff size={18} /> : <Eye size={18} />}</button>
      </div>
    </div>
  )
}

/** Sign in, create an account or reset a password. Shown instead of the app when accounts are on and nobody is signed in. */
export function AuthScreen() {
  const { expired } = useAuth()
  const [mode, setMode] = useState<'in' | 'up' | 'forgot'>('in')
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(() => { const e = sessionStorage.getItem('auth-error'); sessionStorage.removeItem('auth-error'); return e ?? '' })
  const [done, setDone] = useState<'' | 'confirm' | 'reset'>('')
  const problems = passwordProblems(pw)
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr('')
    if (!validEmail(email)) { setErr('Enter a valid email address.'); return }
    if (mode === 'up' && problems.length) { setErr(`Your password needs ${problems.join(', ')}.`); return }
    if (mode === 'up' && pw !== pw2) { setErr('The passwords don\'t match.'); return }
    if (mode !== 'forgot' && !pw) { setErr('Enter your password.'); return }
    setBusy(true)
    try {
      if (mode === 'in') await signIn(email, pw)
      else if (mode === 'up') { if (await signUp(email, pw) === 'confirm') setDone('confirm') }
      else { await sendPasswordReset(email); setDone('reset') }
    } catch (x) { setErr(x instanceof Error ? x.message : String(x)) } finally { setBusy(false) }
  }
  if (done) return (
    <div className="authwrap"><div className="authcard">
      <span className="authicon"><Mail size={26} /></span>
      <h1>Check your email</h1>
      <p className="muted">{done === 'confirm' ? <>We sent a link to <b>{email}</b>. Open it on this device to confirm your account, and you'll come straight back here signed in.</> : <>If <b>{email}</b> has an account, a link to choose a new password is on its way.</>}</p>
      {done === 'confirm' && <button className="btn block" disabled={busy} onClick={async () => { setBusy(true); try { await resendConfirmation(email); setErr('Sent again.') } catch (x) { setErr(x instanceof Error ? x.message : String(x)) } finally { setBusy(false) } }}>Resend the email</button>}
      {err && <p className="small muted" role="status">{err}</p>}
      <button className="btn primary block" onClick={() => { setDone(''); setMode('in'); setErr('') }}>Back to sign in</button>
    </div></div>
  )
  return (
    <div className="authwrap">
      <form className="authcard" onSubmit={submit} noValidate aria-label={mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create account' : 'Reset password'}>
        <span className="authicon"><ShieldCheck size={26} /></span>
        <h1>{mode === 'in' ? 'Welcome back' : mode === 'up' ? 'Create your account' : 'Reset your password'}</h1>
        <p className="muted small">{mode === 'forgot' ? 'Enter your email and we\'ll send you a link to choose a new password.' : 'Your diary, workouts and settings, backed up and on all your devices.'}</p>
        {expired && mode === 'in' && <p className="note warn" role="alert">Your session expired. Sign in again to keep syncing; nothing on this device was lost.</p>}
        {mode !== 'forgot' && <div className="seg" role="tablist" aria-label="Account" style={{ '--n': 2, '--i': mode === 'up' ? 1 : 0 } as CSSProperties}>
          <button type="button" role="tab" aria-selected={mode === 'in'} aria-pressed={mode === 'in'} onClick={() => { setMode('in'); setErr('') }}>Sign in</button>
          <button type="button" role="tab" aria-selected={mode === 'up'} aria-pressed={mode === 'up'} onClick={() => { setMode('up'); setErr('') }}>Create account</button>
        </div>}
        <div className="field"><label htmlFor="auth-email">Email</label><input id="auth-email" className="input" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" value={email} onChange={e => setEmail(e.target.value)} /></div>
        {mode !== 'forgot' && <PasswordInput id="auth-pw" label="Password" value={pw} onChange={setPw} autoComplete={mode === 'up' ? 'new-password' : 'current-password'} />}
        {mode === 'up' && <>
          <p className={`tiny ${problems.length ? 'faint' : 'good'}`}>{problems.length ? `Needs ${problems.join(', ')}.` : 'Strong enough.'}</p>
          <PasswordInput id="auth-pw2" label="Confirm password" value={pw2} onChange={setPw2} autoComplete="new-password" />
        </>}
        {err && <p className="autherr" role="alert">{err}</p>}
        <button className="btn primary block" type="submit" disabled={busy}>{busy ? 'Please wait…' : mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create account' : 'Send reset link'}</button>
        {mode === 'in' && <button type="button" className="linkbtn" onClick={() => { setMode('forgot'); setErr('') }}>Forgot password?</button>}
        {mode === 'forgot' && <button type="button" className="linkbtn" onClick={() => { setMode('in'); setErr('') }}>Back to sign in</button>}
        <p className="tiny faint">Passwords are sent securely to the account server and stored only as a one-way hash. Data in your account is private to you.</p>
      </form>
    </div>
  )
}

/** Shown once when someone signs in on a device that holds another account's data. */
export function DeviceConflict({ email, onReplace, onSignOut }: { email: string; onReplace: () => void; onSignOut: () => void }) {
  const [busy, setBusy] = useState(false)
  return (
    <div className="authwrap"><div className="authcard">
      <span className="authicon"><ShieldCheck size={26} /></span>
      <h1>This device has someone else's data</h1>
      <p className="muted small">The data here belongs to a different account. To keep accounts private, it will be removed from this device before <b>{email}</b>'s data loads. It stays safe in the other account if it was synced.</p>
      <button className="btn primary block" disabled={busy} onClick={() => { setBusy(true); onReplace() }}>{busy ? 'Loading your data…' : 'Remove it and continue'}</button>
      <button className="btn block" onClick={onSignOut}>Sign out instead</button>
    </div></div>
  )
}

export { deviceStatusFor }
