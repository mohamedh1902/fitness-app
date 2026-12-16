// Builds the 3D demonstration body once, offline, into public/figure/body.bin (the SDF meshing takes about a
// second on a laptop and much longer on a phone, so the app downloads the finished mesh instead).
// Run: node --experimental-strip-types scripts/build-body.mts
import { mkdirSync, writeFileSync } from 'node:fs'
import { buildBody } from '../src/ui/figure3d/body.ts'
import { encodeBody } from '../src/ui/figure3d/bodyFile.ts'

const cell = Number(process.argv[2] ?? 1.25)
const t = performance.now()
const b = buildBody(cell)
const bin = encodeBody(b)
mkdirSync('public/figure', { recursive: true })
writeFileSync('public/figure/body.bin', bin)
console.log(`body.bin: ${b.positions.length / 3} vertices, ${b.indices.length / 3} triangles, ${(bin.byteLength / 1024).toFixed(0)} KB, ${(performance.now() - t).toFixed(0)} ms`)
