import { useEffect, useState } from 'react'
import { Route, Routes, useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { ChefHat, ChevronLeft, Copy, Plus, Trash2 } from 'lucide-react'
import { useApp } from '../../app/ctx'
import { db } from '../../db/db'
import { deleteRecipe, logFood, saveRecipe } from '../../db/repo'
import { recipeNutrition, scale } from '../../core/nutrition'
import type { Recipe, RecipeIngredient } from '../../core/types'
import { Confirm, Empty, Field, NumInput, Seg, haptic } from '../../ui/kit'
import { AddFoodSheet } from './AddFood'
import { SwipeRow } from '../../ui/SwipeRow'
import { FoodDetailSheet, NutrientPanel } from './FoodDetail'

export default function Recipes() {
  return <Routes><Route index element={<List />} /><Route path=":id" element={<Builder />} /></Routes>
}

function List() {
  const nav = useNavigate()
  const { toast } = useApp()
  const recipes = useLiveQuery(() => db.recipes.orderBy('name').toArray(), [], [])
  return (
    <div className="page">
      <header className="pagehead"><button className="iconbtn" aria-label="Back" onClick={() => nav('/food')}><ChevronLeft /></button><h2 className="grow">Recipes</h2><button className="btn sm primary" onClick={() => nav('/food/recipes/new')}><Plus size={16} /> New</button></header>
      {recipes.length ? <div className="list">{recipes.map(r => {
        const n = recipeNutrition(r)
        return <SwipeRow key={r.id} label={r.name} actions={[
          { label: 'Delete', icon: <Trash2 size={18} />, tone: 'danger', onAction: async () => { await deleteRecipe(r.id); toast('Recipe deleted') }, confirm: { title: `Delete ${r.name}?`, body: 'Diary entries already logged from it are kept.' } },
        ]}><button className="li" onClick={() => nav(`/food/recipes/${r.id}`)}><span className="main"><span className="title">{r.name}</span><span className="meta">{r.servings} serving{r.servings === 1 ? '' : 's'} · {r.ingredients.length} ingredients</span></span><span className="end small"><b>{Math.round(n.perServing.kcal)}</b> kcal<br /><span className="faint">P {Math.round(n.perServing.protein)} g</span></span></button></SwipeRow>
      })}</div> : <Empty icon={<ChefHat size={30} />} title="No recipes yet" body="Build a recipe from ingredients and the app works out nutrition per serving and per 100 g." action={<button className="btn primary" onClick={() => nav('/food/recipes/new')}>Create a recipe</button>} />}
    </div>
  )
}

function Builder() {
  const { id } = useParams()
  const nav = useNavigate()
  const { profile, today, toast } = useApp()
  const existing = useLiveQuery(async () => (id && id !== 'new' ? (await db.recipes.get(id)) ?? null : null), [id])
  const [r, setR] = useState<Omit<Recipe, 'createdAt' | 'updatedAt' | 'id'> & { id?: string }>({ name: '', servings: 4, ingredients: [] })
  const [picking, setPicking] = useState<null | { replace?: number }>(null)
  const [err, setErr] = useState('')
  const [confirmDel, setConfirmDel] = useState(false)
  const [logging, setLogging] = useState(false)
  const [view, setView] = useState<'serving' | '100' | 'total'>('serving')
  useEffect(() => { if (existing) setR(existing) }, [existing])
  if (existing === undefined) return null
  const n = r.servings > 0 ? recipeNutrition(r) : null

  const save = async () => {
    try { const saved = await saveRecipe(r); setR(saved); toast('Recipe saved'); if (id === 'new') nav(`/food/recipes/${saved.id}`, { replace: true }); return saved }
    catch (e) { setErr((e as Error).message) }
  }
  const setIng = (i: number, p: Partial<RecipeIngredient>) => setR({ ...r, ingredients: r.ingredients.map((x, j) => (j === i ? { ...x, ...p } : x)) })

  return (
    <div className="page">
      <header className="pagehead"><button className="iconbtn" aria-label="Back" onClick={() => nav('/food/recipes')}><ChevronLeft /></button><h2 className="grow">{id === 'new' ? 'New recipe' : 'Edit recipe'}</h2></header>
      <Field label="Name"><input className="input" value={r.name} onChange={e => setR({ ...r, name: e.target.value })} placeholder="e.g. Chicken chilli" /></Field>
      <div className="grid2">
        <NumInput label="Servings" value={r.servings} onChange={v => setR({ ...r, servings: v ?? 0 })} min={0.5} max={100} />
        <NumInput label="Cooked weight (optional)" value={r.cookedWeightG} onChange={v => setR({ ...r, cookedWeightG: v })} suffix="g" min={1} max={50000} />
      </div>
      <p className="tiny faint">Weigh the finished dish to log it by the gram; cooking changes water, so per-100 g values use the cooked weight. Nutrition is always calculated from raw ingredient amounts.</p>

      <div className="section-title">Ingredients</div>
      <div className="list">
        {r.ingredients.map((ing, i) => {
          const k = scale(ing.per100, ing.grams).kcal
          return (
            <div className="li" key={i}>
              <span className="main"><span className="title">{ing.name}</span><span className="meta num">{Math.round(k)} kcal</span></span>
              <div style={{ width: 110 }}><NumInput ariaLabel={`${ing.name} amount`} value={ing.grams} onChange={v => v && setIng(i, { grams: v })} suffix={ing.basis} min={0.1} /></div>
              <button className="iconbtn" aria-label={`Replace ${ing.name}`} onClick={() => setPicking({ replace: i })}><Copy size={16} /></button>
              <button className="iconbtn" aria-label={`Remove ${ing.name}`} onClick={() => setR({ ...r, ingredients: r.ingredients.filter((_, j) => j !== i) })}><Trash2 size={16} /></button>
            </div>
          )
        })}
        <button className="li" onClick={() => setPicking({})}><Plus size={18} /><span className="main"><span className="title">Add ingredient</span></span></button>
      </div>

      {n && r.ingredients.length > 0 && <div className="card">
        <Seg value={view} onChange={setView} options={[{ value: 'serving', label: 'Per serving' }, { value: '100', label: 'Per 100 g' }, { value: 'total', label: 'Whole recipe' }]} />
        <NutrientPanel n={view === 'serving' ? n.perServing : view === '100' ? n.per100 : n.total} energyUnit={profile.units.energy} />
        <p className="tiny muted num">Raw weight {Math.round(n.rawWeightG)} g · {r.cookedWeightG ? `cooked ${Math.round(n.finalWeightG)} g · ` : ''}one serving ≈ {Math.round(n.servingWeightG)} g</p>
      </div>}
      {err && <p className="err">{err}</p>}
      <button className="btn primary block" onClick={save}>Save recipe</button>
      {r.id && <div className="grid2">
        <button className="btn" onClick={async () => { const s = await save(); if (s) setLogging(true) }}>Log a serving</button>
        <button className="btn" onClick={async () => { const copy = await saveRecipe({ ...r, id: undefined, name: `${r.name} (copy)` }); nav(`/food/recipes/${copy.id}`) }}>Duplicate</button>
      </div>}
      {r.id && <button className="btn danger block" onClick={() => setConfirmDel(true)}>Delete recipe</button>}

      {picking && <AddFoodSheet date={today} onClose={() => setPicking(null)} title={picking.replace != null ? 'Replace ingredient' : 'Add ingredient'} onPick={res => {
        const ing: RecipeIngredient = { foodId: res.food.id, name: res.food.name, grams: res.serving.grams * res.count, basis: res.food.basis, per100: res.food.per100 }
        setR(x => ({ ...x, ingredients: picking.replace != null ? x.ingredients.map((v, j) => (j === picking.replace ? ing : v)) : [...x.ingredients, ing] }))
        setPicking(null); haptic()
      }} />}
      {logging && r.foodId && <LogRecipe foodId={r.foodId} onClose={() => setLogging(false)} />}
      {confirmDel && <Confirm title="Delete this recipe?" body="Diary entries already logged keep their nutrition." onConfirm={async () => { await deleteRecipe(r.id!); toast('Recipe deleted'); nav('/food/recipes') }} onClose={() => setConfirmDel(false)} />}
    </div>
  )
}

function LogRecipe({ foodId, onClose }: { foodId: string; onClose: () => void }) {
  const { toast } = useApp()
  const food = useLiveQuery(() => db.foods.get(foodId), [foodId])
  if (!food) return null
  return <FoodDetailSheet food={food} mode="add" onClose={onClose} onSubmit={async res => { await logFood(res.food, res.serving, res.count, res.meal, res.date); haptic('success'); toast(`Logged ${food.name}`, { undo: true }); onClose() }} />
}
