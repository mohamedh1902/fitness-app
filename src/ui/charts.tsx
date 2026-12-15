import { useEffect, useMemo, useRef, useState } from 'react'

export interface Series { name: string; color: string; points: { x: number; y: number | undefined }[]; kind?: 'line' | 'dots' | 'bars' | 'area'; dashed?: boolean }

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [w, setW] = useState(320)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(el.clientWidth || 320))
    ro.observe(el)
    setW(el.clientWidth || 320)
    return () => ro.disconnect()
  }, [])
  return { ref, w }
}

function niceTicks(min: number, max: number, n = 4) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0]
  if (min === max) { min -= 1; max += 1 }
  const raw = (max - min) / n
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map(s => s * mag).find(s => s >= raw) ?? raw
  const lo = Math.floor(min / step) * step
  const out: number[] = []
  for (let v = lo; v <= max + step * 0.001; v += step) out.push(Math.round(v * 1e6) / 1e6)
  return out
}

/**
 * Small interactive chart. Drag or tap to read values. x is an index or timestamp;
 * `xLabel` formats it. Missing y values leave gaps.
 */
export function Chart({ series, height = 180, xLabel, yFmt = v => String(Math.round(v)), target, zeroBased, ariaLabel }: {
  series: Series[]; height?: number; xLabel: (x: number) => string; yFmt?: (v: number) => string; target?: { y: number; label: string }; zeroBased?: boolean; ariaLabel: string
}) {
  const { ref, w } = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const pad = { l: 36, r: 8, t: 22, b: 22 }
  const xs = useMemo(() => [...new Set(series.flatMap(s => s.points.map(p => p.x)))].sort((a, b) => a - b), [series])
  const ys = series.flatMap(s => s.points.map(p => p.y).filter((v): v is number => v != null && Number.isFinite(v)))
  if (target) ys.push(target.y)
  if (!xs.length || !ys.length) return <div className="empty small" style={{ height }}>No data for this period yet</div>
  let yMin = Math.min(...ys), yMax = Math.max(...ys)
  if (zeroBased || series.some(s => s.kind === 'bars')) yMin = Math.min(0, yMin)
  const spread = yMax - yMin || Math.abs(yMax) * 0.1 || 1
  if (!zeroBased && !series.some(s => s.kind === 'bars')) { yMin -= spread * 0.1; yMax += spread * 0.1 } else yMax += spread * 0.08
  const ticks = niceTicks(yMin, yMax)
  yMin = Math.min(yMin, ticks[0]); yMax = Math.max(yMax, ticks[ticks.length - 1])
  const x0 = xs[0], x1 = xs[xs.length - 1]
  const iw = Math.max(10, w - pad.l - pad.r), ih = height - pad.t - pad.b
  const bars = series.filter(s => s.kind === 'bars')
  const slot = iw / Math.max(xs.length, 1)
  const sx = (x: number) => bars.length ? pad.l + (xs.indexOf(x) + 0.5) * slot : pad.l + (x1 === x0 ? iw / 2 : ((x - x0) / (x1 - x0)) * iw)
  const sy = (y: number) => pad.t + ih - ((y - yMin) / (yMax - yMin)) * ih
  const pick = (clientX: number) => {
    const rect = ref.current!.getBoundingClientRect()
    const px = clientX - rect.left
    let best = 0, bd = Infinity
    xs.forEach((x, i) => { const d = Math.abs(sx(x) - px); if (d < bd) { bd = d; best = i } })
    setHover(best)
  }
  const hx = hover != null ? xs[hover] : null
  const labelIdx = [0, Math.floor((xs.length - 1) / 2), xs.length - 1].filter((v, i, a) => a.indexOf(v) === i)
  return (
    <div className="chart" ref={ref} role="img" aria-label={ariaLabel}
      onPointerDown={e => pick(e.clientX)} onPointerMove={e => (e.buttons || e.pointerType === 'mouse') && pick(e.clientX)} onPointerLeave={() => setHover(null)}>
      <svg height={height} width={w}>
        {ticks.map(t => <g key={t}><line x1={pad.l} x2={w - pad.r} y1={sy(t)} y2={sy(t)} stroke="var(--line)" /><text x={pad.l - 6} y={sy(t) + 4} textAnchor="end">{yFmt(t)}</text></g>)}
        {labelIdx.map(i => <text key={i} x={Math.min(Math.max(sx(xs[i]), pad.l + 20), w - pad.r - 20)} y={height - 4} textAnchor="middle">{xLabel(xs[i])}</text>)}
        {target && <g><line x1={pad.l} x2={w - pad.r} y1={sy(target.y)} y2={sy(target.y)} stroke="var(--ink3)" strokeDasharray="4 4" /><text x={w - pad.r} y={sy(target.y) - 5} textAnchor="end">{target.label}</text></g>}
        {series.map((s, si) => {
          if (s.kind === 'bars') {
            const bw = Math.max(2, Math.min(28, (slot * 0.7) / bars.length))
            const bi = bars.indexOf(s)
            return <g key={si}>{s.points.map(p => p.y == null ? null : <rect key={p.x} x={sx(p.x) - (bw * bars.length) / 2 + bi * bw} y={Math.min(sy(p.y), sy(0))} width={bw - 1} height={Math.abs(sy(0) - sy(p.y))} rx={Math.min(4, bw / 3)} fill={s.color} opacity={hx == null || hx === p.x ? 1 : 0.45} />)}</g>
          }
          if (s.kind === 'dots') return <g key={si}>{s.points.map(p => p.y == null ? null : <circle key={p.x} cx={sx(p.x)} cy={sy(p.y)} r={2.6} fill={s.color} opacity={0.55} />)}</g>
          const segs: string[] = []
          let cur = ''
          for (const p of s.points) {
            if (p.y == null) { if (cur) segs.push(cur); cur = ''; continue }
            cur += `${cur ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`
          }
          if (cur) segs.push(cur)
          return <g key={si}>
            {s.kind === 'area' && segs.map((d, i) => { const pts = s.points.filter(p => p.y != null); return <path key={'a' + i} d={`${d}L${sx(pts[pts.length - 1].x)},${sy(yMin)}L${sx(pts[0].x)},${sy(yMin)}Z`} fill={s.color} opacity={0.12} /> })}
            {segs.map((d, i) => <path key={i} d={d} fill="none" stroke={s.color} strokeWidth={2.4} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.dashed ? '5 5' : undefined} />)}
          </g>
        })}
        {hx != null && <line x1={sx(hx)} x2={sx(hx)} y1={pad.t} y2={pad.t + ih} stroke="var(--ink3)" />}
        {hx != null && series.map((s, i) => { const p = s.points.find(q => q.x === hx); return p?.y != null && s.kind !== 'bars' ? <circle key={i} cx={sx(hx)} cy={sy(p.y)} r={4} fill={s.color} stroke="var(--card)" strokeWidth={2} /> : null })}
      </svg>
      {hx != null && (
        <div className="tip" style={{ left: Math.min(Math.max(sx(hx), 70), w - 70) }}>
          {xLabel(hx)} · {series.map(s => { const p = s.points.find(q => q.x === hx); return p?.y != null ? `${s.name} ${yFmt(p.y)}` : null }).filter(Boolean).join(' · ')}
        </div>
      )}
    </div>
  )
}

export function Legend({ items }: { items: { name: string; color: string }[] }) {
  return <div className="legend">{items.map(i => <span key={i.name}><i style={{ ['--c' as string]: i.color }} />{i.name}</span>)}</div>
}
