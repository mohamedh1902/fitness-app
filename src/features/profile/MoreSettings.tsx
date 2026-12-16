import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, ChevronRight, Star } from 'lucide-react'
import { useApp } from '../../app/ctx'
import { db } from '../../db/db'
import { saveSettings } from '../../db/repo'
import { backendConfig } from '../../services/auth'
import { useAuth } from '../auth/AuthScreen'
import { Toggle } from '../../ui/kit'
import { EQUIPMENT_CATALOGUE, EQUIPMENT_GROUP_LABEL, type EquipmentGroup } from '../../data/equipment'

function Back({ title }: { title: string }) {
  const nav = useNavigate()
  return <header className="pagehead"><button className="iconbtn" aria-label="Back" onClick={() => nav('/profile')}><ChevronLeft /></button><h2 className="grow">{title}</h2></header>
}

function LinkRow({ to, title, meta }: { to: string; title: string; meta?: string }) {
  const nav = useNavigate()
  return <button className="li" onClick={() => nav(to)}><span className="main"><span className="title">{title}</span>{meta && <span className="meta">{meta}</span>}</span><ChevronRight size={18} className="faint" /></button>
}

export function PrivacyPage() {
  const { settings } = useApp()
  const auth = useAuth()
  const cfg = backendConfig()
  const signedIn = !!auth.session
  return (
    <div className="page">
      <Back title="Privacy" />
      <div className="card">
        <h3>Where your data lives</h3>
        <p className="small">Everything you log is stored in this browser on this device first.</p>
        <p className="small">{signedIn
          ? <>You're signed in as <b>{auth.session!.user.email}</b>, so your logs are also copied to your own cloud database at <b>{new URL(cfg!.url).host}</b>. Each record is tied to your account and the database only lets you read your own rows.</>
          : cfg ? 'You are not signed in, so nothing is copied to the cloud.' : 'Cloud sync is not set up, so nothing leaves this device unless you export it.'}</p>
        <p className="small muted">Progress photos and exercise media you add stay on this device and are never uploaded.</p>
      </div>
      <div className="card">
        <h3>AI assistant</h3>
        <p className="small">Your Anthropic API key is stored only on this device. When you ask the assistant something, your message goes from this device straight to Anthropic.</p>
        <Toggle label="Let the assistant read my logged data" hint="Off means it only sees what you type" checked={settings.ai.allowDataAccess !== false} onChange={v => void saveSettings({ ai: { ...settings.ai, allowDataAccess: v } })} />
      </div>
      <div className="card">
        <h3>Tracking</h3>
        <p className="small">There are no adverts, analytics or third-party trackers. Food searches and barcode lookups go to Open Food Facts with only the search text or barcode.</p>
      </div>
      <div className="list">
        <LinkRow to="/profile/data" title="Export or delete your data" meta="Download everything, or erase it from this device" />
        <LinkRow to="/profile/account" title="Account" meta={signedIn ? 'Sign out or delete your account and cloud data' : 'Sign in to sync across devices'} />
      </div>
    </div>
  )
}

export function ExerciseLibrarySettings() {
  const nav = useNavigate()
  const { prefs, setPrefs } = useApp()
  const custom = useLiveQuery(() => db.exercises.filter(e => !!e.custom).toArray(), [], [])
  const favs = useLiveQuery(() => db.exercises.filter(e => !!e.favourite).toArray(), [], [])
  const media = useLiveQuery(() => db.media.count(), [], 0)
  const total = useLiveQuery(() => db.exercises.count(), [], 0)
  const stats = useLiveQuery(async () => {
    const by: Record<string, number> = {}; const eq = new Map<string, number>()
    await db.exercises.each(e => { by[e.custom ? 'custom' : e.source ?? 'core'] = (by[e.custom ? 'custom' : e.source ?? 'core'] ?? 0) + 1; for (const i of e.equipmentIds ?? []) eq.set(i, (eq.get(i) ?? 0) + 1) })
    return { by, eq }
  }, [], { by: {} as Record<string, number>, eq: new Map<string, number>() })
  return (
    <div className="page">
      <Back title="Exercise library" />
      <div className="list">
        <Toggle label="Show exercise pictures" hint="Figures and your own photos in lists and while logging" checked={prefs.workout.showImages} onChange={v => void setPrefs(p => ({ ...p, workout: { ...p.workout, showImages: v } }))} />
      </div>
      <div className="list">
        <LinkRow to="/workout/library" title="Browse the library" meta={`${total} exercises`} />
        <LinkRow to="/workout/figures" title="Exercise figures" meta="Check every movement illustration" />
      </div>
      <section className="stack" style={{ gap: 6 }}>
        <h3 className="label small muted">Your custom exercises ({custom.length})</h3>
        {custom.length ? <div className="list">{custom.map(e => <button key={e.id} className="li" onClick={() => nav(`/workout/exercise/${e.id}`)}><span className="main"><span className="title">{e.name}</span><span className="meta">{e.equipment}</span></span><ChevronRight size={18} className="faint" /></button>)}</div>
          : <p className="small muted">Create one from the library search when an exercise is missing.</p>}
      </section>
      <section className="stack" style={{ gap: 6 }}>
        <h3 className="label small muted">Favourites ({favs.length})</h3>
        {favs.length ? <div className="list">{favs.map(e => <button key={e.id} className="li" onClick={() => nav(`/workout/exercise/${e.id}`)}><Star size={16} color="var(--carbs)" fill="var(--carbs)" /><span className="main"><span className="title">{e.name}</span></span><ChevronRight size={18} className="faint" /></button>)}</div>
          : <p className="small muted">Tap the star on any exercise to keep it at the top of the picker.</p>}
      </section>
      <section className="card stack" style={{ gap: 6 }}>
        <h3>Where the exercises come from</h3>
        <p className="small">{stats.by.core ?? 0} written for this app · {stats.by.authored ?? 0} equipment and grip variations written for this app · {stats.by['free-exercise-db'] ?? 0} from free-exercise-db (public domain) · {stats.by.custom ?? 0} of your own</p>
        <p className="tiny faint">Duplicates across sources were merged, and their other names kept for search. Pictures from other sources are not used because their licences aren’t clear.</p>
        <details><summary className="small">Equipment catalogue ({EQUIPMENT_CATALOGUE.length} items)</summary>
          {(Object.keys(EQUIPMENT_GROUP_LABEL) as EquipmentGroup[]).map(g => <div key={g} style={{ marginTop: 8 }}>
            <h4 className="tiny faint">{EQUIPMENT_GROUP_LABEL[g]}</h4>
            <p className="small">{EQUIPMENT_CATALOGUE.filter(x => x.group === g).map(x => `${x.name}${stats.eq.get(x.id) ? ` (${stats.eq.get(x.id)})` : ''}`).join(' · ')}</p>
          </div>)}
        </details>
      </section>
      <p className="small muted">{media ? `${media} photo${media === 1 ? '' : 's'} or link${media === 1 ? '' : 's'} you added to exercises, kept on this device.` : 'You can add your own photos or licensed links on any exercise page.'}</p>
    </div>
  )
}
