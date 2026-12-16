// Compact binary form of the body mesh (see scripts/build-body.mts). Little-endian:
// 'BDY1' | u32 vertices | u32 index count | i16 positions ×3 (cm ×100) | i8 normals ×3 | u8 bone ×4 |
// u8 weight ×4 (/255) | u8 region | u16 or u32 indices
import type { BodyMesh } from './body.ts'

export interface PackedBody { positions: Float32Array; normals: Float32Array; skinIndex: Uint16Array; skinWeight: Float32Array; region: Uint8Array; indices: Uint16Array | Uint32Array }

export function encodeBody(b: BodyMesh): Uint8Array {
  const nv = b.positions.length / 3, ni = b.indices.length, wide = nv > 65535
  const size = 12 + nv * 6 + nv * 3 + nv * 4 + nv * 4 + nv + ni * (wide ? 4 : 2)
  const buf = new ArrayBuffer(size + 8), dv = new DataView(buf)
  let o = 0
  for (const c of 'BDY1') dv.setUint8(o++, c.charCodeAt(0))
  dv.setUint32(o, nv, true); o += 4; dv.setUint32(o, ni, true); o += 4
  for (let i = 0; i < nv * 3; i++) { dv.setInt16(o, Math.round(b.positions[i] * 100), true); o += 2 }
  for (let i = 0; i < nv * 3; i++) dv.setInt8(o++, Math.max(-127, Math.min(127, Math.round(b.normals[i] * 127))))
  for (let i = 0; i < nv * 4; i++) dv.setUint8(o++, b.skinIndex[i])
  for (let v = 0; v < nv; v++) {
    // quantise weights so each vertex's four still add up to exactly 255
    const w = [0, 1, 2, 3].map(j => Math.round(b.skinWeight[v * 4 + j] * 255))
    w[0] += 255 - w.reduce((a, x) => a + x, 0)
    for (const x of w) dv.setUint8(o++, x)
  }
  for (let i = 0; i < nv; i++) dv.setUint8(o++, b.region[i])
  for (let i = 0; i < ni; i++) { if (wide) { dv.setUint32(o, b.indices[i], true); o += 4 } else { dv.setUint16(o, b.indices[i], true); o += 2 } }
  return new Uint8Array(buf, 0, o)
}

export function decodeBody(buf: ArrayBuffer): PackedBody {
  const dv = new DataView(buf)
  if (String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3)) !== 'BDY1') throw new Error('Not a body file')
  const nv = dv.getUint32(4, true), ni = dv.getUint32(8, true), wide = nv > 65535
  let o = 12
  const positions = new Float32Array(nv * 3), normals = new Float32Array(nv * 3)
  for (let i = 0; i < nv * 3; i++) { positions[i] = dv.getInt16(o, true) / 100; o += 2 }
  for (let i = 0; i < nv * 3; i++) normals[i] = dv.getInt8(o++) / 127
  const skinIndex = new Uint16Array(nv * 4), skinWeight = new Float32Array(nv * 4)
  for (let i = 0; i < nv * 4; i++) skinIndex[i] = dv.getUint8(o++)
  for (let i = 0; i < nv * 4; i++) skinWeight[i] = dv.getUint8(o++) / 255
  const region = new Uint8Array(buf.slice(o, o + nv)); o += nv
  const indices = wide ? new Uint32Array(ni) : new Uint16Array(ni)
  for (let i = 0; i < ni; i++) { indices[i] = wide ? dv.getUint32(o, true) : dv.getUint16(o, true); o += wide ? 4 : 2 }
  return { positions, normals, skinIndex, skinWeight, region, indices }
}
