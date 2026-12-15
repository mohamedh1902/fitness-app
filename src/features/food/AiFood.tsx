import { useState } from 'react'
import { Camera, Loader2, Sparkles, Trash2 } from 'lucide-react'
import { useApp } from '../../app/ctx'
import { logItems } from '../../db/repo'
import { aiErrorMessage, estimateMeal, fileToBase64, type EstimatedItem } from '../../services/ai'
import type { MealSlot, MealTemplateItem, Nutrients } from '../../core/types'
import { MEAL_SLOTS } from '../../core/types'
import { Field, NumInput, Sheet, haptic } from '../../ui/kit'
import { useMealLabels } from './FoodDetail'

export function AiFoodSheet({ date, meal: m0, onClose, onDone }: { date: string; meal: MealSlot; onClose: () => void; onDone?: () => void }) {
  const ML = useMealLabels()
  const { settings, toast } = useApp()
  const [text, setText] = useState('')
  const [image, setImage] = useState<{ base64: string; mediaType: 'image/jpeg'; preview: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [items, setItems] = useState<(EstimatedItem & { base: EstimatedItem })[] | null>(null)
  const [assumptions, setAssumptions] = useState('')
  const [meal, setMeal] = useState(m0)
  const key = settings.ai.apiKey

  const run = async () => {
    setBusy(true); setErr('')
    try {
      const r = await estimateMeal({ apiKey: key, model: settings.ai.model, text, image: image ?? undefined })
      setItems(r.items.map(i => ({ ...i, base: i })))
      setAssumptions(r.assumptions)
    } catch (e) { setErr(aiErrorMessage(e)) } finally { setBusy(false) }
  }

  const setGrams = (idx: number, g?: number) => setItems(xs => xs!.map((x, i) => {
    if (i !== idx || !g) return x
    const f = g / x.base.grams
    return { ...x, grams: g, kcal: x.base.kcal * f, protein: x.base.protein * f, carbs: x.base.carbs * f, fat: x.base.fat * f, fibre: x.base.fibre * f }
  }))
  const setField = (idx: number, k: 'kcal' | 'protein' | 'carbs' | 'fat', v?: number) => setItems(xs => xs!.map((x, i) => {
    if (i !== idx || v == null) return x
    const f = x.base.grams / x.grams // keep base expressed at base grams
    return { ...x, [k]: v, base: { ...x.base, [k]: v * f } }
  }))

  const confirm = async () => {
    const list: MealTemplateItem[] = items!.filter(i => i.grams > 0).map(i => {
      const per100: Nutrients = { kcal: (i.kcal / i.grams) * 100, protein: (i.protein / i.grams) * 100, carbs: (i.carbs / i.grams) * 100, fat: (i.fat / i.grams) * 100, fibre: (i.fibre / i.grams) * 100 }
      return { name: i.name, grams: i.grams, servingLabel: `1 ${i.basis}`, servingGrams: 1, servingCount: Math.round(i.grams), basis: i.basis, per100, nutrients: { kcal: i.kcal, protein: i.protein, carbs: i.carbs, fat: i.fat, fibre: i.fibre }, estimated: true, source: 'ai' }
    })
    await logItems(list, date, meal, 'AI estimate')
    haptic('success'); toast(`Logged ${list.length} estimated item${list.length === 1 ? '' : 's'}`, { undo: true })
    onClose(); onDone?.()
  }

  return (
    <Sheet title="Describe or photograph a meal" onClose={onClose} full>
      {!key && <p className="note warn">AI logging needs an Anthropic API key (You → AI coach). Until then, use search, scanning or quick add.</p>}
      {!items && <>
        <Field label="What did you eat?"><textarea className="input" value={text} onChange={e => setText(e.target.value)} placeholder="e.g. Two slices of wholemeal toast with butter, 2 scrambled eggs and a latte with semi-skimmed milk" /></Field>
        {image ? <div className="stack"><img src={image.preview} alt="Meal to analyse" style={{ width: '100%', borderRadius: 16, maxHeight: 280, objectFit: 'cover' }} /><button className="btn sm" onClick={() => setImage(null)}>Remove photo</button></div>
          : <label className="btn block"><Camera size={18} /> Add a photo<input type="file" accept="image/*" capture="environment" hidden onChange={async e => { const f = e.target.files?.[0]; if (!f) return; try { const b = await fileToBase64(f); setImage({ ...b, preview: `data:image/jpeg;base64,${b.base64}` }) } catch { setErr("Couldn't read that image") } }} /></label>}
        <p className="tiny faint">Adding quantities and cooking method (e.g. “fried in 1 tbsp olive oil”) makes estimates far better. Photos are sent to Anthropic for analysis.</p>
        {err && <p className="err">{err}</p>}
        <button className="btn primary block" disabled={busy || !key || (!text.trim() && !image)} onClick={run}>{busy ? <><Loader2 className="spin" size={18} /> Estimating…</> : <><Sparkles size={18} /> Estimate</>}</button>
      </>}
      {items && <>
        <p className="note warn"><b>Estimates, not measured values.</b> Check every item and amount before saving. {assumptions}</p>
        {items.length === 0 && <p className="muted">No food identified.</p>}
        {items.map((it, i) => (
          <div className="card" key={i}>
            <div className="row between"><input className="input" aria-label="Food name" value={it.name} onChange={e => setItems(xs => xs!.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} /><button className="iconbtn" aria-label={`Remove ${it.name}`} onClick={() => setItems(xs => xs!.filter((_, j) => j !== i))}><Trash2 size={18} /></button></div>
            <div className="grid3" style={{ gridTemplateColumns: 'repeat(5, minmax(0,1fr))', gap: 6 }}>
              <NumInput ariaLabel="Amount" value={Math.round(it.grams)} onChange={v => setGrams(i, v)} suffix={it.basis} min={1} />
              <NumInput ariaLabel="Calories" value={Math.round(it.kcal)} onChange={v => setField(i, 'kcal', v)} min={0} />
              <NumInput ariaLabel="Protein" value={Math.round(it.protein)} onChange={v => setField(i, 'protein', v)} min={0} />
              <NumInput ariaLabel="Carbs" value={Math.round(it.carbs)} onChange={v => setField(i, 'carbs', v)} min={0} />
              <NumInput ariaLabel="Fat" value={Math.round(it.fat)} onChange={v => setField(i, 'fat', v)} min={0} />
            </div>
            <div className="row between tiny faint"><span>amount · kcal · protein · carbs · fat</span><span className={`tag ${it.confidence === 'low' ? 'bad' : it.confidence === 'medium' ? 'warn' : 'good'}`}>{it.confidence} confidence</span></div>
          </div>
        ))}
        {items.length > 0 && <div className="row between"><b>Total</b><span className="num">{Math.round(items.reduce((a, i) => a + i.kcal, 0))} kcal · P {Math.round(items.reduce((a, i) => a + i.protein, 0))} g</span></div>}
        <Field label="Meal"><select className="input" value={meal} onChange={e => setMeal(e.target.value as MealSlot)}>{MEAL_SLOTS.map(s => <option key={s} value={s}>{ML[s]}</option>)}</select></Field>
        <div className="grid2"><button className="btn" onClick={() => setItems(null)}>Start over</button><button className="btn primary" disabled={!items.length} onClick={confirm}>Log as estimates</button></div>
      </>}
    </Sheet>
  )
}
