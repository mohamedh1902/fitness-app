import { Fragment, useMemo, useState } from 'react'
import { Heart, Pencil } from 'lucide-react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../../app/ctx'
import { db } from '../../db/db'
import { toggleFavourite } from '../../db/repo'
import { defaultServings, energyConsistency, scale } from '../../core/nutrition'
import { MEAL_SLOTS, type FoodItem, type MealSlot, type Nutrients, type Serving } from '../../core/types'
import { energyLabel, energyValue } from '../../core/units'
import { Field, NumInput, Sheet } from '../../ui/kit'

/** Default names; the user can rename meals in Personalise → Nutrition. */
export const MEAL_LABEL: Record<MealSlot, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snacks: 'Snacks', drinks: 'Drinks', supplements: 'Supplements' }
export const SOURCE_LABEL: Record<FoodItem['source'], string> = { off: 'Open Food Facts', custom: 'Your food', cofid: 'UK CoFID 2021', usda: 'USDA', recipe: 'Your recipe', ai: 'AI estimate', quick: 'Quick add', mfp: 'MyFitnessPal import' }

export function NutrientPanel({ n, energyUnit, compact }: { n: Nutrients; energyUnit: 'kcal' | 'kj'; compact?: boolean }) {
  const f = (v: number | undefined, dp = 1, u = 'g') => (v == null ? '—' : `${Math.round(v * 10 ** dp) / 10 ** dp} ${u}`)
  return (
    <div className="stack">
      <div className="grid3 center" style={{ gridTemplateColumns: 'repeat(4, minmax(0,1fr))' }}>
        <div><div className="mid num">{energyValue(n.kcal, energyUnit)}</div><div className="tiny muted">{energyLabel(energyUnit)}</div></div>
        <div><div className="mid num" style={{ color: 'var(--protein)' }}>{Math.round(n.protein * 10) / 10}</div><div className="tiny muted">Protein g</div></div>
        <div><div className="mid num" style={{ color: 'var(--carbs)' }}>{Math.round(n.carbs * 10) / 10}</div><div className="tiny muted">Carbs g</div></div>
        <div><div className="mid num" style={{ color: 'var(--fat)' }}>{Math.round(n.fat * 10) / 10}</div><div className="tiny muted">Fat g</div></div>
      </div>
      {!compact && <dl className="kv">
        <dt>Fibre</dt><dd>{f(n.fibre)}</dd>
        <dt>Sugars</dt><dd>{f(n.sugar)}</dd>
        <dt>Saturates</dt><dd>{f(n.satFat)}</dd>
        <dt>Salt</dt><dd>{f(n.salt, 2)}</dd>
        {n.micros && Object.entries(n.micros).map(([k, v]) => <Fragment key={k}><dt>{k.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase())}</dt><dd>{f(v, 1, 'mg')}</dd></Fragment>)}
      </dl>}
    </div>
  )
}

export interface DetailResult { food: FoodItem; serving: Serving; count: number; meal: MealSlot; date: string }

export function FoodDetailSheet({ food, initial, mode, onSubmit, onClose, onEditFood, onDelete, pickOnly }: {
  food: FoodItem; initial?: Partial<DetailResult>; mode: 'add' | 'edit' | 'pick'; onSubmit: (r: DetailResult) => void; onClose: () => void; onEditFood?: (f: FoodItem) => void; onDelete?: () => void; pickOnly?: boolean
}) {
  const { profile, today } = useApp()
  const ML = useMealLabels()
  const live = useLiveQuery(() => db.foods.get(food.id), [food.id])
  const f = live ?? food
  const servings = useMemo(() => {
    const s = defaultServings(f)
    if (initial?.serving && !s.some(x => x.label === initial.serving!.label && x.grams === initial.serving!.grams)) s.unshift(initial.serving)
    return s
  }, [f, initial?.serving])
  const [si, setSi] = useState(() => Math.max(0, initial?.serving ? servings.findIndex(s => s.label === initial.serving!.label) : 0))
  const [count, setCount] = useState<number | undefined>(initial?.count ?? (servings[0]?.grams === 1 ? 100 : 1))
  const [meal, setMeal] = useState<MealSlot>(initial?.meal ?? guessMeal())
  const [date, setDate] = useState(initial?.date ?? today)
  const serving = servings[si]
  const grams = (count ?? 0) * serving.grams
  const n = scale(f.per100, grams)
  const check = energyConsistency(f.per100)
  const unit = f.basis

  return (
    <Sheet title={f.name} onClose={onClose} actions={!pickOnly && f.source !== 'quick' ? <button className="iconbtn" aria-label={f.favourite ? 'Remove from favourites' : 'Add to favourites'} aria-pressed={!!f.favourite} onClick={() => toggleFavourite(f.id)}><Heart size={20} fill={f.favourite ? 'var(--protein)' : 'none'} color={f.favourite ? 'var(--protein)' : 'currentColor'} /></button> : undefined}>
      <div className="row wrap" style={{ gap: 6 }}>
        {f.brand && <span className="tag">{f.brand}</span>}
        <span className={`tag ${f.source === 'ai' ? 'warn' : ''}`}>{SOURCE_LABEL[f.source]}</span>
        {f.barcode && <span className="tag num">{f.barcode}</span>}
      </div>
      {f.incomplete && <p className="note warn">Some values are missing from the database for this product. Missing nutrients are counted as zero. Check the label and correct it if you can.</p>}
      {!check.ok && <p className="note warn">The energy on this record doesn't match its macros ({Math.round(f.per100.kcal)} vs ~{Math.round(check.implied)} kcal per 100 {unit}). It may contain a data-entry error.</p>}
      {f.source === 'ai' && <p className="note warn">AI estimate. Portions and nutrients are approximate; adjust them to match what you ate.</p>}
      <div className="grid2">
        <Field label="Serving">
          <select className="input" value={si} onChange={e => { const ni = Number(e.target.value); setSi(ni); if (servings[ni].grams === 1 && serving.grams !== 1) setCount(Math.round(grams)); else if (serving.grams === 1 && servings[ni].grams !== 1) setCount(1) }}>
            {servings.map((s, i) => <option key={i} value={i}>{s.label}{s.grams !== 1 && !/\d+\s*(g|ml)\b/.test(s.label) ? ` (${s.grams} ${unit})` : ''}</option>)}
          </select>
        </Field>
        <NumInput label="Quantity" value={count} onChange={setCount} min={0} max={100000} />
      </div>
      {serving.grams !== 1 && <div className="row">{[0.5, 1, 1.5, 2].map(q => <button key={q} className="chip" aria-pressed={count === q} onClick={() => setCount(q)}>{q === 0.5 ? '½' : q}</button>)}</div>}
      <p className="small muted num">= {Math.round(grams * 10) / 10} {unit}</p>
      <div className="card"><NutrientPanel n={n} energyUnit={profile.units.energy} /></div>
      {mode !== 'pick' && <div className="grid2">
        <Field label="Meal"><select className="input" value={meal} onChange={e => setMeal(e.target.value as MealSlot)}>{MEAL_SLOTS.map(m => <option key={m} value={m}>{ML[m]}</option>)}</select></Field>
        <Field label="Date"><input className="input" type="date" value={date} onChange={e => setDate(e.target.value)} /></Field>
      </div>}
      <p className="tiny faint">Per 100 {unit}: {Math.round(f.per100.kcal)} kcal · P {f.per100.protein} · C {f.per100.carbs} · F {f.per100.fat}. Source: {SOURCE_LABEL[f.source]}.</p>
      <button className="btn primary block" disabled={!(count && count > 0)} onClick={() => onSubmit({ food: f, serving, count: count!, meal, date })}>{mode === 'edit' ? 'Save changes' : mode === 'pick' ? 'Use this amount' : `Add to ${ML[meal]}`}</button>
      <div className="row">
        {onEditFood && f.source !== 'recipe' && f.source !== 'quick' && <button className="btn grow" onClick={() => onEditFood(f)}><Pencil size={16} /> Correct food</button>}
        {onDelete && <button className="btn danger grow" onClick={onDelete}>Delete entry</button>}
      </div>
    </Sheet>
  )
}

export function guessMeal(): MealSlot {
  const h = new Date().getHours()
  return h < 11 ? 'breakfast' : h < 15 ? 'lunch' : h < 17 ? 'snacks' : h < 22 ? 'dinner' : 'snacks'
}

/** Meal names and order from the user's preferences. Hidden meals stay usable when picked explicitly. */
export function useMealLabels(): Record<MealSlot, string> {
  const { prefs } = useApp()
  const out = { ...MEAL_LABEL }
  for (const m of prefs.nutrition.meals) if (m.id in out && m.label.trim()) out[m.id as MealSlot] = m.label.trim()
  return out
}
