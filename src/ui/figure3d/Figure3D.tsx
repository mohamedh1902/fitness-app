// 3D movement demonstration. Loaded only when someone opens it (three.js is ~150 KB gzipped).
//
// The mannequin is driven by the same key poses as the 2D illustrations (ui/figure/patterns.ts), which
// were checked by eye one by one, and the same two-bone IK. Each 2D pose is lifted into 3D: a side-view
// pattern becomes the sagittal plane, with the near and far limbs set out to shoulder and hip width; a
// front-view pattern becomes the frontal plane. That keeps the movement path honest (no invented motion
// capture) while letting you orbit, zoom, change view and slow it down. Muscles are highlighted by body
// region (chest, back, shoulders, arms, core, glutes, thighs, calves), not individual heads.
import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GROUND, L, poseAt, type Pattern, type Pt, type Skeleton } from '../figure/engine'
import { PATTERNS } from '../figure/patterns'
import type { Muscle } from '../../core/types'

type View = 'front' | 'side' | 'back'
type Region = 'chest' | 'abs' | 'upperBack' | 'lowerBack' | 'shoulder' | 'upperArmF' | 'upperArmB' | 'forearm' | 'glutes' | 'thighF' | 'thighB' | 'thighIn' | 'calf'

const REGION_OF: Record<Muscle, Region[]> = {
  chest: ['chest'], 'front-delts': ['shoulder'], 'side-delts': ['shoulder'], 'rear-delts': ['shoulder'],
  lats: ['upperBack'], 'upper-back': ['upperBack'], traps: ['upperBack'], 'lower-back': ['lowerBack'],
  biceps: ['upperArmF'], triceps: ['upperArmB'], forearms: ['forearm'], abs: ['abs'], obliques: ['abs'],
  glutes: ['glutes'], quads: ['thighF'], hamstrings: ['thighB'], adductors: ['thighIn'], abductors: ['glutes'], calves: ['calf'], cardio: [],
} as Record<Muscle, Region[]>

export const has3D = (id?: string) => !!id && !!PATTERNS[id]
export function webglAvailable() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')) } catch { return false }
}

// 2D figure units → 3D (y up, z = forward for side views, x = the body's left/right)
const lift = (view: Pattern['view'], p: Pt, lateral = 0, depth = 0) => view === 'side'
  ? new THREE.Vector3(lateral, GROUND - p[1], p[0] - 100)
  : new THREE.Vector3(p[0] - 100, GROUND - p[1], depth)

interface Joints3 { head: THREE.Vector3; neck: THREE.Vector3; sc: THREE.Vector3; hip: THREE.Vector3; arms: { s: THREE.Vector3; e: THREE.Vector3; h: THREE.Vector3 }[]; legs: { h: THREE.Vector3; k: THREE.Vector3; a: THREE.Vector3; toe: THREE.Vector3 }[] }

function toJoints(sk: Skeleton, pt: Pattern): Joints3 {
  const v = pt.view
  if (v === 'side') {
    // far limbs (index 0) on the body's left (-x), near limbs on the right (+x)
    const sw = L.shoulderW, hw = L.hipW
    return {
      head: lift(v, sk.head), neck: lift(v, sk.neck), sc: lift(v, sk.shoulder), hip: lift(v, sk.hip),
      arms: sk.arms.map((a, i) => { const x = i === 0 ? -sw : sw; return { s: lift(v, a.s, x), e: lift(v, a.e, x * 1.08), h: lift(v, a.h, x * 1.05) } }),
      legs: sk.legs.map((g, i) => { const x = i === 0 ? -hw : hw; return { h: lift(v, g.h, x), k: lift(v, g.k, x * 1.05), a: lift(v, g.a, x * 1.05), toe: lift(v, g.toe, x * 1.05) } }),
    }
  }
  const seated = (pt.frames[0] as { seated?: boolean }).seated
  return {
    head: lift(v, sk.head), neck: lift(v, sk.neck), sc: lift(v, sk.shoulder), hip: lift(v, sk.hip),
    arms: sk.arms.map(a => ({ s: lift(v, a.s), e: lift(v, a.e, 0, 4), h: lift(v, a.h, 0, 8) })),
    legs: sk.legs.map(g => seated
      // seated front views draw the thigh foreshortened: in 3D it points forward
      ? { h: lift(v, g.h), k: new THREE.Vector3(g.k[0] - 100, GROUND - g.h[1], L.th), a: new THREE.Vector3(g.a[0] - 100, GROUND - g.h[1] - L.sh + 4, L.th + 4), toe: new THREE.Vector3(g.a[0] - 100, GROUND - g.h[1] - L.sh + 2, L.th + 14) }
      : { h: lift(v, g.h), k: lift(v, g.k, 0, 3), a: lift(v, g.a), toe: lift(v, g.toe, 0, 10) }),
  }
}

// ── scene pieces
const UP = new THREE.Vector3(0, 1, 0)
function placeBetween(m: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3) {
  const d = new THREE.Vector3().subVectors(b, a); const len = d.length() || 0.001
  m.position.copy(a).addScaledVector(d, 0.5)
  m.quaternion.setFromUnitVectors(UP, d.divideScalar(len))
  m.scale.set(1, len, 1)
}

function buildProps(pt: Pattern, mat: THREE.Material, metal: THREE.Material) {
  const g = new THREE.Group()
  const side = pt.view === 'side'
  for (const p of pt.props ?? []) {
    if (p.t === 'bench' && side) {
      const len = p.w, a = ((p.angle ?? 0) * Math.PI) / 180
      let s2: Pt = [p.x, p.y], e2: Pt = [p.x + len * Math.sin(a), p.y - len * Math.cos(a)]
      // In 2D the body is a line lying on the pad line; in 3D the torso has depth, so a pad the body rests
      // on (back, seat or chest pad) moves out by the torso's half-depth to sit under its surface instead
      // of running through it.
      const sk0 = poseAt(pt, 0)
      const dist = (q: Pt) => { const dx = e2[0] - s2[0], dy = e2[1] - s2[1], L2 = dx * dx + dy * dy; const t = Math.max(0, Math.min(1, ((q[0] - s2[0]) * dx + (q[1] - s2[1]) * dy) / L2)); return { d: Math.hypot(q[0] - s2[0] - t * dx, q[1] - s2[1] - t * dy), t } }
      const touching = [sk0.hip, sk0.shoulder].map(dist).some(r => r.d < 14 && r.t > 0 && r.t < 1)
      if (touching) {
        const nx = -Math.cos(a), ny = -Math.sin(a) // unit normal to the pad
        const side = (sk0.hip[0] - s2[0]) * nx + (sk0.hip[1] - s2[1]) * ny
        const k = side > 0 ? -1 : 1, off = 7
        s2 = [s2[0] + nx * off * k, s2[1] + ny * off * k]; e2 = [e2[0] + nx * off * k, e2[1] + ny * off * k]
      }
      const start = lift('side', s2); const end = lift('side', e2)
      const pad = new THREE.Mesh(new THREE.BoxGeometry(28, 1, 6), mat); placeBetween(pad, start, end)
      pad.scale.set(1, start.distanceTo(end), 1); g.add(pad)
      if (p.legs) for (const q of [start, end]) { if (q.y < 4) continue; const leg = new THREE.Mesh(new THREE.BoxGeometry(4, 1, 4), metal); placeBetween(leg, new THREE.Vector3(0, 0, q.z), new THREE.Vector3(0, q.y, q.z)); g.add(leg) }
    } else if (p.t === 'pad' && side) {
      const c = lift('side', [p.x + p.w / 2, p.y + p.h / 2])
      const m = new THREE.Mesh(new THREE.BoxGeometry(28, p.h, p.w), mat); m.position.copy(c); g.add(m)
    } else if (p.t === 'pad') {
      const c = lift('front', [p.x + p.w / 2, p.y + p.h / 2], 0, -10)
      const m = new THREE.Mesh(new THREE.BoxGeometry(p.w, p.h, 8), mat); m.position.copy(c); g.add(m)
    } else if (p.t === 'bar') {
      const c = side ? lift('side', [p.x ?? 100, p.y]) : lift('front', [100, p.y], 0, -2)
      const m = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, p.w ?? 90, 12), metal); m.rotation.z = Math.PI / 2; m.position.copy(c); g.add(m)
    } else if (p.t === 'platform') {
      // drawn at the near foot each frame (see update)
    }
  }
  return g
}

export default function Figure3D({ patternId, primary, secondary, label, onFallback }: { patternId: string; primary: Muscle[]; secondary: Muscle[]; label: string; onFallback?: () => void }) {
  const host = useRef<HTMLDivElement>(null)
  const pt = PATTERNS[patternId]
  const [playing, setPlaying] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches && document.documentElement.dataset.motion !== 'off')
  const [speed, setSpeed] = useState(1)
  const [view, setView] = useState<View>(pt?.view === 'side' ? 'side' : 'front')
  const [muscles, setMuscles] = useState(true)
  const state = useRef({ playing, speed, phase: 0, muscles, setView: (_v: View) => {}, replay: () => {} })
  state.current.playing = playing; state.current.speed = speed; state.current.muscles = muscles

  useEffect(() => {
    const el = host.current
    if (!el || !pt) return
    let renderer: THREE.WebGLRenderer
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }) } catch { onFallback?.(); return }
    const css = getComputedStyle(document.documentElement)
    const accent = new THREE.Color(css.getPropertyValue('--accent').trim() || '#5b5bd6')
    const dark = matchMedia('(prefers-color-scheme: dark)').matches && document.documentElement.dataset.theme !== 'light' || document.documentElement.dataset.theme === 'dark'
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
    el.appendChild(renderer.domElement)
    renderer.domElement.setAttribute('aria-hidden', 'true')
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(35, 1, 1, 2000)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true; controls.enablePan = false
    // frame the whole movement: the box around every joint across one rep (plus a margin for kit)
    const box = new THREE.Box3()
    for (let i = 0; i <= 8; i++) {
      const j = toJoints(poseAt(pt, i / 8), pt)
      for (const v of [j.head, j.sc, j.hip, ...j.arms.flatMap(a => [a.h, a.e]), ...j.legs.flatMap(g => [g.a, g.k, g.toe])]) box.expandByPoint(v)
    }
    box.expandByPoint(new THREE.Vector3(0, 0, box.getCenter(new THREE.Vector3()).z))
    if (pt.props?.some(p => p.t === 'barbell' || p.t === 'bar')) box.expandByScalar(12)
    const centre = box.getCenter(new THREE.Vector3())
    const radius = Math.max(60, box.getSize(new THREE.Vector3()).length() / 2)
    const fit = radius / Math.sin((camera.fov * Math.PI) / 360) * 1.12
    controls.target.copy(centre)
    controls.minDistance = fit * 0.45; controls.maxDistance = fit * 2.2
    const setCam = (v: View) => {
      const d = fit
      camera.position.set(centre.x + (v === 'side' ? d : 0), centre.y + d * 0.18, centre.z + (v === 'front' ? d : v === 'back' ? -d : d * 0.08))
      controls.update()
    }
    setCam(view)
    state.current.setView = setCam
    state.current.replay = () => { state.current.phase = 0 }

    scene.add(new THREE.HemisphereLight(dark ? 0x8899bb : 0xffffff, dark ? 0x111122 : 0x99aabb, 1.6))
    const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(120, 260, 200); scene.add(sun)
    const floor = new THREE.Mesh(new THREE.CircleGeometry(130, 48), new THREE.MeshStandardMaterial({ color: dark ? 0x23252d : 0xe7e8ee, roughness: 1 }))
    floor.rotation.x = -Math.PI / 2; scene.add(floor)

    const skin = new THREE.MeshStandardMaterial({ color: dark ? 0xb9bccb : 0x8d93a6, roughness: 0.6 })
    const prim = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.45, emissive: accent, emissiveIntensity: 0.25 })
    const sec = new THREE.MeshStandardMaterial({ color: accent.clone().lerp(new THREE.Color(dark ? 0xb9bccb : 0x8d93a6), 0.55), roughness: 0.55 })
    const propMat = new THREE.MeshStandardMaterial({ color: dark ? 0x3a3d48 : 0x50566a, roughness: 0.8 })
    const metal = new THREE.MeshStandardMaterial({ color: 0x9aa0ad, metalness: 0.7, roughness: 0.35 })
    const plate = new THREE.MeshStandardMaterial({ color: 0x2a2c33, roughness: 0.6 })

    const regionMat = (r: Region) => {
      if (primary.some(m => REGION_OF[m]?.includes(r))) return prim
      if (secondary.some(m => REGION_OF[m]?.includes(r))) return sec
      return skin
    }
    const mats = new Map<THREE.Mesh, Region | null>()
    const limb = (r: number, region: Region | null) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.85, 1, 14), skin); mats.set(m, region); scene.add(m); return m }
    const ball = (r: number, region: Region | null = null) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), skin); mats.set(m, region); scene.add(m); return m }
    const head = ball(9), neck = limb(3.2, null)
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(1, 1, 6, 16), skin); scene.add(torso); mats.set(torso, null)
    // muscle panels on the torso: chest and abs in front, upper and lower back behind
    const panel = (region: Region) => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), skin); mats.set(m, region); scene.add(m); return m }
    const chest = panel('chest'), abs = panel('abs'), upperBack = panel('upperBack'), lowerBack = panel('lowerBack'), glutes = [panel('glutes'), panel('glutes')]
    const arms = [0, 1].map(() => ({ sh: ball(5.4, 'shoulder'), ua: limb(4.2, 'upperArmF'), uaB: limb(3.2, 'upperArmB'), el: ball(3.4), fa: limb(3.4, 'forearm'), hand: ball(3.2) }))
    const legs = [0, 1].map(() => ({ th: limb(6.4, 'thighF'), thB: limb(5.2, 'thighB'), thIn: limb(4.4, 'thighIn'), kn: ball(4.6), sh: limb(4.6, 'calf'), ft: limb(2.6, null), an: ball(3) }))
    scene.add(buildProps(pt, propMat, metal))
    // moving props
    const bb = pt.props?.some(p => p.t === 'barbell'), dbs = pt.props?.some(p => p.t === 'dumbbell'), kb = pt.props?.some(p => p.t === 'kettlebell')
    const handle = pt.props?.some(p => p.t === 'handlebar')
    type CableProp = Extract<NonNullable<Pattern['props']>[number], { t: 'cable' }>
    const cable = pt.props?.find((p): p is CableProp => p.t === 'cable')
    const platform = pt.props?.some(p => p.t === 'platform')
    const bar = bb || handle ? new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, bb ? 150 : 46, 12), metal) : null
    if (bar) { bar.rotation.z = Math.PI / 2; scene.add(bar) }
    const plates = bb ? [-1, 1].map(s => { const m = new THREE.Mesh(new THREE.CylinderGeometry(20, 20, 5, 28), plate); m.rotation.z = Math.PI / 2; m.userData.s = s; scene.add(m); return m }) : []
    const bells = dbs ? [0, 1].map(() => { const g = new THREE.Group(); const h = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 14, 10), metal); h.rotation.z = Math.PI / 2; g.add(h); for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 4.6, 4, 16), plate); w.rotation.z = Math.PI / 2; w.position.x = s * 7; g.add(w) } scene.add(g); return g }) : []
    const kbs = kb ? [0, 1].map(() => { const m = new THREE.Mesh(new THREE.SphereGeometry(6, 16, 12), plate); scene.add(m); return m }) : []
    const cables = cable ? [0, 1].map(() => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 6), metal); scene.add(m); return m }) : []
    const cableAnchor = cable ? (pt.view === 'side' ? lift('side', cable.anchor) : lift('front', cable.anchor, 0, -6)) : null
    const plat = platform ? new THREE.Mesh(new THREE.BoxGeometry(34, 26, 3), propMat) : null
    if (plat) scene.add(plat)

    let w = 0, h = 0
    const resize = () => { const r = el.getBoundingClientRect(); if (r.width === w && r.height === h) return; w = r.width; h = r.height; renderer.setSize(w, h, false); renderer.domElement.style.width = '100%'; renderer.domElement.style.height = '100%'; camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix() }
    const ro = new ResizeObserver(resize); ro.observe(el); resize()

    const pose = (phase: number) => {
      const j = toJoints(poseAt(pt, phase), pt)
      head.position.copy(j.head); placeBetween(neck, j.neck, j.sc)
      // torso: capsule from hip centre to shoulder centre, oval in cross-section
      placeBetween(torso, j.hip, j.sc)
      const tl = j.hip.distanceTo(j.sc)
      torso.scale.set(12.5, tl / 3.4, 8)
      // body axes: up along the spine, left-right across the shoulders
      const upv = new THREE.Vector3().subVectors(j.sc, j.hip).normalize()
      const across = new THREE.Vector3().subVectors(j.arms[1].s, j.arms[0].s).normalize()
      const fwd = new THREE.Vector3().crossVectors(across, upv).normalize()
      if (pt.view === 'front') fwd.set(0, 0, 1)
      const at = (t: number, f: number) => new THREE.Vector3().copy(j.hip).addScaledVector(upv, tl * t).addScaledVector(fwd, f)
      const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, upv, fwd))
      for (const [m, t, f, sx, sy, sz] of [[chest, 0.8, 6.2, 12, 7, 3.4], [abs, 0.42, 6.4, 8.5, 11, 3], [upperBack, 0.76, -6.4, 13, 10, 3.6], [lowerBack, 0.32, -6.2, 9, 8, 3]] as [THREE.Mesh, number, number, number, number, number][]) {
        m.position.copy(at(t, f)); m.quaternion.copy(q); m.scale.set(sx, sy, sz)
      }
      glutes.forEach((g, i) => { g.position.copy(at(0.04, -5.2)).addScaledVector(across, i ? 5 : -5); g.quaternion.copy(q); g.scale.set(6, 6.5, 4.5) })
      j.arms.forEach((a, i) => {
        const p = arms[i]
        p.sh.position.copy(a.s); placeBetween(p.ua, a.s, a.e); placeBetween(p.fa, a.e, a.h); p.el.position.copy(a.e); p.hand.position.copy(a.h)
        // back of the upper arm (triceps) slightly behind the biceps line
        const back = new THREE.Vector3().copy(fwd).multiplyScalar(-1.6)
        placeBetween(p.uaB, a.s.clone().add(back), a.e.clone().add(back))
      })
      j.legs.forEach((g, i) => {
        const p = legs[i]
        placeBetween(p.th, g.h, g.k); placeBetween(p.sh, g.k, g.a); placeBetween(p.ft, g.a, g.toe)
        const back = new THREE.Vector3().copy(fwd).multiplyScalar(-2.2), inner = new THREE.Vector3().copy(across).multiplyScalar(i ? -2 : 2)
        placeBetween(p.thB, g.h.clone().add(back), g.k.clone().add(back)); placeBetween(p.thIn, g.h.clone().add(inner), g.k.clone().add(inner))
        p.kn.position.copy(g.k); p.an.position.copy(g.a)
      })
      const hands = j.arms.map(a => a.h)
      if (bar) { const mid = new THREE.Vector3().addVectors(hands[0], hands[1]).multiplyScalar(0.5); bar.position.copy(mid); if (pt.view === 'front') bar.position.z += 4 }
      plates.forEach(pl => { pl.position.copy(bar!.position); pl.position.x += pl.userData.s * 62 })
      bells.forEach((b, i) => b.position.copy(hands[i]))
      kbs.forEach((k, i) => { k.position.copy(hands[i]); k.position.y -= 8 })
      if (cableAnchor) cables.forEach((c, i) => {
        const tip = cable!.attach === 'foot' ? j.legs[i].a : hands[i]
        const anc = pt.view === 'front' ? new THREE.Vector3(cableAnchor.x * (i ? 1 : -1), cableAnchor.y, cableAnchor.z) : cableAnchor.clone().setX(tip.x)
        placeBetween(c, anc, tip); c.visible = cable!.attach === 'hands' || i === 1
      })
      if (plat) { const a = j.legs[1].a; plat.position.set(0, a.y, a.z + 4); plat.lookAt(new THREE.Vector3(0, j.hip.y, j.hip.z)) }
    }
    const paint = () => { for (const [m, r] of mats) m.material = r && state.current.muscles ? regionMat(r) : skin }
    paint()
    let lastMuscles = state.current.muscles

    let raf = 0, last = performance.now(), visible = true
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting }); io.observe(el)
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(100, now - last); last = now
      if (!visible) return
      if (state.current.playing) state.current.phase = (state.current.phase + (dt * state.current.speed) / (pt.ms ?? 2600)) % 1
      if (lastMuscles !== state.current.muscles) { lastMuscles = state.current.muscles; paint() }
      pose(state.current.phase)
      controls.update()
      renderer.render(scene, camera)
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf); io.disconnect(); ro.disconnect(); controls.dispose()
      scene.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose?.() })
      for (const m of [skin, prim, sec, propMat, metal, plate]) m.dispose()
      renderer.dispose(); renderer.domElement.remove()
    }
    // rebuild only when the exercise changes; controls below talk to the running scene through `state`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patternId, primary.join(), secondary.join()])

  if (!pt) return null
  const views: View[] = ['front', 'side', 'back']
  return (
    <div className="fig3d">
      <div ref={host} className="fig3d-stage" role="img" aria-label={`3D demonstration of ${label}. Drag to turn, pinch or scroll to zoom.`} />
      <div className="fig3d-bar">
        <button className="btn sm" aria-pressed={playing} onClick={() => setPlaying(p => !p)}>{playing ? 'Pause' : 'Play'}</button>
        <button className="btn sm" onClick={() => { state.current.replay(); setPlaying(true) }}>Replay</button>
        <div className="seg" role="group" aria-label="Speed" style={{ '--n': 3, '--i': [1, 0.5, 0.25].indexOf(speed) } as React.CSSProperties}>
          {[1, 0.5, 0.25].map(s => <button key={s} type="button" aria-pressed={speed === s} onClick={() => setSpeed(s)}>{s === 1 ? '1×' : s === 0.5 ? '½×' : '¼×'}</button>)}
        </div>
      </div>
      <div className="fig3d-bar">
        <div className="seg" role="group" aria-label="View" style={{ '--n': 3, '--i': views.indexOf(view) } as React.CSSProperties}>
          {views.map(v => <button key={v} type="button" aria-pressed={view === v} onClick={() => { setView(v); state.current.setView(v) }}>{v[0].toUpperCase() + v.slice(1)}</button>)}
        </div>
        <button className="btn sm" aria-pressed={muscles} onClick={() => setMuscles(m => !m)}>{muscles ? 'Hide muscles' : 'Show muscles'}</button>
      </div>
    </div>
  )
}
