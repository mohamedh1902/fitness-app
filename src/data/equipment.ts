import type { Equipment } from '../core/types'

// Equipment catalogue. Counting method: one entry per distinct piece of equipment or attachment that a
// lifter would choose between (a plate-loaded and a selectorised chest press are different machines;
// a 10 kg and a 12 kg dumbbell are the same entry). Each entry maps to one of the app's broad
// equipment types so older filters keep working. Generic names only, no brands.
export type EquipmentGroup = 'bars' | 'plates' | 'dumbbells' | 'kettlebells' | 'cable-stations' | 'cable-attachments' | 'racks' | 'benches' | 'smith'
  | 'plate-loaded' | 'selectorised' | 'bodyweight' | 'bands' | 'suspension' | 'balls' | 'cardio' | 'conditioning' | 'strongman' | 'mobility' | 'grip' | 'accessories'

export interface EquipmentItem { id: string; name: string; group: EquipmentGroup; type: Equipment }

export const EQUIPMENT_GROUP_LABEL: Record<EquipmentGroup, string> = {
  bars: 'Bars', plates: 'Plates', dumbbells: 'Dumbbells', kettlebells: 'Kettlebells', 'cable-stations': 'Cable stations', 'cable-attachments': 'Cable attachments',
  racks: 'Racks and stands', benches: 'Benches and stations', smith: 'Smith machines', 'plate-loaded': 'Plate-loaded machines', selectorised: 'Selectorised (pin) machines',
  bodyweight: 'Bodyweight stations', bands: 'Bands', suspension: 'Suspension and rings', balls: 'Balls', cardio: 'Cardio machines', conditioning: 'Conditioning',
  strongman: 'Strongman', mobility: 'Mobility and recovery', grip: 'Grip', accessories: 'Accessories',
}

type Row = [id: string, name: string, type: Equipment]
const G: Record<EquipmentGroup, Row[]> = {
  bars: [
    ['olympic-barbell', 'Olympic barbell (20 kg)', 'barbell'], ['womens-barbell', "Women's Olympic barbell (15 kg)", 'barbell'], ['technique-bar', 'Technique bar', 'barbell'],
    ['power-bar', 'Power bar', 'barbell'], ['deadlift-bar', 'Deadlift bar', 'barbell'], ['squat-bar', 'Squat bar', 'barbell'], ['ez-curl-bar', 'EZ curl bar', 'ez-bar'],
    ['straight-curl-bar', 'Straight curl bar (short)', 'barbell'], ['fixed-barbell', 'Fixed-weight barbell', 'barbell'], ['fixed-ez-bar', 'Fixed-weight EZ bar', 'ez-bar'],
    ['trap-bar', 'Trap bar (hex bar)', 'barbell'], ['open-trap-bar', 'Open trap bar', 'barbell'], ['safety-squat-bar', 'Safety squat bar', 'barbell'],
    ['cambered-bar', 'Cambered bar', 'barbell'], ['swiss-bar', 'Multi-grip (Swiss) bar', 'barbell'], ['axle-bar', 'Axle (fat) bar', 'barbell'],
    ['buffalo-bar', 'Buffalo (bow) bar', 'barbell'], ['duffalo-bar', 'Curved squat bar', 'barbell'], ['tricep-bar', 'Triceps (hammer curl) bar', 'ez-bar'],
    ['landmine', 'Landmine attachment', 'barbell'], ['landmine-handle', 'Landmine handle', 'barbell'], ['dowel', 'Dowel or PVC pipe', 'other'],
  ],
  plates: [
    ['iron-plates', 'Iron weight plates', 'barbell'], ['bumper-plates', 'Bumper plates', 'barbell'], ['change-plates', 'Change plates', 'barbell'],
    ['fractional-plates', 'Fractional plates', 'barbell'], ['grip-plates', 'Plates with handles', 'other'], ['loading-pin', 'Loading pin', 'other'],
  ],
  dumbbells: [
    ['fixed-dumbbells', 'Fixed dumbbells', 'dumbbell'], ['hex-dumbbells', 'Hex dumbbells', 'dumbbell'], ['adjustable-dumbbells', 'Adjustable dumbbells', 'dumbbell'],
    ['loadable-dumbbell', 'Loadable dumbbell handles', 'dumbbell'], ['light-dumbbells', 'Light dumbbells (rehab)', 'dumbbell'],
  ],
  kettlebells: [
    ['cast-kettlebell', 'Cast iron kettlebell', 'kettlebell'], ['competition-kettlebell', 'Competition kettlebell', 'kettlebell'], ['adjustable-kettlebell', 'Adjustable kettlebell', 'kettlebell'],
  ],
  'cable-stations': [
    ['cable-crossover', 'Cable crossover (two towers)', 'cable'], ['functional-trainer', 'Functional trainer (dual adjustable pulley)', 'cable'],
    ['single-cable-column', 'Single adjustable cable column', 'cable'], ['lat-pulldown-station', 'Lat pulldown station', 'cable'], ['seated-row-station', 'Seated cable row station', 'cable'],
    ['dual-pulley-station', 'Dual pulley pulldown/row combo', 'cable'], ['cable-multi-station', 'Multi-station cable gym', 'cable'], ['bilateral-pulldown-cable', 'Dual-handle independent pulldown', 'cable'],
  ],
  'cable-attachments': [
    ['straight-bar-attachment', 'Straight bar attachment', 'cable'], ['rotating-straight-bar', 'Rotating straight bar', 'cable'], ['ez-cable-bar', 'EZ cable bar', 'cable'],
    ['v-bar', 'V-bar (close-grip triceps bar)', 'cable'], ['close-grip-row-handle', 'Close-grip row handle (double D)', 'cable'], ['rope-attachment', 'Triceps rope', 'cable'],
    ['single-d-handle', 'Single D handle', 'cable'], ['stirrup-handle', 'Stirrup handle', 'cable'], ['lat-bar', 'Lat pulldown bar', 'cable'], ['wide-lat-bar', 'Wide-grip lat bar', 'cable'],
    ['neutral-lat-bar', 'Neutral-grip lat bar', 'cable'], ['multi-grip-lat-bar', 'Multi-grip lat bar', 'cable'], ['medium-neutral-handle', 'Medium-width neutral handle', 'cable'],
    ['wide-neutral-handle', 'Wide neutral handle', 'cable'], ['ankle-strap', 'Ankle strap (cuff)', 'cable'], ['cable-belt', 'Cable hip belt', 'cable'], ['ball-grip', 'Ball grips', 'cable'],
    ['cable-bar-short', 'Short straight bar', 'cable'], ['dual-rope', 'Dual single-ended ropes', 'cable'], ['cable-head-harness', 'Head harness', 'cable'], ['carabiner', 'Carabiner and chain extender', 'cable'],
  ],
  racks: [
    ['power-rack', 'Power rack', 'barbell'], ['half-rack', 'Half rack', 'barbell'], ['squat-stand', 'Squat stands', 'barbell'], ['monolift', 'Monolift', 'barbell'],
    ['wall-rack', 'Fold-away wall rack', 'barbell'], ['deadlift-platform', 'Deadlift platform', 'barbell'], ['jerk-blocks', 'Jerk blocks', 'barbell'], ['pull-blocks', 'Pulling blocks', 'barbell'],
    ['safety-straps', 'Safety straps or spotter arms', 'barbell'], ['dip-attachment', 'Rack dip attachment', 'bodyweight'], ['band-pegs', 'Band pegs', 'band'], ['chains', 'Lifting chains', 'barbell'],
  ],
  benches: [
    ['flat-bench', 'Flat bench', 'other'], ['adjustable-bench', 'Adjustable bench', 'other'], ['decline-bench', 'Decline bench', 'other'], ['preacher-bench', 'Preacher bench', 'other'],
    ['olympic-flat-bench', 'Olympic flat bench press station', 'barbell'], ['olympic-incline-bench', 'Olympic incline bench press station', 'barbell'], ['olympic-decline-bench', 'Olympic decline bench press station', 'barbell'],
    ['military-bench', 'Seated shoulder press bench', 'barbell'], ['utility-bench', 'Utility (upright) bench', 'other'], ['ab-bench', 'Ab (sit-up) bench', 'bodyweight'],
    ['ghd', 'Glute-ham developer (GHD)', 'bodyweight'], ['hyperextension-bench', '45° hyperextension bench (Roman chair)', 'bodyweight'], ['horizontal-back-extension', 'Horizontal back extension bench', 'bodyweight'],
    ['reverse-hyper', 'Reverse hyper', 'machine'], ['nordic-bench', 'Nordic curl bench', 'bodyweight'], ['hip-thrust-bench', 'Hip thrust bench', 'other'], ['incline-bench-chest-support', 'Chest-supported row bench', 'other'],
    ['seal-row-bench', 'Seal row bench', 'other'], ['flat-step', 'Aerobic step', 'bodyweight'], ['plyo-box', 'Plyo box', 'bodyweight'], ['soft-plyo-box', 'Soft plyo box', 'bodyweight'],
  ],
  smith: [
    ['smith-machine', 'Smith machine', 'smith'], ['angled-smith', 'Angled Smith machine', 'smith'], ['counterbalanced-smith', 'Counterbalanced Smith machine', 'smith'], ['3d-smith', 'Multi-plane (3D) Smith machine', 'smith'],
  ],
  'plate-loaded': [
    ['pl-chest-press', 'Plate-loaded chest press', 'machine'], ['pl-incline-press', 'Plate-loaded incline chest press', 'machine'], ['pl-decline-press', 'Plate-loaded decline chest press', 'machine'],
    ['pl-wide-chest-press', 'Plate-loaded wide chest press', 'machine'], ['pl-shoulder-press', 'Plate-loaded shoulder press', 'machine'], ['pl-lateral-raise', 'Plate-loaded lateral raise', 'machine'],
    ['pl-high-row', 'Plate-loaded high row', 'machine'], ['pl-low-row', 'Plate-loaded low row', 'machine'], ['pl-iso-row', 'Plate-loaded iso-lateral row', 'machine'],
    ['pl-pulldown', 'Plate-loaded pulldown', 'machine'], ['pl-pullover', 'Plate-loaded pullover', 'machine'], ['pl-dy-row', 'Plate-loaded seated row (chest pad)', 'machine'],
    ['t-bar-row-platform', 'T-bar row platform', 'barbell'], ['chest-supported-t-bar', 'Chest-supported T-bar row', 'machine'], ['pl-leg-press', '45° leg press', 'machine'],
    ['pl-horizontal-leg-press', 'Plate-loaded horizontal leg press', 'machine'], ['vertical-leg-press', 'Vertical leg press', 'machine'], ['pl-hack-squat', 'Hack squat machine', 'machine'],
    ['pendulum-squat', 'Pendulum squat machine', 'machine'], ['belt-squat', 'Belt squat machine', 'machine'], ['v-squat', 'V-squat machine', 'machine'],
    ['pl-linear-leg-press', 'Linear leg press (sled)', 'machine'], ['pl-seated-calf', 'Plate-loaded seated calf raise', 'machine'], ['pl-standing-calf', 'Plate-loaded standing calf raise', 'machine'],
    ['hip-thrust-machine', 'Hip thrust machine', 'machine'], ['pl-glute-drive', 'Plate-loaded glute bridge machine', 'machine'], ['ground-base-jammer', 'Ground-based jammer press', 'machine'],
    ['pl-preacher-curl', 'Plate-loaded preacher curl', 'machine'], ['pl-dip', 'Plate-loaded seated dip', 'machine'], ['pl-shrug', 'Plate-loaded shrug machine', 'machine'],
    ['pl-leg-extension', 'Plate-loaded leg extension', 'machine'], ['pl-lying-leg-curl', 'Plate-loaded lying leg curl', 'machine'], ['pl-kneeling-leg-curl', 'Plate-loaded kneeling leg curl', 'machine'],
    ['pl-squat-lunge', 'Squat/lunge machine', 'machine'], ['tibia-machine', 'Tibialis raise machine', 'machine'], ['sissy-squat-bench', 'Sissy squat bench', 'bodyweight'],
    ['pl-calf-donkey', 'Donkey calf raise machine', 'machine'], ['pl-ab-crunch', 'Plate-loaded ab crunch', 'machine'], ['pl-chin-dip-row', 'Plate-loaded rear delt / row machine', 'machine'],
    ['pl-bicep-curl', 'Plate-loaded standing biceps curl', 'machine'],
  ],
  selectorised: [
    ['chest-press-machine', 'Chest press machine', 'machine'], ['incline-chest-press-machine', 'Incline chest press machine', 'machine'], ['converging-chest-press', 'Converging chest press machine', 'machine'],
    ['pec-deck-machine', 'Pec deck / rear delt machine', 'machine'], ['shoulder-press-machine', 'Shoulder press machine', 'machine'], ['converging-shoulder-press', 'Converging shoulder press machine', 'machine'],
    ['lateral-raise-machine', 'Seated lateral raise machine', 'machine'], ['standing-lateral-machine', 'Standing lateral raise machine', 'machine'], ['lat-pulldown-machine', 'Lat pulldown machine (pin, lever arms)', 'machine'],
    ['seated-row-machine', 'Seated row machine (chest pad)', 'machine'], ['converging-row', 'Converging row machine', 'machine'], ['assisted-pullup-machine', 'Assisted pull-up/dip machine', 'machine'],
    ['pullover-machine', 'Pullover machine', 'machine'], ['biceps-curl-machine', 'Biceps curl machine', 'machine'], ['preacher-curl-machine', 'Preacher curl machine', 'machine'],
    ['triceps-extension-machine', 'Triceps extension machine', 'machine'], ['triceps-press-machine', 'Triceps press (seated dip) machine', 'machine'], ['ab-crunch-machine', 'Ab crunch machine', 'machine'],
    ['rotary-torso', 'Rotary torso machine', 'machine'], ['back-extension-machine', 'Back extension machine', 'machine'], ['leg-extension-machine', 'Leg extension machine', 'machine'],
    ['seated-leg-curl-machine', 'Seated leg curl machine', 'machine'], ['lying-leg-curl-machine', 'Lying leg curl machine', 'machine'], ['standing-leg-curl-machine', 'Standing leg curl machine', 'machine'],
    ['kneeling-leg-curl-machine', 'Kneeling leg curl machine', 'machine'], ['hip-abductor-machine', 'Hip abductor machine', 'machine'], ['hip-adductor-machine', 'Hip adductor machine', 'machine'],
    ['multi-hip-machine', 'Multi-hip machine', 'machine'], ['glute-kickback-machine', 'Glute kickback machine', 'machine'], ['standing-calf-machine', 'Standing calf raise machine', 'machine'],
    ['seated-calf-machine', 'Seated calf raise machine', 'machine'], ['selectorised-leg-press', 'Seated leg press (pin-loaded)', 'machine'], ['shrug-machine', 'Shrug machine', 'machine'],
    ['dip-machine', 'Dip machine', 'machine'], ['rear-delt-machine', 'Rear delt machine (dedicated)', 'machine'], ['chest-fly-machine', 'Chest fly machine (dedicated)', 'machine'],
    ['hip-thrust-pin', 'Glute bridge machine (pin-loaded)', 'machine'], ['wrist-curl-machine', 'Wrist curl machine', 'machine'], ['neck-machine', 'Neck machine', 'machine'],
    ['lateral-raise-cable-machine', 'Cable lateral raise machine', 'machine'],
  ],
  bodyweight: [
    ['pull-up-bar', 'Pull-up bar', 'bodyweight'], ['doorway-bar', 'Doorway pull-up bar', 'bodyweight'], ['dip-bars', 'Parallel dip bars', 'bodyweight'], ['dip-station', 'Dip station / captain\'s chair', 'bodyweight'],
    ['parallettes', 'Parallettes', 'bodyweight'], ['push-up-handles', 'Push-up handles', 'bodyweight'], ['monkey-bars', 'Monkey bars', 'bodyweight'], ['climbing-rope', 'Climbing rope', 'bodyweight'],
    ['peg-board', 'Peg board', 'bodyweight'], ['wall-bars', 'Wall bars (stall bars)', 'bodyweight'], ['floor', 'Floor (no equipment)', 'bodyweight'], ['wall', 'Wall', 'bodyweight'], ['stairs', 'Stairs', 'bodyweight'],
  ],
  bands: [
    ['loop-band', 'Long loop band', 'band'], ['mini-band', 'Mini loop band', 'band'], ['fabric-hip-band', 'Fabric hip band', 'band'], ['tube-band', 'Tube band with handles', 'band'],
    ['flat-therapy-band', 'Flat therapy band', 'band'], ['figure-8-band', 'Figure-8 band', 'band'], ['pull-up-assist-band', 'Pull-up assistance band', 'band'], ['door-anchor', 'Band door anchor', 'band'],
  ],
  suspension: [
    ['suspension-trainer', 'Suspension trainer', 'bodyweight'], ['gym-rings', 'Gymnastic rings', 'bodyweight'], ['nunchuck-straps', 'Hanging ab straps', 'bodyweight'],
  ],
  balls: [
    ['medicine-ball', 'Medicine ball', 'other'], ['slam-ball', 'Slam ball', 'other'], ['wall-ball', 'Wall ball (soft medicine ball)', 'other'], ['stability-ball', 'Stability (Swiss) ball', 'other'],
    ['bosu', 'Half balance ball', 'other'], ['mini-ball', 'Mini Pilates ball', 'other'],
  ],
  cardio: [
    ['treadmill', 'Treadmill', 'cardio'], ['curved-treadmill', 'Curved (self-powered) treadmill', 'cardio'], ['upright-bike', 'Upright exercise bike', 'cardio'], ['recumbent-bike', 'Recumbent bike', 'cardio'],
    ['spin-bike', 'Indoor cycling bike', 'cardio'], ['air-bike', 'Air bike', 'cardio'], ['rowing-machine', 'Rowing machine', 'cardio'], ['ski-erg', 'Ski ergometer', 'cardio'], ['bike-erg', 'Bike ergometer', 'cardio'],
    ['elliptical', 'Elliptical cross-trainer', 'cardio'], ['stair-climber', 'Stair climber (revolving stairs)', 'cardio'], ['stepper', 'Stepper', 'cardio'], ['vertical-climber', 'Vertical climber', 'cardio'],
    ['arc-trainer', 'Arc trainer', 'cardio'], ['upper-body-ergometer', 'Upper body ergometer (arm bike)', 'cardio'], ['ladder-climber', 'Rotating ladder machine', 'cardio'], ['swimming-pool', 'Swimming pool', 'cardio'],
    ['road-bike', 'Bike (outdoor)', 'cardio'], ['running-track', 'Running track or road', 'cardio'], ['walking-pad', 'Walking pad', 'cardio'],
  ],
  conditioning: [
    ['sled', 'Push sled', 'other'], ['drag-sled', 'Drag sled', 'other'], ['sled-harness', 'Sled harness', 'other'], ['battle-rope', 'Battle rope', 'other'], ['jump-rope', 'Jump rope', 'other'],
    ['weighted-rope', 'Weighted jump rope', 'other'], ['agility-ladder', 'Agility ladder', 'other'], ['cones', 'Cones', 'other'], ['hurdles', 'Mini hurdles', 'other'], ['sandbag', 'Sandbag', 'other'],
    ['bulgarian-bag', 'Crescent sandbag', 'other'], ['weight-vest', 'Weight vest', 'other'], ['sledgehammer', 'Sledgehammer', 'other'], ['parachute', 'Resistance parachute', 'other'], ['clubbell', 'Clubbell', 'other'],
    ['indian-clubs', 'Indian clubs', 'other'], ['steel-mace', 'Steel mace', 'other'], ['punch-bag', 'Punch bag', 'other'], ['boxing-gloves', 'Boxing gloves', 'other'],
  ],
  strongman: [
    ['atlas-stone', 'Atlas stone', 'other'], ['farmers-handles', "Farmer's walk handles", 'other'], ['yoke', 'Yoke', 'other'], ['log', 'Log', 'barbell'], ['keg', 'Keg', 'other'], ['tyre', 'Tyre', 'other'],
    ['husafell', 'Carry stone', 'other'], ['frame-carry', 'Carry frame', 'other'], ['circus-dumbbell', 'Circus dumbbell', 'dumbbell'], ['viking-press', 'Viking press attachment', 'barbell'], ['stone-platform', 'Stone loading platform', 'other'],
  ],
  mobility: [
    ['foam-roller', 'Foam roller', 'other'], ['massage-ball', 'Massage ball', 'other'], ['peanut-ball', 'Double massage ball', 'other'], ['massage-stick', 'Massage stick', 'other'], ['yoga-mat', 'Exercise mat', 'bodyweight'],
    ['yoga-block', 'Yoga block', 'other'], ['stretch-strap', 'Stretching strap', 'other'], ['slant-board', 'Slant board', 'other'], ['balance-pad', 'Balance pad', 'other'], ['wobble-board', 'Wobble board', 'other'],
    ['massage-gun', 'Massage gun', 'other'],
  ],
  grip: [
    ['hand-gripper', 'Hand gripper', 'other'], ['wrist-roller', 'Wrist roller', 'other'], ['fat-grips', 'Thick grip attachments', 'other'], ['pinch-block', 'Pinch block', 'other'], ['grip-ball', 'Grip ball', 'other'],
    ['finger-bands', 'Finger extensor bands', 'band'], ['rice-bucket', 'Rice bucket', 'other'], ['towel', 'Towel', 'other'],
  ],
  accessories: [
    ['dip-belt', 'Dip belt', 'other'], ['lifting-straps', 'Lifting straps', 'other'], ['ab-wheel', 'Ab wheel', 'other'], ['sliders', 'Gliding discs', 'other'], ['ankle-weights', 'Ankle weights', 'other'],
    ['wrist-weights', 'Wrist weights', 'other'], ['heel-wedge', 'Squat wedge', 'other'], ['deficit-plate', 'Deficit platform', 'other'], ['bench-blocks', 'Bench press boards', 'barbell'],
    ['hip-thrust-pad', 'Barbell pad', 'barbell'], ['ab-mat', 'Ab mat', 'bodyweight'], ['dip-harness', 'Hip belt (belt squat)', 'other'], ['lifting-belt', 'Lifting belt', 'other'],
  ],
}

export const EQUIPMENT_CATALOGUE: EquipmentItem[] = (Object.keys(G) as EquipmentGroup[]).flatMap(group => G[group].map(([id, name, type]) => ({ id, name, group, type })))
export const EQUIPMENT_BY_ID: Record<string, EquipmentItem> = Object.fromEntries(EQUIPMENT_CATALOGUE.map(e => [e.id, e]))
