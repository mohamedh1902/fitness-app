import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { MealLogButtonsSheet } from './widgets'
import { Check, Eye, GripVertical, LayoutTemplate, List, Minus, Plus, RotateCcw, Save, Trash2, X } from 'lucide-react'
import { useApp } from '../../app/ctx'
import type { DashboardCard } from '../../core/prefs'
import { Sheet, haptic } from '../../ui/kit'
import { PRESETS, WIDGET } from '../labels'
import { AddWidgetSheet, DashboardEditor, useDashboardLayout } from './Editor'

/**
 * Edit the dashboard where it is: the real widgets stay on screen; each gets a hide button, a size toggle,
 * a display picker and a grip to drag it to a new place in the grid. Every change saves at once.
 * Hidden widgets wait in a tray below, from which they can be shown again or removed.
 * A list view (the older editor) stays available for keyboard and screen-reader use.
 */
export function LiveDashboardEditor({ renderCell, compact }: { renderCell: (c: DashboardCard) => ReactNode; compact?: boolean }) {
  const { cards, save } = useDashboardLayout()
  const [order, setOrder] = useState(cards)
  const [sheet, setSheet] = useState<'add' | 'layouts' | null>(null)
  const [logSheet, setLogSheet] = useState<string | null>(null)
  const [listView, setListView] = useState(false)
  const [drag, setDrag] = useState<{ id: string; px: number; py: number; offX: number; offY: number } | null>(null)
  const gridRef = useRef<HTMLDivElement>(null)
  // follow saved changes (layouts, the list view) unless a drag is under way
  useEffect(() => { if (!drag) setOrder(cards) }, [cards]) // eslint-disable-line react-hooks/exhaustive-deps

  const set = (id: string, patch: Partial<DashboardCard>) => { const next = order.map(c => (c.id === id ? { ...c, ...patch } : c)); setOrder(next); void save(next) }
  const visible = order.filter(c => c.visible && WIDGET.has(c.id))
  const hidden = order.filter(c => !c.visible && WIDGET.has(c.id))

  const cellEl = (id: string) => gridRef.current?.querySelector<HTMLElement>(`[data-widget="${id}"]`) ?? null
  const onGripDown = (id: string) => (e: React.PointerEvent) => {
    e.preventDefault(); e.stopPropagation()
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    const el = cellEl(id), grid = gridRef.current
    if (!el || !grid) return
    const g = grid.getBoundingClientRect()
    setDrag({ id, px: e.clientX, py: e.clientY, offX: e.clientX - g.left - el.offsetLeft, offY: e.clientY - g.top - el.offsetTop })
    haptic('medium')
  }
  const onGripMove = (e: React.PointerEvent) => {
    if (!drag) return
    const { clientX: x, clientY: y } = e
    // which other widget is under the finger?
    const over = visible.find(c => {
      if (c.id === drag.id) return false
      const r = cellEl(c.id)?.getBoundingClientRect()
      return r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
    })
    if (over) {
      const from = order.findIndex(c => c.id === drag.id), to = order.findIndex(c => c.id === over.id)
      const next = [...order]; const [m] = next.splice(from, 1); next.splice(to, 0, m)
      setOrder(next); haptic('selection')
    }
    setDrag({ ...drag, px: x, py: y })
    // keep going past the edge of the screen
    if (y > innerHeight - 70) window.scrollBy(0, 14)
    else if (y < 90) window.scrollBy(0, -14)
  }
  const onGripUp = () => { if (!drag) return; setDrag(null); void save(order); haptic('light') }

  // the dragged widget follows the finger: its new place in the grid plus the finger's travel (measured
  // after each re-order, so it never jumps)
  useLayoutEffect(() => {
    const grid = gridRef.current
    if (!grid) return
    grid.querySelectorAll<HTMLElement>('.dcell').forEach(el => { if (el.dataset.widget !== drag?.id) el.style.transform = '' })
    if (!drag) return
    const el = cellEl(drag.id)
    if (!el) return
    const g = grid.getBoundingClientRect()
    el.style.transform = `translate(${drag.px - g.left - drag.offX - el.offsetLeft}px, ${drag.py - g.top - drag.offY - el.offsetTop}px) scale(1.03)`
  })

  if (listView) return <div className="stack">
    <div className="row between"><span className="small muted">List view</span><button className="btn sm" onClick={() => setListView(false)}><LayoutTemplate size={16} /> Back to dashboard</button></div>
    <DashboardEditor />
  </div>

  return (
    <div className="stack dash-editing">
      <div className="edit-toolbar" role="toolbar" aria-label="Dashboard editing">
        <button className="btn sm" onClick={() => { haptic('light'); setSheet('add') }}><Plus size={16} /> Add widget</button>
        <button className="btn sm" onClick={() => { haptic('light'); setSheet('layouts') }}><LayoutTemplate size={16} /> Layouts</button>
        <button className="btn sm" onClick={() => setListView(true)}><List size={16} /> List</button>
      </div>
      <p className="tiny muted">Drag the grip to move a widget. Changes save as you go.</p>
      <div ref={gridRef} className="dash grid editing" data-compact={compact || undefined} onPointerMove={onGripMove} onPointerUp={onGripUp} onPointerCancel={onGripUp}>
        {visible.map(c => {
          const w = WIDGET.get(c.id)!
          return (
            <div key={c.id} className={`dcell${drag?.id === c.id ? ' lifted' : ''}`} data-size={c.size ?? 'full'} data-widget={c.id}>
              <div className="wbody" aria-hidden>{renderCell(c)}</div>
              <div className="wctl">
                <button className="wbtn hide" aria-label={`Hide ${w.label}`} onClick={() => { haptic('light'); set(c.id, { visible: false }) }}><Minus size={16} /></button>
                <span className="wgrip" role="button" aria-label={`Move ${w.label}`} tabIndex={-1} onPointerDown={onGripDown(c.id)}><GripVertical size={18} /><span>{w.label}</span></span>
                <button className="wbtn size" aria-label={`Size of ${w.label}: ${c.size === 'half' ? 'half' : 'full'} width. Change`} onClick={() => { haptic('selection'); set(c.id, { size: c.size === 'half' ? 'full' : 'half' }) }}>{c.size === 'half' ? '½' : 'Full'}</button>
                {c.id === 'mealdiary' && <button className="wbtn size" aria-label="Log buttons on Meal diary" aria-pressed={!!c.logMeals?.length} onClick={() => { haptic('light'); setLogSheet(c.id) }}>Log</button>}
                {w.formats && <select className="wfmt" aria-label={`Display of ${w.label}`} value={c.format ?? w.formats[0].id} onChange={e => { haptic('selection'); set(c.id, { format: e.target.value }) }}>
                  {w.formats.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}
                </select>}
              </div>
            </div>
          )
        })}
        <button className="dcell add-tile" data-size="half" aria-label="Add another widget" onClick={() => setSheet('add')}><Plus size={22} /><span>Add</span></button>
      </div>
      {logSheet && (() => { const c = order.find(x => x.id === logSheet); return c ? <MealLogButtonsSheet card={c} onChange={logMeals => set(c.id, { logMeals })} onClose={() => setLogSheet(null)} /> : null })()}
      {hidden.length > 0 && <section className="stack" style={{ gap: 6 }} aria-label="Hidden widgets">
        <h3 className="label small muted">Hidden</h3>
        <div className="list">{hidden.map(c => {
          const w = WIDGET.get(c.id)!
          return <div key={c.id} className="li">
            <span className="main"><span className="title">{w.label}</span><span className="meta">{w.group}</span></span>
            <button className="btn sm" aria-label={`Show ${w.label}`} onClick={() => { haptic('success'); set(c.id, { visible: true }) }}><Eye size={14} /> Show</button>
            <button className="iconbtn" aria-label={`Remove ${w.label}`} onClick={() => { const next = order.filter(x => x.id !== c.id); setOrder(next); void save(next) }}><X size={16} /></button>
          </div>
        })}</div>
      </section>}
      {sheet === 'add' && <AddWidgetSheet cards={order} onAdd={id => { const w = WIDGET.get(id)!; const ex = order.find(c => c.id === id); haptic('success'); const next = ex ? order.map(c => (c.id === id ? { ...c, visible: true } : c)) : [...order, { id, visible: true, ...(w.size === 'half' ? { size: 'half' as const } : {}) }]; setOrder(next); void save(next) }} onClose={() => setSheet(null)} />}
      {sheet === 'layouts' && <LayoutsSheet onClose={() => setSheet(null)} />}
    </div>
  )
}

/** Presets, the user's own saved arrangements, and reset. */
export function LayoutsSheet({ onClose }: { onClose: () => void }) {
  const { prefs, setPrefs, toast } = useApp()
  const { cards, apply, preset, hasCustom, save } = useDashboardLayout()
  const saved = prefs.dashboard.saved ?? []
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  const saveAs = async () => {
    const n = name.trim() || `Layout ${saved.length + 1}`
    await setPrefs(p => ({ ...p, dashboard: { ...p.dashboard, saved: [...(p.dashboard.saved ?? []), { id: `s-${Date.now()}`, name: n, cards: cards.map(c => ({ ...c })), at: Date.now() }] } }))
    haptic('success'); toast(`Saved “${n}”`); setNaming(false); setName('')
  }
  return (
    <Sheet title="Layouts" onClose={onClose} full>
      <h3 className="label small muted">Your layouts</h3>
      {saved.length ? <div className="list">{saved.map(s => (
        <div key={s.id} className="li">
          <button className="main" style={{ background: 'none', border: 0, textAlign: 'left', padding: 0 }} onClick={async () => { await save(s.cards.map(c => ({ ...c }))); haptic('success'); toast(`“${s.name}” applied`); onClose() }}>
            <span className="title" style={{ display: 'block' }}>{s.name}</span><span className="meta" style={{ display: 'block' }}>{s.cards.filter(c => c.visible).length} widgets</span>
          </button>
          <button className="iconbtn" aria-label={`Delete layout ${s.name}`} onClick={() => setPrefs(p => ({ ...p, dashboard: { ...p.dashboard, saved: (p.dashboard.saved ?? []).filter(x => x.id !== s.id) } }))}><Trash2 size={16} /></button>
        </div>))}</div> : <p className="small muted">Save the current arrangement to switch back to it any time.</p>}
      {naming
        ? <div className="row"><input className="input grow" autoFocus aria-label="Layout name" placeholder="e.g. Cutting, Training day" value={name} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void saveAs() }} /><button className="btn primary" onClick={saveAs}><Check size={16} /> Save</button></div>
        : <button className="btn" onClick={() => setNaming(true)}><Save size={16} /> Save current layout</button>}
      <h3 className="label small muted">Ready-made</h3>
      <div className="list">
        {[...PRESETS, { id: 'custom', label: 'Custom', desc: hasCustom ? 'The layout you arranged yourself' : 'Saved when you change the layout yourself', cards: [] }].map(p => (
          <button key={p.id} className="li tap" disabled={p.id === 'custom' && !hasCustom} aria-current={preset === p.id || undefined} onClick={() => { void apply(p.id); onClose() }}>
            <span className="main"><span className="title">{p.label}</span><span className="meta">{p.desc}{p.cards.length ? ` · ${p.cards.length} widgets` : ''}</span></span>
            {preset === p.id && <Check size={18} color="var(--accent)" aria-label="Current" />}
          </button>
        ))}
      </div>
      <button className="btn" onClick={() => { void apply('default'); onClose() }}><RotateCcw size={16} /> Reset to default layout</button>
    </Sheet>
  )
}
