import { resetScrollLock } from '../ui/kit'
// Navigation feel: direction-aware page transitions, per-screen scroll memory, and preloading of
// every screen so switching never shows a loading flash.
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

const depth = (path: string) => path.split('/').filter(Boolean).length
const section = (path: string) => path.split('/').filter(Boolean)[0] ?? ''

const scrollMemory = new Map<string, number>()

/** Remembers each screen's scroll position; returning to a screen (back, or via its tab) restores it. */
function useScrollMemory(path: string, restore: boolean) {
  useLayoutEffect(() => {
    const y = restore ? scrollMemory.get(path) ?? 0 : 0
    window.scrollTo(0, y)
  }, [path, restore])
  useEffect(() => {
    let raf = 0
    const onScroll = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => scrollMemory.set(path, window.scrollY)) }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf) }
  }, [path])
}

/**
 * Wraps the routed screen. Pushing deeper slides in from the right, going back slides from the left,
 * switching tabs cross-fades. Only the entering screen animates, so nothing is rendered twice.
 */
export function RouteTransition({ children }: { children: ReactNode }) {
  const loc = useLocation()
  const type = useNavigationType()
  const prev = useRef(loc.pathname)
  const from = prev.current
  const to = loc.pathname
  let kind: 'push' | 'pop' | 'tab' | 'none' = 'none'
  if (from !== to) {
    if (section(from) !== section(to) && depth(to) <= 1) kind = 'tab'
    else if (type === 'POP' || depth(to) < depth(from)) kind = 'pop'
    else kind = 'push'
  }
  const el = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    prev.current = to
    const n = el.current
    if (!n || kind === 'none') return
    // replay the entrance animation without remounting the screen (keeps its state)
    n.classList.remove('push', 'pop', 'tab'); void n.offsetWidth; n.classList.add(kind)
  }, [to, kind])
  useScrollMemory(to, kind === 'pop' || kind === 'tab')
  // safety net: after moving to another screen with no sheet open, the page must be scrollable
  useEffect(() => { const t = setTimeout(resetScrollLock, 450); return () => clearTimeout(t) }, [to])
  return <div ref={el} className="route">{children}</div>
}

/** Warm the code for every screen once the first one is idle, so later navigation is instant. */
export function usePreload(loaders: (() => Promise<unknown>)[]) {
  useEffect(() => {
    const run = () => loaders.forEach(l => { l().catch(() => {}) })
    const w = window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }
    if (w.requestIdleCallback) w.requestIdleCallback(run, { timeout: 1500 })
    else setTimeout(run, 400)
    // loaders are module-level constants
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}
