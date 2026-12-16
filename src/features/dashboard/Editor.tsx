import { useState } from 'react'
import { Check, LayoutTemplate, Plus, RotateCcw, X } from 'lucide-react'
import { useApp } from '../../app/ctx'
import { saveSettings } from '../../db/repo'
import { DEFAULT_DASHBOARD } from '../../core/types'
import type { DashboardCard } from '../../core/prefs'
import { Sheet, SortableList, haptic } from '../../ui/kit'
import { PRESETS, WIDGET, WIDGETS, WIDGET_GROUPS } from '../labels'

/** Save a layout. Changes the user makes themselves also become their Custom preset. */
export function useDashboardLayout() {
  const { settings, prefs, setPrefs, toast } = useApp()
  const cards = settings.dashboardCards.filter(c => WIDGET.has(c.id))
  const save = async (next: DashboardCard[], preset = 'custom') => {
    await saveSettings({ dashboardCards: next })
    await setPrefs(p => ({ ...p, dashboard: { ...p.dashboard, preset, ...(preset === 'custom' ? { customLayout: next } : {}) } }))
  }
  const apply = async (id: string) => {
    const next = id === 'custom' ? prefs.dashboard.customLayout : id === 'default' ? DEFAULT_DASHBOARD : PRESETS.find(p => p.id === id)?.cards
    if (!next?.length) return
    // keep the user's own arrangement so the Custom preset can bring it back
    if ((prefs.dashboard.preset ?? 'custom') === 'custom' && id !== 'custom') await setPrefs(p => ({ ...p, dashboard: { ...p.dashboard, customLayout: cards } }))
    await saveSettings({ dashboardCards: next.map(c => ({ ...c })) })
    await setPrefs(p => ({ ...p, dashboard: { ...p.dashboard, preset: id } }))
    haptic('success')
    toast(id === 'default' ? 'Dashboard reset' : `${id === 'custom' ? 'Your custom' : PRESETS.find(p => p.id === id)?.label} layout applied`)
  }
  return { cards, save, apply, preset: prefs.dashboard.preset ?? 'custom', hasCustom: !!prefs.dashboard.customLayout?.length }
}

export function DashboardEditor() {
  const { cards, save, apply, preset, hasCustom } = useDashboardLayout()
  const [sheet, setSheet] = useState<'add' | 'layouts' | null>(null)
  const set = (id: string, patch: Partial<DashboardCard>) => void save(cards.map(c => (c.id === id ? { ...c, ...patch } : c)))
  return (
    <div className="stack fadeonly">
      <div className="grid2">
        <button className="btn" onClick={() => { haptic('light'); setSheet('add') }}><Plus size={16} /> Add widget</button>
        <button className="btn" onClick={() => { haptic('light'); setSheet('layouts') }}><LayoutTemplate size={16} /> Layouts</button>
      </div>
      <p className="small muted">Drag the handle to reorder. Untick to hide a widget, tap its size to switch between half and full width, and pick how it shows its data.</p>
      {cards.length === 0 && <p className="small muted">Your dashboard is empty. Add a widget or choose a layout.</p>}
      <SortableList label="Dashboard widgets" items={cards} keyOf={c => c.id} onChange={xs => void save(xs)} render={(c, _i, handle) => {
        const w = WIDGET.get(c.id)!
        return <>
          <input type="checkbox" className="cbx" aria-label={`Show ${w.label}`} checked={c.visible} onChange={() => { haptic('selection'); set(c.id, { visible: !c.visible }) }} />
          <span className="main grow" style={{ opacity: c.visible ? 1 : 0.5, minWidth: 0 }}>
            <span className="title">{w.label}</span>
            <span className="meta">{w.group}{c.visible ? '' : ' · hidden'}</span>
          </span>
          {w.formats && <select className="input dselect" aria-label={`Display of ${w.label}`} value={c.format ?? w.formats[0].id} onChange={e => { haptic('selection'); set(c.id, { format: e.target.value }) }}>
            {w.formats.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>}
          <button className="chip" style={{ minHeight: 30 }} aria-label={`Size of ${w.label}: ${c.size === 'half' ? 'half' : 'full'} width`} onClick={() => { haptic('selection'); set(c.id, { size: c.size === 'half' ? 'full' : 'half' }) }}>{c.size === 'half' ? 'Half' : 'Full'}</button>
          <button className="iconbtn" aria-label={`Remove ${w.label}`} onClick={() => { haptic('light'); void save(cards.filter(x => x.id !== c.id)) }}><X size={16} /></button>
          {handle}
        </>
      }} />
      {sheet === 'add' && <AddWidgetSheet cards={cards} onAdd={id => { const w = WIDGET.get(id)!; const ex = cards.find(c => c.id === id); haptic('success'); void save(ex ? cards.map(c => (c.id === id ? { ...c, visible: true } : c)) : [...cards, { id, visible: true, ...(w.size === 'half' ? { size: 'half' as const } : {}) }]) }} onClose={() => setSheet(null)} />}
      {sheet === 'layouts' && (
        <Sheet title="Layouts" onClose={() => setSheet(null)}>
          <p className="small muted">A layout replaces the widgets on your dashboard. Your own arrangement is kept under Custom.</p>
          <div className="list">
            {[...PRESETS, { id: 'custom', label: 'Custom', desc: hasCustom ? 'The layout you arranged yourself' : 'Saved when you change the layout yourself', cards: [] }].map(p => (
              <button key={p.id} className="li tap" disabled={p.id === 'custom' && !hasCustom} aria-current={preset === p.id || undefined} onClick={() => { void apply(p.id); setSheet(null) }}>
                <span className="main"><span className="title">{p.label}</span><span className="meta">{p.desc}{p.cards.length ? ` · ${p.cards.length} widgets` : ''}</span></span>
                {preset === p.id && <Check size={18} color="var(--accent)" aria-label="Current" />}
              </button>
            ))}
          </div>
          <button className="btn" onClick={() => { void apply('default'); setSheet(null) }}><RotateCcw size={16} /> Reset to default layout</button>
        </Sheet>
      )}
    </div>
  )
}

function AddWidgetSheet({ cards, onAdd, onClose }: { cards: DashboardCard[]; onAdd: (id: string) => void; onClose: () => void }) {
  return (
    <Sheet title="Add widget" onClose={onClose} full>
      {WIDGET_GROUPS.map(g => (
        <section key={g} className="stack" style={{ gap: 6 }} aria-label={`${g} widgets`}>
          <h3 className="label small muted">{g}</h3>
          <div className="list">
            {WIDGETS.filter(w => w.group === g).map(w => {
              const c = cards.find(x => x.id === w.id)
              return (
                <div key={w.id} className="li">
                  <span className="main"><span className="title">{w.label}</span><span className="meta">{w.desc}</span></span>
                  {c?.visible ? <span className="tag good">On dashboard</span>
                    : <button className="btn sm" aria-label={`${c ? 'Show' : 'Add'} ${w.label}`} onClick={() => onAdd(w.id)}>{c ? 'Show' : <><Plus size={14} /> Add</>}</button>}
                </div>
              )
            })}
          </div>
        </section>
      ))}
    </Sheet>
  )
}
