import { useEffect, useRef, useState } from 'react'
import { Camera, Flashlight, FlashlightOff, Loader2, RefreshCw } from 'lucide-react'
import { db } from '../../db/db'
import type { FoodItem } from '../../core/types'
import { lookupBarcode } from '../../services/openFoodFacts'
import { findBarcode, loadFullFoodDb } from '../../data/foodDb'
import { Sheet, haptic } from '../../ui/kit'
import { useApp } from '../../app/ctx'

type Status = 'starting' | 'scanning' | 'found' | 'looking' | 'blocked' | 'denied' | 'no-camera' | 'busy' | 'insecure' | 'error'

/** GS1 check digit test for EAN-8, EAN-13, UPC-A (12) and GTIN-14: rejects most misreads. */
export function validGtin(code: string): boolean {
  if (!/^\d{8}$|^\d{12,14}$/.test(code)) return false
  const d = code.split('').map(Number)
  const check = d.pop()!
  const sum = d.reverse().reduce((a, n, i) => a + n * (i % 2 === 0 ? 3 : 1), 0)
  return (10 - (sum % 10)) % 10 === check
}

const inFrame = () => { try { return window.self !== window.top } catch { return true } }
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent)

const PERMISSION_HELP = isIOS
  ? 'On iPhone: tap “aA” in Safari’s address bar → Website Settings → Camera → Allow, then try again. For a home-screen app: Settings → Safari → Camera → Ask or Allow.'
  : 'In Chrome: tap the icon left of the address → Permissions → Camera → Allow, then try again. Or Android Settings → Apps → Chrome → Permissions → Camera.'

interface Detector { detect(src: CanvasImageSource): Promise<{ rawValue: string }[]> }

/** A UK product bundled with the app (Open Food Facts data, works offline), without its search bookkeeping. */
async function bundledBarcode(code: string): Promise<FoodItem | null> {
  try {
    const hit = findBarcode(await loadFullFoodDb(), code)
    if (!hit) return null
    const { db: _db, ...food } = hit
    return food
  } catch { return null }
}

export function ScanSheet({ onClose, onFound, onMissing }: { onClose: () => void; onFound: (f: FoodItem) => void; onMissing: (code: string) => void }) {
  const { toast } = useApp()
  const video = useRef<HTMLVideoElement>(null)
  const [status, setStatus] = useState<Status>('starting')
  const [msg, setMsg] = useState('')
  const [manual, setManual] = useState('')
  const [torch, setTorch] = useState<null | boolean>(null) // null = not supported
  const [engine, setEngine] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [zoom, setZoom] = useState(1)
  const [zoomRange, setZoomRange] = useState<null | { min: number; max: number }>(null)
  const handled = useRef(false)
  const frame = useRef<HTMLDivElement>(null)
  const track = useRef<MediaStreamTrack | null>(null)
  const torchReported = useRef(false)

  const handle = async (code: string) => {
    if (handled.current) return
    handled.current = true
    haptic('success')
    setStatus('looking')
    try {
      const local = await db.foods.where('barcode').equals(code).first()
      if (local && local.source === 'custom') return onFound(local)
      // online first (newest label); the UK products bundled with the app answer when offline or not found
      let f: FoodItem | null = null, failure: unknown = null
      try { f = (await lookupBarcode(code)) ?? null } catch (e) { failure = e }
      if (!f) f = await bundledBarcode(code)
      if (f) onFound(local ? { ...f, id: local.id, favourite: local.favourite } : f)
      else if (local) onFound(local)
      else if (failure) throw failure
      else onMissing(code)
    } catch (e) {
      handled.current = false
      setStatus('error'); setMsg(`${(e as Error).message} The barcode was ${code}.`)
      setManual(code)
    }
  }

  useEffect(() => {
    let cancelled = false
    let stream: MediaStream | null = null
    let raf = 0
    handled.current = false
    ;(async () => {
      if (!window.isSecureContext) { setStatus('insecure'); return }
      if (!navigator.mediaDevices?.getUserMedia) { setStatus(inFrame() ? 'blocked' : 'no-camera'); return }
      try {
        // Ask for a high-resolution stream: thin barcode bars need pixels to be read from further away.
        const base: MediaTrackConstraints = { width: { ideal: 1920 }, height: { ideal: 1080 } }
        try { stream = await navigator.mediaDevices.getUserMedia({ video: { ...base, facingMode: { ideal: 'environment' } }, audio: false }) }
        catch (e) { if ((e as Error).name === 'OverconstrainedError') stream = await navigator.mediaDevices.getUserMedia({ video: true }); else throw e }
        if (cancelled) { stream.getTracks().forEach(t => t.stop()); return }
        const v = video.current!
        v.srcObject = stream
        await v.play().catch(() => {})
        const tr = stream.getVideoTracks()[0]
        track.current = tr
        const caps = (tr.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { torch?: boolean; zoom?: { min: number; max: number }; focusMode?: string[] }
        setTorch(false); torchReported.current = !!caps.torch
        if (caps.focusMode?.includes('continuous')) tr.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] }).catch(() => {})
        if (caps.zoom && caps.zoom.max >= 1.5) {
          // A little optical/digital zoom lets you hold the phone further back, where it can focus.
          const z = Math.min(caps.zoom.max, Math.max(caps.zoom.min, 2))
          setZoomRange({ min: caps.zoom.min, max: Math.min(caps.zoom.max, 4) })
          tr.applyConstraints({ advanced: [{ zoom: z } as MediaTrackConstraintSet] }).then(() => setZoom(z)).catch(() => setZoomRange(null))
        }
        setStatus('scanning')

        // Prefer the browser's built-in detector (Chrome on Android), else ZXing in JavaScript (iPhone).
        const BD = (window as unknown as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> } }).BarcodeDetector
        const want = ['ean_13', 'ean_8', 'upc_a', 'upc_e']
        const formats = BD?.getSupportedFormats ? (await BD.getSupportedFormats().catch(() => [])).filter(f => want.includes(f)) : []
        let last = ''
        const accept = (raw: string) => {
          const code = raw.replace(/\D/g, '')
          if (!validGtin(code)) return
          // 12/13-digit codes with a valid check digit are accepted on the first read; short codes need two matching reads
          if (code.length >= 12 || code === last) { setStatus('found'); void handle(code) } else last = code
        }
        let detect: () => Promise<string | null>
        if (BD && formats.length) {
          setEngine('built-in detector')
          const det = new BD({ formats })
          detect = async () => (await det.detect(v))[0]?.rawValue ?? null
        } else {
          setEngine('ZXing')
          const [{ BrowserMultiFormatReader }, { DecodeHintType, BarcodeFormat }] = await Promise.all([import('@zxing/browser'), import('@zxing/library')])
          const hints = new Map<number, unknown>([[DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E]]])
          const fast = new BrowserMultiFormatReader(hints as never)
          // TRY_HARDER reads small or slightly soft barcodes (held further away) that the fast pass misses
          const thorough = new BrowserMultiFormatReader(new Map([...hints, [DecodeHintType.TRY_HARDER, true]]) as never)
          const canvas = document.createElement('canvas')
          const ctx = canvas.getContext('2d', { willReadFrequently: true })!
          let n = 0
          detect = async () => {
            const W = v.videoWidth, H = v.videoHeight
            if (!W || !H) return null
            // Decode only what's inside the on-screen frame, mapped from the screen to the camera picture
            // (the preview is cropped to fill its box, and in portrait the camera picture is tall), at full
            // resolution: far less work per attempt, so many more attempts per second.
            const vr = v.getBoundingClientRect(), fr = frame.current?.getBoundingClientRect()
            const k = Math.max(vr.width / W, vr.height / H) // object-fit: cover
            const ox = (vr.width - W * k) / 2, oy = (vr.height - H * k) / 2
            const toVid = (x: number, y: number) => [(x - vr.left - ox) / k, (y - vr.top - oy) / k]
            let [fx0, fy0] = fr && fr.width ? toVid(fr.left, fr.top) : [W * 0.1, H * 0.25]
            let [fx1, fy1] = fr && fr.width ? toVid(fr.right, fr.bottom) : [W * 0.9, H * 0.75]
            fx0 = Math.max(0, fx0); fy0 = Math.max(0, fy0); fx1 = Math.min(W, fx1); fy1 = Math.min(H, fy1)
            const fw = fx1 - fx0, fh = fy1 - fy0
            // three passes in turn: the frame plus a margin (fast), the frame itself (thorough), and a square
            // around the centre turned 90° for a barcode held sideways
            const pass = n++ % 3
            if (pass === 2) {
              const side = Math.min(W, H) * 0.8
              const sx = (W - side) / 2, sy = (H - side) / 2
              const sz = Math.round(side)
              if (canvas.width !== sz || canvas.height !== sz) { canvas.width = sz; canvas.height = sz }
              ctx.save(); ctx.translate(sz / 2, sz / 2); ctx.rotate(Math.PI / 2); ctx.drawImage(v, sx, sy, side, side, -sz / 2, -sz / 2, sz, sz); ctx.restore()
            } else {
              const m = pass === 0 ? 0.18 : 0
              const x0 = Math.max(0, fx0 - fw * m), y0 = Math.max(0, fy0 - fh * m)
              const cw = Math.round(Math.min(W - x0, fw * (1 + 2 * m))), ch = Math.round(Math.min(H - y0, fh * (1 + 2 * m)))
              if (cw < 16 || ch < 16) return null
              if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch }
              ctx.drawImage(v, x0, y0, cw, ch, 0, 0, cw, ch)
            }
            try { return (pass === 1 ? thorough : fast).decodeFromCanvas(canvas).getText() } catch { return null }
          }
        }
        let busy = false
        const tick = async () => {
          if (cancelled || handled.current) return
          if (!busy && v.readyState >= 2) {
            busy = true
            try { const r = await detect(); if (r) accept(r) } catch { /* frame not ready */ }
            busy = false
          }
          raf = requestAnimationFrame(tick)
        }
        raf = requestAnimationFrame(tick)
      } catch (e) {
        if (cancelled) return
        const n = (e as Error).name
        if (n === 'NotAllowedError' || n === 'SecurityError') setStatus(inFrame() ? 'blocked' : 'denied')
        else if (n === 'NotFoundError' || n === 'OverconstrainedError') setStatus('no-camera')
        else if (n === 'NotReadableError' || n === 'AbortError') setStatus('busy')
        else { setStatus('error'); setMsg(`The camera couldn't start (${n || 'unknown error'}).`) }
      }
    })()
    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
      stream?.getTracks().forEach(t => t.stop())
      track.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt])

  // iPhone pauses the camera when the app goes to the background and can freeze the preview after the
  // phone is turned: carry on (or restart the camera if its track ended) instead of needing a reload.
  useEffect(() => {
    const resume = () => {
      if (document.visibilityState !== 'visible' || handled.current) return
      const tr = track.current
      if (tr && tr.readyState === 'ended') { setStatus('starting'); setAttempt(a => a + 1); return }
      void video.current?.play().catch(() => {})
    }
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('orientationchange', resume)
    screen.orientation?.addEventListener?.('change', resume)
    return () => { document.removeEventListener('visibilitychange', resume); window.removeEventListener('orientationchange', resume); screen.orientation?.removeEventListener?.('change', resume) }
  }, [])

  // Some browsers (Safari) don't report torch support but may still accept it, so always offer the button
  // and explain if the browser refuses.
  const toggleTorch = async () => {
    const tr = track.current
    if (!tr || torch === null) return
    try {
      await tr.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] })
      const on = (tr.getSettings?.() as MediaTrackSettings & { torch?: boolean }).torch
      if (!torchReported.current && on === undefined && !torch) throw new Error('ignored')
      setTorch(!torch); haptic('selection')
    } catch {
      setTorch(null)
      toast('This browser won\'t let web apps turn on the flashlight. Find more light, or tap Use a photo instead, which opens the camera with its flash.', { undo: false })
    }
  }

  const applyZoom = async (z: number) => {
    const tr = track.current
    if (!tr) return
    try { await tr.applyConstraints({ advanced: [{ zoom: z } as MediaTrackConstraintSet] }); setZoom(z); haptic('selection') } catch { setZoomRange(null) }
  }

  const fromPhoto = async (file: File) => {
    try {
      setStatus('looking')
      const { BrowserMultiFormatReader } = await import('@zxing/browser')
      const url = URL.createObjectURL(file)
      const r = await new BrowserMultiFormatReader().decodeFromImageUrl(url)
      URL.revokeObjectURL(url)
      const code = r.getText().replace(/\D/g, '')
      if (!validGtin(code)) throw new Error('bad')
      handled.current = false
      void handle(code)
    } catch { setStatus('error'); setMsg('No readable barcode in that photo. Fill the frame with the barcode, keep it sharp and well lit, or type the number.') }
  }

  const live = status === 'starting' || status === 'scanning' || status === 'found'
  const retry = <button className="btn" onClick={() => { setStatus('starting'); setAttempt(a => a + 1) }}><RefreshCw size={16} /> Try again</button>

  return (
    <Sheet title="Scan barcode" onClose={onClose}>
      <div className={`scanwrap${status === 'found' ? ' found' : ''}`} style={{ display: live ? 'block' : 'none' }}>
        <video ref={video} className="scan" muted playsInline autoPlay aria-label="Camera preview" />
        <div className="scanframe" ref={frame} aria-hidden><i /></div>
        {status === 'scanning' && (zoomRange || torch !== null) && <div className="scanzoom" role="group" aria-label="Camera controls">
          {torch !== null && <button aria-label={torch ? 'Turn flashlight off' : 'Turn flashlight on'} aria-pressed={torch} onClick={toggleTorch}>{torch ? <FlashlightOff size={16} /> : <Flashlight size={16} />}</button>}
          {zoomRange && [1, 2, 3].filter(z => z >= zoomRange.min && z <= zoomRange.max).map(z => <button key={z} aria-label={`Zoom ${z}×`} aria-pressed={Math.abs(zoom - z) < 0.05} onClick={() => applyZoom(z)}>{z}×</button>)}
        </div>}
        {status === 'starting' && <div className="scanmsg"><Loader2 className="spin" size={18} /> Starting camera…</div>}
      </div>
      {status === 'scanning' && <p className="small muted center">Line the barcode up inside the frame. Hold steady about 15–25 cm away{zoomRange ? '; use 2× or 3× if it won’t focus' : ''}.{engine && <span className="faint"> · {engine}</span>}</p>}
      {status === 'looking' && <p className="center"><Loader2 className="spin" /> Looking up product…</p>}
      {status === 'blocked' && <p className="note">The camera is blocked by the page this app is running inside (the Claude preview). That's a limit of the viewer, not the scanner. Open the app at its own address to scan, or use a photo or the number below.</p>}
      {status === 'insecure' && <p className="note">Browsers only allow the camera on secure (https) pages. Open the app at its https address.</p>}
      {status === 'denied' && <div className="note"><b>Camera permission is off.</b><p className="small" style={{ marginTop: 4 }}>{PERMISSION_HELP}</p><div style={{ marginTop: 8 }}>{retry}</div></div>}
      {status === 'no-camera' && <p className="note">No camera was found on this device. Use a photo of the barcode or type the number.</p>}
      {status === 'busy' && <div className="note">The camera is being used by another app or tab. Close it and {retry}</div>}
      {status === 'error' && <div className="note warn">{msg} <div style={{ marginTop: 8 }}>{retry}</div></div>}
      <label className="btn block"><Camera size={18} /> Use a photo instead<input type="file" accept="image/*" capture="environment" hidden onChange={e => e.target.files?.[0] && fromPhoto(e.target.files[0])} /></label>
      <form className="row" onSubmit={e => { e.preventDefault(); if (manual.length >= 8) { handled.current = false; void handle(manual) } }}>
        <input className="input num grow" inputMode="numeric" placeholder="Type the barcode number" aria-label="Barcode number" value={manual} onChange={e => setManual(e.target.value.replace(/\D/g, ''))} />
        <button className="btn primary" type="submit" disabled={manual.length < 8}>Look up</button>
      </form>
      {manual.length >= 8 && !validGtin(manual) && <p className="tiny muted">That number's check digit doesn't match a standard barcode. Double-check it; we'll still look it up.</p>}
    </Sheet>
  )
}
