import { useState } from 'react'
import { Route, Routes, useNavigate, useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { CalendarDays, ChefHat, ChevronLeft, ChevronRight, Copy, MoreHorizontal, Pencil, Plus, Save, Trash2, Ban } from 'lucide-react'
import { SwipeRow } from '../../ui/SwipeRow'
import { useApp } from '../../app/ctx'
import { db } from '../../db/db'
import { copyEntries, deleteEntries, logFood, saveMeal, updateEntry } from '../../db/repo'
import { addDays, formatDay } from '../../core/dates'
import { byMeal, sum } from '../../core/nutrition'
import { MEAL_SLOTS, type FoodEntry, type FoodItem, type MealSlot } from '../../core/types'
import { energyLabel, energyValue } from '../../core/units'
import { Bar, Confirm, Field, Sheet, haptic } from '../../ui/kit'
import type { MacroKey, NutrientKey, Prefs } from '../../core/prefs'
import type { Nutrients } from '../../core/types'
import { AddFoodSheet, CustomFoodSheet } from './AddFood'
import { FoodDetailSheet, useMealLabels, NutrientPanel } from './FoodDetail'
import Recipes from './Recipes'
import Plan from './Plan'

export default function Food() {
  return (
    <Routes>
      <Route index element={<Diary />} />
      <Route path="recipes/*" element={<Recipes />} />
      <Route path="plan" element={<Plan />} />
    </Routes>
  )
}

function Diary() {
  const ML = useMealLabels()
  const { today, profile, targets, toast, prefs } = useApp()
  const np = prefs.nutrition
  const compact = np.diaryLayout === 'compact'
  const nav = useNavigate()
  const [date, setDate] = useState(today)
  const [adding, setAdding] = useState<MealSlot | null>(null)
  const [editing, setEditing] = useState<FoodEntry | null>(null)
  const [mealMenu, setMealMenu] = useState<MealSlot | null>(null)
  const [dayMenu, setDayMenu] = useState(false)
  const [correcting, setCorrecting] = useState<FoodItem | null>(null)
  const [sp, setSp] = useSearchParams()
  const linkedId = sp.get('food')
  const linked = useLiveQuery(async () => (linkedId ? (await db.foods.get(linkedId)) ?? null : null), [linkedId], null)
  const entries = useLiveQuery(() => db.entries.where('date').equals(date).toArray(), [date], [])
  const excluded = useLiveQuery(async () => (await db.dayStatus.get(date))?.excluded ?? false, [date], false)
  const meals = byMeal(entries)
  const n = sum(entries.map(e => e.nutrients))
  const eu = profile.units.energy
  const m = targets.macros
  const left = targets.calories - n.kcal
  const anyEstimated = entries.some(e => e.estimated)

  return (
    <div className="page">
      <header className="pagehead">
        <button className="iconbtn" aria-label="Previous day" onClick={() => setDate(addDays(date, -1))}><ChevronLeft /></button>
        <label className="center" style={{ position: 'relative' }}>
          <h2>{date === today ? 'Today' : date === addDays(today, -1) ? 'Yesterday' : formatDay(date)}</h2>
          <input type="date" aria-label="Choose date" value={date} onChange={e => e.target.value && setDate(e.target.value)} style={{ position: 'absolute', inset: 0, opacity: 0 }} />
        </label>
        <div className="row" style={{ gap: 0 }}>
          <button className="iconbtn" aria-label="Next day" onClick={() => setDate(addDays(date, 1))}><ChevronRight /></button>
          <button className="iconbtn" aria-label="Day options" onClick={() => setDayMenu(true)}><MoreHorizontal /></button>
        </div>
      </header>

      <div className="card">
        <div className="row between">
          {np.calorieDisplay === 'eaten'
            ? <div><div className="tiny muted">Eaten</div><div className="big num">{energyValue(n.kcal, eu).toLocaleString('en-GB')}</div></div>
            : <div><div className="tiny muted">Remaining</div><div className="big num" style={{ color: left < 0 ? 'var(--bad)' : undefined }}>{energyValue(Math.abs(left), eu).toLocaleString('en-GB')}{left < 0 && <span className="small"> over</span>}</div></div>}
          <div className="right small muted num">{energyValue(targets.calories, eu).toLocaleString('en-GB')} target<br />{np.calorieDisplay === 'eaten' ? `${energyValue(Math.abs(left), eu).toLocaleString('en-GB')} ${left < 0 ? 'over' : 'left'}` : `− ${energyValue(n.kcal, eu).toLocaleString('en-GB')} food`}</div>
        </div>
        <div className="grid3">
          {np.macroOrder.map(k => <MacroStat key={k} k={k} value={n[k]} target={m[k]} display={np.macroDisplay} />)}
        </div>
        {anyEstimated && <span className="tiny muted">Includes estimated entries (AI or quick add).</span>}
        {excluded && <span className="tag warn">Excluded from expenditure maths</span>}
      </div>

      <div className="row">
        <button className="btn sm grow" onClick={() => nav('/food/recipes')}><ChefHat size={16} /> Recipes</button>
        <button className="btn sm grow" onClick={() => nav('/food/plan')}><CalendarDays size={16} /> Meal plan</button>
      </div>

      {mealOrder(np.meals).map(({ slot, visible }) => {
        const list = meals[slot]
        if (!visible && !list.length) return null
        const t = sum(list.map(e => e.nutrients))
        if (!list.length && (slot === 'supplements' || slot === 'drinks')) return (
          <button key={slot} className="li list" style={{ border: '1px dashed var(--line2)' }} onClick={() => setAdding(slot)}><span className="main"><span className="title muted">{ML[slot]}</span></span><Plus size={18} /></button>
        )
        return (
          <section key={slot} className="list meal" aria-label={ML[slot]}>
            <div className="mealhead">
              <div><h3>{ML[slot]}</h3>{list.length > 0 && <span className="tiny muted num">{nutrientLine(t, np.prominent, eu)}</span>}</div>
              <div className="row" style={{ gap: 2 }}>
                <button className="iconbtn" aria-label={`${ML[slot]} options`} onClick={() => setMealMenu(slot)}><MoreHorizontal size={20} /></button>
                <button className="iconbtn filled" aria-label={`Add food to ${ML[slot]}`} onClick={() => setAdding(slot)}><Plus size={20} /></button>
              </div>
            </div>
            {list.map(e => (
              <SwipeRow key={e.id} label={e.name} actions={[
                { label: 'Edit', icon: <Pencil size={18} />, tone: 'accent', onAction: () => setEditing(e) },
                { label: 'Delete', icon: <Trash2 size={18} />, tone: 'danger', onAction: async () => { await deleteEntries([e.id]); toast(`Deleted ${e.name}`, { undo: true }) } },
              ]}>
              <button className={`li${compact ? ' tight' : ''}`} onClick={() => setEditing(e)}>
                <span className="main">
                  <span className="title">{e.name}</span>
                  {!compact && <span className="meta">{[e.brand, e.source === 'quick' ? 'quick add' : e.grams === 0 && e.source === 'mfp' ? e.servingLabel : `${+e.servingCount.toFixed(2)} × ${e.servingLabel}`].filter(Boolean).join(' · ')}{e.estimated ? ' · estimate' : ''}</span>}
                </span>
                <span className="end small num"><b>{energyValue(e.nutrients.kcal, eu)}</b>{!compact && <><br /><span className="faint">{nutrientLine(e.nutrients, np.prominent.filter(k => k !== 'kcal').slice(0, 2), eu)}</span></>}{compact && e.estimated && <span className="faint"> ~</span>}</span>
              </button>
              </SwipeRow>
            ))}
          </section>
        )
      })}

      {entries.length > 0 && np.showMicros && <details className="card"><summary style={{ cursor: 'pointer', fontWeight: 650 }}>Full nutrients for the day</summary><NutrientPanel n={n} energyUnit={eu} /></details>}

      {adding && <AddFoodSheet date={date} meal={adding} onClose={() => setAdding(null)} />}
      {editing && (
        <EntryEditor entry={editing} onClose={() => setEditing(null)} onCorrect={f => { setEditing(null); setCorrecting(f) }} />
      )}
      {linked && <FoodDetailSheet food={linked} mode="add" initial={{ date }} onClose={() => setSp({}, { replace: true })} onSubmit={async r => { await logFood(r.food, r.serving, r.count, r.meal, r.date); haptic('success'); toast(`Added ${r.food.name}`, { undo: true }); setSp({}, { replace: true }) }} />}
      {correcting && <CustomFoodSheet seed={correcting} onClose={() => setCorrecting(null)} onSaved={() => setCorrecting(null)} />}
      {mealMenu && <MealMenu date={date} slot={mealMenu} entries={meals[mealMenu]} onClose={() => setMealMenu(null)} />}
      {dayMenu && (
        <Sheet title={`${formatDay(date)} options`} onClose={() => setDayMenu(false)}>
          <div className="list">
            <button className="li" onClick={async () => { const y = await db.entries.where('date').equals(addDays(date, -1)).toArray(); if (!y.length) { toast('Nothing logged the day before'); return } await copyEntries(y, date); toast(`Copied ${y.length} items from the day before`, { undo: true }); setDayMenu(false) }}><Copy size={18} /><span className="main"><span className="title">Copy everything from the day before</span></span></button>
            <button className="li" onClick={async () => { await db.dayStatus.put({ date, excluded: !excluded }); toast(excluded ? 'Day included again' : 'Day excluded from expenditure maths'); setDayMenu(false) }}><Ban size={18} /><span className="main"><span className="title">{excluded ? 'Include day in expenditure maths' : 'Mark day as incompletely logged'}</span><span className="meta">Incomplete days are left out of the adaptive expenditure estimate</span></span></button>
          </div>
        </Sheet>
      )}
    </div>
  )
}

function EntryEditor({ entry, onClose, onCorrect }: { entry: FoodEntry; onClose: () => void; onCorrect: (f: FoodItem) => void }) {
  const { toast } = useApp()
  const [confirmDel, setConfirmDel] = useState(false)
  const food = useLiveQuery(async () => (entry.foodId ? await db.foods.get(entry.foodId) : undefined) ?? null, [entry.foodId])
  if (food === undefined) return null
  const del = async () => { await deleteEntries([entry.id]); haptic('warning'); toast(`Deleted ${entry.name}`, { undo: true }); onClose() }
  if (!entry.per100) {
    // quick add / legacy entry: edit totals directly
    return <QuickEdit entry={entry} onClose={onClose} onDelete={del} />
  }
  const f: FoodItem = food ?? { id: entry.foodId ?? entry.id, name: entry.name, brand: entry.brand, source: entry.source, basis: entry.basis, per100: entry.per100, servings: [], createdAt: 0, updatedAt: 0 }
  // the entry keeps its own snapshot so later database edits don't rewrite history
  const snapshot: FoodItem = { ...f, per100: entry.per100 }
  return <>
    <FoodDetailSheet food={snapshot} mode="edit" initial={{ serving: { label: entry.servingLabel, grams: entry.servingGrams }, count: entry.servingCount, meal: entry.meal, date: entry.date }}
      onClose={onClose}
      onSubmit={async r => { await updateEntry(entry.id, { serving: r.serving, servingCount: r.count, meal: r.meal, date: r.date }); haptic('success'); toast('Entry updated', { undo: true }); onClose() }}
      onEditFood={food ? onCorrect : undefined}
      onDelete={() => setConfirmDel(true)} />
    {confirmDel && <Confirm title={`Delete ${entry.name}?`} body="You can undo this straight afterwards." onConfirm={del} onClose={() => setConfirmDel(false)} />}
  </>
}

function QuickEdit({ entry, onClose, onDelete }: { entry: FoodEntry; onClose: () => void; onDelete: () => void }) {
  const ML = useMealLabels()
  const { toast } = useApp()
  const [n, setN] = useState(entry.nutrients)
  const [meal, setMeal] = useState(entry.meal)
  return (
    <Sheet title={entry.name} onClose={onClose}>
      <div className="grid2">
        {(['kcal', 'protein', 'carbs', 'fat'] as const).map(k => (
          <Field key={k} label={k === 'kcal' ? 'Calories' : `${k[0].toUpperCase()}${k.slice(1)} (g)`}><input className="input num" inputMode="decimal" value={Math.round(n[k] * 10) / 10} onChange={e => setN({ ...n, [k]: Math.max(0, parseFloat(e.target.value) || 0) })} /></Field>
        ))}
      </div>
      <Field label="Meal"><select className="input" value={meal} onChange={e => setMeal(e.target.value as MealSlot)}>{MEAL_SLOTS.map(s => <option key={s} value={s}>{ML[s]}</option>)}</select></Field>
      <button className="btn primary block" onClick={async () => { await updateEntry(entry.id, { nutrients: n, meal }); toast('Entry updated', { undo: true }); onClose() }}>Save</button>
      <button className="btn danger block" onClick={onDelete}><Trash2 size={16} /> Delete</button>
    </Sheet>
  )
}

function MealMenu({ date, slot, entries, onClose }: { date: string; slot: MealSlot; entries: FoodEntry[]; onClose: () => void }) {
  const ML = useMealLabels()
  const { toast } = useApp()
  const [mode, setMode] = useState<'menu' | 'save' | 'copyto' | 'clear'>('menu')
  const [name, setName] = useState(`My ${ML[slot].toLowerCase()}`)
  const [to, setTo] = useState(addDays(date, 1))
  const [toMeal, setToMeal] = useState<MealSlot>(slot)
  if (mode === 'clear') return <Confirm title={`Clear ${ML[slot]}?`} body={`Deletes ${entries.length} item${entries.length === 1 ? '' : 's'}. You can undo straight afterwards.`} confirm="Clear" onConfirm={async () => { await deleteEntries(entries.map(e => e.id)); toast('Meal cleared', { undo: true }) }} onClose={onClose} />
  return (
    <Sheet title={ML[slot]} onClose={onClose}>
      {mode === 'menu' && <div className="list">
        <button className="li" onClick={async () => { const y = await db.entries.where('[date+meal]').equals([addDays(date, -1), slot]).toArray(); if (!y.length) { toast(`No ${ML[slot].toLowerCase()} logged the day before`); return } await copyEntries(y, date, slot); toast(`Copied ${y.length} items`, { undo: true }); onClose() }}><Copy size={18} /><span className="main"><span className="title">Copy from the day before</span></span></button>
        <button className="li" disabled={!entries.length} onClick={() => setMode('copyto')}><Copy size={18} /><span className="main"><span className="title">Copy to another day or meal</span></span></button>
        <button className="li" disabled={!entries.length} onClick={() => setMode('save')}><Save size={18} /><span className="main"><span className="title">Save as meal</span><span className="meta">Log it again in one tap</span></span></button>
        <button className="li" disabled={!entries.length} onClick={() => setMode('clear')}><Trash2 size={18} color="var(--bad)" /><span className="main"><span className="title" style={{ color: 'var(--bad)' }}>Clear meal</span></span></button>
      </div>}
      {mode === 'save' && <>
        <Field label="Meal name"><input className="input" value={name} onChange={e => setName(e.target.value)} autoFocus /></Field>
        <p className="small muted">{entries.map(e => e.name).join(', ')}</p>
        <button className="btn primary block" onClick={async () => { await saveMeal(name, entries); haptic('success'); toast('Meal saved'); onClose() }}>Save meal</button>
      </>}
      {mode === 'copyto' && <>
        <div className="grid2">
          <Field label="Date"><input className="input" type="date" value={to} onChange={e => setTo(e.target.value)} /></Field>
          <Field label="Meal"><select className="input" value={toMeal} onChange={e => setToMeal(e.target.value as MealSlot)}>{MEAL_SLOTS.map(s => <option key={s} value={s}>{ML[s]}</option>)}</select></Field>
        </div>
        <button className="btn primary block" onClick={async () => { await copyEntries(entries, to, toMeal); toast(`Copied to ${formatDay(to)}`, { undo: true }); onClose() }}>Copy {entries.length} item{entries.length === 1 ? '' : 's'}</button>
      </>}
    </Sheet>
  )
}

const SHORT: Record<NutrientKey, [string, string]> = { kcal: ['', ''], protein: ['P', 'g'], carbs: ['C', 'g'], fat: ['F', 'g'], fibre: ['Fibre', 'g'], sugar: ['Sugar', 'g'], satFat: ['Sat', 'g'], salt: ['Salt', 'g'] }
function nutrientLine(n: Partial<Nutrients>, keys: NutrientKey[], eu: 'kcal' | 'kj') {
  return keys.map(k => {
    const v = (n as Record<string, number | undefined>)[k]
    if (k === 'kcal') return `${energyValue(n.kcal ?? 0, eu)} ${energyLabel(eu)}`
    if (v == null) return null
    return `${SHORT[k][0]} ${k === 'salt' ? +v.toFixed(1) : Math.round(v)}${k === 'protein' || k === 'carbs' || k === 'fat' ? '' : SHORT[k][1]}`
  }).filter(Boolean).join(' · ')
}
function mealOrder(meals: Prefs['nutrition']['meals']): { slot: MealSlot; visible: boolean }[] {
  return meals.map(m => ({ slot: m.id as MealSlot, visible: m.visible }))
}
const MACRO_NAME: Record<MacroKey, string> = { protein: 'Protein', carbs: 'Carbs', fat: 'Fat' }
/** One macro in the diary header, shown in grams, % of target, or both. */
function MacroStat({ k, value, target, display }: { k: MacroKey; value: number; target: number; display: Prefs['nutrition']['macroDisplay'] }) {
  const pct = target > 0 ? Math.round((value / target) * 100) : 0
  const left = target - value
  return (
    <div className="macro">
      <div className="top"><b>{MACRO_NAME[k]}</b><span className="num muted">{display === 'percent' ? `${pct}%` : `${Math.round(value)} / ${Math.round(target)} g`}</span></div>
      <Bar value={value} max={target} color={`var(--${k})`} label={`${MACRO_NAME[k]} ${Math.round(value)} of ${Math.round(target)} g`} />
      <span className="tiny faint num">{display === 'both' ? `${pct}% · ` : ''}{display === 'percent' ? `${Math.round(value)} g` : left >= 0 ? `${Math.round(left)} g left` : `${Math.round(-left)} g over`}</span>
    </div>
  )
}
