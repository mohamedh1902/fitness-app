// Food search that understands what people type: "chicken breast raw macros", "100g raw chicken",
// "tesco chicken breast", "cooked basmati rice", "low-fat greek yoghurt".
// A query is split into the food itself (must match), how it's prepared (raw / cooked / boiled...: a
// preference, and a conflict counts against a result), a brand (preferred, not required), an amount
// (100g: sets the serving) and filler ("macros", "calories", "nutrition": ignored).

export const PREP_GROUPS: Record<string, string[]> = {
  raw: ['raw', 'uncooked', 'fresh', 'dried'],
  cooked: ['cooked', 'boiled', 'roasted', 'grilled', 'baked', 'fried', 'stewed', 'steamed', 'poached', 'casseroled', 'braised', 'microwaved', 'toasted', 'barbecued', 'scrambled', 'stir', 'reheated', 'heated', 'ready'],
}
const PREP_WORDS = new Set(Object.values(PREP_GROUPS).flat().concat(['canned', 'tinned', 'frozen', 'smoked', 'drained']))
const prepGroup = (w: string) => (PREP_GROUPS.raw.includes(w) ? 'raw' : PREP_GROUPS.cooked.includes(w) ? 'cooked' : undefined)

const FILLER = new Set(['macro', 'macros', 'nutrition', 'nutritional', 'nutrient', 'nutrients', 'calorie', 'calories', 'kcal', 'cal', 'cals', 'info', 'information', 'fact', 'facts', 'value', 'values', 'per', 'of', 'the', 'a', 'an', 'for', 'in', 'how', 'many', 'much', 'label', 'serving', 'portion', 'amount', 'gram', 'grams', 'g', 'ml'])

// UK supermarkets and common UK brands (lower case, as typed)
export const BRANDS = ['tesco', 'sainsburys', 'sainsbury', 'asda', 'morrisons', 'aldi', 'lidl', 'waitrose', 'm&s', 'marks', 'coop', 'co-op', 'iceland', 'ocado', 'heinz', 'kelloggs', 'kellogg', 'warburtons', 'hovis', 'muller', 'fage', 'arla', 'cadbury', 'walkers', 'quaker', 'alpro', 'oatly', 'yeo', 'graze', 'mcvities', 'nestle', 'danone', 'activia', 'lurpak', 'flora', 'birds', 'uncle', 'bens', 'tilda', 'princes', 'john', 'west', 'pret', 'greggs', 'myprotein', 'grenade', 'huel', 'nature', 'valley', 'kind', 'innocent', 'tropicana', 'cathedral', 'city', 'philadelphia', 'dairylea', 'skyr', 'isey', 'lindahls', 'ehrmanns']
const BRAND_SET = new Set(BRANDS)

// two-way word synonyms (UK first)
const SYN: string[][] = [
  ['yoghurt', 'yogurt'], ['wholemeal', 'whole wheat', 'wholewheat', 'wholegrain'], ['mince', 'minced', 'ground'],
  ['courgette', 'zucchini'], ['aubergine', 'eggplant'], ['prawn', 'shrimp'], ['coriander', 'cilantro'], ['chip', 'fries'],
  ['crisp', 'potato chip'], ['porridge', 'oat', 'oatmeal'], ['rocket', 'arugula'], ['spring onion', 'scallion'],
  ['biscuit', 'cookie'], ['beetroot', 'beet'], ['swede', 'rutabaga'], ['mangetout', 'snow pea'], ['jam', 'jelly'],
  ['semi skimmed', '2%'], ['skimmed', 'skim', 'fat free'], ['low fat', 'reduced fat', 'lowfat', 'light', 'lite', 'virtually fat free', '0%'],
  ['greek', 'greek style', 'turkish style'], ['breast', 'light meat'], ['thigh', 'dark meat'], ['tinned', 'canned'],
  ['fizzy', 'carbonated'], ['sweetcorn', 'corn'], ['chickpea', 'garbanzo'], ['tuna', 'tuna fish'], ['egg', 'eggs chicken'],
  ['white rice', 'rice white'], ['steak', 'beef steak'], ['bacon', 'back bacon'], ['oil', 'oils'], ['muesli', 'granola'],
]
const PHRASES = [...new Set(SYN.flat().filter(w => w.includes(' ')))].sort((a, b) => b.length - a.length)
const SYN_MAP = new Map<string, string[]>()
for (const group of SYN) for (const w of group) SYN_MAP.set(w, group.filter(x => x !== w))

/** lower case, British spellings kept, punctuation out, simple singular forms */
export function normalise(s: string) {
  return s.toLowerCase().replace(/&/g, ' and ').replace(/[’']/g, '').replace(/[^a-z0-9%.\s-]/g, ' ').replace(/-/g, ' ').replace(/\s+/g, ' ').trim()
}
export function singular(w: string) {
  if (w.length <= 3 || /ss$|us$|is$/.test(w)) return w
  if (/ies$/.test(w)) return w.slice(0, -3) + 'y'
  if (/(ches|shes|xes|oes)$/.test(w)) return w.slice(0, -2)
  if (/s$/.test(w)) return w.slice(0, -1)
  return w
}
const words = (s: string) => normalise(s).split(' ').filter(Boolean).map(singular)
/** the words a name is indexed and matched by (normalised, singular) */
export const searchWords = words
/** other ways of writing a query word ("yoghurt" -> "yogurt") */
export const synonymsOf = (w: string) => SYN_MAP.get(w) ?? []

export interface ParsedQuery { core: string[]; prep: string[]; brand: string[]; grams?: number; raw: string }

export function parseFoodQuery(q: string): ParsedQuery {
  let s = normalise(q)
  let grams: number | undefined
  s = s.replace(/(\d+(?:\.\d+)?)\s*(kg|g|grams?|ml|oz)\b/g, (_, n, u) => { const v = parseFloat(n); grams = u === 'kg' ? v * 1000 : u === 'oz' ? Math.round(v * 28.35) : v; return ' ' })
  // keep known phrases together ("low fat", "semi skimmed", "spring onion")
  for (const ph of PHRASES) if ((' ' + s + ' ').includes(' ' + ph + ' ')) s = (' ' + s + ' ').replace(' ' + ph + ' ', ' ' + ph.replace(/ /g, '_') + ' ').trim()
  const toks = s.split(' ').filter(Boolean)
  const core: string[] = [], prep: string[] = [], brand: string[] = []
  for (const t1 of toks) {
    if (t1.includes('_')) { core.push(t1.replace(/_/g, ' ')); continue }
    const t0 = t1
    const t = singular(t0)
    if (FILLER.has(t0) || FILLER.has(t)) continue
    if (/^\d+(\.\d+)?$/.test(t)) continue
    if (BRAND_SET.has(t0)) { brand.push(t0); continue }
    if (PREP_WORDS.has(t0) || PREP_WORDS.has(t)) { prep.push(t); continue }
    core.push(t)
  }
  // a brand alone ("tesco") is the food being searched for
  if (!core.length && brand.length) core.push(...brand.splice(0))
  return { core, prep, brand, grams, raw: q }
}

function edit1(a: string, b: string) {
  // true when a and b differ by at most one insertion, deletion, substitution or adjacent swap
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0, j = 0, d = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue }
    if (++d > 1) return false
    if (a[i + 1] === b[j] && a[i] === b[j + 1]) { i += 2; j += 2; continue }
    if (a.length > b.length) i++
    else if (b.length > a.length) j++
    else { i++; j++ }
  }
  return d + (a.length - i) + (b.length - j) <= 1
}

/** How well one query word matches a document's words: 1 exact, .85 prefix, .8 synonym, .6 typo, 0 none. */
function wordScore(q: string, doc: string[], docText: string): number {
  if (q.includes(' ')) {
    const qw = words(q)
    if ((' ' + docText + ' ').includes(' ' + qw.join(' ') + ' ')) return 1
    for (const alt of SYN_MAP.get(q) ?? []) { const a = words(alt); if (a.length === 1 ? doc.includes(a[0]) : (' ' + docText + ' ').includes(' ' + a.join(' ') + ' ')) return 0.85 }
    return qw.every(w => doc.includes(w)) ? 0.7 : 0
  }
  if (doc.includes(q)) return 1
  if (q.length >= 3 && doc.some(w => w.startsWith(q))) return 0.85
  for (const alt of SYN_MAP.get(q) ?? []) {
    const a = words(alt)
    if (a.length === 1 ? doc.includes(a[0]) : (' ' + docText + ' ').includes(' ' + a.join(' ') + ' ')) return 0.8
  }
  if (q.length >= 4 && doc.some(w => w.length >= 4 && edit1(q, w))) return 0.6
  return 0
}

export interface Scored<T> { item: T; score: number }

/**
 * Score a food (name + brand) for a parsed query. 0 = not a match. Every core word must match (one may be
 * missing in queries of 3+ words, at a cost). Preparation and brand adjust the order.
 */
const DISHES = new Set(['stock', 'cube', 'cubes', 'pie', 'pies', 'soup', 'sandwich', 'sandwiches', 'wrap', 'crisps', 'crisp', 'flavour', 'flavoured', 'seasoning', 'sauce', 'gravy', 'noodle', 'noodles', 'pizza', 'nugget', 'nuggets', 'kiev', 'curry', 'korma', 'tikka', 'masala', 'stew', 'casserole', 'salad', 'pasty', 'pastie', 'sausage', 'sausages', 'burger', 'burgers', 'dippers', 'bites', 'spread', 'paste', 'pate', 'dog', 'cat', 'baby', 'infant', 'formula', 'meal', 'ready', 'dinner', 'lasagne', 'risotto', 'paella', 'pudding', 'cake', 'biscuit', 'biscuits', 'bar', 'bars', 'drink', 'shake', 'smoothie', 'juice', 'split', 'nog', 'substitute', 'dressing', 'dip', 'mix', 'powder', 'loaf', 'loaves', 'muffin', 'muffins', 'cookie', 'cookies', 'chips', 'nectar', 'lunchbox'])
const SUBSTITUTE = new Set(['isnt', 'plant', 'vegan', 'vegetarian', 'meatless', 'meatfree', 'quorn', 'imitation'])
const OFFCUTS = new Set(['giblet', 'giblets', 'liver', 'gizzard', 'gizzards', 'heart', 'neck', 'feet', 'separable', 'back', 'backs', 'kidney', 'tongue', 'tripe', 'mechanically', 'ground'])

export function scoreFood(p: ParsedQuery, name: string, brand?: string): number {
  if (!p.core.length) return 0
  const docText = words(name).join(' ')
  const doc = docText.split(' ')
  const brandWords = brand ? words(brand) : []
  const all = [...doc, ...brandWords]
  let total = 0, missing = 0
  for (const q of p.core) {
    const s = wordScore(q, all, docText + ' ' + brandWords.join(' '))
    if (!s) missing++
    total += s
  }
  if (missing > (p.core.length >= 3 ? 1 : 0)) return 0
  let score = (total / p.core.length) * 100 - missing * 20
  // generic names start with what the food IS ("Bread, seeded"); in a query that's usually the last word
  // ("seeded bread") or the first ("chicken breast")
  const isHead = (q: string) => !q.includes(' ') && (doc[0] === q || doc[0].startsWith(q) || !!SYN_MAP.get(q)?.some(a => words(a)[0] === doc[0]))
  // branded names ("British Chicken Breast Fillets") have no such order: the dish check below does that job
  const generic = name.includes(',')
  if (!generic || isHead(p.core[p.core.length - 1]) || isHead(p.core[0])) score += 15
  else if (p.core.some(isHead)) score += 8
  // preparation: matching helps, the opposite state (raw vs cooked) hurts
  const docGroups = new Set(doc.map(prepGroup).filter(Boolean))
  for (const w of p.prep) {
    if (doc.includes(w)) score += 12
    const g = prepGroup(w)
    if (g && docGroups.has(g)) score += 6
    if (g && docGroups.size && !docGroups.has(g)) score -= 25
  }
  if (p.brand.length) score += p.brand.some(b => brandWords.includes(b) || brandWords.includes(singular(b)) || doc.includes(b) || doc.includes(singular(b))) ? 20 : -5
  // "Egg nog", "Banana split", "Apple sauce": the first part names a different dish than the query asked for
  const lead = words(name.split(',')[0])
  if (generic && lead.length > 1 && lead.some(w => !p.core.some(q => wordScore(q, [w], w) > 0) && !p.prep.includes(w))) score -= 8
  // with no preparation asked for, the plain/raw/average version is the sensible default
  if (!p.prep.length && doc.some(w => w === 'raw' || w === 'average')) score += 4
  // a different product that merely contains the food ("chicken stock cubes", "chicken pie") ranks below the food
  for (const w of doc) if (DISHES.has(w) && !p.core.some(q => q === w || singular(q) === singular(w))) { score -= 20; break }
  // offal and by-products only when asked for
  if (doc.some(w => OFFCUTS.has(w) && !p.core.includes(w)) || (/\bskin\b/.test(docText) && !/\b(with|without|in) skin\b|\bskin not eaten\b|\bskin eaten\b/.test(docText) && !p.core.includes('skin'))) score -= 10
  // meat-free copies ("No Chicken Breasts", "This Isn't Chicken") only when asked for
  if ((doc.some(w => SUBSTITUTE.has(w)) || /\bmeat free\b/.test(docText) || (' ' + docText).includes(` no ${p.core[0]}`)) && !p.core.some(q => SUBSTITUTE.has(q))) score -= 15
  if (!p.prep.length && doc.includes('whole') && !p.core.includes('white') && !p.core.includes('yolk')) score += 2
  // shorter names are more likely to be the plain food
  // (generic reference names describe the food at length - "Chicken breast, baked, broiled, or roasted, skin not
  // eaten" - so their extra words count for less)
  score -= Math.max(0, doc.length - p.core.length - 2) * (generic ? 0.5 : 1.5)
  return Math.max(1, score)
}

export function rankFoods<T>(p: ParsedQuery, items: T[], get: (t: T) => { name: string; brand?: string; boost?: number }, min = 40): Scored<T>[] {
  const out: Scored<T>[] = []
  for (const item of items) {
    const g = get(item)
    const s = scoreFood(p, g.name, g.brand)
    if (s >= min) out.push({ item, score: s + (g.boost ?? 0) })
  }
  return out.sort((a, b) => b.score - a.score)
}

/** Words to send to Open Food Facts: the food and brand, without filler (which would stop it matching). */
export function offQuery(p: ParsedQuery, withPrep = true) {
  return [...p.brand, ...p.core, ...(withPrep ? p.prep : [])].join(' ')
}
