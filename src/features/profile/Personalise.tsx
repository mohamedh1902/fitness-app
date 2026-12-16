import { useMemo, useState, type ReactNode } from 'react'
import { Route, Routes, useNavigate } from 'react-router-dom'
import { BarChart3, ChevronLeft, ChevronRight, Dumbbell, LayoutGrid, Navigation, Palette, RotateCcw, Utensils } from 'lucide-react'
import { useApp } from '../../app/ctx'
import { saveProfile, saveSettings } from '../../db/repo'
import { DEFAULT_DASHBOARD } from '../../core/types'
import { PALETTES, contrast, defaultPrefs, hexToRgb, themeVars, type MacroKey, type NutrientKey, type Prefs, type QuickActionId, type TabId } from '../../core/prefs'
import { Confirm, Field, Seg, Slider, SortableList, Toggle, haptic } from '../../ui/kit'
import { detectHaptics } from '../../services/haptics'
import { QUICK_ACTIONS } from '../QuickActions'
import { CARD_LABEL } from '../labels'

const TAB_LABEL: Record<TabId, string> = { home: 'Today', food: 'Food', workout: 'Train', progress: 'Progress', profile: 'You' }
const NUTRIENT_LABEL: Record<NutrientKey, string> = { kcal: 'Calories', protein: 'Protein', carbs: 'Carbs', fat: 'Fat', fibre: 'Fibre', sugar: 'Sugars', satFat: 'Saturates', salt: 'Salt' }
const MACRO_LABEL: Record<MacroKey, string> = { protein: 'Protein', carbs: 'Carbs', fat: 'Fat' }

export default function Personalise() {
  return (
    <Routes>
      <Route index element={<Index />} />
      <Route path="appearance" element={<Appearance />} />
      <Route path="dashboard" element={<Dashboard />} />
      <Route path="navigation" element={<Nav />} />
      <Route path="workout" element={<WorkoutPrefs />} />
      <Route path="nutrition" element={<NutritionPrefs />} />
      <Route path="charts" element={<ChartPrefs />} />
    </Routes>
  )
}

function Head({ title, back = '/profile/personalise' }: { title: string; back?: string }) {
  const nav = useNavigate()
  return <header className="pagehead"><button className="iconbtn" aria-label="Back" onClick={() => nav(back)}><ChevronLeft /></button><h2 className="grow">{title}</h2></header>
}
const Section = ({ title, children, note }: { title: string; children: ReactNode; note?: ReactNode }) => (
  <section style={{ display: 'grid', gap: 8 }}>
    <div className="section-title">{title}</div>
    {children}
    {note && <p className="tiny muted" style={{ padding: '0 4px' }}>{note}</p>}
  </section>
)

/** Update one group of preferences. */
function usePref<K extends keyof Prefs>(k: K): [Prefs[K], (patch: Partial<Prefs[K]>) => void] {
  const { prefs, setPrefs } = useApp()
  return [prefs[k], patch => { void setPrefs(p => ({ ...p, [k]: { ...p[k], ...patch } })) }]
}

function Index() {
  const nav = useNavigate()
  const { prefs, setPrefs, toast } = useApp()
  const [reset, setReset] = useState(false)
  const pal = PALETTES.find(p => p.id === prefs.appearance.palette)
  const items = [
    { to: 'appearance', icon: <Palette size={18} />, title: 'Appearance', meta: `${{ system: 'Automatic', light: 'Light', dark: 'Dark' }[prefs.appearance.theme]} · ${pal?.name ?? 'Custom colour'} · text ${Math.round(prefs.appearance.fontScale * 100)}%` },
    { to: 'dashboard', icon: <LayoutGrid size={18} />, title: 'Today dashboard', meta: 'Widgets, order, size, layout' },
    { to: 'navigation', icon: <Navigation size={18} />, title: 'Navigation and shortcuts', meta: 'Start page, tabs, quick add' },
    { to: 'workout', icon: <Dumbbell size={18} />, title: 'Workouts', meta: 'Rest, reps, logging layout, timer' },
    { to: 'nutrition', icon: <Utensils size={18} />, title: 'Nutrition', meta: 'Macros, meals, diary layout' },
    { to: 'charts', icon: <BarChart3 size={18} />, title: 'Charts', meta: 'Ranges, trend lines, comparisons' },
  ]
  return (
    <div className="page">
      <Head title="Personalise" back="/profile" />
      <div className="list">{items.map(i => <button key={i.to} className="li" onClick={() => nav(i.to)}><span className="icon-badge">{i.icon}</span><span className="main"><span className="title">{i.title}</span><span className="meta">{i.meta}</span></span><ChevronRight size={18} className="faint" /></button>)}</div>
      <p className="tiny muted">Preferences are saved on this device straight away and included in your data export.</p>
      <button className="btn" onClick={() => setReset(true)}><RotateCcw size={16} /> Reset all personalisation</button>
      {reset && <Confirm title="Reset personalisation?" body="Look, layout and behaviour go back to defaults. Your logs, targets and units are not touched." confirm="Reset" onConfirm={async () => { await setPrefs(() => defaultPrefs()); await saveSettings({ dashboardCards: DEFAULT_DASHBOARD.map(c => ({ ...c })) }); toast('Personalisation reset') }} onClose={() => setReset(false)} />}
    </div>
  )
}

// ---- appearance ---------------------------------------------------------------------------

function Preview({ a, scheme }: { a: Prefs['appearance']; scheme: 'light' | 'dark' }) {
  const v = themeVars(a, scheme)
  return (
    <div style={{ background: v['--bg'], borderRadius: 14, padding: 10, display: 'grid', gap: 8, border: '1px solid var(--line)' }} aria-hidden>
      <div style={{ background: v['--card'], borderRadius: 10, padding: 10, display: 'grid', gap: 6, color: scheme === 'dark' ? '#f2f3f5' : '#111216' }}>
        <b style={{ fontSize: 13 }}>{scheme === 'dark' ? 'Dark' : 'Light'}</b>
        <div style={{ height: 6, borderRadius: 3, background: v['--card2'] }}><div style={{ width: '62%', height: '100%', borderRadius: 3, background: v['--accent'] }} /></div>
        <span style={{ background: v['--accent'], color: v['--accent-ink'], borderRadius: 8, padding: '4px 8px', fontSize: 12, fontWeight: 650, justifySelf: 'start' }}>Button</span>
      </div>
    </div>
  )
}

function Appearance() {
  const [a, set] = usePref('appearance')
  const { profile } = useApp()
  const [hex, setHex] = useState(a.customAccent)
  const hap = useMemo(() => detectHaptics(), [])
  const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
  const hexOk = !!hexToRgb(hex)
  const setTheme = (theme: Prefs['appearance']['theme']) => { set({ theme }); void saveProfile({ ...profile, theme }) }
  return (
    <div className="page">
      <Head title="Appearance" />
      <Section title="Mode">
        <Seg value={a.theme} onChange={setTheme} label="Colour mode" options={[{ value: 'system', label: 'Automatic' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
      </Section>
      <Section title="Colour palette" note="Accent colours are adjusted where needed so buttons and text stay readable (WCAG contrast).">
        <div className="swatches">
          {PALETTES.map(p => (
            <button key={p.id} className="swatch" aria-pressed={a.palette === p.id} onClick={() => { haptic('selection'); set({ palette: p.id }) }}>
              <span className="chip-preview"><i style={{ background: p.light }} /><i style={{ background: p.dark }} /></span>{p.name}
            </button>
          ))}
          <button className="swatch" aria-pressed={a.palette === 'custom'} onClick={() => { haptic('selection'); set({ palette: 'custom' }) }}>
            <span className="chip-preview"><i style={{ background: a.customAccent }} /><i style={{ background: 'conic-gradient(red, yellow, lime, aqua, blue, magenta, red)' }} /></span>Custom
          </button>
        </div>
      </Section>
      {a.palette === 'custom' && <div className="card">
        <div className="row">
          <input type="color" aria-label="Pick accent colour" value={hexOk ? (hex.length === 4 ? '#' + hex.slice(1).split('').map(c => c + c).join('') : hex) : '#5b5bd6'} onChange={e => { setHex(e.target.value); set({ customAccent: e.target.value }) }} style={{ width: 52, height: 44, border: 0, background: 'none', padding: 0 }} />
          <Field label="HEX"><input className="input num" value={hex} maxLength={7} onChange={e => { const v = e.target.value.startsWith('#') ? e.target.value : '#' + e.target.value; setHex(v); if (hexToRgb(v)) set({ customAccent: v }) }} /></Field>
        </div>
        {!hexOk && <p className="err">Enter a colour like #1e88e5</p>}
        {hexOk && contrast(hex, '#ffffff') < 3 && <p className="tiny muted">This colour is light, so it's darkened slightly on white cards to keep 3:1 contrast.</p>}
        <Field label="Background tone"><Seg value={a.surface} onChange={v => set({ surface: v })} options={[{ value: 'neutral', label: 'Neutral' }, { value: 'cool', label: 'Cool' }, { value: 'warm', label: 'Warm' }, { value: 'deep', label: 'Deep' }]} /></Field>
      </div>}
      <div className="grid2"><Preview a={a} scheme="light" /><Preview a={a} scheme="dark" /></div>

      <Section title="Text and layout">
        <div className="card">
          <Slider label="Text size" min={0.85} max={1.3} step={0.05} value={a.fontScale} onChange={v => set({ fontScale: Math.round(v * 100) / 100 })} format={v => `${Math.round(v * 100)}%`} />
          <p style={{ fontSize: `calc(16px * ${a.fontScale})` }}>The quick brown fox logged 32 g of protein.</p>
          <Field label="Spacing"><Seg value={a.density} onChange={v => set({ density: v })} options={[{ value: 'comfortable', label: 'Comfortable' }, { value: 'compact', label: 'Compact' }]} /></Field>
          <Field label="Cards"><Seg value={a.cardStyle} onChange={v => set({ cardStyle: v })} options={[{ value: 'rounded', label: 'Rounded' }, { value: 'soft', label: 'Soft' }, { value: 'minimal', label: 'Minimal' }]} /></Field>
        </div>
      </Section>
      <Section title="Motion" note={reduced ? 'Your device asks apps to reduce motion, so animations stay off whatever you choose here.' : 'Subtle keeps transitions but makes them shorter and smaller.'}>
        <Seg value={a.motion} onChange={v => set({ motion: v })} label="Animation" options={[{ value: 'full', label: 'Full' }, { value: 'subtle', label: 'Subtle' }, { value: 'off', label: 'Off' }]} />
      </Section>
      <Section title="Haptic feedback" note={hap.note}>
        <Seg value={a.haptics} onChange={v => set({ haptics: v })} label="Haptic strength" options={[{ value: 'off', label: 'Off' }, { value: 'light', label: 'Light' }, { value: 'normal', label: 'Normal' }, { value: 'strong', label: 'Strong' }]} />
        <div className="row">
          <span className={`tag ${hap.support === 'none' ? 'warn' : 'accent'}`}>{{ native: 'Native haptics', vibration: 'Vibration supported', 'ios-switch': 'iPhone tap haptic', none: 'Not available here' }[hap.support]}</span>
          <button className="btn sm" disabled={hap.support === 'none' || a.haptics === 'off'} onClick={() => haptic('success')}>Test</button>
          <button className="btn sm" disabled={hap.support === 'none' || a.haptics === 'off'} onClick={() => haptic('selection')}>Test light</button>
        </div>
      </Section>
    </div>
  )
}

// ---- dashboard ----------------------------------------------------------------------------

function Dashboard() {
  const { settings } = useApp()
  const [d, set] = usePref('dashboard')
  const cards = settings.dashboardCards
  const save = (c: typeof cards) => saveSettings({ dashboardCards: c })
  return (
    <div className="page">
      <Head title="Today dashboard" />
      <Field label="Arrangement"><Seg value={d.layout} onChange={v => set({ layout: v })} options={[{ value: 'stack', label: 'One column' }, { value: 'grid', label: 'Two-column grid' }]} /></Field>
      <div className="list">
        <Toggle label="Compact cards" hint="Less detail, more on screen" checked={d.compact} onChange={v => set({ compact: v })} />
        <Toggle label="Shortcut buttons" hint="A row of your quick actions at the top" checked={d.showShortcuts} onChange={v => set({ showShortcuts: v })} />
      </div>
      <Section title="Widgets" note="Drag the handle to reorder. In the grid arrangement, half-width widgets sit side by side. You can also tap Edit on the Today screen.">
        <SortableList label="Dashboard widgets" items={cards} keyOf={c => c.id} onChange={save} render={(c, _i, handle) => (
          <>
            <input type="checkbox" className="cbx" aria-label={`Show ${CARD_LABEL[c.id] ?? c.id}`} checked={c.visible} onChange={() => { haptic('selection'); void save(cards.map(x => (x.id === c.id ? { ...x, visible: !x.visible } : x))) }} />
            <span className="main grow" style={{ opacity: c.visible ? 1 : 0.5 }}><span className="title">{CARD_LABEL[c.id] ?? c.id}</span></span>
            {d.layout === 'grid' && <button className="chip" style={{ minHeight: 30 }} aria-label={`Size of ${CARD_LABEL[c.id]}`} onClick={() => { haptic('selection'); void save(cards.map(x => (x.id === c.id ? { ...x, size: x.size === 'half' ? 'full' : 'half' } : x))) }}>{c.size === 'half' ? 'Half' : 'Full'}</button>}
            {handle}
          </>
        )} />
      </Section>
      <button className="btn" onClick={() => { void save(DEFAULT_DASHBOARD.map(c => ({ ...c }))); set({ layout: 'stack', compact: false, showShortcuts: true }) }}><RotateCcw size={16} /> Reset to default layout</button>
    </div>
  )
}

// ---- navigation ---------------------------------------------------------------------------

function Nav() {
  const [n, set] = usePref('navigation')
  const [d, setD] = usePref('dashboard')
  const allQa = Object.keys(QUICK_ACTIONS) as QuickActionId[]
  return (
    <div className="page">
      <Head title="Navigation and shortcuts" />
      <Field label="Open the app on"><select className="input" value={n.startPage} onChange={e => set({ startPage: e.target.value as TabId })}>{n.tabOrder.filter(t => !n.hiddenTabs.includes(t)).map(t => <option key={t} value={t}>{TAB_LABEL[t]}</option>)}</select></Field>
      <Section title="Tab bar" note="Today and You always stay visible. The + button for quick add sits in the middle.">
        <SortableList label="Tab order" items={n.tabOrder} keyOf={t => t} onChange={xs => set({ tabOrder: xs })} render={(t, _i, handle) => (
          <>
            <input type="checkbox" className="cbx" aria-label={`Show ${TAB_LABEL[t]} tab`} disabled={t === 'home' || t === 'profile'} checked={!n.hiddenTabs.includes(t)} onChange={() => { haptic('selection'); set({ hiddenTabs: n.hiddenTabs.includes(t) ? n.hiddenTabs.filter(x => x !== t) : [...n.hiddenTabs, t], startPage: n.startPage === t ? 'home' : n.startPage }) }} />
            <span className="main grow"><span className="title">{TAB_LABEL[t]}</span></span>{handle}
          </>
        )} />
      </Section>
      <Section title="Quick add (+) actions" note="Ticked actions are pinned first, in this order.">
        <SortableList label="Quick add actions" items={[...n.fabActions, ...allQa.filter(q => !n.fabActions.includes(q))]} keyOf={q => q}
          onChange={xs => set({ fabActions: xs.filter(x => n.fabActions.includes(x)) })} render={(q, _i, handle) => (
            <>
              <input type="checkbox" className="cbx" aria-label={`Pin ${QUICK_ACTIONS[q].label}`} checked={n.fabActions.includes(q)} onChange={() => { haptic('selection'); set({ fabActions: n.fabActions.includes(q) ? n.fabActions.filter(x => x !== q) : [...n.fabActions, q] }) }} />
              <span className="icon-badge" style={{ width: 30, height: 30 }}>{QUICK_ACTIONS[q].icon}</span>
              <span className="main grow"><span className="title">{QUICK_ACTIONS[q].label}</span></span>{handle}
            </>
          )} />
      </Section>
      <Section title="Coach button" note="The floating button moves out of the way while you scroll. With it off, open the coach from Quick add (+) or a Today shortcut.">
        <Toggle checked={n.coachButton !== false} onChange={v => set({ coachButton: v })} label="Show the floating coach button" />
      </Section>
      <Section title="Today shortcuts" note="Up to four buttons at the top of Today.">
        <div className="chips wrap">{allQa.map(q => <button key={q} className="chip" aria-pressed={d.shortcuts.includes(q)} onClick={() => { haptic('selection'); setD({ shortcuts: d.shortcuts.includes(q) ? d.shortcuts.filter(x => x !== q) : [...d.shortcuts, q].slice(-4) }) }}>{QUICK_ACTIONS[q].label}</button>)}</div>
      </Section>
    </div>
  )
}

// ---- workout ------------------------------------------------------------------------------

function WorkoutPrefs() {
  const [w, set] = usePref('workout')
  const { profile } = useApp()
  const fmt = (s: number) => (s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}s`)
  return (
    <div className="page">
      <Head title="Workouts" />
      <div className="card">
        <Slider label="Default rest between sets" min={30} max={300} step={15} value={w.defaultRestSec} onChange={v => set({ defaultRestSec: v })} format={fmt} />
        <p className="tiny muted">Used for new and custom exercises. Built-in exercises have their own suggested rest, which you can still change per exercise.</p>
        <div className="grid2">
          <Slider label="Rep range from" min={1} max={30} step={1} value={w.repMin} onChange={v => set({ repMin: Math.min(v, w.repMax) })} />
          <Slider label="to" min={1} max={30} step={1} value={w.repMax} onChange={v => set({ repMax: Math.max(v, w.repMin) })} />
        </div>
        <Field label="Weight unit for lifting"><Seg value={profile.units.weight === 'kg' ? 'kg' : 'lb'} onChange={v => saveProfile({ ...profile, units: { ...profile.units, weight: v === 'kg' ? 'kg' : profile.units.weight === 'st' ? 'st' : 'lb' } })} options={[{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }]} /></Field>
      </div>
      <Section title="Logging">
        <Field label="Layout"><Seg value={w.layout} onChange={v => set({ layout: v })} options={[{ value: 'comfortable', label: 'Comfortable' }, { value: 'compact', label: 'Compact' }]} /></Field>
        <Field label="Effort rating"><Seg value={w.effort} onChange={v => set({ effort: v })} options={[{ value: 'none', label: 'None' }, { value: 'rir', label: 'RIR' }, { value: 'rpe', label: 'RPE' }]} /></Field>
        <div className="list">
          <Toggle label="Show previous performance" hint="Last session's weight × reps beside each set" checked={w.showPrevious} onChange={v => set({ showPrevious: v })} />
          <Toggle label="Show warm-up sets" checked={w.showWarmups} onChange={v => set({ showWarmups: v })} />
          <Toggle label="Exercise pictures" hint="Movement illustration on each exercise" checked={w.showImages} onChange={v => set({ showImages: v })} />
        </div>
      </Section>
      <Section title="Rest timer">
        <div className="list">
          <Toggle label="Start automatically" hint="When you tick a set" checked={w.autoRest} onChange={v => set({ autoRest: v })} />
          <Toggle label="Sound when rest ends" checked={w.timerSound} onChange={v => set({ timerSound: v })} />
          <Toggle label="Haptic when rest ends" checked={w.timerHaptic} onChange={v => set({ timerHaptic: v })} />
        </div>
      </Section>
      <p className="tiny muted">Your weekly training schedule is set in Train → Schedule.</p>
    </div>
  )
}

// ---- nutrition ----------------------------------------------------------------------------

function NutritionPrefs() {
  const [n, set] = usePref('nutrition')
  const { profile } = useApp()
  return (
    <div className="page">
      <Head title="Nutrition" />
      <div className="card">
        <Field label="Calories on Today and the diary"><Seg value={n.calorieDisplay} onChange={v => set({ calorieDisplay: v })} options={[{ value: 'remaining', label: 'Remaining' }, { value: 'eaten', label: 'Eaten' }]} /></Field>
        <Field label="Energy unit"><Seg value={profile.units.energy} onChange={v => saveProfile({ ...profile, units: { ...profile.units, energy: v } })} options={[{ value: 'kcal', label: 'kcal' }, { value: 'kj', label: 'kJ' }]} /></Field>
        <Field label="Macros shown as"><Seg value={n.macroDisplay} onChange={v => set({ macroDisplay: v })} options={[{ value: 'grams', label: 'Grams' }, { value: 'percent', label: '% of target' }, { value: 'both', label: 'Both' }]} /></Field>
        <Field label="Diary layout"><Seg value={n.diaryLayout} onChange={v => set({ diaryLayout: v })} options={[{ value: 'detailed', label: 'Detailed' }, { value: 'compact', label: 'Compact' }]} /></Field>
      </div>
      <Section title="Macro order">
        <SortableList label="Macro order" items={n.macroOrder} keyOf={m => m} onChange={xs => set({ macroOrder: xs })} render={(m, _i, handle) => <><span className="main grow"><span className="title">{MACRO_LABEL[m]}</span></span>{handle}</>} />
      </Section>
      <Section title="Shown prominently" note="Pick up to four. These appear on food details and the diary summary.">
        <div className="chips wrap">{(Object.keys(NUTRIENT_LABEL) as NutrientKey[]).map(k => <button key={k} className="chip" aria-pressed={n.prominent.includes(k)} onClick={() => { haptic('selection'); set({ prominent: n.prominent.includes(k) ? n.prominent.filter(x => x !== k) : [...n.prominent, k].slice(-4) }) }}>{NUTRIENT_LABEL[k]}</button>)}</div>
      </Section>
      <Section title="Meals" note="Rename or hide meals. Hidden meals keep their history.">
        <div className="list">{n.meals.map((m, i) => (
          <div key={m.id} className="toggle-row">
            <input className="input grow" aria-label={`Name for ${m.id}`} value={m.label} onChange={e => set({ meals: n.meals.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
            <button type="button" role="switch" aria-label={`Show ${m.label}`} aria-checked={m.visible} className="switch" onClick={() => { haptic('selection'); set({ meals: n.meals.map((x, j) => (j === i ? { ...x, visible: !x.visible } : x)) }) }}><i /></button>
          </div>
        ))}</div>
      </Section>
      <div className="list">
        <Toggle label="Favourites first when adding food" checked={n.favouritesFirst} onChange={v => set({ favouritesFirst: v })} />
        <Toggle label="Show vitamins and minerals" hint="On food details, when the database has them" checked={n.showMicros} onChange={v => set({ showMicros: v })} />
      </div>
    </div>
  )
}

// ---- charts -------------------------------------------------------------------------------

function ChartPrefs() {
  const [c, set] = usePref('charts')
  return (
    <div className="page">
      <Head title="Charts" />
      <Field label="Default time range"><Seg value={c.defaultRange} onChange={v => set({ defaultRange: v })} options={(['1W', '1M', '3M', '6M', '1Y'] as const).map(r => ({ value: r, label: r }))} /></Field>
      <Field label="Compare with"><Seg value={c.comparison} onChange={v => set({ comparison: v })} options={[{ value: 'previous', label: 'Previous period' }, { value: 'none', label: 'No comparison' }]} /></Field>
      <Field label="Training volume chart"><Seg value={c.volumeChart} onChange={v => set({ volumeChart: v })} options={[{ value: 'bars', label: 'Bars' }, { value: 'line', label: 'Line' }]} /></Field>
      <Field label="Detail"><Seg value={c.detail} onChange={v => set({ detail: v })} options={[{ value: 'simple', label: 'Simple' }, { value: 'detailed', label: 'Detailed' }]} /></Field>
      <div className="list">
        <Toggle label="Trend line on weight" checked={c.trendLine} onChange={v => set({ trendLine: v })} />
        <Toggle label="Daily weigh-in dots" checked={c.scaleDots} onChange={v => set({ scaleDots: v })} />
      </div>
    </div>
  )
}
