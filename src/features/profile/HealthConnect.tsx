import { useEffect, useState } from 'react'
import { useApp } from '../../app/ctx'
import { saveSettings } from '../../db/repo'
import { Confirm, haptic } from '../../ui/kit'
import { connectHealth, healthAvailable, isNativeIOS, lastSync, removeSynced, syncHealth, type SyncResult } from '../../services/healthSync'

/** Apple Health card for the iPhone app build. Returns null in the web app. */
export function HealthConnectCard() {
  const { settings, profile, toast } = useApp()
  const [avail, setAvail] = useState<{ ok: boolean; reason?: string }>()
  const [busy, setBusy] = useState(false)
  const [last, setLast] = useState<SyncResult | undefined>(lastSync())
  const [remove, setRemove] = useState(false)
  useEffect(() => { if (isNativeIOS()) healthAvailable().then(setAvail) }, [])
  if (!isNativeIOS()) return null
  const connected = settings.integrations.appleHealth === 'connected'
  const sync = async () => {
    setBusy(true)
    try { const r = await syncHealth(profile.timeZone, last ? 14 : 90); setLast(r); haptic('success'); toast(`Synced ${r.days} days from Apple Health`, { undo: false }) }
    catch (e) { toast(`Sync failed: ${(e as Error).message}`, { undo: false }) }
    finally { setBusy(false) }
  }
  return (
    <div className="card">
      <div className="cardhead"><b>Apple Health (live)</b><span className={`tag ${connected ? 'good' : ''}`}>{connected ? 'Connected' : avail?.ok === false ? 'Unavailable' : 'Not connected'}</span></div>
      {avail?.ok === false && <p className="small muted">{avail.reason ?? 'Apple Health isn\'t available on this device.'}</p>}
      {avail?.ok && !connected && <>
        <p className="small muted">Reads steps, distance, active energy, sleep, resting heart rate, HRV, weight and cardio workouts, including anything the Google Health app syncs from your Fitbit. Nothing is written to Apple Health. Things you've entered yourself here are never overwritten.</p>
        <button className="btn primary" disabled={busy} onClick={async () => {
          setBusy(true)
          try { await connectHealth(); await saveSettings({ integrations: { ...settings.integrations, appleHealth: 'connected' } }); setBusy(false); await sync() }
          catch (e) { setBusy(false); toast((e as Error).message, { undo: false }) }
        }}>Connect Apple Health</button>
        <p className="tiny faint">iOS asks once which data to share. To change it later: Health app → your picture → Apps → this app.</p>
      </>}
      {connected && <>
        <p className="small muted">Syncs the last 14 days when you open the app. {last ? `Last sync ${new Date(last.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}: ${last.days} days of activity, ${last.sleepDays} nights of sleep, ${last.weights} weigh-ins, ${last.workouts} workouts.` : ''}</p>
        <p className="tiny faint">If nothing comes through, iOS may have been told not to share: check Health app → your picture → Apps → this app. Apple doesn't tell apps which items you declined.</p>
        <div className="grid2">
          <button className="btn primary" disabled={busy} onClick={sync}>{busy ? 'Syncing…' : 'Sync now'}</button>
          <button className="btn" onClick={() => setRemove(true)}>Disconnect</button>
        </div>
      </>}
      {remove && <Confirm title="Disconnect Apple Health?" confirm="Disconnect" body={<p className="small">Stops syncing and removes what sync added here. Your data in the Health app isn't touched, and nothing you entered yourself is removed.</p>}
        onConfirm={async () => { await removeSynced(); await saveSettings({ integrations: { ...settings.integrations, appleHealth: 'off' } }); setLast(undefined); toast('Apple Health disconnected', { undo: false }) }} onClose={() => setRemove(false)} />}
    </div>
  )
}
