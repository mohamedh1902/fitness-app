// An original, anatomically proportioned human body for the 3D demonstrations, generated in code (no
// third-party model). The body is a signed distance field: a smooth union of muscle-shaped volumes (pecs,
// deltoids, biceps, triceps, forearms, lats, traps, abs, obliques, glutes, quads, hamstrings, adductors,
// calves...) around a skeleton in a relaxed standing pose. A Surface Nets pass turns it into one continuous
// mesh; every vertex then gets skin weights for the bones it moves with (smoothly shared across joints, so
// elbows, knees, shoulders and hips bend without seams) and the muscle region it belongs to, for highlighting.
//
// Units are centimetres-ish and match the 2D engine's lengths (ui/figure/engine.ts L): hips at 88, shoulders
// at 138, head centre at 157; the body faces +z, x is the body's side (limb index 1 = +x).

export type V3 = [number, number, number]
export type Region = 'chest' | 'abs' | 'upperBack' | 'lowerBack' | 'shoulder' | 'upperArmF' | 'upperArmB' | 'forearm' | 'glutes' | 'thighF' | 'thighB' | 'thighIn' | 'calf'
export const REGIONS: (Region | null)[] = [null, 'chest', 'abs', 'upperBack', 'lowerBack', 'shoulder', 'upperArmF', 'upperArmB', 'forearm', 'glutes', 'thighF', 'thighB', 'thighIn', 'calf']

/** Bones, in this order. Limbs ending in 1 are on +x, 0 on -x. */
export const BONES = ['pelvis', 'chest', 'head', 'ua1', 'fa1', 'ua0', 'fa0', 'th1', 'sh1', 'ft1', 'th0', 'sh0', 'ft0'] as const
export type Bone = (typeof BONES)[number]
const PARENT: Record<Bone, Bone | null> = { pelvis: null, chest: 'pelvis', head: 'chest', ua1: 'chest', fa1: 'ua1', ua0: 'chest', fa0: 'ua0', th1: 'pelvis', sh1: 'th1', ft1: 'sh1', th0: 'pelvis', sh0: 'th0', ft0: 'sh0' }

// ── rest skeleton
const ARM_OUT = (11 * Math.PI) / 180 // arms hang a little away from the body
export const REST = (() => {
  const s1: V3 = [17, 138, -1], s0: V3 = [-17, 138, -1]
  const dirA = (sg: number): V3 => [sg * Math.sin(ARM_OUT), -Math.cos(ARM_OUT), 0.03]
  const at = (p: V3, d: V3, l: number): V3 => [p[0] + d[0] * l, p[1] + d[1] * l, p[2] + d[2] * l]
  const e1 = at(s1, dirA(1), 28), e0 = at(s0, dirA(-1), 28)
  // forearm slightly forward of straight (relaxed elbow)
  const fd = (sg: number): V3 => norm([sg * Math.sin(ARM_OUT), -Math.cos(ARM_OUT), 0.12])
  const h1 = at(e1, fd(1), 26), h0 = at(e0, fd(-1), 26)
  return {
    hip: [0, 88, 0] as V3, spine: [0, 108, 0] as V3, sc: [0, 138, 0] as V3, neck: [0, 144, -0.5] as V3, head: [0, 157, 0] as V3,
    s: [s0, s1] as V3[], e: [e0, e1] as V3[], h: [h0, h1] as V3[],
    hp: [[-9, 88, 0], [9, 88, 0]] as V3[], k: [[-9.5, 48, 0.6], [9.5, 48, 0.6]] as V3[], a: [[-9.5, 8, 0], [9.5, 8, 0]] as V3[], toe: [[-10.5, 1.5, 12], [10.5, 1.5, 12]] as V3[],
  }
})()

/** Start and end of each bone in the rest pose (used for weights and for posing). */
export function restSegment(b: Bone): [V3, V3] {
  const R = REST
  const i = Number(b.slice(-1))
  switch (b) {
    case 'pelvis': return [R.hip, R.spine]
    case 'chest': return [R.spine, R.sc]
    case 'head': return [R.neck, R.head]
    default: {
      const k = b.slice(0, 2)
      if (k === 'ua') return [R.s[i], R.e[i]]
      if (k === 'fa') return [R.e[i], R.h[i]]
      if (k === 'th') return [R.hp[i], R.k[i]]
      if (k === 'sh') return [R.k[i], R.a[i]]
      return [R.a[i], R.toe[i]]
    }
  }
}

// ── vector helpers
function sub(a: V3, b: V3): V3 { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]] }
function add(a: V3, b: V3): V3 { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]] }
function mul(a: V3, s: number): V3 { return [a[0] * s, a[1] * s, a[2] * s] }
function dot(a: V3, b: V3) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
function cross(a: V3, b: V3): V3 { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]] }
function len(a: V3) { return Math.hypot(a[0], a[1], a[2]) }
function norm(a: V3): V3 { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

// ── primitives
interface Prim { d: (p: V3) => number; bone: Bone; region: number; k: number; bounds: [V3, V3] }
const R_ = (r: Region | null) => REGIONS.indexOf(r)

/** round cone from a (radius ra) to b (radius rb) */
function cone(a: V3, b: V3, ra: number, rb: number, bone: Bone, region: Region | null = null, k = 2.5): Prim {
  const ba = sub(b, a), l2 = dot(ba, ba), rr = ra - rb, a2 = l2 - rr * rr, il2 = 1 / l2
  const d = (p: V3) => {
    const pa = sub(p, a), y = dot(pa, ba), z = y - l2
    const xv = sub(mul(pa, l2), mul(ba, y)), x2 = dot(xv, xv), y2 = y * y * l2, z2 = z * z * l2
    const kk = Math.sign(rr) * rr * rr * x2
    if (Math.sign(z) * a2 * z2 > kk) return Math.sqrt(x2 + z2) * il2 - rb
    if (Math.sign(y) * a2 * y2 < kk) return Math.sqrt(x2 + y2) * il2 - ra
    return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - ra
  }
  const r = Math.max(ra, rb)
  return { d, bone, region: R_(region), k, bounds: [[Math.min(a[0], b[0]) - r, Math.min(a[1], b[1]) - r, Math.min(a[2], b[2]) - r], [Math.max(a[0], b[0]) + r, Math.max(a[1], b[1]) + r, Math.max(a[2], b[2]) + r]] }
}

/** ellipsoid at c with radii r along a local frame: y along `axis`, x towards `side` (made perpendicular) */
function ell(c: V3, r: V3, bone: Bone, region: Region | null = null, axis: V3 = [0, 1, 0], side: V3 = [1, 0, 0], k = 2.5): Prim {
  const Y = norm(axis)
  const X = norm(sub(side, mul(Y, dot(side, Y))))
  const Z = cross(X, Y)
  const d = (p: V3) => {
    const q = sub(p, c)
    const lx = dot(q, X) / r[0], ly = dot(q, Y) / r[1], lz = dot(q, Z) / r[2]
    const k0 = Math.hypot(lx, ly, lz)
    const k1 = Math.hypot(lx / r[0], ly / r[1], lz / r[2])
    return k1 < 1e-9 ? -Math.min(r[0], r[1], r[2]) : (k0 * (k0 - 1)) / k1
  }
  const m = Math.max(r[0], r[1], r[2])
  return { d, bone, region: R_(region), k, bounds: [[c[0] - m, c[1] - m, c[2] - m], [c[0] + m, c[1] + m, c[2] + m]] }
}

function smin(a: number, b: number, k: number) {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k * 0.25
}

// ── the body
function prims(): Prim[] {
  const P: Prim[] = []
  const R = REST
  // torso
  P.push(ell([0, 123, 0.5], [13.6, 16, 9.4], 'chest', null, [0, 1, 0], [1, 0, 0], 4))      // ribcage
  P.push(ell([0, 105, 1.2], [11.4, 11, 7.8], 'pelvis', null, [0, 1, 0], [1, 0, 0], 4))      // waist
  P.push(ell([0, 107, 4.6], [6.4, 12.5, 3.2], 'pelvis', 'abs'))                                // rectus abdominis
  for (const sg of [-1, 1]) P.push(ell([sg * 8.8, 102, 1.4], [3.2, 9, 6], 'pelvis', 'abs', [0, 1, 0], [1, 0, 0], 4)) // obliques
  P.push(ell([0, 90, -0.4], [13.6, 9.2, 9.2], 'pelvis', null, [0, 1, 0], [1, 0, 0], 4))     // pelvis
  for (const sg of [-1, 1]) {
    P.push(ell([sg * 6.6, 129, 5.2], [8.4, 6, 3.4], 'chest', 'chest', [sg * 0.35, 1, 0], [1, 0, 0], 4)) // pecs
    P.push(ell([sg * 6.8, 86, -6.2], [7.4, 8.6, 6], 'pelvis', 'glutes', [0, 1, 0], [1, 0, 0], 3))           // glutes
    P.push(ell([sg * 10, 119, -3], [4.6, 12, 4.2], 'chest', 'upperBack', [sg * -0.3, 1, 0], [1, 0, 0], 4)) // lats
    P.push(cone([sg * 3.2, 95, -6.6], [sg * 3.2, 117, -6.2], 3.1, 2.8, 'pelvis', 'lowerBack', 3))           // erectors
  }
  P.push(ell([0, 127, -4.2], [11, 10, 4.6], 'chest', 'upperBack', [0, 1, 0], [1, 0, 0], 4)) // upper back
  P.push(ell([0, 139.5, -3.2], [10.5, 5.2, 4.6], 'chest', 'upperBack', [0, 1, 0], [1, 0, 0], 4)) // traps
  // neck and head
  P.push(cone([0, 138, -0.8], [0, 151, 0.2], 5.6, 4.6, 'head', null, 3))
  P.push(ell([0, 158.6, -0.6], [8.1, 9.6, 9.7], 'head', null, [0, 1, 0.08], [1, 0, 0], 3))  // skull
  P.push(ell([0, 153.2, 3.2], [6, 6.2, 6.1], 'head', null, [0, 1, 0.2], [1, 0, 0], 3))      // jaw and face
  P.push(ell([0, 155.8, 9.2], [1.1, 2.2, 1.5], 'head', null, [0, 1, -0.4], [1, 0, 0], 1))   // nose
  for (const sg of [-1, 1]) P.push(ell([sg * 8.1, 157, -0.6], [1.2, 2.8, 2], 'head', null, [0, 1, 0], [1, 0, 0], 1)) // ears
  // arms
  for (const i of [0, 1]) {
    const sg = i ? 1 : -1, s = R.s[i], e = R.e[i], h = R.h[i]
    const ua = `ua${i}` as Bone, fa = `fa${i}` as Bone
    const dU = norm(sub(e, s)), dF = norm(sub(h, e))
    const out: V3 = [sg, 0, 0]
    P.push(ell(add(s, [sg * 1.6, -2.4, 0]), [4.9, 7.4, 5.6], ua, 'shoulder', dU, out, 3.5))                 // deltoid
    P.push(cone(add(s, [sg * -1.5, 0.5, 0]), e, 4.2, 3.2, ua, null, 2.5))                                  // upper arm
    P.push(ell(add(lerp3(s, e, 0.56), [0, 0, 2]), [3.5, 9.2, 3.7], ua, 'upperArmF', dU, out, 2.5))         // biceps
    P.push(ell(add(lerp3(s, e, 0.45), [0, 0, -2.2]), [4, 10.8, 4.1], ua, 'upperArmB', dU, out, 2.5))       // triceps
    P.push(ell(e, [3.3, 3.2, 3.1], fa, null, dU, out, 2))                                                   // elbow
    const wrist = lerp3(e, h, 0.8)
    P.push(cone(e, wrist, 3.4, 2.1, fa, 'forearm', 2.5))                                                    // forearm
    P.push(ell(add(lerp3(e, h, 0.27), [sg * 0.8, 0, 0.8]), [3.4, 7.6, 3.1], fa, 'forearm', dF, out, 2.5)) // forearm muscles
    // hand: palm and a closed finger block, palm towards the body
    P.push(ell(add(wrist, mul(dF, 4)), [1.6, 4.2, 3.6], fa, null, dF, out, 1.6))
    P.push(ell(add(wrist, mul(dF, 8.2)), [1.5, 2.6, 3.2], fa, null, dF, out, 1.4))
    P.push(cone(add(wrist, add(mul(dF, 2), [sg * -0.6, 0, 2.6])), add(wrist, add(mul(dF, 6.5), [sg * -1.6, 0, 3.2])), 1.1, 0.9, fa, null, 1.2)) // thumb
  }
  // legs
  for (const i of [0, 1]) {
    const sg = i ? 1 : -1, hp = R.hp[i], k = R.k[i], a = R.a[i], toe = R.toe[i]
    const th = `th${i}` as Bone, sh = `sh${i}` as Bone, ft = `ft${i}` as Bone
    const dT = norm(sub(k, hp)), dS = norm(sub(a, k))
    const out: V3 = [sg, 0, 0]
    P.push(cone(add(hp, [sg * -0.5, 2, 0]), k, 7.4, 4.6, th, null, 3.5))                                    // thigh
    P.push(ell(add(lerp3(hp, k, 0.46), [sg * 0.8, 0, 3.4]), [5.6, 15.5, 4.4], th, 'thighF', dT, out, 3))     // quads
    P.push(ell(add(lerp3(hp, k, 0.8), [sg * -2.8, 0, 2.2]), [3.3, 5.6, 3], th, 'thighF', dT, out, 2.5))      // vastus medialis
    P.push(ell(add(lerp3(hp, k, 0.48), [sg * 0.4, 0, -3.2]), [5.2, 15, 4.3], th, 'thighB', dT, out, 3))      // hamstrings
    P.push(ell(add(lerp3(hp, k, 0.28), [sg * -3.6, 0, 0]), [3.8, 10, 4.6], th, 'thighIn', dT, out, 3))       // adductors
    P.push(ell(k, [4.4, 4.6, 4.6], sh, null, dT, out, 2.2))                                                  // knee
    P.push(cone(k, a, 4.1, 2.5, sh, null, 2.5))                                                              // shin
    P.push(ell(add(lerp3(k, a, 0.27), [sg * 0.3, 0, -2.6]), [4.5, 8.8, 3.9], sh, 'calf', dS, out, 2.5))       // calf
    P.push(ell(a, [2.7, 2.6, 2.8], ft, null, dS, out, 1.6))                                                  // ankle
    const mid = lerp3([a[0], 2.6, a[2] - 3], toe, 0.45)
    P.push(ell(mid, [3.6, 2.5, 9.2], ft, null, [0, 1, 0], out, 2))                                           // foot
    P.push(ell([a[0], 3.2, a[2] - 3.2], [2.7, 3, 3], ft, null, [0, 1, 0], out, 1.6))                         // heel
  }
  return P
}

export interface BodyMesh {
  positions: Float32Array
  normals: Float32Array
  indices: Uint32Array
  skinIndex: Uint16Array
  skinWeight: Float32Array
  region: Uint8Array
}

/** Build the body mesh. `cell` is the grid size (smaller = finer and slower). */
export function buildBody(cell = 1.25): BodyMesh {
  const P = prims()
  const lo: V3 = [-36, -2, -16], hi: V3 = [36, 172, 18]
  const nx = Math.ceil((hi[0] - lo[0]) / cell) + 1, ny = Math.ceil((hi[1] - lo[1]) / cell) + 1, nz = Math.ceil((hi[2] - lo[2]) / cell) + 1
  const field = (p: V3) => {
    let d = 1e9
    for (const pr of P) {
      const b = pr.bounds
      // far from a primitive's box: it can't matter (cheap bound)
      if (p[0] < b[0][0] - 6 || p[0] > b[1][0] + 6 || p[1] < b[0][1] - 6 || p[1] > b[1][1] + 6 || p[2] < b[0][2] - 6 || p[2] > b[1][2] + 6) continue
      d = smin(d, pr.d(p), pr.k)
    }
    return d
  }
  const F = new Float32Array(nx * ny * nz)
  const idx = (x: number, y: number, z: number) => x + nx * (y + ny * z)
  for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) F[idx(x, y, z)] = field([lo[0] + x * cell, lo[1] + y * cell, lo[2] + z * cell])

  // Surface Nets: one vertex per cell the surface passes through, at the mean of its edge crossings
  const vid = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1)
  const cidx = (x: number, y: number, z: number) => x + (nx - 1) * (y + (ny - 1) * z)
  const pos: number[] = []
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]
  const corner = (c: number): V3 => [c & 1, (c >> 1) & 1, (c >> 2) & 1]
  for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    const v: number[] = []
    let mask = 0
    for (let c = 0; c < 8; c++) { const [cx, cy, cz] = corner(c); const f = F[idx(x + cx, y + cy, z + cz)]; v.push(f); if (f < 0) mask |= 1 << c }
    if (mask === 0 || mask === 255) continue
    let sx = 0, sy = 0, sz = 0, n = 0
    for (const [a, b] of E) {
      if ((v[a] < 0) === (v[b] < 0)) continue
      const t = v[a] / (v[a] - v[b]), ca = corner(a), cb = corner(b)
      sx += ca[0] + (cb[0] - ca[0]) * t; sy += ca[1] + (cb[1] - ca[1]) * t; sz += ca[2] + (cb[2] - ca[2]) * t; n++
    }
    vid[cidx(x, y, z)] = pos.length / 3
    pos.push(lo[0] + (x + sx / n) * cell, lo[1] + (y + sy / n) * cell, lo[2] + (z + sz / n) * cell)
  }
  const tri: number[] = []
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) tri.push(a, b, c, a, c, d); else tri.push(a, c, b, a, d, c) }
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    const inside = F[idx(x, y, z)] < 0
    if (inside === (F[idx(x + 1, y, z)] < 0)) continue
    quad(vid[cidx(x, y - 1, z - 1)], vid[cidx(x, y, z - 1)], vid[cidx(x, y, z)], vid[cidx(x, y - 1, z)], inside)
  }
  for (let z = 1; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const inside = F[idx(x, y, z)] < 0
    if (inside === (F[idx(x, y + 1, z)] < 0)) continue
    quad(vid[cidx(x - 1, y, z - 1)], vid[cidx(x - 1, y, z)], vid[cidx(x, y, z)], vid[cidx(x, y, z - 1)], inside)
  }
  for (let z = 0; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const inside = F[idx(x, y, z)] < 0
    if (inside === (F[idx(x, y, z + 1)] < 0)) continue
    quad(vid[cidx(x - 1, y - 1, z)], vid[cidx(x, y - 1, z)], vid[cidx(x, y, z)], vid[cidx(x - 1, y, z)], inside)
  }

  const nv = pos.length / 3
  // project each vertex onto the true surface (one Newton step) and take the normal from the field gradient
  const positions = new Float32Array(pos)
  const normals = new Float32Array(nv * 3)
  const g = 0.35
  for (let i = 0; i < nv; i++) {
    const p: V3 = [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]]
    for (let it = 0; it < 2; it++) {
      const d = field(p)
      const n = norm([field([p[0] + g, p[1], p[2]]) - field([p[0] - g, p[1], p[2]]), field([p[0], p[1] + g, p[2]]) - field([p[0], p[1] - g, p[2]]), field([p[0], p[1], p[2] + g]) - field([p[0], p[1], p[2] - g])])
      p[0] -= n[0] * d; p[1] -= n[1] * d; p[2] -= n[2] * d
      if (it === 1) normals.set(n, i * 3)
    }
    positions.set(p, i * 3)
  }

  // skin weights and regions
  const segs = BONES.map(b => restSegment(b))
  const near = new Map<Bone, Bone[]>()
  for (const b of BONES) near.set(b, [b, ...(PARENT[b] ? [PARENT[b]!] : []), ...BONES.filter(c => PARENT[c] === b)])
  const skinIndex = new Uint16Array(nv * 4), skinWeight = new Float32Array(nv * 4), region = new Uint8Array(nv)
  const segDist = (p: V3, [a, b]: [V3, V3]) => { const ab = sub(b, a); const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / dot(ab, ab))); return len(sub(p, add(a, mul(ab, t)))) }
  for (let i = 0; i < nv; i++) {
    const p: V3 = [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]]
    let best: Prim | null = null, bd = 1e9, bestRegion: Prim | null = null, rd = 1e9
    for (const pr of P) {
      const d = pr.d(p)
      if (d < bd) { bd = d; best = pr }
      if (pr.region > 0 && d < rd) { rd = d; bestRegion = pr }
    }
    // a muscle counts when the surface here is (nearly) that muscle's own surface
    region[i] = bestRegion && rd < 1.8 ? bestRegion.region : 0
    const cands = near.get(best!.bone)!
    const ws = cands.map(b => { const d = Math.max(0.5, segDist(p, segs[BONES.indexOf(b)])); return { b: BONES.indexOf(b), w: 1 / d ** 5 } }).sort((a, b) => b.w - a.w).slice(0, 4)
    const tot = ws.reduce((a, x) => a + x.w, 0)
    ws.forEach((x, j) => { skinIndex[i * 4 + j] = x.b; skinWeight[i * 4 + j] = x.w / tot })
  }
  return { positions, normals, indices: new Uint32Array(tri), skinIndex, skinWeight, region }
}
