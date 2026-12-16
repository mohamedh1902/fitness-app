import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Barcode, ChefHat, Heart, HeartOff, History, Trash2, Loader2, PenLine, Plus, Search, Sparkles, Zap, BookOpen } from 'lucide-react'
import { useApp } from '../../app/ctx'
import { db, uid } from '../../db/db'
import { logFood, logItems, quickAdd, recentFoods, toggleFavourite, upsertFood } from '../../db/repo'
import { SwipeRow } from '../../ui/SwipeRow'
import { lookupBarcode, offContributeUrl, searchFoods, searchBudget, FoodLookupError, OFF_PAGE_SIZE } from '../../services/openFoodFacts'
import { offQuery, parseFoodQuery, rankFoods, type ParsedQuery } from '../../core/foodSearch'
import { findBarcode, loadFoodDb, loadFullFoodDb, onFoodDbChange, searchFoodDb, sameFoodKey, type DbFood, type FoodIndex } from '../../data/foodDb'
import { normaliseSalt, sum, validatePer100 } from '../../core/nutrition'
import type { FoodItem, MealSlot, Nutrients, Serving } from '../../core/types'
import { MEAL_SLOTS } from '../../core/types'
import { Chips, Empty, Field, NumInput, Seg, Sheet, haptic } from '../../ui/kit'
import { FoodDetailSheet, useMealLabels, SOURCE_LABEL, type DetailResult } from './FoodDetail'
import { ScanSheet } from './Scanner'
import { AiFoodSheet } from './AiFood'

type Tab = 'search' | 'recent' | 'favourites' | 'mine' | 'meals' | 'recipes'

export function FoodRow({ f, onClick, sub }: { f: Pick<FoodItem, 'name' | 'brand' | 'per100' | 'basis' | 'source' | 'servings'>; onClick: () => void; sub?: string }) {
  const s = f.servings[0]
  const g = s ? s.grams : 100
  const k = g / 100
  const r = (v: number) => (v * k < 10 ? Math.round(v * k * 10) / 10 : Math.round(v * k))
  return (
    <button className="li food-row" onClick={onClick}>
      <span className="main">
        <span className="title">{f.name}</span>
        <span className="meta">{[f.brand, s ? s.label : `100 ${f.basis}`, sub, f.source === 'ai' ? 'AI estimate' : null].filter(Boolean).join(' · ')}</span>
        <span className="macros tiny"><i className="p">P {r(f.per100.protein)}</i><i className="c">C {r(f.per100.carbs)}</i><i className="f">F {r(f.per100.fat)}</i></span>
      </span>
      <span className="end small"><b>{Math.round(f.per100.kcal * k)}</b> kcal</span>
    </button>
  )
}

/**
 * The bundled database, loaded and indexed on first search: generic foods at once, UK branded products a
 * moment later in the background. `version` changes as more foods become searchable, so results refresh.
 */
function useFoodDb(active: boolean) {
  const [ix, setIx] = useState<FoodIndex | null>(null)
  const [version, setVersion] = useState(0)
  const [failed, setFailed] = useState(false)
  useEffect(() => { if (active && !ix) loadFoodDb().then(x => { setIx(x); setVersion(x.version) }).catch(() => setFailed(true)) }, [active, ix])
  useEffect(() => onFoodDbChange(x => setVersion(x.version)), [])
  return { ix, version, failed, complete: !!ix?.complete }
}
const FIRST_PAGE = 25, PAGE = 25

/** Online products re-ranked for the query: close matches only (a product far below the best one merely contains a word). */
function rankRemote(p: ParsedQuery, items: FoodItem[]) {
  const ranked = rankFoods(p, items, f => ({ name: f.name, brand: f.brand }), 35)
  return ranked.filter(x => x.score >= ranked[0].score - 12).map(x => x.item)
}

/**
 * The single place to find food. In "log" mode it adds to the diary; in "pick" mode
 * (recipes, meal plans) it returns the chosen food and amount.
 */
export function AddFoodSheet({ date, meal: initialMeal, onClose, onPick, title, start }: { date: string; meal?: MealSlot; onClose: () => void; onPick?: (r: DetailResult) => void; title?: string; start?: 'scan' | 'quick' | 'ai' }) {
  const ML = useMealLabels()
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

  const parsed = useMemo(() => { const t = q.trim(); return t && !/^\d{8,14}$/.test(t) ? parseFoodQuery(t) : null }, [q])
  const local = useLiveQuery(async () => {
    if (!parsed) return []
    const all = await db.foods.toArray()
    // your own foods, recipes, favourites and foods you've used: favourites first among equals
    return rankFoods(parsed, all, f => ({ name: f.name, brand: f.brand, boost: (f.favourite ? 12 : 0) + (f.source === 'custom' || f.source === 'recipe' ? 6 : 0) })).slice(0, 12).map(x => x.item)
  }, [parsed], [])
  const [shown, setShown] = useState(FIRST_PAGE)
  useEffect(() => setShown(FIRST_PAGE), [q])
  const { ix, version: dbVersion, failed: dbFailed, complete: dbComplete } = useFoodDb(!!parsed)
  const localKeys = useMemo(() => new Set(local.map(sameFoodKey)), [local])
  // typing stays smooth with a large database: results follow the text a moment later when busy
  const dbQuery = useDeferredValue(parsed)
  // every bundled match, best first, without repeats of your own foods or of each other
  const { dbHits, dbTotal } = useMemo(() => {
    if (!ix || !dbQuery) return { dbHits: [] as DbFood[], dbTotal: 0 }
    // only as many as the list shows (plus a page), so a broad word stays quick to search
    const res = searchFoodDb(ix, dbQuery, { limit: shown + PAGE + local.length })
    const hits = res.filter(h => !localKeys.has(sameFoodKey(h.food))).map(h => h.food)
    return { dbHits: hits, dbTotal: res.total - (res.length - hits.length) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ix, dbQuery, localKeys, dbVersion, shown])
  // nothing (or almost nothing) matched exactly: offer the closest foods instead of an empty list,
  // e.g. a brand's product that isn't in the database -> the generic equivalent
  const similar = useMemo(() => {
    if (!ix || !parsed || dbHits.length + local.length >= 5) return []
    const have = new Set([...localKeys, ...dbHits.map(sameFoodKey)])
    return searchFoodDb(ix, parsed, { relaxed: true, min: 30, limit: 40 }).map(h => h.food).filter(f => !have.has(sameFoodKey(f))).slice(0, 10)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ix, parsed, dbHits, local.length, localKeys, dbVersion])
  const recents = useLiveQuery(() => recentFoods(40), [], [])
  const favourites = useLiveQuery(() => db.foods.filter(f => !!f.favourite).toArray(), [], [])
  const mine = useLiveQuery(() => db.foods.where('source').equals('custom').toArray(), [], [])
  const meals = useLiveQuery(() => db.meals.toArray(), [], [])
  const recipes = useLiveQuery(() => db.foods.where('source').equals('recipe').toArray(), [], [])

  // Open Food Facts (branded products) allows about 10 searches a minute per device and asks apps not to
  // search on every keystroke, so it runs after a pause in typing (or on Enter), only while the local
  // limit has room, and repeats come from the cache. Filler words ("macros") are dropped first, because
  // Open Food Facts needs every word to match; results are then re-ranked and irrelevant ones dropped.
  const [searched, setSearched] = useState('')
  const [remotePage, setRemotePage] = useState(1)
  const [remoteMore, setRemoteMore] = useState(false)
  const remoteQuery = useRef<{ full: string; p: ParsedQuery } | null>(null)
  const ctlRef = useRef<AbortController | null>(null)
  const runSearch = async (raw: string, auto = false) => {
    const t = raw.trim()
    if (t.length < 2) return
    const barcode = /^\d{8,14}$/.test(t)
    const p = barcode ? null : parseFoodQuery(t)
    const full = p ? offQuery(p) : t
    if (p && !full) return
    if (auto && !searchBudget(full).cached && searchBudget().left < 3) return // keep the rest for Enter
    ctlRef.current?.abort()
    const ctl = new AbortController(); ctlRef.current = ctl
    setError(''); setLoading(true); setSearched(t)
    try {
      if (barcode) {
        // online first (newest label); the UK products bundled with the app answer when offline or not found
        let f: FoodItem | null = null, failure: unknown = null
        try { f = (await lookupBarcode(t, fetch, ctl.signal)) ?? null } catch (e) { if ((e as Error).name === 'AbortError') throw e; failure = e }
        if (!f) { const hit = findBarcode(await loadFullFoodDb(), t); if (hit) { const { db: _db, ...plain } = hit; f = plain } }
        if (ctl.signal.aborted) return
        setRemote(f ? [f] : [])
        if (!f && failure) throw failure
        if (!f) setError('No product with that barcode in Open Food Facts. You can create it from the label.')
      } else {
        let items = await searchFoods(full, fetch, ctl.signal)
        let used = full
        const bare = offQuery(p!, false)
        if (!items.length && bare !== full && (searchBudget(bare).cached || searchBudget().left > 2)) { items = await searchFoods(bare, fetch, ctl.signal); used = bare }
        remoteQuery.current = { full: used, p: p! }
        setRemotePage(1); setRemoteMore(items.length >= OFF_PAGE_SIZE)
        setRemote(rankRemote(p!, items))
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') { setRemote([]); setError(e instanceof FoodLookupError ? e.message : 'Product search failed. Generic foods and your own foods still work offline.') }
    } finally { if (!ctl.signal.aborted) setLoading(false) }
  }
  // next page of online products, added under the ones already shown (the list doesn't jump)
  const moreRemote = async () => {
    const rq = remoteQuery.current
    if (!rq || loadingMore) return
    setLoadingMore(true); setError('')
    try {
      const items = await searchFoods(rq.full, fetch, undefined, remotePage + 1)
      setRemotePage(remotePage + 1); setRemoteMore(items.length >= OFF_PAGE_SIZE)
      setRemote(prev => { const seen = new Set(prev.map(sameFoodKey)); return [...prev, ...rankRemote(rq.p, items).filter(f => { const k = sameFoodKey(f); return !seen.has(k) && (seen.add(k), true) })] })
    } catch (e) { setError(e instanceof FoodLookupError ? e.message : 'Couldn\'t load more products. Check your connection and try again.') }
    finally { setLoadingMore(false) }
  }
  const [loadingMore, setLoadingMore] = useState(false)
  useEffect(() => () => ctlRef.current?.abort(), [])
  useEffect(() => { if (q.trim() !== searched) { setRemote([]); setError('') } }, [q, searched])
  useEffect(() => {
    const t = q.trim()
    if (t.length < 3 || t === searched) return
    const id = setTimeout(() => void runSearch(t, true), /^\d{8,14}$/.test(t) ? 300 : 1100)
    return () => clearTimeout(id)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q])

  // online products not already listed from the bundled database or your foods
  const remoteShown = useMemo(() => { const have = new Set([...localKeys, ...dbHits.map(sameFoodKey)]); return remote.filter(f => !have.has(sameFoodKey(f))) }, [remote, localKeys, dbHits])

  const submit = async (r: DetailResult) => {
    // a database food is saved as a plain food (without its search bookkeeping) the first time it's used
    const { db: _db, ...plain } = r.food as DbFood
    const saved = plain.source === 'off' || plain.source === 'cofid' || plain.source === 'usda' ? await upsertFood(plain) : plain
    if (onPick) { onPick({ ...r, food: saved }); return }
    await logFood(saved, r.serving, r.count, r.meal, r.date)
    haptic('success')
    toast(`Added ${saved.name}`, { undo: true })
    setDetail(null)
  }

  const amount = parsed?.grams && detail ? { serving: { label: `1 ${detail.basis}`, grams: 1 }, count: parsed.grams } : {}
  if (detail) return <FoodDetailSheet food={detail} mode={onPick ? 'pick' : 'add'} pickOnly={!!onPick} initial={{ meal, date, ...amount }} onClose={() => setDetail(null)} onSubmit={submit} onEditFood={f => { setCustomSeed(f); setDetail(null); setSub('custom') }} />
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
    <Sheet title={title ?? (onPick ? 'Choose food' : `Add to ${ML[meal]}`)} onClose={onClose} full>
      <form className="search" role="search" onSubmit={e => { e.preventDefault(); (document.activeElement as HTMLElement)?.blur?.(); void runSearch(q) }}><Search size={18} className="faint" /><input aria-label="Search foods, brands or barcodes" placeholder="Search foods, brands, barcodes" value={q} onChange={e => { setQ(e.target.value); setTab('search') }} autoFocus enterKeyHint="search" type="search" /></form>
      <div className="grid3" style={{ gridTemplateColumns: onPick ? 'repeat(2, minmax(0,1fr))' : 'repeat(4, minmax(0,1fr))' }}>
        <button className="btn sm" onClick={() => setSub('scan')}><Barcode size={16} /> Scan</button>
        {!onPick && <button className="btn sm" onClick={() => setSub('quick')}><Zap size={16} /> Quick</button>}
        {!onPick && <button className="btn sm" onClick={() => setSub('ai')}><Sparkles size={16} /> AI</button>}
        <button className="btn sm" onClick={() => { setCustomSeed(q ? { name: q } : undefined); setSub('custom') }}><PenLine size={16} /> Create</button>
      </div>
      <Chips value={tab} onChange={setTab} options={onPick ? tabs.filter(t => t.value !== 'meals') : tabs} label="Food lists" />

      {tab === 'search' && (!q.trim() ? <Empty icon={<Search size={28} />} title="Search foods and UK products" body="Type a food the way you'd say it (“chicken breast raw”, “100g cooked basmati rice”, “tesco greek yoghurt”) or a barcode number. Your foods come first, then UK reference foods, then branded products." /> : <>
        {local.length > 0 && <><div className="section-title">Your foods</div><div className="list">{local.map(f => <FoodRow key={f.id} f={f} onClick={() => setDetail(f)} sub={f.source !== 'off' ? SOURCE_LABEL[f.source] : 'Open Food Facts'} />)}</div></>}
        {dbHits.length > 0 && <>
          <div className="section-title row between"><span>Foods</span><span className="num">{dbTotal.toLocaleString('en-GB')} {dbTotal === 1 ? 'match' : 'matches'}{!dbComplete && ' so far'}</span></div>
          <div className="list" data-testid="db-results">{dbHits.slice(0, shown).map(f => <FoodRow key={f.id} f={f} onClick={() => setDetail(f)} sub={(f as DbFood).db.srcLabel} />)}</div>
          {dbHits.length > shown && <button className="btn ghost block sm" onClick={() => setShown(shown + PAGE)}>Show more results ({(dbTotal - shown).toLocaleString('en-GB')} more)</button>}
        </>}
        {!ix && !dbFailed && <div className="list" aria-label="Loading foods">{[0, 1, 2].map(i => <div key={i} className="li"><span className="main"><span className="sk line" style={{ width: '70%' }} /><span className="sk line" style={{ width: '40%', marginTop: 6 }} /></span></div>)}</div>}
        {ix && !dbComplete && <p className="tiny muted" role="status" style={{ margin: '4px' }}><Loader2 size={12} className="spin" /> Adding UK branded products…</p>}
        {dbFailed && <p className="note">The food database didn't load. Your own foods and online products still work; reopen this screen to try again.</p>}
        {ix && similar.length > 0 && <><div className="section-title">Similar foods</div><p className="tiny muted" style={{ margin: '-6px 4px 0' }}>No exact match{parsed?.brand.length ? ` for ${parsed.brand.join(' ')}` : ''}, so here are the closest foods.</p>
          <div className="list" data-testid="similar-results">{similar.map(f => <FoodRow key={f.id} f={f} onClick={() => setDetail(f)} sub={(f as DbFood).db.srcLabel} />)}</div></>}
        <div className="section-title row between"><span>More products online · Open Food Facts</span>{loading && <Loader2 size={16} className="spin" aria-label="Searching" />}</div>
        {error && <p className="note">{error}</p>}
        {searched !== q.trim() ? (
          <button className="btn block" disabled={q.trim().length < 2 || loading} onClick={() => runSearch(q)}><Search size={16} /> Search products for “{q.trim()}”</button>
        ) : loading ? <div className="list">{[0, 1, 2].map(i => <div key={i} className="li"><span className="main"><span className="sk line" style={{ width: '70%' }} /><span className="sk line" style={{ width: '40%', marginTop: 6 }} /></span></div>)}</div>
          : remoteShown.length > 0 ? <>
            <div className="list fadein" data-testid="remote-results">{remoteShown.map(f => <FoodRow key={f.barcode ?? f.id} f={f} onClick={() => setDetail(f)} />)}</div>
            {remoteMore && <button className="btn ghost block sm" disabled={loadingMore} onClick={() => void moreRemote()}>{loadingMore ? <Loader2 size={16} className="spin" /> : null} Show more products</button>}
          </>
          : !error && <p className="small muted" style={{ padding: '0 4px' }}>{remote.length ? 'Every online match is already listed above.' : 'No more products online. Try a brand name, scan the barcode, or create the food.'}</p>}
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

      {tab === 'favourites' && (favourites.length ? <div className="list">{favourites.map(f => <SwipeRow key={f.id} label={f.name} actions={[
        { label: 'Unfavourite', icon: <HeartOff size={18} />, tone: 'neutral', onAction: async () => { await toggleFavourite(f.id); toast(`${f.name} removed from favourites`) } },
      ]}><FoodRow f={f} onClick={() => setDetail(f)} /></SwipeRow>)}</div> : <Empty icon={<Heart size={28} />} title="No favourites yet" body="Tap the heart on any food to keep it here." />)}
      {tab === 'mine' && (mine.length ? <div className="list">{mine.map(f => <FoodRow key={f.id} f={f} onClick={() => setDetail(f)} />)}</div> : <Empty icon={<PenLine size={28} />} title="No custom foods" body="Create foods from a label or correct database entries." action={<button className="btn" onClick={() => setSub('custom')}>Create food</button>} />)}
      {tab === 'recipes' && (recipes.length ? <div className="list">{recipes.map(f => <FoodRow key={f.id} f={f} onClick={() => setDetail(f)} />)}</div> : <Empty icon={<ChefHat size={28} />} title="No recipes" body="Build recipes in Food → Recipes." />)}
      {tab === 'meals' && (meals.length ? <div className="list">{meals.map(m => {
        const t = sum(m.items.map(i => i.nutrients))
        return (
          <SwipeRow key={m.id} label={m.name} actions={[
            { label: 'Delete', icon: <Trash2 size={18} />, tone: 'danger', onAction: async () => { await db.meals.delete(m.id); toast(`Deleted saved meal ${m.name}`) }, confirm: { title: `Delete saved meal ${m.name}?`, body: 'Diary entries already logged from it are kept.' } },
          ]}><button className="li" onClick={async () => { await logItems(m.items, date, meal, m.name); haptic('success'); toast(`Logged ${m.name}`, { undo: true }); onClose() }}>
            <span className="main"><span className="title">{m.name}</span><span className="meta">{m.items.map(i => i.name).join(', ')}</span></span>
            <span className="end small"><b>{Math.round(t.kcal)}</b> kcal</span>
          </button></SwipeRow>)
      })}</div> : <Empty icon={<BookOpen size={28} />} title="No saved meals" body="In your diary, open a meal's menu and choose “Save as meal”." />)}
    </Sheet>
  )
}

export function QuickAddSheet({ date, meal: m0, onClose, onDone }: { date: string; meal: MealSlot; onClose: () => void; onDone?: () => void }) {
  const ML = useMealLabels()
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
      <Field label="Meal"><select className="input" value={meal} onChange={e => setMeal(e.target.value as MealSlot)}>{MEAL_SLOTS.map(s => <option key={s} value={s}>{ML[s]}</option>)}</select></Field>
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
  // functional update: several fields can change before the next render (fast typing, autofill)
  const set = (k: keyof Nutrients, v?: number) => setF(cur => ({ ...cur, per100: { ...(cur.per100 ?? {}), [k]: v } as Nutrients }))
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
      <Field label="Name"><input className="input" value={f.name ?? ''} onChange={e => setF(cur => ({ ...cur, name: e.target.value }))} /></Field>
      <div className="grid2">
        <Field label="Brand (optional)"><input className="input" value={f.brand ?? ''} onChange={e => setF(cur => ({ ...cur, brand: e.target.value }))} /></Field>
        <Field label="Barcode (optional)"><input className="input num" inputMode="numeric" value={f.barcode ?? ''} onChange={e => setF(cur => ({ ...cur, barcode: e.target.value.replace(/\D/g, '') }))} /></Field>
      </div>
      <Field label="Measured in"><Seg value={f.basis ?? 'g'} onChange={v => setF(cur => ({ ...cur, basis: v }))} options={[{ value: 'g', label: 'Grams' }, { value: 'ml', label: 'Millilitres' }]} /></Field>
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
