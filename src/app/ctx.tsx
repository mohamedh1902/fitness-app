import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { defaultProfile, defaultSettings, intakeDays, today as todayKey, undoLast } from '../db/repo'
import { addDays, dateKey } from '../core/dates'
import { computeTargets, type TargetsSnapshot } from '../core/targets'
import type { AppSettings, Profile } from '../core/types'
import { mergePrefs, type Prefs } from '../core/prefs'
import { haptic } from '../ui/kit'

interface Toast { id: number; text: string; undo?: boolean }
interface Rest { endsAt: number; total: number; label: string; paused?: number }

interface Ctx {
  profile: Profile
  settings: AppSettings
  prefs: Prefs
  setPrefs: (fn: (p: Prefs) => Prefs) => Promise<void>
  today: string
  targets: TargetsSnapshot
  toast: (text: string, opts?: { undo?: boolean }) => void
  rest: Rest | null
  startRest: (sec: number, label: string) => void
  adjustRest: (deltaSec: number) => void
  pauseRest: () => void
  stopRest: () => void
}

const AppCtx = createContext<Ctx | null>(null)
export const useApp = () => {
  const c = useContext(AppCtx)
  if (!c) throw new Error('useApp outside provider')
  return c
}

function beep() {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const ctx = new AC()
    const o = ctx.createOscillator(), g = ctx.createGain()
    o.frequency.value = 880; g.gain.value = 0.08
    o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.25)
  } catch { /* no audio */ }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const profile = useLiveQuery(async () => (await db.profile.get('me')) ?? null) // undefined = loading, null = none
  const settingsRow = useLiveQuery(async () => (await db.settings.get('settings')) ?? null)
  const settings = useMemo(() => (settingsRow ? { ...defaultSettings(), ...settingsRow } : defaultSettings()), [settingsRow])
  const p = useMemo(() => profile ?? defaultProfile(), [profile])
  const prefs = useMemo(() => {
    const m = mergePrefs(settingsRow?.prefs)
    // before prefs existed, the theme lived on the profile
    const saved = settingsRow?.prefs as { appearance?: { theme?: string } } | undefined
    if (!saved?.appearance?.theme && p.theme) m.appearance.theme = p.theme
    // before prefs existed, reps-in-reserve prompts were a profile switch
    const w = settingsRow?.prefs as { workout?: { effort?: string } } | undefined
    if (!w?.workout?.effort && p.progression && !p.progression.useRir) m.workout.effort = 'none'
    return m
  }, [settingsRow, p.theme, p.progression])
  const prefsRef = useRef(prefs)
  prefsRef.current = prefs
  const setPrefs = useCallback(async (fn: (x: Prefs) => Prefs) => {
    const cur = (await db.settings.get('settings')) ?? defaultSettings()
    const base = mergePrefs(cur.prefs)
    if (!(cur.prefs as { appearance?: { theme?: string } } | undefined)?.appearance?.theme) {
      const me = await db.profile.get('me')
      if (me?.theme) base.appearance.theme = me.theme
    }
    const next = fn(base)
    await db.settings.put({ ...defaultSettings(), ...cur, prefs: next, id: 'settings' })
  }, [])
  const [today, setToday] = useState(() => todayKey(p.timeZone))
  useEffect(() => {
    const t = setInterval(() => setToday(dateKey(new Date(), p.timeZone)), 30000)
    setToday(dateKey(new Date(), p.timeZone))
    return () => clearInterval(t)
  }, [p.timeZone])

  const weights = useLiveQuery(() => db.weights.toArray(), [], [])
  const intake = useLiveQuery(() => intakeDays(addDays(today, -120), today), [today], [])
  const targets = useMemo(() => computeTargets(p, weights, intake, today), [p, weights, intake, today])

  const [toasts, setToasts] = useState<Toast[]>([])
  const toast = useCallback((text: string, opts?: { undo?: boolean }) => {
    const id = Date.now() + Math.random()
    setToasts([{ id, text, undo: opts?.undo }])
    setTimeout(() => setToasts(ts => ts.filter(t => t.id !== id)), opts?.undo ? 6000 : 2800)
  }, [])

  // rest timer survives navigation and reloads
  const [rest, setRest] = useState<Rest | null>(() => {
    try { const r = JSON.parse(localStorage.getItem('rest') || 'null'); return r && (r.paused || r.endsAt > Date.now()) ? r : null } catch { return null }
  })
  useEffect(() => { try { localStorage.setItem('rest', JSON.stringify(rest)) } catch { /* private mode */ } }, [rest])
  const fired = useRef(0)
  useEffect(() => {
    if (!rest || rest.paused) return
    const t = setInterval(() => {
      if (Date.now() >= rest.endsAt && fired.current !== rest.endsAt) {
        fired.current = rest.endsAt
        if (prefsRef.current.workout.timerHaptic) haptic('success')
        if (prefsRef.current.workout.timerSound) beep()
        if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
          try { new Notification('Rest over', { body: `Time for your next set of ${rest.label}`, tag: 'rest' }) } catch { /* ignore */ }
        }
        setTimeout(() => setRest(r => (r && r.endsAt <= Date.now() ? null : r)), 1500)
      }
    }, 250)
    return () => clearInterval(t)
  }, [rest])

  const value: Ctx = {
    profile: p, settings, prefs, setPrefs, today, targets, toast, rest,
    startRest: (sec, label) => { if (sec > 0) setRest({ endsAt: Date.now() + sec * 1000, total: sec, label }) },
    adjustRest: d => setRest(r => (r ? (r.paused ? { ...r, paused: Math.max(1000, r.paused + d * 1000), total: r.total + d } : { ...r, endsAt: Math.max(Date.now() + 1000, r.endsAt + d * 1000), total: r.total + d }) : r)),
    pauseRest: () => setRest(r => (r ? (r.paused ? { ...r, endsAt: Date.now() + r.paused, paused: undefined } : { ...r, paused: Math.max(0, r.endsAt - Date.now()) }) : r)),
    stopRest: () => setRest(null),
  }

  if (profile === undefined || settingsRow === undefined) return null
  return (
    <AppCtx.Provider value={value}>
      {children}
      {toasts.map(t => (
        <div key={t.id} className="toast" role="status" aria-live="polite">
          <span>{t.text}</span>
          {t.undo && <button onClick={async () => { const l = await undoLast(); setToasts([]); if (l) toast(`Undone: ${l}`) }}>Undo</button>}
        </div>
      ))}
    </AppCtx.Provider>
  )
}
