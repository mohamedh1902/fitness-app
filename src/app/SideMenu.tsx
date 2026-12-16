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
  const drag = useRef<{ x: number; dx: number } | null>(null)
  const [dx, setDx] = useState(0)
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
        style={dx < 0 ? { transform: `translateX(${dx}px)`, transition: 'none' } : undefined}
        onPointerDown={e => { if (!desktop && e.pointerType !== 'mouse') drag.current = { x: e.clientX, dx: 0 } }}
        onPointerMove={e => { if (!drag.current) return; const d = Math.min(0, e.clientX - drag.current.x); drag.current.dx = d; if (d < -8) setDx(d) }}
        onPointerUp={() => { const d = drag.current?.dx ?? 0; drag.current = null; setDx(0); if (d < -70) onClose() }}
        onPointerCancel={() => { drag.current = null; setDx(0) }}>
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

/** Opens the drawer with a swipe from the left edge of the screen (touch only). */
export function useEdgeSwipe(onOpen: () => void, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    let start: { x: number; y: number } | null = null
    const down = (e: TouchEvent) => { const t = e.touches[0]; start = t.clientX < 24 ? { x: t.clientX, y: t.clientY } : null }
    const move = (e: TouchEvent) => {
      if (!start) return
      const t = e.touches[0]
      if (t.clientX - start.x > 60 && Math.abs(t.clientY - start.y) < 40) { start = null; onOpen() }
    }
    window.addEventListener('touchstart', down, { passive: true })
    window.addEventListener('touchmove', move, { passive: true })
    return () => { window.removeEventListener('touchstart', down); window.removeEventListener('touchmove', move) }
  }, [onOpen, enabled])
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

/** Press and hold (450 ms) for a second action on a button; the click after a hold is swallowed. */
export function useHold(onHold: () => void, enabled: boolean, ms = 450) {
  const timer = useRef<number | undefined>(undefined)
  const held = useRef(false)
  const clear = () => { window.clearTimeout(timer.current); timer.current = undefined }
  useEffect(() => clear, [])
  if (!enabled) return { held }
  return {
    held,
    onPointerDown: () => { held.current = false; clear(); timer.current = window.setTimeout(() => { held.current = true; onHold() }, ms) },
    onPointerUp: clear, onPointerLeave: clear, onPointerCancel: clear,
    onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
  }
}
