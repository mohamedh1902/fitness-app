import { memo, useEffect, useRef, useState, type ReactElement } from 'react'
import { Pause, Play } from 'lucide-react'
import { GROUND, L, poseAt, type Pattern, type Prop, type Pt, type Skeleton } from './engine'
import { PATTERNS } from './patterns'

const VB = '0 -54 200 210'

function seg(a: Pt, b: Pt) { return `M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}` }

function Props({ props, sk, back }: { props: Prop[]; sk: Skeleton; back: boolean }) {
  // back = drawn behind the body (benches, machines); front = held equipment
  const near = sk.arms[sk.arms.length - 1], far = sk.arms[0]
  const leg = sk.legs[sk.legs.length - 1]
  const out: ReactElement[] = []
  props.forEach((p, i) => {
    const k = `${p.t}${i}`
    if (back) {
      if (p.t === 'bench') {
        const a = ((p.angle ?? -90) * Math.PI) / 180
        const e: Pt = [p.x + p.w * Math.sin(a), p.y - p.w * Math.cos(a)]
        out.push(<path key={k} d={seg([p.x, p.y], e)} className="fg-prop-pad" />)
        if (p.legs) {
          const lo = Math.min(p.x, e[0]) + 6, hi = Math.max(p.x, e[0]) - 6
          const y0 = Math.max(p.y, e[1]) + 4
          if (hi - lo > 10) out.push(<path key={k + 'l'} d={`${seg([lo, y0], [lo, GROUND])}${seg([hi, y0], [hi, GROUND])}`} className="fg-prop-line" />)
          else out.push(<path key={k + 'l'} d={seg([(lo + hi) / 2, y0], [(lo + hi) / 2, GROUND])} className="fg-prop-line" />)
        }
      }
      if (p.t === 'pad') out.push(<rect key={k} x={p.x} y={p.y} width={p.w} height={p.h} rx={3} className="fg-prop-fill" />)
      if (p.t === 'bar') out.push(<path key={k} d={seg([p.x ?? 70, p.y], [(p.x ?? 70) + (p.w ?? 60), p.y])} className="fg-prop-line thick" />)
      if (p.t === 'tread') out.push(<rect key={k} x={40} y={GROUND - 4} width={130} height={8} rx={4} className="fg-prop-fill" />)
      if (p.t === 'bike') out.push(<g key={k} className="fg-prop-line"><path d={`${seg([82, 86], [110, 122])}${seg([110, 122], [144, 64])}${seg([144, 64], [140, 54])}${seg([70, 82], [92, 82])}${seg([110, 122], [96, GROUND])}${seg([110, 122], [128, GROUND])}`} /><circle cx={110} cy={122} r={14} /></g>)
      if (p.t === 'rower') out.push(<g key={k} className="fg-prop-line"><path d={`${seg([30, 136], [170, 136])}${seg([40, 136], [40, GROUND])}${seg([160, 136], [160, GROUND])}`} /><rect x={50} y={128} width={60} height={6} rx={2} className="fg-prop-fill" /><circle cx={176} cy={110} r={10} /></g>)
    } else {
      if (p.t === 'barbell') out.push(<g key={k}><circle cx={near.h[0]} cy={near.h[1]} r={14} className="fg-plate" /><circle cx={near.h[0]} cy={near.h[1]} r={3} className="fg-hub" /></g>)
      if (p.t === 'dumbbell') for (const a of sk.view === 'front' ? sk.arms : [far, near]) {
        out.push(<g key={k + a.h.join()}><circle cx={a.h[0]} cy={a.h[1]} r={6.5} className="fg-plate" opacity={a.far ? 0.55 : 1} /></g>)
        if (sk.view === 'side' && (far.h[0] === near.h[0] && far.h[1] === near.h[1])) break
      }
      if (p.t === 'kettlebell') out.push(<g key={k}><circle cx={near.h[0]} cy={near.h[1] + 9} r={8} className="fg-plate" /><path d={`M${near.h[0] - 5} ${near.h[1] + 3}Q${near.h[0]} ${near.h[1] - 6} ${near.h[0] + 5} ${near.h[1] + 3}`} className="fg-prop-line" /></g>)
      if (p.t === 'cable') {
        const ends = p.attach === 'foot' ? [leg.a] : p.attach === 'hands' ? sk.arms.map(a => a.h) : [near.h]
        ends.forEach((e, j) => {
          const anc: Pt = p.attach === 'hands' && sk.view === 'front' && e[0] < sk.hip[0] ? [2 * sk.hip[0] - p.anchor[0], p.anchor[1]] : p.anchor
          out.push(<path key={k + j} d={seg(anc, e)} className="fg-cable" />, <circle key={k + 'a' + j} cx={anc[0]} cy={anc[1]} r={3.5} className="fg-hub" />)
        })
      }
      if (p.t === 'handlebar' && sk.arms.length === 2) out.push(<path key={k} d={seg([sk.arms[0].h[0] - 6, sk.arms[0].h[1]], [sk.arms[1].h[0] + 6, sk.arms[1].h[1]])} className="fg-prop-line thick" />)
      if (p.t === 'roller') out.push(<circle key={k} cx={leg.a[0] + p.dx} cy={leg.a[1] + p.dy} r={5.5} className="fg-prop-fill" />)
      if (p.t === 'platform') {
        const d: Pt = [leg.toe[0] - leg.a[0], leg.toe[1] - leg.a[1]]
        const len = Math.hypot(d[0], d[1]) || 1
        const u: Pt = [d[0] / len, d[1] / len], n: Pt = [u[1], -u[0]]
        const c: Pt = [leg.a[0] + u[0] * 6 + n[0] * 4, leg.a[1] + u[1] * 6 + n[1] * 4]
        out.push(<path key={k} d={seg([c[0] - u[0] * 18, c[1] - u[1] * 18], [c[0] + u[0] * 18, c[1] + u[1] * 18])} className="fg-prop-line thick" />)
      }
      if (p.t === 'wheel') out.push(<circle key={k} cx={near.h[0]} cy={near.h[1] + 7} r={8} className="fg-plate" />)
    }
  })
  return <>{out}</>
}

function Body({ sk }: { sk: Skeleton }) {
  const limb = (a: Pt, b: Pt, c: Pt, far: boolean, w: number, key: string) => <path key={key} d={`M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}L${c[0].toFixed(1)} ${c[1].toFixed(1)}`} className={far ? 'fg-limb far' : 'fg-limb'} strokeWidth={w} />
  const farLegs = sk.legs.filter(l => l.far), nearLegs = sk.legs.filter(l => !l.far)
  const farArms = sk.arms.filter(a => a.far), nearArms = sk.arms.filter(a => !a.far)
  return (
    <g>
      {farLegs.map((l, i) => <g key={'fl' + i}>{limb(l.h, l.k, l.a, true, 10, 'fll' + i)}<path d={seg(l.a, l.toe)} className="fg-limb far" strokeWidth={6} /></g>)}
      {farArms.map((a, i) => limb(a.s, a.e, a.h, true, 7.5, 'fa' + i))}
      <path d={seg(sk.hip, sk.shoulder)} className="fg-limb torso" strokeWidth={sk.view === 'front' ? 26 : 18} />
      {sk.view === 'front' && <path d={seg([sk.shoulder[0] - L.shoulderW, sk.shoulder[1]], [sk.shoulder[0] + L.shoulderW, sk.shoulder[1]])} className="fg-limb torso" strokeWidth={9} />}
      {sk.view === 'front' && <path d={seg([sk.hip[0] - L.hipW, sk.hip[1]], [sk.hip[0] + L.hipW, sk.hip[1]])} className="fg-limb torso" strokeWidth={13} />}
      {nearLegs.map((l, i) => <g key={'nl' + i}>{limb(l.h, l.k, l.a, false, 11, 'nll' + i)}<path d={seg(l.a, l.toe)} className="fg-limb" strokeWidth={6.5} /></g>)}
      <path d={seg(sk.shoulder, sk.neck)} className="fg-limb" strokeWidth={7} />
      <circle cx={sk.head[0]} cy={sk.head[1]} r={L.head} className="fg-head" />
      {nearArms.map((a, i) => limb(a.s, a.e, a.h, false, 8, 'na' + i))}
    </g>
  )
}

export const FigureFrame = memo(function FigureFrame({ pattern, phase }: { pattern: Pattern; phase: number }) {
  const sk = poseAt(pattern, phase)
  return (
    <>
      <path d={seg([4, GROUND + 3], [196, GROUND + 3])} className="fg-ground" />
      <Props props={pattern.props ?? []} sk={sk} back />
      <Body sk={sk} />
      <Props props={pattern.props ?? []} sk={sk} back={false} />
    </>
  )
})

/** Square viewBox hugging the figure (for small thumbnails). */
function fitBox(pattern: Pattern, phase: number) {
  const sk = poseAt(pattern, phase)
  const pts: Pt[] = [sk.head, sk.hip, ...sk.arms.flatMap(a => [a.e, a.h]), ...sk.legs.flatMap(l => [l.k, l.a, l.toe])]
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1])
  const x0 = Math.min(...xs) - 14, x1 = Math.max(...xs) + 14, y0 = Math.min(...ys) - 14, y1 = Math.max(...ys) + 10
  const side = Math.max(x1 - x0, y1 - y0)
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2
  return `${(cx - side / 2).toFixed(1)} ${(cy - side / 2).toFixed(1)} ${side.toFixed(1)} ${side.toFixed(1)}`
}

const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Animated movement illustration. Plays only while on screen; respects reduced motion (static frames
 * side by side with a play button) and the app's motion setting.
 */
export function Figure({ id, size = 180, animate = true, label, still, fit }: { id: string; size?: number; animate?: boolean; label: string; still?: 'start' | 'end' | 'mid'; fit?: boolean }) {
  const pattern = PATTERNS[id]
  const ref = useRef<SVGSVGElement>(null)
  const [phase, setPhase] = useState(still === 'end' ? 0.5 : still === 'mid' ? 0.25 : 0)
  const motionOff = () => reduced() || document.documentElement.dataset.motion === 'off'
  const [playing, setPlaying] = useState(() => animate && !still && !motionOff())
  useEffect(() => {
    if (!playing || !pattern) return
    let raf = 0, visible = true, start = performance.now() - phase * (pattern.ms ?? 2600)
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting })
    if (ref.current) io.observe(ref.current)
    const tick = (now: number) => {
      if (visible && !document.hidden) setPhase((((now - start) / (pattern.ms ?? 2600)) % 1 + 1) % 1)
      else start = now - phase * (pattern.ms ?? 2600)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => { cancelAnimationFrame(raf); io.disconnect() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, pattern])
  if (!pattern) return null
  const canAnimate = animate && !still
  return (
    <div className="figure" style={{ width: size }}>
      <svg ref={ref} viewBox={fit ? fitBox(pattern, phase) : VB} width={size} height={fit ? size : size * 1.05} role={label ? 'img' : undefined} aria-hidden={label ? undefined : true} aria-label={label || undefined}>
        <FigureFrame pattern={pattern} phase={phase} />
      </svg>
      {canAnimate && <button type="button" className="figure-play" aria-label={playing ? 'Pause animation' : 'Play animation'} onClick={() => setPlaying(p => !p)}>{playing ? <Pause size={14} /> : <Play size={14} />}</button>}
    </div>
  )
}
