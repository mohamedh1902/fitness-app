// Original movement illustrations: a simple mannequin posed by a few key points per frame.
// Limbs are solved with two-bone inverse kinematics, so a pose is just "where the hips, hands and
// feet are", which keeps every movement easy to read and check. No third-party artwork is used.

export type Pt = [number, number]
export type Bend = 'fwd' | 'back' | 'up' | 'down' | 'out' | 'in'

export const L = { torso: 50, neck: 15, head: 9, ua: 28, fa: 26, th: 40, sh: 40, foot: 12, shoulderW: 17, hipW: 9 }
export const GROUND = 148

export interface SidePose {
  hip: Pt
  torso: number // degrees from straight up, clockwise (90 = pointing right)
  hand?: Pt // absolute
  handS?: Pt // relative to the shoulder
  hand2?: Pt // far hand, absolute (defaults to the near hand)
  hand2S?: Pt
  ankle: Pt
  ankle2?: Pt // far foot (defaults to the near foot)
  toe?: Pt // where the near toe points (default: forward along the ground)
  shrug?: number // shoulder lift in px
  head?: number // head tilt relative to the torso
}

export interface FrontPose {
  hip: Pt // centre of the pelvis
  torso?: number // lean, degrees
  hand: Pt // right hand, relative to the centre of the shoulders (mirrored for the left)
  handL?: Pt // left hand if different (already in left-side coordinates, i.e. x negative)
  ankle: Pt // right ankle, relative to the centre of the hips (mirrored). When seated: [knee spread, shin length]
  shrug?: number
  seated?: boolean // thighs point at the viewer: drawn short, knees just below the hips
}

export type Prop =
  | { t: 'barbell' } // plate seen end-on at the near hand
  | { t: 'dumbbell' } // at each hand
  | { t: 'kettlebell' }
  | { t: 'bench'; x: number; y: number; w: number; angle?: number; legs?: boolean } // pad from (x,y), length w, direction angle (-90 = to the left)
  | { t: 'cable'; anchor: Pt; attach?: 'hand' | 'foot' | 'hands' }
  | { t: 'bar'; y: number; x?: number; w?: number } // fixed bar (pull-up bar, dip bars)
  | { t: 'pad'; x: number; y: number; w: number; h: number }
  | { t: 'roller'; dx: number; dy: number } // machine roller pad at the near ankle
  | { t: 'platform' } // foot plate at the near foot (leg press, rowing)
  | { t: 'wheel' } // ab wheel under the hands
  | { t: 'handlebar' } // a bar or band between the two hands (front view)
  | { t: 'bike' } | { t: 'rower' } | { t: 'tread' }

export interface Pattern {
  view: 'side' | 'front'
  frames: (SidePose | FrontPose)[] // 2 = there-and-back, more = a loop
  bends: { arm?: Bend; arm2?: Bend; leg?: Bend; leg2?: Bend }
  props?: Prop[]
  ms?: number // duration of one rep
  hold?: boolean // static hold (plank): breathe gently instead of moving
}

const rad = (d: number) => (d * Math.PI) / 180
export const along = (p: Pt, deg: number, len: number): Pt => [p[0] + len * Math.sin(rad(deg)), p[1] - len * Math.cos(rad(deg))]
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const lerpP = (a: Pt, b: Pt, t: number): Pt => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]
const add = (a: Pt, b: Pt): Pt => [a[0] + b[0], a[1] + b[1]]

/** Middle joint of a two-bone limb from root to tip, bending towards the given side. */
export function ik(root: Pt, tip: Pt, l1: number, l2: number, bend: Bend, centreX = 100): Pt {
  let dx = tip[0] - root[0], dy = tip[1] - root[1]
  let d = Math.hypot(dx, dy)
  const max = l1 + l2 - 0.01, min = Math.abs(l1 - l2) + 0.01
  if (d < 1e-6) { dx = 0; dy = 1; d = 1 }
  const dc = Math.min(max, Math.max(min, d))
  const ux = dx / d, uy = dy / d
  const a = (l1 * l1 - l2 * l2 + dc * dc) / (2 * dc)
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a))
  const p: Pt = [root[0] + ux * a, root[1] + uy * a]
  const c1: Pt = [p[0] - uy * h, p[1] + ux * h], c2: Pt = [p[0] + uy * h, p[1] - ux * h]
  const score = (c: Pt) => bend === 'fwd' ? c[0] : bend === 'back' ? -c[0] : bend === 'up' ? -c[1] : bend === 'down' ? c[1]
    : bend === 'out' ? Math.abs(c[0] - centreX) : -Math.abs(c[0] - centreX)
  return score(c1) >= score(c2) ? c1 : c2
}

export function lerpSide(a: SidePose, b: SidePose, t: number): SidePose {
  const o: SidePose = { hip: lerpP(a.hip, b.hip, t), torso: lerp(a.torso, b.torso, t), ankle: lerpP(a.ankle, b.ankle, t) }
  if (a.hand && b.hand) o.hand = lerpP(a.hand, b.hand, t)
  if (a.handS && b.handS) o.handS = lerpP(a.handS, b.handS, t)
  if (a.hand2 && b.hand2) o.hand2 = lerpP(a.hand2, b.hand2, t)
  if (a.hand2S && b.hand2S) o.hand2S = lerpP(a.hand2S, b.hand2S, t)
  if (a.ankle2 && b.ankle2) o.ankle2 = lerpP(a.ankle2, b.ankle2, t)
  if (a.toe && b.toe) o.toe = lerpP(a.toe, b.toe, t)
  o.shrug = lerp(a.shrug ?? 0, b.shrug ?? 0, t)
  o.head = lerp(a.head ?? 0, b.head ?? 0, t)
  return o
}
export function lerpFront(a: FrontPose, b: FrontPose, t: number): FrontPose {
  return {
    hip: lerpP(a.hip, b.hip, t), torso: lerp(a.torso ?? 0, b.torso ?? 0, t), hand: lerpP(a.hand, b.hand, t), seated: a.seated,
    handL: a.handL && b.handL ? lerpP(a.handL, b.handL, t) : undefined, ankle: lerpP(a.ankle, b.ankle, t), shrug: lerp(a.shrug ?? 0, b.shrug ?? 0, t),
  }
}

export interface Skeleton {
  view: 'side' | 'front'
  head: Pt
  neck: Pt
  shoulder: Pt
  hip: Pt
  arms: { s: Pt; e: Pt; h: Pt; far: boolean }[]
  legs: { h: Pt; k: Pt; a: Pt; toe: Pt; far: boolean }[]
}

export function solveSide(p: SidePose, b: Pattern['bends']): Skeleton {
  const shoulder = add(along(p.hip, p.torso, L.torso), [0, -(p.shrug ?? 0)])
  const neck = along(shoulder, p.torso + (p.head ?? 0), 6)
  const head = along(shoulder, p.torso + (p.head ?? 0), L.neck + 4)
  const hand = p.hand ?? add(shoulder, p.handS ?? [0, L.ua + L.fa - 2])
  const hand2 = p.hand2 ?? (p.hand2S ? add(shoulder, p.hand2S) : hand)
  const ankle2 = p.ankle2 ?? p.ankle
  const toeFor = (a: Pt, t?: Pt): Pt => {
    if (!t) return [a[0] + L.foot, Math.min(GROUND, a[1] + 2)]
    const d = Math.hypot(t[0] - a[0], t[1] - a[1]) || 1
    return [a[0] + ((t[0] - a[0]) / d) * L.foot, a[1] + ((t[1] - a[1]) / d) * L.foot]
  }
  const leg = (a: Pt, far: boolean, bend: Bend, toe?: Pt) => ({ h: p.hip, k: ik(p.hip, a, L.th, L.sh, bend), a, toe: toeFor(a, toe), far })
  const arm = (h: Pt, far: boolean, bend: Bend) => ({ s: shoulder, e: ik(shoulder, h, L.ua, L.fa, bend), h, far })
  return {
    view: 'side', head, neck, shoulder, hip: p.hip,
    arms: [arm(hand2, true, b.arm2 ?? b.arm ?? 'down'), arm(hand, false, b.arm ?? 'down')],
    legs: [leg(ankle2, true, b.leg2 ?? b.leg ?? 'fwd', p.ankle2 ? undefined : p.toe), leg(p.ankle, false, b.leg ?? 'fwd', p.toe)],
  }
}

export function solveFront(p: FrontPose, b: Pattern['bends']): Skeleton {
  const cx = p.hip[0]
  const sc = add(along(p.hip, p.torso ?? 0, L.torso), [0, -(p.shrug ?? 0)])
  const head = along(sc, p.torso ?? 0, L.neck + 4)
  const neck = along(sc, p.torso ?? 0, 6)
  const sR: Pt = [sc[0] + L.shoulderW, sc[1]], sL: Pt = [sc[0] - L.shoulderW, sc[1]]
  const hR = add(sc, p.hand), hL = add(sc, p.handL ?? [-p.hand[0], p.hand[1]])
  const hipR: Pt = [p.hip[0] + L.hipW, p.hip[1]], hipL: Pt = [p.hip[0] - L.hipW, p.hip[1]]
  const aR = add(p.hip, p.ankle), aL = add(p.hip, [-p.ankle[0], p.ankle[1]])
  const ab = b.arm ?? 'out', lb = b.leg ?? 'out'
  return {
    view: 'front', head, neck, shoulder: sc, hip: p.hip,
    arms: [{ s: sL, e: ik(sL, hL, L.ua, L.fa, ab, cx), h: hL, far: false }, { s: sR, e: ik(sR, hR, L.ua, L.fa, ab, cx), h: hR, far: false }],
    legs: p.seated
      ? [-1, 1].map(sg => {
        const h: Pt = [p.hip[0] + sg * L.hipW, p.hip[1]], k: Pt = [p.hip[0] + sg * p.ankle[0], p.hip[1] + 7], a: Pt = [k[0] + sg * 2, k[1] + p.ankle[1]]
        return { h, k, a, toe: [a[0] + sg * 3, a[1] + 2] as Pt, far: false }
      })
      : [{ h: hipL, k: ik(hipL, aL, L.th, L.sh, lb, cx), a: aL, toe: [aL[0] - 3, aL[1] + 2], far: false }, { h: hipR, k: ik(hipR, aR, L.th, L.sh, lb, cx), a: aR, toe: [aR[0] + 3, aR[1] + 2], far: false }],
  }
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

/** Pose at phase 0..1 of one repetition. Two frames go there and back; more frames loop. */
export function poseAt(pt: Pattern, phase: number): Skeleton {
  const f = pt.frames
  let a = f[0], b = f[0], t = 0
  if (pt.hold) { a = f[0]; b = f[1] ?? f[0]; t = (1 - Math.cos(phase * 2 * Math.PI)) / 2 }
  else if (f.length === 2) {
    // down slowly, pause, up: 0-0.45 lower, 0.45-0.55 pause, 0.55-1 return
    const u = phase < 0.45 ? ease(phase / 0.45) : phase < 0.55 ? 1 : 1 - ease((phase - 0.55) / 0.45)
    a = f[0]; b = f[1]; t = u
  } else if (f.length > 2) {
    const x = phase * f.length
    const i = Math.floor(x) % f.length
    a = f[i]; b = f[(i + 1) % f.length]; t = x - Math.floor(x)
  }
  return pt.view === 'side'
    ? solveSide(lerpSide(a as SidePose, b as SidePose, t), pt.bends)
    : solveFront(lerpFront(a as FrontPose, b as FrontPose, t), pt.bends)
}
