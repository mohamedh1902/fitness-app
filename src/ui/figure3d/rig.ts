// Poses the body mesh (body.ts) from a set of 3D joint positions. Each bone gets one matrix that carries its
// rest-pose segment onto the posed segment: translate to the joint, rotate by the change of the bone's own
// frame, and stretch along the bone if the posed segment is a little longer or shorter than at rest.
//
// A limb's frame is set by its hinge: the elbow and knee bend about one axis, so the upper and lower bone
// share the axis given by the bend itself. When the limb is (nearly) straight the bend doesn't say which way
// the hinge faces, so it eases over to the axis carried by the torso, and it never flips between frames.
import * as THREE from 'three'
import { BONES, REST, restSegment, type Bone, type V3 } from './body'

export interface Joints3 {
  head: THREE.Vector3; neck: THREE.Vector3; sc: THREE.Vector3; hip: THREE.Vector3
  arms: { s: THREE.Vector3; e: THREE.Vector3; h: THREE.Vector3 }[]
  legs: { h: THREE.Vector3; k: THREE.Vector3; a: THREE.Vector3; toe: THREE.Vector3 }[]
}

const v = (p: V3) => new THREE.Vector3(p[0], p[1], p[2])

/** Orthonormal frame with x along d and y as close as possible to n (z = x × y). */
function frame(d: THREE.Vector3, n: THREE.Vector3, out = new THREE.Matrix4()) {
  const x = d.clone().normalize()
  const y = n.clone().addScaledVector(x, -n.dot(x))
  if (y.lengthSq() < 1e-8) y.set(0, 0, 1).addScaledVector(x, -x.z)
  y.normalize()
  const z = new THREE.Vector3().crossVectors(x, y)
  return out.makeBasis(x, y, z)
}

interface RestBone { a: THREE.Vector3; len: number; inv: THREE.Matrix4 }
const REST_ACROSS = new THREE.Vector3(1, 0, 0)
const REST_UP = new THREE.Vector3(0, 1, 0)

// Rest hinge axes. Elbows bend forward (axis about -x in a relaxed stance), knees backward (+x).
function restHinge(kind: 'arm' | 'leg', i: number) {
  if (kind === 'leg') return new THREE.Vector3(1, 0, 0)
  const [s, e] = [v(REST.s[i]), v(REST.e[i])], h = v(REST.h[i])
  return new THREE.Vector3().crossVectors(e.clone().sub(s), h.clone().sub(e)).normalize()
}

function restNormal(b: Bone): THREE.Vector3 {
  if (b === 'pelvis' || b === 'chest' || b === 'head') return REST_ACROSS.clone()
  const i = Number(b.slice(-1))
  const k = b.slice(0, 2)
  if (k === 'ua' || k === 'fa') return restHinge('arm', i)
  return restHinge('leg', i)
}

export class Rig {
  private rest = new Map<Bone, RestBone>()
  private restNormals = new Map<Bone, THREE.Vector3>()
  private prevHinge: (THREE.Vector3 | null)[] = [null, null, null, null] // arm0, arm1, leg0, leg1
  readonly matrices: THREE.Matrix4[] = BONES.map(() => new THREE.Matrix4())

  constructor() {
    for (const b of BONES) {
      const [a, e] = restSegment(b).map(v)
      const n = restNormal(b)
      this.restNormals.set(b, n)
      const f = frame(e.clone().sub(a), n)
      this.rest.set(b, { a, len: a.distanceTo(e), inv: f.clone().transpose() })
    }
  }

  /** Forget the hinge history (call when the exercise or phase jumps). */
  reset() { this.prevHinge = [null, null, null, null] }

  private hinge(slot: number, d1: THREE.Vector3, d2: THREE.Vector3, carried: THREE.Vector3) {
    const c = new THREE.Vector3().crossVectors(d1.clone().normalize(), d2.clone().normalize())
    const m = c.length()
    // the axis the torso carries, made perpendicular to the upper bone; if it lines up with the bone, any
    // perpendicular will do and the previous frame's choice keeps it steady
    const prev = this.prevHinge[slot]
    const ref = carried.clone().addScaledVector(d1, -carried.dot(d1) / d1.lengthSq())
    if (ref.lengthSq() < 0.04 && prev) ref.copy(prev).addScaledVector(d1, -prev.dot(d1) / d1.lengthSq())
    ref.normalize()
    if (prev && ref.dot(prev) < 0) ref.negate()
    const w = Math.min(1, m / 0.3)
    const n = m > 1e-6 ? c.divideScalar(m) : ref.clone()
    if (w < 1 && n.dot(ref) < 0 && prev) n.negate() // near straight: the bend sign is noise
    const out = n.multiplyScalar(w).addScaledVector(ref, 1 - w)
    if (out.lengthSq() < 1e-6) out.copy(ref)
    out.normalize()
    this.prevHinge[slot] = out.clone()
    return out
  }

  private set(b: Bone, a: THREE.Vector3, e: THREE.Vector3, n: THREE.Vector3) {
    const r = this.rest.get(b)!
    const d = e.clone().sub(a)
    const s = d.length() / r.len
    const f = frame(d, n)
    // M = T(a) · F · S(s along the bone) · F0ᵀ · T(-a0)
    const m = this.matrices[BONES.indexOf(b)]
    m.makeTranslation(-r.a.x, -r.a.y, -r.a.z)
      .premultiply(r.inv)
      .premultiply(new THREE.Matrix4().makeScale(s, 1, 1))
      .premultiply(f)
      .premultiply(new THREE.Matrix4().makeTranslation(a.x, a.y, a.z))
  }

  pose(j: Joints3) {
    const up = j.sc.clone().sub(j.hip)
    const torsoLen = REST.sc[1] - REST.hip[1], pelvisLen = REST.spine[1] - REST.hip[1]
    const spine = j.hip.clone().addScaledVector(up, pelvisLen / torsoLen)
    const acrossHips = j.legs[1].h.clone().sub(j.legs[0].h)
    const acrossShoulders = j.arms[1].s.clone().sub(j.arms[0].s)
    this.set('pelvis', j.hip, spine, acrossHips)
    this.set('chest', spine, j.sc, acrossShoulders)
    this.set('head', j.neck, j.head, acrossShoulders)

    // torso rotations from rest, used to carry each limb's rest hinge axis
    const rot = (across: THREE.Vector3) => {
      const f = frame(up, across) // x = up, y ≈ across
      const f0 = frame(REST_UP, REST_ACROSS)
      return new THREE.Matrix4().multiplyMatrices(f, f0.transpose())
    }
    const chestRot = rot(acrossShoulders), pelvisRot = rot(acrossHips)

    j.arms.forEach((arm, i) => {
      const d1 = arm.e.clone().sub(arm.s), d2 = arm.h.clone().sub(arm.e)
      const n = this.hinge(i, d1, d2, this.restNormals.get(`ua${i}` as Bone)!.clone().transformDirection(chestRot))
      this.set(`ua${i}` as Bone, arm.s, arm.e, n)
      this.set(`fa${i}` as Bone, arm.e, arm.h, n)
    })
    j.legs.forEach((leg, i) => {
      const d1 = leg.k.clone().sub(leg.h), d2 = leg.a.clone().sub(leg.k)
      const n = this.hinge(2 + i, d1, d2, this.restNormals.get(`th${i}` as Bone)!.clone().transformDirection(pelvisRot))
      this.set(`th${i}` as Bone, leg.h, leg.k, n)
      this.set(`sh${i}` as Bone, leg.k, leg.a, n)
      this.set(`ft${i}` as Bone, leg.a, leg.toe, n)
    })
    return this.matrices
  }
}
