import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Copy, KeyRound, RefreshCw, Zap } from 'lucide-react'
import { useApp } from '../../app/ctx'
import { currentSession, onAuthChange } from '../../services/auth'
import { createSyncKey, ingestEndpoint, lastAuto, revokeSyncKey, syncKeyStatus } from '../../services/healthInbox'
import { syncNow } from '../../services/sync'
import { Confirm, haptic } from '../../ui/kit'

const when = (ms?: number | string) => (ms ? new Date(ms).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'never')

/**
 * Background sync: the user's Shortcut sends Health data to their own account on a schedule (an iPhone
 * "Time of Day" automation set to Run Immediately), so steps arrive without opening anything.
 */
export function AutoHealthCard({ shortcutName }: { shortcutName: string }) {
  const nav = useNavigate()
  const { toast } = useApp()
  const [signedIn, setSignedIn] = useState(!!currentSession())
  const [status, setStatus] = useState<{ on: boolean; lastUsed?: string; available: boolean } | null>(null)
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [off, setOff] = useState(false)
  const [last, setLast] = useState(lastAuto())
  useEffect(() => onAuthChange(() => setSignedIn(!!currentSession())), [])
  useEffect(() => { const f = () => setLast(lastAuto()); window.addEventListener('health-auto', f); return () => window.removeEventListener('health-auto', f) }, [])
  const refresh = () => syncKeyStatus().then(setStatus).catch(e => toast((e as Error).message, { undo: false }))
  useEffect(() => { if (signedIn) void refresh() }, [signedIn]) // eslint-disable-line react-hooks/exhaustive-deps
  const ep = ingestEndpoint()
  const copy = async (text: string, what: string) => { try { await navigator.clipboard.writeText(text); haptic('success'); toast(`${what} copied`, { undo: false }) } catch { toast('Copy failed: press and hold the text to copy it.', { undo: false }) } }

  if (!signedIn || !ep) return (
    <div className="card">
      <h3 className="row" style={{ gap: 6 }}><Zap size={18} /> Automatic sync</h3>
      <p className="small muted">Steps can arrive by themselves, several times a day, without opening anything. This needs your account (it carries the data from the Shortcut to the app).</p>
      <button className="btn" onClick={() => nav('/profile/account')}>Sign in</button>
    </div>
  )
  const make = async () => {
    setBusy(true)
    try { setKey(await createSyncKey()); haptic('success'); await refresh() } catch (e) { toast((e as Error).message, { undo: false }) } finally { setBusy(false) }
  }
  return (
    <div className="card" data-testid="auto-health">
      <h3 className="row" style={{ gap: 6 }}><Zap size={18} /> Automatic sync {status?.on && <span className="tag good">On</span>}</h3>
      <p className="small muted">Your Shortcut sends your Health data straight to your account at set times each day, by itself. The app adds it the next time it syncs (when you open it, or every few minutes while it's open). Manual entries you make always win.</p>
      {status && !status.available && <p className="note warn small">The server needs a one-off update before this works (it's on the to-do list for your laptop).</p>}
      {status?.on && <p className="small">Last data received: <b>{when(status.lastUsed)}</b>{last && <> · added to the app {when(last.at)}</>}</p>}
      {key ? <>
        <p className="small"><b>Your sync key</b> (shown once; treat it like a password, it can only add Health data to your account):</p>
        <div className="row"><code className="grow" style={{ wordBreak: 'break-all', fontSize: 12 }}>{key}</code><button className="iconbtn" aria-label="Copy sync key" onClick={() => copy(key, 'Sync key')}><Copy size={16} /></button></div>
      </> : <div className="row wrap">
        <button className="btn primary" disabled={busy || status?.available === false} onClick={make}><KeyRound size={16} /> {status?.on ? 'Make a new key' : 'Turn on automatic sync'}</button>
        {status?.on && <button className="btn" onClick={() => setOff(true)}>Turn off</button>}
        <button className="btn" onClick={async () => { await syncNow(); setLast(lastAuto()); void refresh(); toast('Checked for new Health data', { undo: false }) }}><RefreshCw size={16} /> Check now</button>
      </div>}
      {(key || status?.on) && <details>
        <summary className="small"><b>Set it up on your iPhone</b> (once, about 5 min)</summary>
        <ol className="small" style={{ paddingLeft: 18 }}>
          <li>In <b>Shortcuts</b>, open <b>{shortcutName}</b>. At the end, delete <i>Copy to Clipboard</i> and <i>Show Notification</i> (keep <i>Combine Text</i>).</li>
          <li>Add <b>Get Contents of URL</b>. URL: <code style={{ wordBreak: 'break-all' }}>{ep.url}</code> <button className="btn sm ghost" onClick={() => copy(ep.url, 'Address')}>Copy</button></li>
          <li>Tap <b>Show More</b>: Method <b>POST</b>. Headers: add <code>apikey</code> with the value <button className="btn sm ghost" onClick={() => copy(ep.apikey, 'apikey value')}>Copy apikey value</button>. Request Body: <b>JSON</b>, add two <b>Text</b> fields: <code>key</code> = your sync key, and <code>lines</code> = the <i>Combined Text</i> variable.</li>
          <li>Run it once by hand and allow it to connect. Then come back and tap <b>Check now</b>: your steps should update.</li>
          <li>Go to <b>Automation</b> → <b>+</b> → <b>Time of Day</b>. Pick a time, <b>Daily</b>, choose <b>Run Immediately</b>, then pick <b>{shortcutName}</b>. Add a few (for example 9:00, 13:00, 18:00 and 22:30).</li>
        </ol>
        <p className="tiny faint">Each run sends the last 14 days, so a run that iOS skips (for example while the phone is locked, when Apple Health data can't be read) is caught up by the next one. Your manual "Paste data" button keeps working too.</p>
      </details>}
      {off && <Confirm title="Turn off automatic sync?" confirm="Turn off" body="The key stops working at once. Data already added stays." onConfirm={async () => { try { await revokeSyncKey(); setKey(''); await refresh(); toast('Automatic sync turned off', { undo: false }) } catch (e) { toast((e as Error).message, { undo: false }) } }} onClose={() => setOff(false)} />}
    </div>
  )
}
