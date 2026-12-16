import { cloneElement, isValidElement, useEffect, useId, useRef, useState, type CSSProperties, type ReactElement, type ReactNode } from 'react'
import { ChevronDown, ChevronUp, GripVertical, X } from 'lucide-react'

import { haptic } from '../services/haptics'
export { haptic }

// Page scroll is locked while any sheet is open. Counted, so one sheet closing while another opens can't
// leave the page locked or unlocked by mistake; resetScrollLock() is a safety net on navigation.
let locks = 0
function lockScroll(d: 1 | -1) {
  locks = Math.max(0, locks + d)
  document.documentElement.classList.toggle('scroll-locked', locks > 0)
}
export function resetScrollLock() {
  if (!document.querySelector('[role=dialog]')) { locks = 0; document.documentElement.classList.remove('scroll-locked') }
}

// One sheet replacing another (quick add -> log weight): no slide-down/slide-up, the new one takes its place.
let swapAt = 0
export function sheetSwap() { swapAt = performance.now() }
const swapping = () => performance.now() - swapAt < 250

export function Sheet({ title, onClose, children, full, footer, actions }: { title: ReactNode; onClose: () => void; children: ReactNode; full?: boolean; footer?: ReactNode; actions?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const id = useId()
  const [swapIn] = useState(swapping)
  // Keep the latest onClose without re-running the mount effect: callers pass inline arrows, and
  // re-running it on every render would steal focus back to the first field while typing.
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const node = ref.current
    const prev = document.activeElement as HTMLElement | null
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      // only the top-most sheet closes
      const sheets = document.querySelectorAll('[role=dialog]')
      if (sheets[sheets.length - 1] === ref.current) close.current()
    }
    document.addEventListener('keydown', onKey)
    const t = setTimeout(() => {
      // never take focus from a field the user (or autofill) is already in
      if (ref.current && ref.current.contains(document.activeElement)) return
      ref.current?.querySelector<HTMLElement>('[autofocus], input, button:not(.iconbtn)')?.focus({ preventScroll: true })
    }, 50)
    lockScroll(+1)
    return () => {
      document.removeEventListener('keydown', onKey); clearTimeout(t)
      // Exit animation: React has already removed the sheet, so animate a lifeless copy out.
      const scrim = node?.parentElement
      if (scrim && !swapping() && document.documentElement.dataset.motion !== 'off' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const ghost = scrim.cloneNode(true) as HTMLElement
        ghost.classList.add('closing'); ghost.setAttribute('aria-hidden', 'true'); ghost.querySelector('[role=dialog]')?.removeAttribute('role')
        ghost.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'))
        document.body.appendChild(ghost)
        setTimeout(() => ghost.remove(), 320)
      }
      lockScroll(-1)
      prev?.focus?.({ preventScroll: true })
    }
 }, [])
  // Swipe down on the handle or header to dismiss, like an iOS sheet.
  const start = useRef<{ y: number; t: number; dy: number } | null>(null)
  const drag = {
    onPointerDown: (e: React.PointerEvent) => {
      if ((e.target as HTMLElement).closest('button, input, select, a')) return
      start.current = { y: e.clientY, t: performance.now(), dy: 0 }
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
      ref.current?.classList.add('dragging'); ref.current?.classList.remove('settle')
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (!start.current || !ref.current) return
      const dy = Math.max(0, e.clientY - start.current.y)
      start.current.dy = dy
      ref.current.style.transform = `translateY(${dy}px)`
    },
    onPointerUp: () => {
      const st = start.current; start.current = null
      const el = ref.current
      if (!st || !el) return
      el.classList.remove('dragging')
      const v = st.dy / Math.max(1, performance.now() - st.t)
      if (st.dy > 120 || (st.dy > 30 && v > 0.6)) { haptic('light'); close.current() }
      else { el.classList.add('settle'); el.style.transform = '' }
    },
    onPointerCancel: () => { start.current = null; if (ref.current) { ref.current.classList.remove('dragging'); ref.current.style.transform = '' } },
  }
  return (
    <div className={`scrim${swapIn ? ' swap' : ''}`} onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className={`sheet${full ? ' full' : ''}`} role="dialog" aria-modal="true" aria-labelledby={id} ref={ref}>
        <div className="grabber" aria-hidden {...drag}><i style={{ width: 36, height: 5, borderRadius: 3, background: 'var(--line2)', display: 'block' }} /></div>
        <div className="sheethead" {...drag}>
          <h2 id={id}>{title}</h2>
          {actions}
          <button className="iconbtn" aria-label="Close" onClick={onClose}><X size={22} /></button>
        </div>
        <div className="sheetbody">{children}</div>
        {footer && <div style={{ padding: '8px 16px 12px', borderTop: '1px solid var(--line)' }}>{footer}</div>}
      </div>
    </div>
  )
}

export function Confirm({ title, body, confirm = 'Delete', onConfirm, onClose, danger = true }: { title: string; body?: ReactNode; confirm?: string; onConfirm: () => void; onClose: () => void; danger?: boolean }) {
  return (
    <Sheet title={title} onClose={onClose}>
      {body && <p className="muted">{body}</p>}
      <div className="grid2">
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className={`btn ${danger ? 'danger' : 'primary'}`} data-haptic={danger ? undefined : ''} style={danger ? { background: 'color-mix(in srgb, var(--bad) 14%, var(--card))' } : undefined} onClick={() => { onConfirm(); onClose() }}>{confirm}</button>
      </div>
    </Sheet>
  )
}

export function Ring({ value, max, size = 120, stroke = 11, color = 'var(--accent)', children, label }: { value: number; max: number; size?: number; stroke?: number; color?: string; children?: ReactNode; label?: string }) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const pct = max > 0 ? Math.min(value / max, 1) : 0
  const over = max > 0 && value > max * 1.02
  return (
    <div className="ring" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--card2)" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={over ? 'var(--bad)' : color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct)} />
      </svg>
      <div className="lbl">{children}</div>
    </div>
  )
}

export function Bar({ value, max, color, label }: { value: number; max: number; color?: string; label?: string }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0
  return (
    <div className={`bar${max > 0 && value > max * 1.05 ? ' over' : ''}`} role="progressbar" aria-label={label} aria-valuenow={Math.round(value)} aria-valuemax={Math.round(max)} aria-valuemin={0}>
      <i style={{ width: `${pct}%`, ['--c' as string]: color }} />
    </div>
  )
}

export function MacroBar({ name, value, target, color, unit = 'g' }: { name: string; value: number; target: number; color: string; unit?: string }) {
  const left = target - value
  return (
    <div className="macro">
      <div className="top"><b>{name}</b><span className="num muted">{Math.round(value)} / {Math.round(target)} {unit}</span></div>
      <Bar value={value} max={target} color={color} label={`${name} ${Math.round(value)} of ${Math.round(target)} ${unit}`} />
      <span className="tiny faint num">{left >= 0 ? `${Math.round(left)} ${unit} left` : `${Math.round(-left)} ${unit} over`}</span>
    </div>
  )
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; label?: string }) {
  return (
    <div className="seg" role="group" aria-label={label} data-none={options.findIndex(o => o.value === value) < 0 ? '' : undefined}
      style={{ '--n': options.length, '--i': Math.max(0, options.findIndex(o => o.value === value)) } as CSSProperties}>
      {options.map(o => <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => { if (o.value !== value) haptic('selection'); onChange(o.value) }}>{o.label}</button>)}
    </div>
  )
}

export function Chips<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; label?: string }) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {options.map(o => <button key={o.value} type="button" className="chip" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>)}
    </div>
  )
}

/** Numeric input that keeps the user's text while typing and reports parsed numbers. */
export function NumInput({ value, onChange, suffix, label, min, max, step = 'any', placeholder, id, autoFocus, ariaLabel }: { value: number | undefined; onChange: (v: number | undefined) => void; suffix?: string; label?: string; min?: number; max?: number; step?: string | number; placeholder?: string; id?: string; autoFocus?: boolean; ariaLabel?: string }) {
  const [text, setText] = useState(value == null || Number.isNaN(value) ? '' : String(value))
  const last = useRef(value)
  useEffect(() => {
    if (value !== last.current) { setText(value == null || Number.isNaN(value) ? '' : String(value)); last.current = value }
  }, [value])
  const input = (
    <div className="inputwrap">
      <input id={id} className="input num" inputMode="decimal" type="text" value={text} placeholder={placeholder} autoFocus={autoFocus} aria-label={ariaLabel ?? label}
        onChange={e => {
          const t = e.target.value.replace(',', '.')
          if (!/^-?\d*\.?\d*$/.test(t)) return
          setText(t)
          const n = t === '' || t === '-' || t === '.' ? undefined : parseFloat(t)
          const ok = n == null || ((min == null || n >= min) && (max == null || n <= max))
          last.current = ok ? n : undefined
          onChange(ok ? n : undefined)
        }} data-step={step} />
      {suffix && <span className="suffix">{suffix}</span>}
    </div>
  )
  if (!label) return input
  return <label className="field"><span>{label}</span>{input}</label>
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  // A <label> wrapping a button group would name the first button after the field, so groups get a
  // labelled container instead.
  if (isValidElement(children) && (children.type === Seg || children.type === Chips)) {
    const el = children as ReactElement<{ label?: string }>
    return <div className="field"><span aria-hidden>{label}</span>{cloneElement(el, { label: el.props.label ?? label })}{hint && <small className="faint small">{hint}</small>}</div>
  }
  return <label className="field"><span>{label}</span>{children}{hint && <small className="faint small">{hint}</small>}</label>
}

export function Empty({ icon, title, body, action }: { icon?: ReactNode; title: string; body?: ReactNode; action?: ReactNode }) {
  return <div className="empty">{icon}<h3 style={{ color: 'var(--ink)' }}>{title}</h3>{body && <p className="small">{body}</p>}{action}</div>
}

export function Scale5({ value, onChange, labels, label }: { value?: number; onChange: (v: number | undefined) => void; labels?: [string, string]; label: string }) {
  return (
    <div className="stack" role="group" aria-label={label}>
      <div className="row between"><b className="small">{label}</b>{labels && <span className="tiny faint">{labels[0]} → {labels[1]}</span>}</div>
      <div className="scale5">{[1, 2, 3, 4, 5].map(n => <button key={n} type="button" aria-pressed={value === n} aria-label={`${label} ${n} of 5`} onClick={() => { haptic(); onChange(value === n ? undefined : n) }}>{n}</button>)}</div>
    </div>
  )
}

/** Placeholder shaped like a typical screen, shown while a screen's code or data arrives. */
export function PageSkeleton() {
  return (
    <div className="page" aria-busy="true" aria-label="Loading">
      <div className="sk line" style={{ width: '45%', height: 28, marginTop: 6 }} />
      <div className="sk" style={{ height: 150 }} />
      <div className="sk" style={{ height: 96 }} />
      <div className="sk" style={{ height: 96 }} />
    </div>
  )
}

export function Loading({ label = 'Loading' }: { label?: string }) {
  return <div className="empty" role="status" aria-live="polite"><span className="small">{label}…</span></div>
}

/** iOS-style switch. Plays a selection haptic on change. */
export function Toggle({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: ReactNode; disabled?: boolean }) {
  const id = useId()
  return (
    <div className="toggle-row">
      <div className="grow"><label htmlFor={id} className="title">{label}</label>{hint && <div className="tiny muted">{hint}</div>}</div>
      <button id={id} type="button" role="switch" aria-checked={checked} disabled={disabled} className="switch" onClick={() => { haptic('selection'); onChange(!checked) }}><i /></button>
    </div>
  )
}

/** Range slider with a haptic tick at each step. */
export function Slider({ value, min, max, step, onChange, label, format }: { value: number; min: number; max: number; step: number; onChange: (v: number) => void; label: string; format?: (v: number) => string }) {
  const last = useRef(value)
  return (
    <label className="field">
      <span className="row between"><span>{label}</span><span className="num muted">{format ? format(value) : value}</span></span>
      <input type="range" className="slider" min={min} max={max} step={step} value={value} aria-label={label}
        style={{ '--p': `${((value - min) / (max - min)) * 100}%` } as CSSProperties}
        onChange={e => { const v = Number(e.target.value); if (v !== last.current) { last.current = v; haptic('selection') } onChange(v) }} />
    </label>
  )
}

/**
 * A list the user can reorder by dragging the handle (touch or mouse), or with the move buttons
 * (keyboard and screen readers). Calls onChange with the new order when a drag ends.
 */
export function SortableList<T>({ items, keyOf, render, onChange, label }: { items: T[]; keyOf: (t: T) => string; render: (t: T, i: number, handle: ReactNode) => ReactNode; onChange: (items: T[]) => void; label: string }) {
  const [drag, setDrag] = useState<{ from: number; over: number; dy: number } | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const startY = useRef(0)
  const rowH = useRef(56)
  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= items.length) return
    const xs = [...items]; const [x] = xs.splice(from, 1); xs.splice(to, 0, x); onChange(xs); haptic('selection')
  }
  const onDown = (i: number) => (e: React.PointerEvent) => {
    e.preventDefault()
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    const row = (e.currentTarget as HTMLElement).closest('[data-sort-row]') as HTMLElement | null
    rowH.current = row?.offsetHeight || 56
    startY.current = e.clientY
    setDrag({ from: i, over: i, dy: 0 }); haptic('light')
  }
  const onMove = (e: React.PointerEvent) => {
    if (!drag) return
    const dy = e.clientY - startY.current
    const over = Math.max(0, Math.min(items.length - 1, drag.from + Math.round(dy / rowH.current)))
    if (over !== drag.over) haptic('selection')
    setDrag({ ...drag, dy, over })
  }
  const onUp = () => { if (drag) { const { from, over } = drag; setDrag(null); if (from !== over) move(from, over) } }
  return (
    <div className="list sortable" ref={listRef} aria-label={label} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => setDrag(null)}>
      {items.map((t, i) => {
        let shift = 0
        if (drag && i !== drag.from) {
          if (drag.from < drag.over && i > drag.from && i <= drag.over) shift = -rowH.current
          if (drag.from > drag.over && i < drag.from && i >= drag.over) shift = rowH.current
        }
        const style: CSSProperties = drag?.from === i ? { transform: `translateY(${drag.dy}px)`, zIndex: 2, position: 'relative', boxShadow: '0 8px 24px rgba(0,0,0,.18)', background: 'var(--card)' } : { transform: shift ? `translateY(${shift}px)` : undefined, transition: drag ? 'transform .18s ease' : undefined }
        const handle = (
          <span className="row" style={{ gap: 0 }}>
            <button type="button" className="iconbtn sr-only-focusable" aria-label={`Move ${i + 1} up`} disabled={i === 0} onClick={() => move(i, i - 1)}><ChevronUp size={16} /></button>
            <button type="button" className="iconbtn sr-only-focusable" aria-label={`Move ${i + 1} down`} disabled={i === items.length - 1} onClick={() => move(i, i + 1)}><ChevronDown size={16} /></button>
            <span className="draghandle" aria-hidden onPointerDown={onDown(i)}><GripVertical size={18} /></span>
          </span>
        )
        return <div key={keyOf(t)} data-sort-row className="sortrow" style={style}>{render(t, i, handle)}</div>
      })}
    </div>
  )
}
