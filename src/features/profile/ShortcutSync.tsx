import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ChevronLeft, ClipboardPaste, Play } from 'lucide-react'
import { useApp } from '../../app/ctx'
import { parseShortcutText, type ShortcutParse } from '../../core/importers/shortcutHealth'
import { removeSynced, writeActivity, writeWeights, writeWellness } from '../../services/healthSync'
import { Confirm, haptic } from '../../ui/kit'
import { formatDay } from '../../core/dates'
import { AutoHealthCard } from './AutoHealth'

export const SHORTCUT_NAME = 'Fitness Health Sync'
const LAST = 'health-shortcut:last'
interface Last { at: number; days: number; weights: number; wellness: number }
const readLast = (): Last | undefined => { try { return JSON.parse(localStorage.getItem(LAST) ?? 'null') ?? undefined } catch { return undefined } }
const pl = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const fmt = (d: string) => formatDay(d, { day: 'numeric', month: 'short' })

/** Brings Apple Health (and Fitbit, via Google Health → Apple Health) data in from the free Shortcuts app. */
export default function ShortcutSync() {
  const nav = useNavigate()
  const { toast } = useApp()
  const [params, setParams] = useSearchParams()
  const [text, setText] = useState('')
  const [typing, setTyping] = useState(false)
  const [busy, setBusy] = useState(false)
  const [last, setLast] = useState<Last | undefined>(readLast())
  const [remove, setRemove] = useState(false)
  const parsed: ShortcutParse | undefined = useMemo(() => (text.trim() ? parseShortcutText(text) : undefined), [text])

  // Safari route: the Shortcut can open the app with the data in the link (…/shortcut?data=…)
  useEffect(() => { const d = params.get('data'); if (d) { setText(d); setParams({}, { replace: true }) } }, [params, setParams])

  const paste = async () => {
    try {
      const t = await navigator.clipboard.readText()
      if (!/\|/.test(t)) { toast('The clipboard has no Health data yet. Run the Shortcut first.', { undo: false }); return }
      setText(t)
    } catch { setTyping(true); toast('Paste the data into the box below (press and hold, then Paste).', { undo: false }) }
  }

  const apply = async () => {
    if (!parsed) return
    setBusy(true)
    try {
      const days = await writeActivity(parsed.activity), wellness = await writeWellness(parsed.wellness), weights = await writeWeights(parsed.weights)
      const l = { at: Date.now(), days, weights, wellness }
      localStorage.setItem(LAST, JSON.stringify(l)); setLast(l); setText(''); setTyping(false); haptic('success')
      toast(`Added from Apple Health: ${days} days of activity, ${wellness} days of sleep/heart data, ${weights} weigh-ins`, { undo: false })
    } finally { setBusy(false) }
  }

  const dates = parsed ? [...new Set([...parsed.activity.keys(), ...parsed.wellness.keys(), ...parsed.weights.keys()])].sort() : []
  const sleepN = parsed ? [...parsed.wellness.values()].filter(w => w.sleepHours != null).length : 0
  const hrN = parsed ? [...parsed.wellness.values()].filter(w => w.restingHr != null || w.hrvMs != null).length : 0

  return (
    <div className="page">
      <header className="pagehead"><button className="iconbtn" aria-label="Back" onClick={() => nav('/profile/data/import')}><ChevronLeft /></button><h2 className="grow">Apple Health sync</h2></header>
      <div className="card">
        <p className="small muted">Uses Apple's free Shortcuts app to read the last 14 days from Apple Health (including what the Google Health app syncs from your Fitbit) and bring it in here. Nothing expires and nothing is sent anywhere else.</p>
        <ol className="small" style={{ paddingLeft: 18, margin: '8px 0' }}>
          <li>Tap <b>Run Shortcut</b>. It copies your Health data and returns.</li>
          <li>Come back here and tap <b>Paste data</b>, then <b>Add to app</b>.</li>
        </ol>
        <div className="grid2">
          <a className="btn primary" style={{ textDecoration: 'none' }} href={`shortcuts://run-shortcut?name=${encodeURIComponent(SHORTCUT_NAME)}`}><Play size={16} /> Run Shortcut</a>
          <button className="btn" onClick={paste}><ClipboardPaste size={16} /> Paste data</button>
        </div>
        {last && <p className="tiny faint" style={{ marginTop: 8 }}>Last sync {new Date(last.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}: {last.days} days of activity, {last.wellness} days of sleep/heart data, {last.weights} weigh-ins.</p>}
        {!typing && !parsed && <button className="btn sm ghost" onClick={() => setTyping(true)}>Paste it myself instead</button>}
        {(typing || parsed) && <textarea aria-label="Health data from the Shortcut" rows={5} value={text} onChange={e => setText(e.target.value)} placeholder="steps|2026-12-15|8532" style={{ width: '100%', marginTop: 8, fontFamily: 'monospace', fontSize: 12 }} />}
      </div>

      <AutoHealthCard shortcutName={SHORTCUT_NAME} />

      {parsed && <div className="card" data-testid="shortcut-preview">
        <h3>Ready to add</h3>
        {dates.length ? <p className="small">{fmt(dates[0])} to {fmt(dates[dates.length - 1])}: {pl(parsed.activity.size, 'day')} of steps/activity, {pl(sleepN, 'night')} of sleep, {pl(hrN, 'day')} of heart data, {pl(parsed.weights.size, 'weigh-in')}.</p>
          : <p className="small">Nothing recognised in this text. Check the Shortcut matches the guide below.</p>}
        {parsed.skipped.length > 0 && <p className="tiny faint">{parsed.skipped.length} line{parsed.skipped.length === 1 ? '' : 's'} not recognised, e.g. "{parsed.skipped[0].slice(0, 60)}".</p>}
        <p className="tiny faint">Anything you entered yourself here is kept. Days already synced are refreshed with the latest totals.</p>
        <button className="btn primary" disabled={busy || !dates.length} onClick={apply}>{busy ? 'Adding…' : 'Add to app'}</button>
      </div>}

      <details className="card">
        <summary><b>How to make the Shortcut</b> <span className="muted">(once, about 10 min)</span></summary>
        <ShortcutGuide />
      </details>

      <button className="btn sm" style={{ marginBottom: 96 }} onClick={() => setRemove(true)}>Remove all synced Health data</button>
      {remove && <Confirm title="Remove synced Health data?" confirm="Remove" body={<p className="small">Removes what Apple Health sync added here. The Health app keeps its own copy, and nothing you entered yourself is removed.</p>}
        onConfirm={async () => { await removeSynced(); localStorage.removeItem(LAST); setLast(undefined); toast('Synced Health data removed', { undo: false }) }} onClose={() => setRemove(false)} />}
    </div>
  )
}

function ShortcutGuide() {
  return (
    <div className="small" style={{ marginTop: 8 }}>
      <p>Open <b>Shortcuts</b> → <b>+</b>, and name it exactly <b>{SHORTCUT_NAME}</b>. Add these actions in order (search for each name at the bottom).</p>
      <ol style={{ paddingLeft: 18 }}>
        <li><b>Text</b>: type <code>FITNESS-HEALTH v1</code>. Then <b>Set Variable</b>, name it <code>Out</code>.</li>
        <li><b>Find Health Samples</b>: Type <i>Steps</i>, Start Date <i>is in the last 14 days</i>, Group By <i>Day</i>.</li>
        <li><b>Repeat with Each</b>. Inside it add <b>Text</b>: <code>steps|</code> then the variable <i>Repeat Item</i> → tap it → <i>Start Date</i> → Date Format <i>ISO 8601</i>, then <code>|</code> then <i>Repeat Item</i> → <i>Value</i>. Then <b>Add to Variable</b> <code>Out</code>.</li>
        <li>Do steps 2 and 3 again for: <i>Walking + Running Distance</i> (<code>distance|</code>), <i>Active Energy</i> (<code>active|</code>) and <i>Resting Heart Rate</i> (<code>resting|</code>), each grouped by day. For <i>Heart Rate Variability</i> (<code>hrv|</code>) leave Group By off.</li>
        <li><b>Weight</b>: Find Health Samples, Type <i>Weight</i>, last 14 days, no grouping. Repeat with Each: <code>weight|</code> Start Date (ISO 8601) <code>|</code> Value <i>and</i> Unit.</li>
        <li><b>Sleep</b>: Find Health Samples, Type <i>Sleep</i>, last 14 days, no grouping. Repeat with Each: <code>sleep|</code> Start Date <code>|</code> End Date (both ISO 8601) <code>|</code> Value.</li>
        <li>After everything: <b>Combine Text</b> (Out, with New Lines), <b>Copy to Clipboard</b>, then <b>Show Notification</b> "Copied. Open Fitness and tap Paste."</li>
      </ol>
      <p>Keep <b>Combine Text</b> and <b>Copy to Clipboard</b> as the last two actions, after every End Repeat. If a type has no data (Fitbit often doesn't send HRV), the shortcut stops with "No Samples Found": delete that section. If it says it can't share that many Health items, turn on Settings → Apps → Shortcuts → Advanced → <b>Allow Sharing Large Amounts of Data</b>.</p>
      <p>The first run asks for permission to read each kind of Health data: allow them. You can leave out any section you don't want. For one-tap use, add the Shortcut to your Home Screen or Back Tap (Settings → Accessibility → Touch → Back Tap).</p>
      <p className="tiny faint">If you use this app from Safari rather than the Home Screen icon, you can end the Shortcut with <b>Open URLs</b> to <code>https://mohamedh1902.github.io/fitness-app/#/profile/data/import/shortcut?data=</code> followed by <b>URL Encode</b> of the text; that skips pasting. The Home Screen app keeps separate data from Safari, so use whichever one you normally use.</p>
    </div>
  )
}
