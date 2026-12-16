import type { Muscle } from '../../core/types'

// Simplified front and back body maps. Shapes are original and schematic, for showing which areas
// an exercise mainly trains, not anatomical detail.
type Shape = { d: string; m: Muscle }
const E = (cx: number, cy: number, rx: number, ry: number, rot = 0) =>
  `M${cx - rx} ${cy}a${rx} ${ry} ${rot} 1 0 ${2 * rx} 0a${rx} ${ry} ${rot} 1 0 ${-2 * rx} 0Z`
const mirror = (f: (s: 1 | -1) => string, m: Muscle): Shape[] => [{ d: f(1), m }, { d: f(-1), m }]
const at = (s: 1 | -1, x: number) => 60 + s * x

const FRONT: Shape[] = [
  ...mirror(s => `M${at(s, 3)} 52 Q${at(s, 18)} 48 ${at(s, 25)} 56 L${at(s, 24)} 70 Q${at(s, 14)} 76 ${at(s, 3)} 71 Z`, 'chest'),
  ...mirror(s => E(at(s, 29), 54, 6, 8), 'front-delts'),
  ...mirror(s => E(at(s, 34), 58, 3.5, 8), 'side-delts'),
  ...mirror(s => E(at(s, 31), 80, 5, 11), 'biceps'),
  ...mirror(s => `M${at(s, 30)} 94 L${at(s, 38)} 94 L${at(s, 37)} 120 L${at(s, 30)} 120 Z`, 'forearms'),
  { d: 'M52 76 L68 76 L67 112 L53 112 Z', m: 'abs' },
  ...mirror(s => `M${at(s, 10)} 78 L${at(s, 19)} 76 L${at(s, 17)} 108 L${at(s, 10)} 112 Z`, 'obliques'),
  ...mirror(s => `M${at(s, 5)} 44 L${at(s, 16)} 48 L${at(s, 8)} 50 Z`, 'traps'),
  ...mirror(s => `M${at(s, 4)} 128 L${at(s, 17)} 124 L${at(s, 19)} 170 L${at(s, 9)} 172 Z`, 'quads'),
  ...mirror(s => `M${at(s, 2)} 126 L${at(s, 5)} 126 L${at(s, 8)} 156 L${at(s, 4)} 150 Z`, 'adductors'),
  ...mirror(s => E(at(s, 20), 120, 3, 8), 'abductors'),
  ...mirror(s => E(at(s, 13), 198, 4, 13), 'calves'),
]
const BACK: Shape[] = [
  { d: 'M60 40 L74 52 L66 78 L60 82 L54 78 L46 52 Z', m: 'traps' },
  ...mirror(s => E(at(s, 29), 56, 6, 8), 'rear-delts'),
  ...mirror(s => E(at(s, 34), 58, 3.5, 8), 'side-delts'),
  ...mirror(s => `M${at(s, 6)} 60 L${at(s, 20)} 58 L${at(s, 20)} 72 L${at(s, 7)} 76 Z`, 'upper-back'),
  ...mirror(s => `M${at(s, 8)} 78 L${at(s, 22)} 70 L${at(s, 18)} 100 L${at(s, 8)} 104 Z`, 'lats'),
  { d: 'M54 100 L66 100 L67 116 L53 116 Z', m: 'lower-back' },
  ...mirror(s => E(at(s, 31), 80, 5, 11), 'triceps'),
  ...mirror(s => `M${at(s, 30)} 94 L${at(s, 38)} 94 L${at(s, 37)} 120 L${at(s, 30)} 120 Z`, 'forearms'),
  ...mirror(s => E(at(s, 10), 128, 10, 10), 'glutes'),
  ...mirror(s => E(at(s, 20), 120, 3, 8), 'abductors'),
  ...mirror(s => `M${at(s, 4)} 142 L${at(s, 17)} 140 L${at(s, 17)} 172 L${at(s, 7)} 174 Z`, 'hamstrings'),
  ...mirror(s => E(at(s, 12), 196, 5.5, 14), 'calves'),
]

function Silhouette() {
  return (
    <g className="mm-body">
      <circle cx={60} cy={22} r={11} />
      <path d="M54 32 L66 32 L67 42 L53 42 Z" />
      <path d="M34 48 Q60 38 86 48 L84 84 Q80 112 79 122 L41 122 Q40 112 36 84 Z" />
      <path d="M34 50 L24 52 L22 96 L28 124 L35 124 L38 96 L38 60 Z" /><path d="M86 50 L96 52 L98 96 L92 124 L85 124 L82 96 L82 60 Z" />
      <path d="M41 120 L59 124 L58 176 L56 226 L46 226 L44 176 Z" /><path d="M79 120 L61 124 L62 176 L64 226 L74 226 L76 176 Z" />
    </g>
  )
}

export function MuscleMap({ primary, secondary, size = 120 }: { primary: Muscle[]; secondary: Muscle[]; size?: number }) {
  const cls = (m: Muscle) => (primary.includes(m) ? 'mm-primary' : secondary.includes(m) ? 'mm-secondary' : 'mm-off')
  const view = (shapes: Shape[], label: string) => (
    <figure className="mm-view">
      <svg viewBox="12 6 96 226" width={size / 2} height={size * 1.18} aria-hidden>
        <Silhouette />
        {shapes.map((s, i) => <path key={i} d={s.d} className={cls(s.m)} />)}
      </svg>
      <figcaption className="tiny muted">{label}</figcaption>
    </figure>
  )
  return <div className="mm" role="img" aria-label={`Works ${primary.join(', ')}${secondary.length ? `; also ${secondary.join(', ')}` : ''}`}>{view(FRONT, 'Front')}{view(BACK, 'Back')}</div>
}

/** Front and back map shaded by a value per muscle (e.g. weekly sets). Tapping a muscle selects it. */
export function MuscleHeatMap({ values, target = 10, selected, onSelect, size = 300, label }: { values: Map<Muscle, number>; target?: number; selected?: Muscle; onSelect: (m: Muscle) => void; size?: number; label: string }) {
  const level = (m: Muscle) => { const v = values.get(m) ?? 0; return v <= 0 ? 0 : Math.min(1, 0.2 + 0.8 * v / target) }
  const view = (shapes: Shape[], cap: string) => (
    <figure className="mm-view">
      <svg viewBox="12 6 96 226" width={size / 2} height={size * 1.18} aria-hidden>
        <Silhouette />
        {shapes.map((s, i) => <path key={i} d={s.d} className={'mm-heat' + (selected === s.m ? ' sel' : '')} style={{ fillOpacity: Math.max(0.08, level(s.m)) }} onClick={() => onSelect(s.m)} />)}
      </svg>
      <figcaption className="tiny muted">{cap}</figcaption>
    </figure>
  )
  return <div className="mm heat" role="img" aria-label={label}>{view(FRONT, 'Front')}{view(BACK, 'Back')}</div>
}
