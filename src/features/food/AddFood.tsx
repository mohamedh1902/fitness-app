import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Barcode, Camera, ChefHat, Heart, History, Loader2, PenLine, Plus, Search, Sparkles, Zap, BookOpen } from 'lucide-react'
import { useApp } from '../../app/ctx'
import { db, uid } from '../../db/db'
import { logFood, logItems, quickAdd, recentFoods, upsertFood } from '../../db/repo'
import { lookupBarcode, offContributeUrl, searchFoods, FoodLookupError } from '../../services/openFoodFacts'
import { normaliseSalt, sum, validatePer100 } from '../../core/nutrition'
import type { FoodItem, MealSlot, Nutrients, Serving } from '../../core/types'
import { MEAL_SLOTS } from '../../core/types'
import { Chips, Empty, Field, NumInput, Seg, Sheet, haptic } from '../../ui/kit'
import { FoodDetailSheet, MEAL_LABEL, SOURCE_LABEL, type DetailResult } from './FoodDetail'
import { AiFoodSheet } from './AiFood'

type Tab = 'search' | 'recent' | 'favourites' | 'mine' | 'meals' | 'recipes'

export function FoodRow({ f, onClick, sub }: { f: Pick<FoodItem, 'name' | 'brand' | 'per100' | 'basis' | 'source' | 'servings'>; onClick: () => void; sub?: string }) {
  const s = f.servings[0]
  const kcal = s ? (f.per100.kcal * s.grams) / 100 : f.per100.kcal
  return (
    <button className="li" onClick={onClick}>
      <span className="main">
        <span className="title">{f.name}</span>
        <span className="meta">{[f.brand, sub ?? (s ? s.label : `100 ${f.basis}`), f.source === 'ai' ? 'AI estimate' : null].filter(Boolean).join(' · ')}</span>
      </span>
      <span className="end small"><b>{Math.round(kcal)}</b> kcal</span>
    </button>
  )
}

/**
 * The single place to find food. In "log" mode it adds to the diary; in "pick" mode
 * (recipes, meal plans) it returns the chosen food and amount.
 */
export function AddFoodSheet({ date, meal: initialMeal, onClose, onPick, title, start }: { date: string; meal?: MealSlot; onClose: () => void; onPick?: (r: DetailResult) => void; title?: string; start?: 'scan' | 'quick' | 'ai' }) {
  const { toast } = useApp()
  const [tab, setTab] = useState<Tab>('search')
  const [q, setQ] = useState('')
  const [remote, setRemote] = useState<FoodItem[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [detail, setDetail] = useState<FoodItem | null>(null)
  const [sub, setSub] = useState<null | 'scan' | 'quick' | 'custom' | 'ai'>(start ?? null)
  const [customSeed, setCustomSeed] = useState<Partial<FoodItem> | undefined>()
  const meal = initialMeal ?? 'snacks'

  const local = useLiveQuery(async () => {
    const t = q.trim().toLowerCase()
    if (!t) return []
    const words = t.split(/\s+/)
    return (await db.foods.filter(f => words.every(w => `${f.name} ${f.brand ?? ''}`.toLowerCase().includes(w))).limit(20).toArray())
      .sort((a, b) => Number(!!b.favourite) - Number(!!a.favourite))
  }, [q], [])
  const recents = useLiveQuery(() => recentFoods(40), [], [])
  const favourites = useLiveQuery(() => db.foods.filter(f => !!f.favourite).toArray(), [], [])
  const mine = useLiveQuery(() => db.foods.where('source').equals('custom').toArray(), [], [])
  const meals = useLiveQuery(() => db.meals.toArray(), [], [])
  const recipes = useLiveQuery(() => db.foods.where('source').equals('recipe').toArray(), [], [])

  // remote search, debounced, cancellable
  useEffect(() => {
    const t = q.trim()
    setError('')
    if (t.length < 3 || tab !== 'search') { setRemote([]); setLoading(false); return }
    const ctl = new AbortController()
    setLoading(true)
    const timer = setTimeout(async () => {
      try {
        if (/^\d{8,14}$/.test(t)) {
          const f = await lookupBarcode(t, fetch, ctl.signal)
          setRemote(f ? [f] : [])
          if (!f) setError('No product with that barcode in Open Food Facts.')
        } else setRemote(await searchFoods(t, fetch, ctl.signal))
      } catch (e) {
        if ((e as Error).name !== 'AbortError') setError(e instanceof FoodLookupError ? e.message : 'Search failed. Your own foods still work offline.')
      } finally { if (!ctl.signal.aborted) setLoading(false) }
    }, 450)
    return () => { ctl.abort(); clearTimeout(timer) }
  }, [q, tab])

  const submit = async (r: DetailResult) => {
    const saved = r.food.source === 'off' ? await upsertFood(r.food) : r.food
    if (onPick) { onPick({ ...r, food: saved }); return }
    await logFood(saved, r.serving, r.count, r.meal, r.date)
    haptic('success')
    toast(`Added ${saved.name}`, { undo: true })
    setDetail(null)
  }

  if (detail) return <FoodDetailSheet food={detail} mode={onPick ? 'pick' : 'add'} pickOnly={!!onPick} initial={{ meal, date }} onClose={() => setDetail(null)} onSubmit={submit} onEditFood={f => { setCustomSeed(f); setDetail(null); setSub('custom') }} />
  // opened straight into a tool (quick action): closing it closes everything
  const back = () => (start && sub === start ? onClose() : setSub(null))
  if (sub === 'scan') return <ScanSheet onClose={back} onFound={f => { setSub(null); setDetail(f) }} onMissing={code => { setCustomSeed({ barcode: code }); setSub('custom') }} />
  if (sub === 'custom') return <CustomFoodSheet seed={customSeed} onClose={() => { setSub(null); setCustomSeed(undefined) }} onSaved={f => { setSub(null); setCustomSeed(undefined); setDetail(f) }} />
  if (sub === 'quick') return <QuickAddSheet date={date} meal={meal} onClose={back} onDone={onClose} />
  if (sub === 'ai') return <AiFoodSheet date={date} meal={meal} onClose={back} onDone={onClose} />

  const tabs: { value: Tab; label: string }[] = [
    { value: 'search', label: 'Search' }, { value: 'recent', label: 'Recent' }, { value: 'favourites', label: 'Favourites' },
    { value: 'mine', label: 'My foods' }, { value: 'meals', label: 'Meals' }, { value: 'recipes', label: 'Recipes' },
  ]
  return (
    <Sheet title={title ?? (onPick ? 'Choose food' : `Add to ${MEAL_LABEL[meal]}`)} onClose={onClose} full>
      <div className="search"><Search size={18} className="faint" /><input aria-label="Search foods, brands or barcodes" placeholder="Search foods, brands, barcodes" value={q} onChange={e => { setQ(e.target.value); setTab('search') }} autoFocus enterKeyHint="search" /></div>
      <div className="grid3" style={{ gridTemplateColumns: onPick ? 'repeat(2, minmax(0,1fr))' : 'repeat(4, minmax(0,1fr))' }}>
        <button className="btn sm" onClick={() => setSub('scan')}><Barcode size={16} /> Scan</button>
        {!onPick && <button className="btn sm" onClick={() => setSub('quick')}><Zap size={16} /> Quick</button>}
        {!onPick && <button className="btn sm" onClick={() => setSub('ai')}><Sparkles size={16} /> AI</button>}
        <button className="btn sm" onClick={() => { setCustomSeed(q ? { name: q } : undefined); setSub('custom') }}><PenLine size={16} /> Create</button>
      </div>
      <Chips value={tab} onChange={setTab} options={onPick ? tabs.filter(t => t.value !== 'meals') : tabs} label="Food lists" />

      {tab === 'search' && (!q.trim() ? <Empty icon={<Search size={28} />} title="Search UK products and your foods" body="Type a food, brand or barcode number. Results come from your own foods first, then Open Food Facts." /> : <>
        {local.length > 0 && <><div className="section-title">Your foods</div><div className="list">{local.map(f => <FoodRow key={f.id} f={f} onClick={() => setDetail(f)} sub={f.source !== 'off' ? SOURCE_LABEL[f.source] : undefined} />)}</div></>}
        <div className="section-title row between"><span>Open Food Facts</span>{loading && <Loader2 size={16} className="spin" aria-label="Searching" />}</div>
        {error && <p className="note">{error}</p>}
        {remote.length > 0 ? <div className="list">{remote.map(f => <FoodRow key={f.barcode ?? f.id} f={f} onClick={() => setDetail(f)} />)}</div>
          : !loading && !error && q.trim().length >= 3 && <p className="small muted" style={{ padding: '0 4px' }}>No matches. Try fewer words, a brand name, or create the food.</p>}
        {q.trim().length > 0 && q.trim().length < 3 && <p className="small muted">Keep typing to search the database…</p>}
      </>)}

      {tab === 'recent' && (recents.length ? <div className="list">{recents.map(r => (
        <div key={r.key} className="li" style={{ padding: '4px 12px 4px 0' }}><button className="main" style={{ background: 'none', border: 0, textAlign: 'left', padding: '8px 16px', minHeight: 44 }} onClick={() => {
          if (r.food) setDetail(r.food)
          else if (r.entry.per100) setDetail({ id: r.entry.foodId ?? uid(), name: r.entry.name, brand: r.entry.brand, source: r.entry.source, basis: r.entry.basis, per100: r.entry.per100, servings: [{ label: r.entry.servingLabel, grams: r.entry.servingGrams }], createdAt: 0, updatedAt: 0 })
        }}>
          <span className="title" style={{ display: 'block' }}>{r.entry.name}</span><span className="meta" style={{ display: 'block' }}>{r.entry.servingCount} × {r.entry.servingLabel}{r.count > 1 ? ` · logged ${r.count}×` : ''}</span></button>
          {!onPick && <button className="iconbtn filled" aria-label={`Log ${r.entry.name} again`} onClick={async () => { await logItems([{ ...r.entry }], date, meal, r.entry.name); haptic('success'); toast(`Added ${r.entry.name}`, { undo: true }) }}><Plus size={18} /></button>}
        </div>
      ))}</div> : <Empty icon={<History size={28} />} title="No recent foods" body="Foods you log appear here for one-tap re-logging." />)}

      {tab === 'favourites' && (favourites.length ? <div className="list">{favourites.map(f => <FoodRow key={f.id} f={f} onClick={() => setDetail(f)} />)}</div> : <Empty icon={<Heart size={28} />} title="No favourites yet" body="Tap the heart on any food to keep it here." />)}
      {tab === 'mine' && (mine.length ? <div className="list">{mine.map(f => <FoodRow key={f.id} f={f} onClick={() => setDetail(f)} />)}</div> : <Empty icon={<PenLine size={28} />} title="No custom foods" body="Create foods from a label or correct database entries." action={<button className="btn" onClick={() => setSub('custom')}>Create food</button>} />)}
      {tab === 'recipes' && (recipes.length ? <div className="list">{recipes.map(f => <FoodRow key={f.id} f={f} onClick={() => setDetail(f)} />)}</div> : <Empty icon={<ChefHat size={28} />} title="No recipes" body="Build recipes in Food → Recipes." />)}
      {tab === 'meals' && (meals.length ? <div className="list">{meals.map(m => {
        const t = sum(m.items.map(i => i.nutrients))
        return (
          <button key={m.id} className="li" onClick={async () => { await logItems(m.items, date, meal, m.name); haptic('success'); toast(`Logged ${m.name}`, { undo: true }); onClose() }}>
            <span className="main"><span className="title">{m.name}</span><span className="meta">{m.items.map(i => i.name).join(', ')}</span></span>
            <span className="end small"><b>{Math.round(t.kcal)}</b> kcal</span>
          </button>)
      })}</div> : <Empty icon={<BookOpen size={28} />} title="No saved meals" body="In your diary, open a meal's menu and choose “Save as meal”." />)}
    </Sheet>
  )
}

export function QuickAddSheet({ date, meal: m0, onClose, onDone }: { date: string; meal: MealSlot; onClose: () => void; onDone?: () => void }) {
  const { toast } = useApp()
  const [meal, setMeal] = useState(m0)
  const [n, setN] = useState<Partial<Nutrients>>({})
  const [name, setName] = useState('')
  const kcalFromMacros = (n.protein ?? 0) * 4 + (n.carbs ?? 0) * 4 + (n.fat ?? 0) * 9
  const kcal = n.kcal ?? (kcalFromMacros || undefined)
  const save = async () => {
    await quickAdd(date, meal, { kcal: kcal!, protein: n.protein ?? 0, carbs: n.carbs ?? 0, fat: n.fat ?? 0, fibre: n.fibre }, name.trim() || 'Quick add')
    haptic('success'); toast('Quick add logged', { undo: true }); onClose(); onDone?.()
  }
  return (
    <Sheet title="Quick add" onClose={onClose}>
      <Field label="Label (optional)"><input className="input" value={name} placeholder="e.g. Office cake" onChange={e => setName(e.target.value)} /></Field>
      <NumInput label="Calories" value={n.kcal} onChange={v => setN({ ...n, kcal: v })} suffix="kcal" min={0} max={10000} placeholder={kcalFromMacros ? String(Math.round(kcalFromMacros)) : undefined} />
      <div className="grid3">
        <NumInput label="Protein" value={n.protein} onChange={v => setN({ ...n, protein: v })} suffix="g" min={0} max={1000} />
        <NumInput label="Carbs" value={n.carbs} onChange={v => setN({ ...n, carbs: v })} suffix="g" min={0} max={1000} />
        <NumInput label="Fat" value={n.fat} onChange={v => setN({ ...n, fat: v })} suffix="g" min={0} max={1000} />
      </div>
      {n.kcal != null && kcalFromMacros > 0 && Math.abs(kcalFromMacros - n.kcal) > Math.max(25, n.kcal * 0.15) && <p className="note warn">Macros add up to ~{Math.round(kcalFromMacros)} kcal, which differs from the {n.kcal} kcal entered.</p>}
      <Field label="Meal"><select className="input" value={meal} onChange={e => setMeal(e.target.value as MealSlot)}>{MEAL_SLOTS.map(s => <option key={s} value={s}>{MEAL_LABEL[s]}</option>)}</select></Field>
      <p className="tiny faint">Leave calories empty to calculate them from macros. Quick adds are marked as estimates.</p>
      <button className="btn primary block" disabled={!kcal} onClick={save}>Add</button>
    </Sheet>
  )
}

export function CustomFoodSheet({ seed, onClose, onSaved }: { seed?: Partial<FoodItem>; onClose: () => void; onSaved: (f: FoodItem) => void }) {
  const { toast } = useApp()
  const [f, setF] = useState<Partial<FoodItem>>(() => ({ basis: 'g', per100: { kcal: undefined as unknown as number, protein: undefined as unknown as number, carbs: undefined as unknown as number, fat: undefined as unknown as number }, servings: [], ...seed }))
  const [basisMode, setBasisMode] = useState<'100' | 'serving'>('100')
  const [servingG, setServingG] = useState<number | undefined>(seed?.servings?.[0]?.grams)
  const [servingLabel, setServingLabel] = useState(seed?.servings?.[0]?.label ?? '')
  const [errs, setErrs] = useState<string[]>([])
  const p = f.per100 ?? ({} as Nutrients)
  const set = (k: keyof Nutrients, v?: number) => setF({ ...f, per100: { ...p, [k]: v } as Nutrients })
  const save = async () => {
    const factor = basisMode === 'serving' ? 100 / (servingG ?? 0) : 1
    if (basisMode === 'serving' && !(servingG && servingG > 0)) return setErrs(['Enter the serving size to convert label values'])
    const per100 = normaliseSalt(Object.fromEntries(Object.entries(p).filter(([, v]) => v != null && typeof v === 'number').map(([k, v]) => [k, (v as number) * factor])) as unknown as Nutrients)
    const e = [...(!f.name?.trim() ? ['Name is required'] : []), ...(['kcal', 'protein', 'carbs', 'fat'] as const).filter(k => per100[k] == null).map(k => `${k === 'kcal' ? 'Calories' : k[0].toUpperCase() + k.slice(1)} is required (enter 0 if none)`)]
    if (!e.length) e.push(...validatePer100(per100, f.basis ?? 'g'))
    setErrs(e)
    if (e.length) return
    const servings: Serving[] = servingG && servingG > 0 ? [{ label: servingLabel.trim() || `1 serving (${servingG} ${f.basis})`, grams: servingG }] : []
    const now = Date.now()
    const isOwn = seed?.source === 'custom' && seed.id
    const food: FoodItem = { id: isOwn ? seed!.id! : uid(), name: f.name!.trim(), brand: f.brand?.trim() || undefined, barcode: f.barcode || undefined, source: 'custom', basis: f.basis ?? 'g', per100, servings, favourite: seed?.favourite, createdAt: seed?.createdAt ?? now, updatedAt: now }
    const saved = await upsertFood(food)
    // a correction of a database item replaces it for this barcode
    if (seed?.barcode && seed.source === 'off' && seed.id) await db.foods.delete(seed.id).catch(() => {})
    if (saved.id !== food.id) await db.foods.put({ ...food, id: saved.id })
    toast('Food saved')
    onSaved({ ...food, id: saved.id })
  }
  return (
    <Sheet title={seed?.id ? 'Correct food' : 'Create food'} onClose={onClose} full>
      {seed?.barcode && !seed.id && <p className="note">Barcode <b className="num">{seed.barcode}</b> isn't in Open Food Facts. Enter the label values below; it'll be saved to your foods for next time. You can also <a href={offContributeUrl(seed.barcode)} target="_blank" rel="noreferrer">add it to Open Food Facts</a> to help others.</p>}
      {seed?.source === 'off' && <p className="note">Your corrected version is saved as your own food and used whenever you scan this barcode.</p>}
      <Field label="Name"><input className="input" value={f.name ?? ''} onChange={e => setF({ ...f, name: e.target.value })} /></Field>
      <div className="grid2">
        <Field label="Brand (optional)"><input className="input" value={f.brand ?? ''} onChange={e => setF({ ...f, brand: e.target.value })} /></Field>
        <Field label="Barcode (optional)"><input className="input num" inputMode="numeric" value={f.barcode ?? ''} onChange={e => setF({ ...f, barcode: e.target.value.replace(/\D/g, '') })} /></Field>
      </div>
      <Field label="Measured in"><Seg value={f.basis ?? 'g'} onChange={v => setF({ ...f, basis: v })} options={[{ value: 'g', label: 'Grams' }, { value: 'ml', label: 'Millilitres' }]} /></Field>
      <div className="grid2">
        <NumInput label={`Serving size (${f.basis})`} value={servingG} onChange={setServingG} min={0} max={10000} />
        <Field label="Serving name"><input className="input" value={servingLabel} placeholder="e.g. 1 bar" onChange={e => setServingLabel(e.target.value)} /></Field>
      </div>
      <Field label="Label values are per"><Seg value={basisMode} onChange={setBasisMode} options={[{ value: '100', label: `100 ${f.basis}` }, { value: 'serving', label: 'Serving' }]} /></Field>
      <div className="grid2">
        <NumInput label="Energy (kcal)" value={p.kcal} onChange={v => set('kcal', v)} min={0} max={9000} />
        <NumInput label="Protein (g)" value={p.protein} onChange={v => set('protein', v)} min={0} max={1000} />
        <NumInput label="Carbohydrate (g)" value={p.carbs} onChange={v => set('carbs', v)} min={0} max={1000} />
        <NumInput label="of which sugars (g)" value={p.sugar} onChange={v => set('sugar', v)} min={0} max={1000} />
        <NumInput label="Fat (g)" value={p.fat} onChange={v => set('fat', v)} min={0} max={1000} />
        <NumInput label="of which saturates (g)" value={p.satFat} onChange={v => set('satFat', v)} min={0} max={1000} />
        <NumInput label="Fibre (g)" value={p.fibre} onChange={v => set('fibre', v)} min={0} max={1000} />
        <NumInput label="Salt (g)" value={p.salt} onChange={v => set('salt', v)} min={0} max={100} />
      </div>
      {errs.length > 0 && <div className="err" role="alert">{errs.map(e => <div key={e}>{e}</div>)}</div>}
      <button className="btn primary block" onClick={save}>Save food</button>
    </Sheet>
  )
}

export function ScanSheet({ onClose, onFound, onMissing }: { onClose: () => void; onFound: (f: FoodItem) => void; onMissing: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [status, setStatus] = useState<'starting' | 'scanning' | 'no-camera' | 'looking' | 'error'>('starting')
  const [msg, setMsg] = useState('')
  const [manual, setManual] = useState('')
  const handled = useRef(false)

  const handle = async (code: string) => {
    if (handled.current) return
    handled.current = true
    haptic('success')
    setStatus('looking')
    try {
      const local = await db.foods.where('barcode').equals(code).first()
      if (local && local.source === 'custom') return onFound(local)
      const f = await lookupBarcode(code)
      if (f) onFound(local ? { ...f, id: local.id, favourite: local.favourite } : f)
      else if (local) onFound(local)
      else onMissing(code)
    } catch (e) {
      handled.current = false
      setStatus('error'); setMsg((e as Error).message)
    }
  }

  useEffect(() => {
    let stop: (() => void) | undefined
    let cancelled = false
    ;(async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera api')
        const { BrowserMultiFormatReader } = await import('@zxing/browser')
        const reader = new BrowserMultiFormatReader()
        const controls = await reader.decodeFromConstraints({ video: { facingMode: 'environment' } }, video.current!, r => { if (r) handle(r.getText()) })
        if (cancelled) controls.stop(); else { stop = () => controls.stop(); setStatus('scanning') }
      } catch { if (!cancelled) setStatus('no-camera') }
    })()
    return () => { cancelled = true; stop?.() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const fromPhoto = async (file: File) => {
    try {
      const { BrowserMultiFormatReader } = await import('@zxing/browser')
      const url = URL.createObjectURL(file)
      const r = await new BrowserMultiFormatReader().decodeFromImageUrl(url)
      URL.revokeObjectURL(url)
      handle(r.getText())
    } catch { setStatus('error'); setMsg('No barcode found in that photo. Try a closer, sharper photo or type the number.') }
  }

  return (
    <Sheet title="Scan barcode" onClose={onClose}>
      <video ref={video} className="scan" muted playsInline style={{ display: status === 'scanning' || status === 'starting' ? 'block' : 'none' }} aria-label="Camera preview" />
      {status === 'scanning' && <p className="small muted center">Point the camera at the barcode.</p>}
      {status === 'looking' && <p className="center"><Loader2 className="spin" /> Looking up product…</p>}
      {status === 'no-camera' && <p className="note">Live camera isn't available here. Take a photo of the barcode instead, or type the number.</p>}
      {status === 'error' && <p className="note warn">{msg}</p>}
      <label className="btn block"><Camera size={18} /> Photo of barcode<input type="file" accept="image/*" capture="environment" hidden onChange={e => e.target.files?.[0] && fromPhoto(e.target.files[0])} /></label>
      <div className="row">
        <input className="input num grow" inputMode="numeric" placeholder="Type barcode number" aria-label="Barcode number" value={manual} onChange={e => setManual(e.target.value.replace(/\D/g, ''))} />
        <button className="btn primary" disabled={manual.length < 8} onClick={() => handle(manual)}>Look up</button>
      </div>
    </Sheet>
  )
}
