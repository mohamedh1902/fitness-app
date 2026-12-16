#!/usr/bin/env node
// Builds src/data/catalogue.json: the extended exercise catalogue that the app loads lazily.
//
// Sources, in order of precedence:
//   1. The app's own library (src/data/exercises.ts + exercisesMore.ts). Never changed by this script;
//      it only receives extra metadata (aliases, level, kind, equipment ids) as "core patches".
//   2. Authored variants (data-sources/authored/variants.mjs), written for this app.
//   3. free-exercise-db (data-sources/free-exercise-db), public domain (The Unlicense), text only.
//
// Duplicates: names are normalised (synonyms, plurals, word order, equipment) and compared. A record that
// matches an earlier source is dropped and its name is kept as an alias of the earlier one. Close matches
// that were checked by hand are listed in SAME_AS. Run with --report to print what was merged.
//
// Usage: node scripts/build-catalogue.mjs [--report]
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { ROWS } from '../data-sources/authored/variants.mjs'
import { CUES } from '../data-sources/authored/cues.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const REPORT = process.argv.includes('--report')
export const CATALOGUE_VERSION = 1

// ---- load the app's own library and equipment list (TypeScript) via a throwaway bundle ----
const tmp = mkdtempSync(join(tmpdir(), 'catalogue-'))
const entry = join(tmp, 'entry.ts')
writeFileSync(entry, `export { ALL_EXERCISES, movementOf, RETIRED_EXERCISES } from ${JSON.stringify(join(root, 'src/data/library.ts'))}\nexport { EQUIPMENT_BY_ID } from ${JSON.stringify(join(root, 'src/data/equipment.ts'))}\n`)
const out = join(tmp, 'lib.mjs')
execFileSync(join(root, 'node_modules/.bin/rolldown'), [entry, '--format', 'esm', '--file', out], { stdio: 'ignore' })
const { ALL_EXERCISES: CORE, movementOf, EQUIPMENT_BY_ID, RETIRED_EXERCISES } = await import(pathToFileURL(out).href)
const FEDB = JSON.parse(readFileSync(join(root, 'data-sources/free-exercise-db/exercises.json'), 'utf8'))

const MUSCLES = new Set(['chest', 'front-delts', 'side-delts', 'rear-delts', 'lats', 'upper-back', 'traps', 'lower-back', 'biceps', 'triceps', 'forearms', 'abs', 'obliques', 'glutes', 'quads', 'hamstrings', 'adductors', 'abductors', 'calves', 'cardio'])
const TYPES = new Set(['barbell', 'dumbbell', 'machine', 'cable', 'bodyweight', 'band', 'kettlebell', 'smith', 'ez-bar', 'cardio', 'other'])
const LEGS = new Set(['quads', 'hamstrings', 'glutes', 'calves', 'adductors', 'abductors'])
const fail = (m) => { console.error('build-catalogue: ' + m); process.exit(1) }

// ---- duplicate detection ----
const SYN = [[/\bdb\b/g, 'dumbbell'], [/\bbb\b/g, 'barbell'], [/\be-?z\b/g, 'ez'], [/\bone[- ]arm\b/g, 'single arm'], [/\bone[- ]leg\b/g, 'single leg'], [/\bsingle-/g, 'single '],
  [/push[- ]?ups?/g, 'pushup'], [/pull[- ]?ups?/g, 'pullup'], [/chin[- ]?ups?/g, 'chinup'], [/sit[- ]?ups?/g, 'situp'], [/\bflyes\b|\bflys\b|\bflies\b/g, 'fly'],
  [/\bkettlebells?\b/g, 'kettlebell'], [/\bdumbbells\b/g, 'dumbbell'], [/\blever(age)?\b/g, 'machine'], [/\bpulley\b/g, 'cable'], [/\btricep\b/g, 'triceps'], [/\bbicep\b/g, 'biceps']]
const STOP = new Set(['the', 'with', 'on', 'a', 'to', 'and', 'of', 'in', 'grip', 'exercise', 'version', 'style'])
const EQW = { barbell: 'barbell', dumbbell: 'dumbbell', cable: 'cable', machine: 'machine', kettlebells: 'kettlebell', bands: 'band', 'e-z curl bar': 'ez', 'medicine ball': 'medicine', 'exercise ball': 'ball', 'foam roll': 'foam', 'ez-bar': 'ez', smith: 'smith', kettlebell: 'kettlebell', band: 'band' }
function key(name, eq) {
  let s = name.toLowerCase().replace(/[()/,]/g, ' ')
  for (const [a, b] of SYN) s = s.replace(a, b)
  const t = new Set(s.split(/[\s-]+/).filter(w => w && !STOP.has(w)).map(w => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)))
  const e = EQW[eq]; if (e) t.add(e)
  return [...t].sort().join(' ')
}

// close matches checked by hand: free-exercise-db name -> the app's existing exercise id
const SAME_AS = {
  'Triceps Pushdown - Rope Attachment': 'rope-pushdown', 'Triceps Overhead Extension with Rope': 'overhead-tricep-extension', 'Cable Rope Overhead Triceps Extension': 'overhead-tricep-extension',
  'T-Bar Row with Handle': 't-bar-row', 'Smith Machine Overhead Shoulder Press': 'smith-ohp', 'Smith Machine Incline Bench Press': 'smith-incline-press', 'Seated Side Lateral Raise': 'seated-lateral-raise',
  'Seated One-arm Cable Pulley Rows': 'single-arm-cable-row', 'One Arm Lat Pulldown': 'single-arm-pulldown', 'Close-Grip Front Lat Pulldown': 'close-grip-pulldown', 'Calf Press On The Leg Press Machine': 'leg-press-calf-raise',
  'Calf Press': 'leg-press-calf-raise', 'Cable Hammer Curls - Rope Attachment': 'rope-hammer-curl', 'Barbell Incline Bench Press - Medium Grip': 'incline-bench-press', 'Trap Bar Deadlift': 'trap-bar-deadlift',
  'Standing Dumbbell Press': 'standing-db-press', 'Side Lateral Raise': 'lateral-raise', 'Machine Shoulder (Military) Press': 'machine-shoulder-press', 'Front Two-Dumbbell Raise': 'front-raise',
  'Front Squat (Clean Grip)': 'front-squat', 'Donkey Calf Raises': 'donkey-calf-raise', 'Cable Hip Adduction': 'cable-adduction', 'Barbell Bench Press - Medium Grip': 'bench-press', 'Barbell Squat': 'squat',
  'Squats - With Bands': 'band-squat', 'Rowing, Stationary': 'rower', 'Rope Crunch': 'cable-crunch', 'Hyperextensions (Back Extensions)': 'back-extension', 'Freehand Jump Squat': 'squat-jump',
  'Dumbbell Bicep Curl': 'db-curl', 'Dip Machine': 'machine-dip', 'Ab Crunch Machine': 'machine-crunch', 'Stiff-Legged Barbell Deadlift': 'stiff-leg-deadlift', 'Seated Barbell Military Press': 'seated-ohp',
}
// free-exercise-db records that duplicate another record in the same dataset (kept: the first name)
const FEDB_INTERNAL = { 'Decline Smith Press': 'Smith Machine Decline Press' }

// authored rows that turned out to duplicate an existing record (checked by hand): authored id -> kept id
const DUP_OF = {
  'v-bar-pushdown': 'fx-triceps-pushdown-v-bar-attachment', 'single-arm-db-shoulder-press-standing': 'fx-dumbbell-one-arm-shoulder-press', 'single-arm-cable-curl': 'fx-standing-one-arm-cable-curl',
  'treadmill-run': 'fx-running-treadmill', 'recumbent-bike': 'fx-recumbent-bike', 'smith-row': 'fx-smith-machine-bent-over-row', 'bar-muscle-up': 'fx-muscle-up', 'pl-high-row': 'fx-leverage-high-row',
  'stability-ball-crunch': 'fx-exercise-ball-crunch', 'half-kneeling-hip-flexor': 'fx-kneeling-hip-flexor', 'captains-chair-knee-raise': 'captains-chair', 'standing-calf-stretch-wall': 'fx-calf-stretch-elbows-against-wall',
  'wobble-board-balance': 'fx-balance-board', 'side-lying-leg-raise': 'fx-side-leg-raises', 'band-lateral-walk': 'band-walk', 'cable-hip-abduction': 'cable-abduction', 'glute-45-extension': '45-back-extension',
  'chest-supported-machine-row': 'machine-row', 'standing-cable-chest-press': 'fx-cable-chest-press', 'incline-cable-press': 'fx-incline-cable-chest-press', 'bradford-press': 'fx-standing-bradford-press', 'spider-curl-ez': 'fx-spider-curl', 'suspension-row': 'fx-suspended-row', 'suspension-push-up': 'fx-suspended-push-up', 'suspension-knee-tuck': 'fx-suspended-reverse-crunch',
}
const pendingAliases = []

// ---- equipment ids from names ----
const NAME_EQUIP = [
  [/chest press \(machine\)|machine chest press|^chest press$/i, ['chest-press-machine']], [/incline chest press \(machine\)|incline press \(machine\)/i, ['incline-chest-press-machine']],
  [/plate-loaded chest press/i, ['pl-chest-press']], [/shoulder press \(machine\)/i, ['shoulder-press-machine']], [/lateral raise \(machine\)/i, ['lateral-raise-machine']],
  [/pec deck|rear delt fly \(machine\)/i, ['pec-deck-machine']], [/row \(machine\)|machine row|chest-supported row \(machine\)/i, ['seated-row-machine']], [/preacher curl \(machine\)|machine preacher|^preacher curl$/i, ['preacher-curl-machine']],
  [/triceps extension \(machine\)|machine triceps/i, ['triceps-extension-machine']], [/dip \(machine\)|dip machine/i, ['triceps-press-machine']], [/hip abduction \(machine\)/i, ['hip-abductor-machine']],
  [/hip adduction \(machine\)/i, ['hip-adductor-machine']], [/standing calf raise$|standing calf raise \(machine\)/i, ['standing-calf-machine']], [/seated calf raise$|seated calf raise \(machine\)/i, ['seated-calf-machine']],
  [/pendulum/i, ['pendulum-squat']], [/belt squat/i, ['belt-squat']], [/v-squat/i, ['v-squat']], [/crunch \(machine\)|ab crunch machine/i, ['ab-crunch-machine']], [/shrug \(machine\)/i, ['shrug-machine']],
  [/pulldown \(machine\)/i, ['lat-pulldown-machine']], [/seated leg curl/i, ['seated-leg-curl-machine']], [/lying leg curl|^leg curl/i, ['lying-leg-curl-machine']], [/standing leg curl$/i, ['standing-leg-curl-machine']],
  [/assisted pull-up|pull-up \(assisted/i, ['assisted-pullup-machine']], [/reverse pec deck/i, ['pec-deck-machine']], [/glute kickback \(machine\)/i, ['glute-kickback-machine']],
  [/smith/i, ['smith-machine']], [/pull-?up|chin-?up|hanging|muscle up/i, ['pull-up-bar']], [/\bdips?\b/i, ['dip-bars']], [/(incline|decline) (bench|press|fly|curl|row|db|dumbbell|barbell|triceps|skull)/i, ['adjustable-bench']],
  [/bench press|floor press/i, ['olympic-flat-bench']], [/preacher/i, ['preacher-bench']], [/\brope\b/i, ['rope-attachment']], [/v-bar/i, ['v-bar']], [/leg press/i, ['pl-leg-press']],
  [/leg extension/i, ['leg-extension-machine']], [/hack squat/i, ['pl-hack-squat']], [/pulldown/i, ['lat-pulldown-station', 'lat-bar']],
  [/cable row|seated cable/i, ['seated-row-station']], [/crossover/i, ['cable-crossover']], [/sled/i, ['sled']], [/tire|tyre/i, ['tyre']], [/atlas/i, ['atlas-stone']], [/\blog\b/i, ['log']],
  [/yoke/i, ['yoke']], [/keg/i, ['keg']], [/farmer/i, ['farmers-handles']], [/chains?\b/i, ['chains']], [/\bbands?\b/i, ['loop-band']], [/box/i, ['plyo-box']], [/landmine/i, ['landmine']],
  [/trap bar/i, ['trap-bar']], [/ghd|glute ham/i, ['ghd']], [/hyperextension|back extension/i, ['hyperextension-bench']], [/ab roller|ab wheel/i, ['ab-wheel']], [/jump rope|rope jumping/i, ['jump-rope']],
  [/treadmill|running/i, ['treadmill']], [/bicycl|cycling|bike/i, ['upright-bike']], [/elliptical/i, ['elliptical']], [/stair/i, ['stair-climber']], [/rowing/i, ['rowing-machine']],
  [/swim/i, ['swimming-pool']], [/calf raise/i, []], [/wrist roller/i, ['wrist-roller']], [/\bplate (raise|pinch|front)|front raise \(plate\)|plate pinch/i, ['iron-plates']], [/suspen/i, ['suspension-trainer']], [/rings?\b/i, ['gym-rings']],
]
const FEDB_EQUIP = { barbell: ['olympic-barbell'], dumbbell: ['fixed-dumbbells'], cable: ['single-cable-column'], machine: [], kettlebells: ['cast-kettlebell'], bands: ['loop-band'], 'medicine ball': ['medicine-ball'],
  'exercise ball': ['stability-ball'], 'foam roll': ['foam-roller'], 'e-z curl bar': ['ez-curl-bar'], 'body only': ['floor'], other: [] }
const TYPE_EQUIP = { barbell: ['olympic-barbell'], dumbbell: ['fixed-dumbbells'], cable: ['single-cable-column'], machine: [], bodyweight: ['floor'], band: ['loop-band'], kettlebell: ['cast-kettlebell'], smith: ['smith-machine'], 'ez-bar': ['ez-curl-bar'], cardio: [], other: [] }
function equipFor(name, base, cardio = false) {
  const ids = new Set(base)
  if (!cardio) for (const [re, add] of NAME_EQUIP) if (re.test(name)) add.forEach(a => ids.add(a))
  if (ids.size > 1) ids.delete('floor')
  for (const i of ids) if (!EQUIPMENT_BY_ID[i]) fail(`unknown equipment id ${i} for ${name}`)
  return [...ids]
}

// ---- metadata helpers ----
const LEVEL = { beginner: 'beginner', intermediate: 'intermediate', expert: 'advanced', b: 'beginner', i: 'intermediate', a: 'advanced' }
const KIND = { strength: 'strength', stretching: 'stretching', plyometrics: 'plyometric', powerlifting: 'powerlifting', 'olympic weightlifting': 'olympic', cardio: 'cardio', strongman: 'strongman' }
function goalsFor(kind, movement) {
  const compound = movement.includes('compound')
  switch (kind) {
    case 'strength': case 'powerlifting': return compound ? ['strength', 'hypertrophy'] : ['hypertrophy']
    case 'olympic': case 'plyometric': return ['power', 'strength']
    case 'cardio': return ['endurance', 'fat-loss']
    case 'conditioning': return ['conditioning', 'fat-loss', 'endurance']
    case 'strongman': return ['strength', 'conditioning']
    default: return ['mobility']
  }
}
function restFor(kind, movement) {
  if (kind === 'cardio') return 0
  if (kind === 'stretching' || kind === 'mobility') return 30
  if (kind === 'conditioning') return 60
  if (kind === 'plyometric') return 90
  if (kind === 'olympic' || kind === 'strongman') return 150
  if (kind === 'powerlifting') return 180
  return movement.includes('compound') ? 120 : 75
}
const ACRONYMS = [[/\bez\b/g, 'EZ'], [/\bsmr\b/g, 'SMR'], [/\brdl\b/g, 'RDL'], [/\bjm\b/g, 'JM'], [/\bv-bar\b/g, 'V-bar'], [/\bt-bar\b/g, 'T-bar'], [/\bab\b/g, 'ab'], [/\bsmith\b/g, 'Smith'], [/\barnold\b/g, 'Arnold'], [/\bzottman\b/g, 'Zottman'], [/\bsvend\b/g, 'Svend'], [/\bpallof\b/g, 'Pallof'], [/\bturkish\b/g, 'Turkish'], [/\bbulgarian\b/g, 'Bulgarian'], [/\brussian\b/g, 'Russian'], [/\bromanian\b/g, 'Romanian'], [/\bbradford\b/g, 'Bradford'], [/\btate\b/g, 'Tate'], [/\bzercher\b/g, 'Zercher'], [/\bhindu\b/g, 'Hindu'], [/\bsmr\b/g, 'SMR'], [/\batlas\b/g, 'Atlas'], [/\bjefferson\b/g, 'Jefferson'], [/\bdavid\b/g, 'David']]
function sentence(n) {
  let s = n.replace(/\s+/g, ' ').trim()
  const lev = /^Leverage (.+)$/i.exec(s)
  if (lev) s = `${lev[1]} (lever machine)`
  s = s.toLowerCase()
  for (const [re, to] of ACRONYMS) s = s.replace(re, to)
  return s[0].toUpperCase() + s.slice(1)
}
const EQUIP_LABEL = { barbell: 'barbell', dumbbell: 'dumbbell', machine: 'machine', cable: 'cable', bodyweight: 'bodyweight', band: 'band', kettlebell: 'kettlebell', smith: 'Smith machine', 'ez-bar': 'EZ bar', cardio: 'cardio', other: 'other' }
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

function mapFedbMuscle(m, name) {
  const n = name.toLowerCase()
  switch (m) {
    case 'shoulders': return /lateral|side raise|upright|side delt/.test(n) ? 'side-delts' : /rear|reverse fly|reverse flye|face pull|back fly|bent.over.*raise|external rotation/.test(n) ? 'rear-delts' : 'front-delts'
    case 'middle back': return 'upper-back'
    case 'abdominals': return /oblique|twist|side bend|russian|woodchop|wood chop|side plank|windmill/.test(n) ? 'obliques' : 'abs'
    case 'quadriceps': return 'quads'
    case 'lower back': return 'lower-back'
    case 'neck': return 'traps'
    default: return m
  }
}

// ---- 1. core: index by key ----
const byKey = new Map()
const corePatch = {} // id -> { aliases, equipmentIds, level, kind, goals }
for (const c of CORE) {
  byKey.set(key(c.name, c.equipment), c.id)
  const mv = c.movement ?? movementOf(c)
  const kind = c.category === 'cardio' ? 'cardio' : 'strength'
  corePatch[c.id] = { aliases: [], equipmentIds: equipFor(c.name, TYPE_EQUIP[c.equipment] ?? [], kind === 'cardio'), kind, goals: goalsFor(kind, mv), source: 'core' }
}
const coreIds = new Set(CORE.map(c => c.id))
// built-ins retired as duplicates of another built-in: their names stay searchable on the one kept
const RETIRED_NAMES = { 'walking-lunge': 'Walking lunge', 'machine-preacher-curl': 'Preacher curl (machine)' }
for (const [old, keep] of Object.entries(RETIRED_EXERCISES)) { if (!corePatch[keep]) fail(`retired target ${keep} missing`); corePatch[keep].aliases.push(RETIRED_NAMES[old] ?? old) }
const report = { coreDupes: [], authoredDupes: [], fedbDupes: [], fedbSameAs: [] }

// ---- 2. authored ----
const authored = []
const ids = new Set(coreIds)
for (const line of ROWS.split('\n').map(l => l.trim()).filter(Boolean)) {
  const f = line.split('|')
  if (f.length !== 12) fail(`authored row has ${f.length} fields: ${line}`)
  const [id, name, pri, sec, type, eqIds, category, mv, kind, lvl, cue, aliases] = f
  if (DUP_OF[id]) { pendingAliases.push([DUP_OF[id], [name, ...aliases.split(';').filter(Boolean)]]); report.authoredDupes.push(`${name} = ${DUP_OF[id]} (checked)`); continue }
  if (coreIds.has(id)) { report.authoredDupes.push(`${name} = ${id} (same id)`); for (const a of [name, ...aliases.split(';').filter(Boolean)]) corePatch[id].aliases.push(a); continue }
  if (ids.has(id)) fail(`duplicate id ${id}`)
  const primary = pri.split(',').filter(Boolean), secondary = sec.split(',').filter(Boolean)
  for (const m of [...primary, ...secondary]) if (!MUSCLES.has(m)) fail(`bad muscle ${m} in ${id}`)
  if (!TYPES.has(type)) fail(`bad type ${type} in ${id}`)
  if (!CUES[cue]) fail(`bad cue ${cue} in ${id}`)
  const k = key(name, type)
  if (byKey.has(k)) { report.authoredDupes.push(`${name} = ${byKey.get(k)}`); for (const a of aliases.split(';').filter(Boolean)) corePatch[byKey.get(k)]?.aliases.push(a); continue }
  ids.add(id); byKey.set(k, id)
  const movement = mv.split(',').filter(Boolean)
  const [how, bad] = CUES[cue]
  authored.push({ id, name, primary, secondary, equipment: type, equipmentIds: equipFor('', eqIds.split(',').filter(Boolean)), category, movement,
    kind, level: LEVEL[lvl], goals: goalsFor(kind, movement), defaultRestSec: restFor(kind, movement), instructions: how.split('|'), mistakes: bad.split('|'),
    alternatives: [], aliases: aliases.split(';').filter(Boolean), bodyweight: type === 'bodyweight' || undefined, source: 'authored' })
}

// ---- 3. free-exercise-db ----
const fedb = []
const fedbSeen = new Map()
for (const x of FEDB) {
  // not properly catalogued without any instructions: leave it out rather than ship an empty record
  if (!x.instructions.some(i => i.trim())) { report.fedbSkipped = [...(report.fedbSkipped ?? []), x.name]; continue }
  if (FEDB_INTERNAL[x.name]) { report.fedbDupes.push(`${x.name} = ${FEDB_INTERNAL[x.name]} (same dataset)`); continue }
  const same = SAME_AS[x.name]
  if (same) { if (!coreIds.has(same)) fail(`SAME_AS target ${same} missing`); corePatch[same].aliases.push(x.name); report.fedbSameAs.push(`${x.name} -> ${same}`); continue }
  const k = key(x.name, x.equipment)
  const hit = byKey.get(k)
  if (hit) {
    const tgt = corePatch[hit] ? corePatch[hit] : authored.find(a => a.id === hit)
    tgt.aliases.push(x.name)
    report.fedbDupes.push(`${x.name} = ${hit}`); continue
  }
  if (fedbSeen.has(k)) { report.fedbDupes.push(`${x.name} = ${fedbSeen.get(k)} (same dataset)`); continue }
  fedbSeen.set(k, x.name)
  const name = sentence(x.name)
  let id = 'fx-' + slug(x.id || x.name)
  while (ids.has(id)) id += '-2'
  ids.add(id); byKey.set(k, id)
  const primary = [...new Set(x.primaryMuscles.map(m => mapFedbMuscle(m, x.name)))]
  const secondary = [...new Set(x.secondaryMuscles.map(m => mapFedbMuscle(m, x.name)))].filter(m => !primary.includes(m))
  for (const m of [...primary, ...secondary]) if (!MUSCLES.has(m)) fail(`unmapped muscle ${m} in ${x.name}`)
  const kind = KIND[x.category] ?? 'strength'
  const type = /smith/i.test(x.name) ? 'smith' : ({ barbell: 'barbell', dumbbell: 'dumbbell', cable: 'cable', machine: 'machine', kettlebells: 'kettlebell', bands: 'band', 'e-z curl bar': 'ez-bar', 'body only': 'bodyweight' })[x.equipment] ?? (kind === 'cardio' ? 'cardio' : 'other')
  const category = kind === 'stretching' ? 'mobility' : kind === 'cardio' ? 'cardio' : primary.some(m => m === 'abs' || m === 'obliques') ? 'core' : primary.some(m => LEGS.has(m)) ? 'legs' : x.force === 'pull' ? 'pull' : 'push'
  const base = { name, primary, secondary, category, equipment: type }
  let movement = kind === 'stretching' ? ['mobility'] : movementOf(base)
  if (kind !== 'stretching' && x.mechanic && !movement.includes(x.mechanic) && (x.mechanic === 'compound' || x.mechanic === 'isolation')) movement = [...movement.filter(m => m !== 'compound' && m !== 'isolation'), x.mechanic]
  fedb.push({ id, ...base, equipmentIds: equipFor(x.name, FEDB_EQUIP[x.equipment] ?? [], kind === 'cardio' || kind === 'stretching'), movement, kind, level: LEVEL[x.level] ?? 'intermediate', goals: goalsFor(kind, movement),
    defaultRestSec: restFor(kind, movement), instructions: x.instructions.map(s => s.trim()).filter(Boolean), mistakes: [], alternatives: [],
    aliases: name.toLowerCase() === x.name.toLowerCase() ? [] : [x.name], bodyweight: x.equipment === 'body only' || undefined, source: 'free-exercise-db' })
}

for (const [target, names] of pendingAliases) {
  const tgt = corePatch[target] ?? fedb.find(f => f.id === target) ?? authored.find(a => a.id === target)
  if (!tgt) fail(`DUP_OF target ${target} missing`)
  tgt.aliases.push(...names.filter(n => n.toLowerCase() !== (tgt.name ?? '').toLowerCase()))
}

// ---- alternatives: up to 3 exercises from the app's library with the same first primary muscle and category ----
const pool = CORE.filter(c => c.category !== 'cardio')
for (const e of [...authored, ...fedb]) {
  if (e.kind === 'stretching' || e.kind === 'mobility' || e.kind === 'cardio') continue
  e.alternatives = pool.filter(c => c.primary[0] === e.primary[0] && c.category === e.category).sort((a, b) => Number(b.equipment === e.equipment) - Number(a.equipment === e.equipment)).slice(0, 3).map(c => c.id)
}

// names must be unique (case-insensitive); later sources get their equipment added in brackets
const taken = new Set(CORE.map(c => c.name.toLowerCase()))
for (const e of [...authored, ...fedb]) {
  let n = e.name
  if (taken.has(n.toLowerCase())) { e.aliases.unshift(n); n = `${n} (${EQUIP_LABEL[e.equipment]})` }
  if (taken.has(n.toLowerCase())) fail(`name collision: ${n} [${e.id}]`)
  e.name = n; taken.add(n.toLowerCase())
}

const KEEP_EMPTY = new Set(['instructions', 'mistakes', 'alternatives', 'secondary', 'primary'])
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([k, v]) => v !== undefined && !(Array.isArray(v) && v.length === 0 && !KEEP_EMPTY.has(k))))
for (const p of Object.values(corePatch)) p.aliases = [...new Set(p.aliases)]
const exercises = [...authored, ...fedb].map(clean)
const total = CORE.length + exercises.length
const catalogue = { version: CATALOGUE_VERSION, counts: { core: CORE.length, authored: authored.length, freeExerciseDb: fedb.length, total }, corePatches: corePatch, exercises }
writeFileSync(join(root, 'src/data/catalogue.json'), JSON.stringify(catalogue))

console.log(`catalogue v${CATALOGUE_VERSION}: core ${CORE.length} + authored ${authored.length} + free-exercise-db ${fedb.length} = ${total} exercises`)
console.log(`left out (no instructions): ${(report.fedbSkipped ?? []).length}`)
console.log(`merged as aliases: ${report.fedbDupes.length + report.fedbSameAs.length} dataset duplicates, ${report.authoredDupes.length} authored duplicates`)
if (REPORT) {
  const tok = (k) => new Set(k.split(' '))
  const all = [...CORE.map(c => [c.id, c.name, key(c.name, c.equipment)]), ...fedb.map(f => [f.id, f.name, key(f.name, f.equipment)])]
  report.authoredNear = []
  for (const a of authored) {
    const ka = tok(key(a.name, a.equipment)); let best = null, bj = 0
    for (const [id, n, k] of all) { const kb = tok(k); const inter = [...ka].filter(x => kb.has(x)).length; const j = inter / (ka.size + kb.size - inter); if (j > bj) { bj = j; best = `${n} [${id}]` } }
    if (bj >= 0.6) report.authoredNear.push(`${bj.toFixed(2)} ${a.name} [${a.id}] ~ ${best}`)
  }
  report.authoredNear.sort().reverse()
}
if (REPORT) for (const [k, v] of Object.entries(report)) { console.log(`\n# ${k} (${v.length})`); for (const l of v) console.log('  ' + l) }
