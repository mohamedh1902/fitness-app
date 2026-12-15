import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, ChevronLeft, ChevronRight, Plus, ShoppingCart, Trash2, ClipboardList, Copy } from 'lucide-react'
import { useApp } from '../../app/ctx'
import { db, uid } from '../../db/db'
import { logItems, buildEntry, entryToTemplateItem } from '../../db/repo'
import { addDays, dateRange, formatDay, startOfWeek } from '../../core/dates'
import { sum } from '../../core/nutrition'
import { MEAL_SLOTS, type MealPlanItem, type MealSlot } from '../../core/types'
import { Empty, Field, NumInput, Seg, Sheet, haptic } from '../../ui/kit'
import { AddFoodSheet } from './AddFood'
import { useMealLabels } from './FoodDetail'

export default function Plan() {
  const nav = useNavigate()
  const [tab, setTab] = useState<'plan' | 'shop'>('plan')
  return (
    <div className="page">
      <header className="pagehead"><button className="iconbtn" aria-label="Back" onClick={() => nav('/food')}><ChevronLeft /></button><h2 className="grow">Meal planning</h2></header>
      <Seg value={tab} onChange={setTab} options={[{ value: 'plan', label: 'Week plan' }, { value: 'shop', label: 'Shopping list' }]} />
      {tab === 'plan' ? <WeekPlan /> : <Shopping />}
    </div>
  )
}

function WeekPlan() {
  const ML = useMealLabels()
  const { today, targets, toast } = useApp()
  const [week, setWeek] = useState(startOfWeek(today))
  const [adding, setAdding] = useState<{ date: string; meal: MealSlot } | null>(null)
  const days = dateRange(week, addDays(week, 6))
  const items = useLiveQuery(() => db.mealPlan.where('date').between(week, addDays(week, 6), true, true).toArray(), [week], [])
  const copyLastWeek = async () => {
    const prev = await db.mealPlan.where('date').between(addDays(week, -7), addDays(week, -1), true, true).toArray()
    if (!prev.length) return toast('Nothing planned last week')
    await db.mealPlan.bulkAdd(prev.map(p => ({ ...p, id: uid(), date: addDays(p.date, 7) })))
    toast(`Copied ${prev.length} planned items`)
  }
  return <>
    <div className="row between">
      <button className="iconbtn" aria-label="Previous week" onClick={() => setWeek(addDays(week, -7))}><ChevronLeft /></button>
      <b>Week of {formatDay(week, { day: 'numeric', month: 'short' })}</b>
      <button className="iconbtn" aria-label="Next week" onClick={() => setWeek(addDays(week, 7))}><ChevronRight /></button>
    </div>
    <button className="btn sm" onClick={copyLastWeek}><Copy size={16} /> Reuse last week's plan</button>
    {days.map(d => {
      const di = items.filter(i => i.date === d)
      const t = sum(di.map(i => i.item.nutrients))
      return (
        <section key={d} className="card" aria-label={formatDay(d)}>
          <div className="cardhead">
            <h3>{formatDay(d)}</h3>
            <span className={`tag ${di.length ? (Math.abs(t.kcal - targets.calories) <= targets.calories * 0.05 ? 'good' : 'warn') : ''}`}>{Math.round(t.kcal)} / {targets.calories} kcal · P {Math.round(t.protein)}/{targets.macros.protein}</span>
          </div>
          {MEAL_SLOTS.slice(0, 4).map(m => {
            const mi = di.filter(i => i.meal === m)
            return (
              <div key={m} className="stack" style={{ gap: 4 }}>
                <div className="row between"><span className="small muted">{ML[m]}</span><button className="iconbtn" style={{ width: 36, height: 36 }} aria-label={`Plan ${ML[m]} on ${formatDay(d)}`} onClick={() => setAdding({ date: d, meal: m })}><Plus size={16} /></button></div>
                {mi.map(i => <div key={i.id} className="row between small"><span>{i.item.name} <span className="faint">{Math.round(i.item.grams)} {i.item.basis}</span></span><span className="row"><span className="num">{Math.round(i.item.nutrients.kcal)}</span><button className="iconbtn" style={{ width: 32, height: 32 }} aria-label={`Remove ${i.item.name}`} onClick={() => db.mealPlan.delete(i.id)}><Trash2 size={14} /></button></span></div>)}
              </div>
            )
          })}
          {di.length > 0 && <button className="btn sm" onClick={async () => {
            for (const m of MEAL_SLOTS) { const mi = di.filter(i => i.meal === m); if (mi.length) await logItems(mi.map(i => i.item), d, m, 'planned meals') }
            haptic('success'); toast(`Logged plan to ${formatDay(d)}`, { undo: true })
          }}><Check size={16} /> Log this day's plan to diary</button>}
        </section>
      )
    })}
    {adding && <AddFoodSheet date={adding.date} meal={adding.meal} title={`Plan ${ML[adding.meal]}`} onClose={() => setAdding(null)} onPick={async r => {
      const e = buildEntry(r.food, r.serving, r.count, adding.meal, adding.date)
      const it: MealPlanItem = { id: uid(), date: adding.date, meal: adding.meal, item: entryToTemplateItem(e) }
      await db.mealPlan.add(it); setAdding(null); haptic()
    }} />}
  </>
}

function Shopping() {
  const { today, toast } = useApp()
  const items = useLiveQuery(() => db.shopping.orderBy('createdAt').toArray(), [], [])
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [qty, setQty] = useState<number>()
  const [unit, setUnit] = useState('')

  const generate = async () => {
    const from = startOfWeek(today), to = addDays(from, 6)
    const plan = await db.mealPlan.where('date').between(from, to, true, true).toArray()
    if (!plan.length) return toast('Plan some meals for this week first')
    const totals = new Map<string, { qty: number; unit: string }>()
    for (const p of plan) {
      // recipes expand into their ingredients, scaled to the planned amount
      const food = p.item.foodId ? await db.foods.get(p.item.foodId) : undefined
      const recipe = food?.recipeId ? await db.recipes.get(food.recipeId) : undefined
      if (recipe) {
        const raw = recipe.ingredients.reduce((a, i) => a + i.grams, 0)
        const total = recipe.cookedWeightG || raw
        const f = p.item.grams / total
        for (const ing of recipe.ingredients) add(totals, ing.name, ing.grams * f, ing.basis)
      } else add(totals, p.item.brand ? `${p.item.name} (${p.item.brand})` : p.item.name, p.item.grams, p.item.basis)
    }
    const existing = await db.shopping.filter(s => s.source === 'plan').toArray()
    await db.shopping.bulkDelete(existing.map(e => e.id))
    const now = Date.now()
    await db.shopping.bulkAdd([...totals.entries()].map(([n, v], i) => ({ id: uid(), name: n, qty: Math.ceil(v.qty), unit: v.unit, checked: false, source: 'plan', createdAt: now + i })))
    toast(`Shopping list built from ${plan.length} planned items`)
  }
  const done = items.filter(i => i.checked).length
  return <>
    <div className="row">
      <button className="btn sm grow" onClick={generate}><ClipboardList size={16} /> Build from this week's plan</button>
      <button className="btn sm" onClick={() => setAdding(true)}><Plus size={16} /> Item</button>
    </div>
    {items.length ? <>
      <div className="list">{items.map(i => (
        <button key={i.id} className="li" onClick={() => db.shopping.update(i.id, { checked: !i.checked })} aria-pressed={i.checked}>
          <span className="check" aria-hidden style={{ width: 28, height: 28, background: i.checked ? 'var(--good)' : 'var(--card2)', color: '#fff' }}>{i.checked && <Check size={16} />}</span>
          <span className="main"><span className="title" style={{ textDecoration: i.checked ? 'line-through' : undefined, opacity: i.checked ? 0.5 : 1 }}>{i.name}</span></span>
          <span className="end small muted num">{i.qty ? `${i.qty} ${i.unit}` : ''}</span>
        </button>
      ))}</div>
      <div className="row between small muted"><span>{done} of {items.length} ticked</span>{done > 0 && <button className="btn sm" onClick={() => db.shopping.bulkDelete(items.filter(i => i.checked).map(i => i.id))}>Remove ticked</button>}</div>
    </> : <Empty icon={<ShoppingCart size={28} />} title="Shopping list is empty" body="Plan your week, then build the list. Quantities are totals of everything planned." />}
    {adding && <Sheet title="Add item" onClose={() => setAdding(false)}>
      <Field label="Item"><input className="input" value={name} onChange={e => setName(e.target.value)} autoFocus /></Field>
      <div className="grid2"><NumInput label="Quantity" value={qty} onChange={setQty} min={0} /><Field label="Unit"><input className="input" value={unit} placeholder="g, pack, x" onChange={e => setUnit(e.target.value)} /></Field></div>
      <button className="btn primary block" disabled={!name.trim()} onClick={async () => { await db.shopping.add({ id: uid(), name: name.trim(), qty: qty ?? 0, unit, checked: false, createdAt: Date.now() }); setName(''); setQty(undefined); setUnit(''); setAdding(false) }}>Add</button>
    </Sheet>}
  </>
}

function add(m: Map<string, { qty: number; unit: string }>, name: string, qty: number, unit: string) {
  const k = name.trim()
  const v = m.get(k)
  if (v && v.unit === unit) v.qty += qty
  else m.set(k, { qty, unit })
}
