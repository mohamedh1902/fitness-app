import { useEffect, useRef, useState, type ReactNode } from 'react'
import { MoreHorizontal } from 'lucide-react'
import { Confirm, Sheet, haptic } from './kit'

export interface SwipeAction {
  label: string
  icon?: ReactNode
  tone?: 'danger' | 'accent' | 'neutral'
  onAction: () => void | Promise<void>
  /** ask first (for deletes of anything that can't simply be undone) */
  confirm?: { title: string; body?: ReactNode; button?: string }
}

// only one row is open at a time
let closeOpen: (() => void) | null = null
const ACTION_W = 76

/**
 * A list row whose actions are revealed by swiping left (touch), and also offered by long press,
 * right click, the context-menu key and a visible "more" button on wide screens.
 * A swipe only reveals the actions; nothing happens until one is tapped. Vertical scrolling is left
 * to the browser (touch-action: pan-y) and a gesture that starts vertical never becomes a swipe.
 */
export function SwipeRow({ actions, children, label, className = '', more = true }: { actions: SwipeAction[]; children: ReactNode; label: string; className?: string; /** show the desktop "more" button (off when the row has its own menu) */ more?: boolean }) {
  const [x, setX] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [menu, setMenu] = useState(false)
  const [confirm, setConfirm] = useState<SwipeAction | null>(null)
  const g = useRef<{ id: number; x0: number; y0: number; base: number; axis?: 'x' | 'y'; moved: boolean; pressed?: boolean; long?: ReturnType<typeof setTimeout> } | null>(null)
  const suppressClick = useRef(0)
  const width = actions.length * ACTION_W
  const close = () => setX(0)
  useEffect(() => () => { if (closeOpen === close) closeOpen = null })

  const run = (a: SwipeAction) => {
    setMenu(false); close()
    if (a.confirm) setConfirm(a)
    else { haptic(a.tone === 'danger' ? 'warning' : 'light'); void a.onAction() }
  }

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse') return
    g.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, base: x, moved: false }
    // long press: confirmed by a haptic tick, the menu opens when the finger lifts (opening it under the
    // finger would let the lift land on the new sheet)
    g.current.long = setTimeout(() => { if (g.current && !g.current.moved) { g.current.pressed = true; haptic('medium') } }, 500)
  }
  const onPointerMove = (e: React.PointerEvent) => {
    const s = g.current
    if (!s || s.id !== e.pointerId) return
    const dx = e.clientX - s.x0, dy = e.clientY - s.y0
    if (!s.axis) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return
      s.moved = true; clearTimeout(s.long)
      s.axis = Math.abs(dx) > Math.abs(dy) * 1.2 ? 'x' : 'y'
      if (s.axis === 'y') { g.current = null; return }
      ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
      if (closeOpen && closeOpen !== close) closeOpen()
      setDragging(true)
    }
    // rubber band past the actions, none to the right
    let nx = s.base + dx
    if (nx > 0) nx = nx / 4
    if (nx < -width) nx = -width - (-width - nx) / 4
    setX(nx)
  }
  const onPointerUp = () => {
    const s = g.current
    g.current = null
    if (!s) return
    clearTimeout(s.long)
    if (s.pressed && !s.moved) { suppressClick.current = Date.now(); setMenu(true); return }
    if (s.axis !== 'x') return
    suppressClick.current = Date.now()
    setDragging(false)
    const open = x < -width / 2.5
    setX(open ? -width : 0)
    if (open) { haptic('light'); closeOpen = close }
  }

  return (
    <div className={`swipe ${className}`} data-open={x < 0 || undefined}>
      <div className="swipe-actions" style={{ width }} aria-hidden={x === 0}>
        {actions.map(a => (
          <button key={a.label} className={`swipe-act ${a.tone ?? 'neutral'}`} tabIndex={x === 0 ? -1 : 0} onClick={() => run(a)}>{a.icon}<span>{a.label}</span></button>
        ))}
      </div>
      <div className={`swipe-body${dragging ? ' dragging' : ''}`} style={{ transform: x ? `translateX(${x}px)` : undefined }}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
        // after a long press or a swipe, stop the browser's follow-up mouse events and click: they would land on
        // the menu's backdrop (closing it) or open the row
        onTouchEnd={e => { if (Date.now() - suppressClick.current < 300) e.preventDefault() }}
        onClickCapture={e => {
          if (Date.now() - suppressClick.current < 300) { suppressClick.current = 0; e.stopPropagation(); e.preventDefault(); return }
          if (x !== 0) { e.stopPropagation(); e.preventDefault(); close() }
        }}
        onContextMenu={e => { e.preventDefault(); clearTimeout(g.current?.long); g.current = null; setMenu(true) }}>
        {children}
        {more && <button className="iconbtn swipe-more" aria-label="More actions" title={`${label}: more actions`} onClick={e => { e.stopPropagation(); setMenu(true) }}><MoreHorizontal size={18} /></button>}
      </div>
      {menu && (
        <Sheet title={label} onClose={() => setMenu(false)}>
          <div className="list">
            {actions.map(a => <button key={a.label} className={`li${a.tone === 'danger' ? ' danger' : ''}`} onClick={() => run(a)}>{a.icon}<span className="main"><span className="title">{a.label}</span></span></button>)}
          </div>
        </Sheet>
      )}
      {confirm?.confirm && <Confirm title={confirm.confirm.title} body={confirm.confirm.body} confirm={confirm.confirm.button ?? confirm.label} onConfirm={() => { haptic('warning'); void confirm.onAction() }} onClose={() => setConfirm(null)} />}
    </div>
  )
}
