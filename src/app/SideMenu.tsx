import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Activity, BarChart3, BookOpen, CalendarDays, CalendarRange, ChefHat, ChevronDown, Dumbbell, HeartPulse, History, Home, LineChart, Menu, Ruler, Scale, Search, Settings, Sparkles, User, Utensils, UtensilsCrossed, X } from 'lucide-react'
import { haptic } from '../services/haptics'

export interface MenuItem { id: string; label: string; to?: string; event?: string; icon: ReactNode }
export interface MenuGroup { id: string; label?: string; items: MenuItem[] }

export const MENU: MenuGroup[] = [
  { id: 'main', items: [{ id: 'home', label: 'Home', to: '/', icon: <Home size={20} /> }] },
  { id: 'nutrition', label: 'Food and nutrition', items: [
    { id: 'nutrition', label: 'Nutrition', to: '/progress?tab=nutrition', icon: <Utensils size={20} /> },
    { id: 'diary', label: 'Food diary', to: '/food', icon: <UtensilsCrossed size={20} /> },
    { id: 'recipes', label: 'Recipes', to: '/food/recipes', icon: <ChefHat size={20} /> },
    { id: 'plan', label: 'Meal planning', to: '/food/plan', icon: <CalendarDays size={20} /> },
  ] },
  { id: 'training', label: 'Training', items: [
    { id: 'workouts', label: 'Workouts', to: '/workout', icon: <Dumbbell size={20} /> },
    { id: 'programmes', label: 'Training programmes', to: '/workout/programmes', icon: <CalendarRange size={20} /> },
    { id: 'library', label: 'Exercise library', to: '/workout/library', icon: <BookOpen size={20} /> },
    { id: 'history', label: 'Workout history', to: '/workout/history', icon: <History size={20} /> },
  ] },
  { id: 'progress', label: 'Body and progress', items: [
    { id: 'progress', label: 'Progress', to: '/progress', icon: <LineChart size={20} /> },
    { id: 'weight', label: 'Weight tracking', to: '/progress?tab=weight', icon: <Scale size={20} /> },
    { id: 'body', label: 'Body measurements', to: '/progress?tab=body', icon: <Ruler size={20} /> },
    { id: 'analytics', label: 'Analytics', to: '/workout/muscles', icon: <BarChart3 size={20} /> },
  ] },
  { id: 'health', label: 'Health', items: [
    { id: 'activity', label: 'Activity', to: '/progress?tab=activity', icon: <Activity size={20} /> },
    { id: 'wellness', label: 'Recovery and wellness', to: '/progress?tab=wellness', icon: <HeartPulse size={20} /> },
  ] },
  { id: 'more', label: 'More', items: [
    { id: 'coach', label: 'AI assistant', event: 'open-coach', icon: <Sparkles size={20} /> },
    { id: 'search', label: 'Search', event: 'open-search', icon: <Search size={20} /> },
    { id: 'settings', label: 'Settings', to: '/profile', icon: <Settings size={20} /> },
    { id: 'account', label: 'Account', to: '/profile/account', icon: <User size={20} /> },
  ] },
]

/** The item that matches the current location best (longest matching path, query included). */
export function activeItem(pathname: string, search: string): string | undefined {
  let best: { id: string; score: number } | undefined
  for (const g of MENU) for (const it of g.items) {
    if (!it.to) continue
    const [p, q] = it.to.split('?')
    const pathOk = p === '/' ? pathname === '/' : pathname === p || pathname.startsWith(p + '/')
    if (!pathOk) continue
    const qOk = !q || new URLSearchParams(search).toString().includes(q)
    if (!qOk) continue
    const score = p.length + (q ? 100 : 0) + (pathname === p ? 1 : 0)
    if (!best || score > best.score) best = { id: it.id, score }
  }
  return best?.id
}

const CKEY = 'menu-collapsed'

export function SideMenu({ open, onClose, desktop }: { open: boolean; onClose: () => void; desktop: boolean }) {
  const nav = useNavigate()
  const loc = useLocation()
  const current = activeItem(loc.pathname, loc.search)
  const [collapsed, setCollapsed] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(CKEY) ?? '[]') } catch { return [] } })
  const toggle = (id: string) => { const next = collapsed.includes(id) ? collapsed.filter(x => x !== id) : [...collapsed, id]; setCollapsed(next); localStorage.setItem(CKEY, JSON.stringify(next)); haptic('selection') }
  const panel = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!open || desktop) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    panel.current?.querySelector<HTMLElement>('[aria-current=page], a, button')?.focus({ preventScroll: true })
    return () => window.removeEventListener('keydown', k)
  }, [open, desktop, onClose])
  const go = (it: MenuItem) => {
    haptic('selection')
    if (it.event) window.dispatchEvent(new Event(it.event))
    else if (it.to) nav(it.to)
    if (!desktop) onClose()
  }
  const shown = open || desktop
  return (
    <>
      {!desktop && <div className={`scrim drawer-scrim${open ? ' on' : ''}`} aria-hidden onClick={onClose} />}
      <nav ref={panel} className={`drawer${shown ? ' open' : ''}${desktop ? ' docked' : ''}`} aria-label="Main menu" aria-hidden={!shown} inert={!shown ? true : undefined}
>
        <div className="drawer-head">
          <button className="drawer-brand" aria-label="Fitness and Wellness, go to Home" title="Home" onClick={() => { haptic('selection'); nav('/'); if (!desktop) onClose() }}><img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={28} height={28} /><span>Fitness</span></button>
          {!desktop && <button className="iconbtn" aria-label="Close menu" onClick={onClose}><X size={20} /></button>}
        </div>
        <div className="drawer-body">
          {MENU.map(g => {
            const closed = g.label && collapsed.includes(g.id) && !g.items.some(i => i.id === current)
            return (
              <div key={g.id} className="drawer-group">
                {g.label && <button className="drawer-heading" aria-expanded={!closed} onClick={() => toggle(g.id)}>{g.label}<ChevronDown size={16} className={'chev' + (closed ? ' closed' : '')} /></button>}
                {!closed && g.items.map(it => (
                  <button key={it.id} className="drawer-item" aria-current={it.id === current ? 'page' : undefined} onClick={() => go(it)}>{it.icon}<span>{it.label}</span></button>
                ))}
              </div>
            )
          })}
        </div>
      </nav>
    </>
  )
}

export function MenuButton({ onClick }: { onClick: () => void }) {
  return <button className="menubtn" aria-label="Open menu" onClick={() => { haptic('light'); onClick() }}><Menu size={22} /></button>
}

// Things a sideways drag must be left to: swipe rows, sliders, charts, the 3D viewer, drag handles, fields.
const OWN_GESTURE = '.swipe, input, textarea, select, [contenteditable], .chart, canvas, .fig3d-stage, .draghandle, .wgrip, .sortrow, .dash.editing, [data-no-menu-swipe]'

/** True when the touch starts somewhere that handles sideways drags itself, or could scroll left. */
function ownsSideways(target: EventTarget | null) {
  const el = target instanceof Element ? target : null
  if (!el) return false
  if (el.closest(OWN_GESTURE)) return true
  // a horizontal scroller that isn't at its start would scroll back with a rightwards swipe
  for (let n: Element | null = el; n && n !== document.body; n = n.parentElement) {
    const cs = getComputedStyle(n)
    if ((cs.overflowX === 'auto' || cs.overflowX === 'scroll') && n.scrollWidth > n.clientWidth + 1 && n.scrollLeft > 0) return true
  }
  return false
}

/**
 * Open the side menu by swiping right from anywhere on the screen (touch). The menu follows the finger and
 * opens or springs back when the finger lifts, by distance or speed. The swipe only counts once it is clearly
 * sideways, so vertical scrolling is unaffected, and never when it starts on something with its own sideways
 * gesture (swipe-to-delete rows, sliders, charts, the 3D viewer) or while a sheet is open.
 * On iPhone in Safari (not the home-screen app) the first ~20 px of the left edge belong to Safari's own Back
 * swipe; starting a little further in always reaches the menu.
 */
/** Show the menu at px from fully closed while a finger drags it (straight to the DOM: no re-render per frame). */
function dragMenu(px: number | null) {
  const d = document.querySelector<HTMLElement>('nav.drawer'), sc = document.querySelector<HTMLElement>('.drawer-scrim')
  if (!d || !sc) return
  if (px != null) {
    const w = d.getBoundingClientRect().width || 320
    d.style.transition = 'none'; d.style.transform = `translateX(${Math.round(px - w)}px)`
    sc.style.transition = 'none'; sc.style.opacity = String(Math.max(0, Math.min(1, px / w)))
    sc.style.pointerEvents = 'none'
  } else {
    d.style.transition = ''; d.style.transform = ''; sc.style.transition = ''; sc.style.opacity = ''; sc.style.pointerEvents = ''
  }
}

/**
 * Open the side menu by swiping right from anywhere on the screen, and close it by swiping left (touch).
 * The menu follows the finger and opens or springs back when the finger lifts, by distance or speed. A swipe
 * only counts once it is clearly sideways, so vertical scrolling is unaffected, and opening never starts on
 * something with its own sideways gesture (swipe-to-delete rows, sliders, charts, the 3D viewer) or while a
 * sheet is open. On iPhone in Safari (not the home-screen app) the first ~20 px of the left edge belong to
 * Safari's own Back swipe; starting a little further in always reaches the menu.
 */
export function useMenuSwipe(onOpen: () => void, onClose: () => void, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    let g: { kind: 'open' | 'close'; x: number; y: number; mode: 'wait' | 'drag' | 'off'; px: number; lastX: number; lastT: number; v: number; w: number } | null = null
    const down = (e: TouchEvent) => {
      g = null
      if (e.touches.length !== 1) return
      const t = e.touches[0]
      const open = !!document.querySelector('nav.drawer.open')
      const w = Math.min(window.innerWidth * 0.84, 320)
      if (open) { g = { kind: 'close', x: t.clientX, y: t.clientY, mode: 'wait', px: w, lastX: t.clientX, lastT: performance.now(), v: 0, w }; return }
      if (document.querySelector('[role=dialog]')) return
      if (t.clientX > window.innerWidth - 24) return // right edge: the swipe-home gesture
      if (ownsSideways(e.target)) return
      g = { kind: 'open', x: t.clientX, y: t.clientY, mode: 'wait', px: 0, lastX: t.clientX, lastT: performance.now(), v: 0, w }
    }
    const move = (e: TouchEvent) => {
      if (!g || g.mode === 'off') return
      const t = e.touches[0]
      const dx = t.clientX - g.x, dy = t.clientY - g.y
      if (g.mode === 'wait') {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return
        // decided by the first clear movement: mostly sideways in the right direction, or it's a scroll
        const sideways = Math.abs(dx) > Math.abs(dy) * 1.4
        g.mode = sideways && (g.kind === 'open' ? dx > 0 : dx < 0) ? 'drag' : 'off'
        if (g.mode === 'off') return
      }
      const now = performance.now()
      g.v = (t.clientX - g.lastX) / Math.max(1, now - g.lastT)
      g.lastX = t.clientX; g.lastT = now
      g.px = g.kind === 'open' ? Math.max(0, Math.min(g.w, dx - 10)) : Math.max(0, Math.min(g.w, g.w + dx + 10))
      dragMenu(g.px)
    }
    const up = () => {
      const st = g; g = null
      if (!st || st.mode !== 'drag') return
      if (st.kind === 'open') {
        const open = st.px > st.w * 0.35 || (st.v > 0.45 && st.px > 30)
        // let the menu take its open state first, then hand the last few pixels to its animation
        if (open) { haptic('light'); onOpen(); requestAnimationFrame(() => requestAnimationFrame(() => dragMenu(null))) }
        else dragMenu(null)
      } else {
        const close = st.px < st.w * 0.65 || st.v < -0.45
        if (close) { onClose(); requestAnimationFrame(() => requestAnimationFrame(() => dragMenu(null))) }
        else dragMenu(null)
      }
    }
    window.addEventListener('touchstart', down, { passive: true })
    window.addEventListener('touchmove', move, { passive: true })
    window.addEventListener('touchend', up, { passive: true })
    window.addEventListener('touchcancel', up, { passive: true })
    return () => { window.removeEventListener('touchstart', down); window.removeEventListener('touchmove', move); window.removeEventListener('touchend', up); window.removeEventListener('touchcancel', up) }
  }, [onOpen, onClose, enabled])
}

/** Home in one gesture from anywhere: swipe in from the right edge (touch). */
export function useHomeSwipe(goHome: () => void, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    let start: { x: number; y: number } | null = null
    const down = (e: TouchEvent) => { const t = e.touches[0]; start = t.clientX > window.innerWidth - 24 ? { x: t.clientX, y: t.clientY } : null }
    const move = (e: TouchEvent) => {
      if (!start) return
      const t = e.touches[0]
      if (start.x - t.clientX > 60 && Math.abs(t.clientY - start.y) < 40) { start = null; goHome() }
    }
    window.addEventListener('touchstart', down, { passive: true })
    window.addEventListener('touchmove', move, { passive: true })
    return () => { window.removeEventListener('touchstart', down); window.removeEventListener('touchmove', move) }
  }, [goHome, enabled])
}

/** Press and hold (450 ms) for a second action on a button: one firm haptic the moment the hold is recognised
 * (never repeated while holding, never on a short tap); the click after a hold is swallowed. */
export function useHold(onHold: () => void, enabled: boolean, ms = 450) {
  const timer = useRef<number | undefined>(undefined)
  const held = useRef(false)
  const clear = () => { window.clearTimeout(timer.current); timer.current = undefined }
  useEffect(() => clear, [])
  if (!enabled) return { held }
  return {
    held,
    onPointerDown: () => { held.current = false; clear(); timer.current = window.setTimeout(() => { held.current = true; haptic('heavy'); onHold() }, ms) },
    onPointerUp: clear, onPointerLeave: clear, onPointerCancel: clear,
    onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
  }
}
