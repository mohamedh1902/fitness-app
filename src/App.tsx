import { dueReminders, firedToday, gatherReminderData, markFired, notify } from './services/reminders'
import { lazy, useCallback, useEffect, useRef, useState, Suspense, type ReactNode } from 'react'
import { lazyPreload } from './app/lazy'
import { onDemo } from './features/workout/demoBus'
import { HashRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { MenuButton, SideMenu, useHold, useHomeSwipe, useMenuSwipe } from './app/SideMenu'
import { AuthScreen, DeviceConflict, useAuth } from './features/auth/AuthScreen'
import { signOut } from './services/auth'
import { ErrorBoundary } from './app/ErrorBoundary'
import { adoptDevice, deviceStatusFor, onSyncChange, startSync, syncNow, syncState, wipeDeviceFor } from './services/sync'
import { Dumbbell, Home as HomeIcon, LineChart, Plus, Sparkles, User, Utensils, Timer, Pause, Play, X } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { AppProvider, useApp } from './app/ctx'
import { ensureSeeded } from './db/repo'
import { db } from './db/db'
import { Onboarding } from './features/Onboarding'
import { Home } from './features/Home'
import { Bar, Loading, PageSkeleton, haptic } from './ui/kit'
import { RouteTransition, usePreload } from './app/nav'
import { themeVars, type TabId } from './core/prefs'
import { installIosTapHaptics, setHapticLevel } from './services/haptics'

const Food = lazyPreload(() => import('./features/food/Food'))
const Workout = lazyPreload(() => import('./features/workout/Workout'))
const LiveWorkout = lazyPreload(() => import('./features/workout/LiveWorkout'))
const DemoSheet = lazy(() => import('./features/workout/ExerciseDemo'))
const Progress = lazyPreload(() => import('./features/progress/Progress'))
const Profile = lazyPreload(() => import('./features/profile/Profile'))
const Assistant = lazyPreload(() => import('./features/assistant/Assistant'))
const Search = lazyPreload(() => import('./features/Search'))
const QuickActions = lazyPreload(() => import('./features/QuickActions'))
const PRELOAD = [Food, Workout, LiveWorkout, Progress, Profile, Assistant, QuickActions, Search].map(c => c.preload)

/** Applies appearance preferences to the document: colours, scheme, text size, density, motion, haptics. */
function Appearance() {
  const { prefs } = useApp()
  const a = prefs.appearance
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches)
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const on = () => setSystemDark(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  useEffect(() => {
    const r = document.documentElement
    const scheme = a.theme === 'system' ? (systemDark ? 'dark' : 'light') : a.theme
    r.setAttribute('data-theme', scheme)
    for (const [k, v] of Object.entries(themeVars(a, scheme))) r.style.setProperty(k, v)
    r.style.setProperty('--fs', String(a.fontScale))
    r.dataset.density = a.density
    r.dataset.cards = a.cardStyle
    r.dataset.motion = a.motion
    setHapticLevel(a.haptics)
    installIosTapHaptics(a.haptics !== 'off', localStorage.getItem('haptics-test-ios') === '1')
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(r).getPropertyValue('--bg').trim() || '#111827')
  }, [a, systemDark])
  return null
}

const TAB_META: Record<TabId, { to: string; label: string; icon: ReactNode; end?: boolean }> = {
  home: { to: '/', label: 'Today', icon: <HomeIcon size={22} />, end: true },
  food: { to: '/food', label: 'Food', icon: <Utensils size={22} /> },
  workout: { to: '/workout', label: 'Train', icon: <Dumbbell size={22} /> },
  progress: { to: '/progress', label: 'Progress', icon: <LineChart size={22} /> },
  profile: { to: '/profile', label: 'You', icon: <User size={22} /> },
}

function RestBar() {
  const { rest, adjustRest, pauseRest, stopRest } = useApp()
  const [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick(x => x + 1), 250); return () => clearInterval(t) }, [])
  if (!rest) return null
  const left = Math.max(0, Math.ceil((rest.paused ?? rest.endsAt - Date.now()) / 1000))
  const mm = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
  return (
    <div className="restbar" role="timer" aria-live="off" aria-label={`Rest timer ${mm} remaining`}>
      <div className="row between">
        <span className="row grow" style={{ gap: 6, fontWeight: 650, minWidth: 0 }}><Timer size={18} style={{ flexShrink: 0 }} /> <span className="num" style={{ fontSize: 22, flexShrink: 0 }}>{left === 0 ? 'Go!' : mm}</span><span className="small grow" style={{ opacity: .7, marginLeft: 4, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{rest.label}</span></span>
        <div className="row" style={{ gap: 6, flexShrink: 0 }}>
          <button onClick={() => adjustRest(-15)} aria-label="Remove 15 seconds">−15</button>
          <button onClick={() => adjustRest(15)} aria-label="Add 15 seconds">+15</button>
          <button onClick={pauseRest} aria-label={rest.paused ? 'Resume rest timer' : 'Pause rest timer'}>{rest.paused ? <Play size={16} /> : <Pause size={16} />}</button>
          <button onClick={() => { haptic('light'); stopRest() }} data-haptic aria-label="Skip rest"><X size={16} /></button>
        </div>
      </div>
      <Bar value={left} max={rest.total} color="var(--bg)" label="Rest remaining" />
    </div>
  )
}

function LiveBanner() {
  const active = useLiveQuery(() => db.sessions.where('status').equals('active').first())
  const loc = useLocation()
  const nav = useNavigate()
  const { rest } = useApp()
  const [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick(x => x + 1), 1000); return () => clearInterval(t) }, [])
  if (!active || loc.pathname.startsWith('/live') || rest) return null
  const min = Math.floor((Date.now() - active.startedAt) / 60000)
  return <button className="livebanner" onClick={() => nav('/live')}><Dumbbell size={18} /> <span className="grow" style={{ textAlign: 'left' }}>{active.name} in progress</span><span className="num">{min} min</span></button>
}

function useMedia(q: string) {
  const [m, setM] = useState(() => matchMedia(q).matches)
  useEffect(() => { const mq = matchMedia(q); const on = () => setM(mq.matches); mq.addEventListener('change', on); return () => mq.removeEventListener('change', on) }, [q])
  return m
}

/** True while the page is scrolling down, so the floating button gets out of the way of what's under it. */
function useHideOnScroll() {
  const [away, setAway] = useState(false)
  useEffect(() => {
    let last = window.scrollY, t: number | undefined
    const on = () => {
      const y = window.scrollY, nearEnd = window.innerHeight + y >= document.documentElement.scrollHeight - 80
      if (Math.abs(y - last) > 6) { setAway(y > last && y > 80 && !nearEnd); last = y }
      if (nearEnd) setAway(true)
      clearTimeout(t); t = window.setTimeout(() => setAway(false), 1600)
    }
    window.addEventListener('scroll', on, { passive: true })
    return () => { window.removeEventListener('scroll', on); clearTimeout(t) }
  }, [])
  return away
}

/** Checks reminders every minute and when the app comes back to the foreground. */
function useReminders() {
  const { settings, profile, targets, today, toast } = useApp()
  const nav = useNavigate()
  const ref = useRef({ settings, profile, targets, today })
  ref.current = { settings, profile, targets, today }
  useEffect(() => {
    if (!settings.notifications.enabled) return
    let busy = false
    const check = async () => {
      if (busy) return; busy = true
      try {
        const { settings: s, profile: p, targets: t, today: d } = ref.current
        const due = dueReminders(s, p, t, await gatherReminderData(d), firedToday(d))
        for (const r of due) {
          if (await notify(r)) { markFired(d, r.key); continue }
          if (document.visibilityState === 'visible') { markFired(d, r.key); toast(`${r.title}: ${r.body}`, { undo: false }); break }
        }
      } finally { busy = false }
    }
    const id = window.setInterval(check, 60_000)
    const vis = () => { void check() }
    document.addEventListener('visibilitychange', vis)
    const first = window.setTimeout(check, 4000)
    return () => { clearInterval(id); clearTimeout(first); document.removeEventListener('visibilitychange', vis) }
  }, [settings.notifications.enabled, toast, nav])
}

/** iPhone app build: refresh Apple Health data on launch and whenever the app comes back to the front. */
function useHealthAutoSync() {
  const { settings, profile } = useApp()
  const on = settings.integrations.appleHealth === 'connected'
  useEffect(() => {
    if (!on) return
    let last = 0
    const run = async () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < 5 * 60_000) return
      last = Date.now()
      const m = await import('./services/healthSync')
      if (m.isNativeIOS()) await m.syncHealth(profile.timeZone).catch(() => {})
    }
    void run()
    document.addEventListener('visibilitychange', run)
    return () => document.removeEventListener('visibilitychange', run)
  }, [on, profile.timeZone])
}

/** A pulse and a note the moment today's protein target is reached (once per day, not on load). */
function useTargetCelebrations() {
  const { today, targets, toast } = useApp()
  const entries = useLiveQuery(() => db.entries.where('date').equals(today).toArray(), [today])
  const prev = useRef<{ day: string; protein: number } | null>(null)
  useEffect(() => {
    if (!entries) return
    const protein = entries.reduce((a, e) => a + (e.nutrients.protein ?? 0), 0)
    const target = targets.macros.protein
    const p = prev.current
    prev.current = { day: today, protein }
    if (!p || p.day !== today || !target) return
    if (p.protein < target && protein >= target) { haptic('success'); toast(`Protein target reached: ${Math.round(protein)} g of ${target} g`) }
  }, [entries, today, targets.macros.protein, toast])
}

/** Tell the user when a sync found a change that clashed with a newer one from another device. */
function useClashNotice() {
  const { toast } = useApp()
  const seen = useRef<number | undefined>(undefined)
  useEffect(() => onSyncChange(() => {
    const s = syncState()
    if (s.newClashes && s.lastSync !== seen.current) {
      seen.current = s.lastSync
      toast(`${s.newClashes === 1 ? 'A change' : `${s.newClashes} changes`} clashed with newer data from another device. Nothing was overwritten: check Account.`)
    }
  }), [toast])
}

function Shell() {
  const { profile, prefs } = useApp()
  const [chat, setChat] = useState<'closed' | 'open' | 'min'>('closed')
  const fabHidden = useHideOnScroll()
  useReminders()
  useHealthAutoSync()
  useTargetCelebrations()
  useClashNotice()
  useEffect(() => { const t = setTimeout(() => void import('./services/backups').then(m => m.autoBackup()), 4000); return () => clearTimeout(t) }, [])
  useEffect(() => { const o = () => setChat('open'); window.addEventListener('open-coach', o); return () => window.removeEventListener('open-coach', o) }, [])
  const [quick, setQuick] = useState(false)
  const [menu, setMenu] = useState(false)
  const closeMenu = useCallback(() => setMenu(false), [])
  const openMenu = useCallback(() => setMenu(true), [])
  const desktop = useMedia('(min-width: 1024px)')
  useMenuSwipe(openMenu, closeMenu, !desktop && profile.onboarded && prefs.navigation.edgeSwipe !== false)
  useEffect(() => { const o = () => setMenu(true); window.addEventListener('open-menu', o); return () => window.removeEventListener('open-menu', o) }, [])
  const [search, setSearch] = useState(false)
  useEffect(() => { const o = () => setSearch(true); window.addEventListener('open-search', o); return () => window.removeEventListener('open-search', o) }, [])
  const loc = useLocation()
  const nav = useNavigate()
  const goHome = useCallback(() => {
    haptic('medium'); setQuick(false); setMenu(false); setSearch(false)
    if (window.location.hash.replace(/^#/, '').split('?')[0] === '/' || window.location.hash === '') window.scrollTo({ top: 0, behavior: 'smooth' })
    else nav('/')
  }, [nav])
  useHomeSwipe(goHome, profile.onboarded && prefs.navigation.homeSwipe !== false)
  useEffect(() => {
    // keyboard: Alt+H (or Option+H) goes Home
    const k = (e: KeyboardEvent) => { if (e.altKey && !e.metaKey && !e.ctrlKey && e.code === 'KeyH') { e.preventDefault(); goHome() } }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [goHome])
  const { held, ...holdProps } = useHold(goHome, prefs.navigation.homeHold !== false)
  usePreload(PRELOAD)
  // open on the preferred start page (once per launch)
  const started = useRef(false)
  useEffect(() => {
    if (started.current || !profile.onboarded) return
    started.current = true
    const sp = prefs.navigation.startPage
    if (loc.pathname === '/' && sp !== 'home') nav(TAB_META[sp].to, { replace: true })
  }, [profile.onboarded, prefs.navigation.startPage, loc.pathname, nav])
  if (!profile.onboarded) return <Onboarding />
  if (loc.pathname === '/update-details') return <Onboarding mode="update" onDone={() => nav('/profile/targets', { replace: true })} />
  const root = ['/', '/food', '/workout', '/progress', '/profile'].includes(loc.pathname)
  const onLive = loc.pathname.startsWith('/live')
  return (
    <div className={`app${desktop ? ' with-drawer' : ''}`} data-root={root ? '' : undefined}>
      <SideMenu open={menu} onClose={closeMenu} desktop={desktop} />
      {root && !desktop && <MenuButton onClick={() => setMenu(true)} />}
      <ErrorBoundary resetKey={loc.pathname}>
      <Suspense fallback={<PageSkeleton />}>
        <RouteTransition>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/food/*" element={<Food />} />
          <Route path="/workout/*" element={<Workout />} />
          <Route path="/live" element={<LiveWorkout />} />
          <Route path="/progress/*" element={<Progress />} />
          <Route path="/profile/*" element={<Profile />} />
        </Routes>
        </RouteTransition>
      </Suspense>
      </ErrorBoundary>
      <ErrorBoundary resetKey={String(quick) + chat + search}>
      <Suspense fallback={null}>
        {chat !== 'closed' && <div hidden={chat === 'min' && loc.pathname.startsWith('/live')}><Assistant path={loc.pathname} minimised={chat === 'min'} onClose={() => setChat('closed')} onMinimise={() => setChat('min')} onRestore={() => setChat('open')} /></div>}
        {quick && <QuickActions onClose={() => setQuick(false)} />}
        {search && <Search onClose={() => setSearch(false)} />}
      </Suspense>
      </ErrorBoundary>
      <LiveBanner />
      <RestBar />
      {!loc.pathname.startsWith('/live') && chat !== 'min' && prefs.navigation.coachButton !== false && <button className={`fab${fabHidden ? ' away' : ''}`} aria-label="Open coach assistant" tabIndex={fabHidden ? -1 : 0} onClick={() => { haptic('light'); setChat('open') }}><Sparkles size={24} /></button>}
      {!onLive && <button {...holdProps} className={`plusbtn${quick ? ' open' : ''}`} aria-label="Quick add" aria-description={prefs.navigation.homeHold !== false ? 'Press and hold to go Home' : undefined} aria-expanded={quick} onClick={() => { if (held.current) { held.current = false; return } haptic('light'); setQuick(true) }}><Plus size={28} /></button>}
      {/* last, so the demonstration sits above any sheet that opened it */}
      <DemoHost />
    </div>
  )
}

export default function App() {
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    ensureSeeded().then(() => setReady(true)).catch(e => setError(String(e?.message ?? e)))
    navigator.storage?.persist?.().catch(() => {})
  }, [])
  if (error) return <div className="page"><h2>Storage unavailable</h2><p className="muted">This browser blocked on-device storage ({error}). Private browsing modes often do this. Open the app in a normal window to keep your data.</p></div>
  if (!ready) return <Loading label="Opening" />
  return (
    <HashRouter>
      <AuthGate>
        <AppProvider>
          <Appearance />
          <Shell />
        </AppProvider>
      </AuthGate>
    </HashRouter>
  )
}

/** With accounts switched on, the app needs a signed-in user; local-only mode (no server) skips this. */
function AuthGate({ children }: { children: ReactNode }) {
  const { session, configured } = useAuth()
  const uid = session?.user.id
  const [device, setDevice] = useState<'checking' | 'ready' | 'conflict'>('checking')
  useEffect(() => { if (configured) startSync() }, [configured])
  useEffect(() => {
    if (!configured || !uid) { setDevice('checking'); return }
    const st = deviceStatusFor(uid)
    if (st === 'other') { setDevice('conflict'); return }
    if (st === 'adopt') {
      // a device that has been set up uploads what it has; a fresh one just downloads the account
      void db.profile.get('me').then(async p => {
        if (p?.onboarded) await adoptDevice(uid)
        else { localStorage.setItem('data-owner', uid); await syncNow() }
        await ensureSeeded()
        setDevice('ready')
      })
      return
    }
    setDevice('ready'); void syncNow().then(() => ensureSeeded())
  }, [configured, uid])
  if (!configured) return <>{children}</>
  if (!session) return <AuthScreen />
  if (device === 'conflict') return <DeviceConflict email={session.user.email} onSignOut={() => void signOut()} onReplace={async () => { await wipeDeviceFor(session.user.id); await ensureSeeded(); setDevice('ready') }} />
  if (device === 'checking') return <Loading label="Loading your account" />
  return <>{children}</>
}

/** The exercise demonstration, opened from any exercise picture (features/workout/demoBus.ts). */
function DemoHost() {
  const [id, setId] = useState<string | null>(null)
  useEffect(() => onDemo(setId), [])
  if (!id) return null
  return <Suspense fallback={null}><DemoSheet key={id} id={id} onClose={() => setId(null)} /></Suspense>
}
