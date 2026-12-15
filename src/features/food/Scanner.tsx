import { useEffect, useRef, useState } from 'react'
import { Camera, Flashlight, FlashlightOff, Loader2, RefreshCw } from 'lucide-react'
import { db } from '../../db/db'
import type { FoodItem } from '../../core/types'
import { lookupBarcode } from '../../services/openFoodFacts'
import { Sheet, haptic } from '../../ui/kit'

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

export function ScanSheet({ onClose, onFound, onMissing }: { onClose: () => void; onFound: (f: FoodItem) => void; onMissing: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [status, setStatus] = useState<Status>('starting')
  const [msg, setMsg] = useState('')
  const [manual, setManual] = useState('')
  const [torch, setTorch] = useState<null | boolean>(null) // null = not supported
  const [engine, setEngine] = useState('')
  const [attempt, setAttempt] = useState(0)
  const handled = useRef(false)
  const track = useRef<MediaStreamTrack | null>(null)

  const handle = async (code: string) => {
    if (handled.current) return
    handled.current = true
    haptic('success')
    setStatus('looking')
    try {
      const local = await db.foods.where('barcode').equals(code).first()
      if (local && local.source === 'custom') return onFound(local)
      const f = await lookupBarcode(code)
      if (f) onFound(local ? { ...f, id: local.id, favourite: local.favourite } : f)
      else if (local) onFound(local)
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
    let zxStop: (() => void) | undefined
    handled.current = false
    ;(async () => {
      if (!window.isSecureContext) { setStatus('insecure'); return }
      if (!navigator.mediaDevices?.getUserMedia) { setStatus(inFrame() ? 'blocked' : 'no-camera'); return }
      try {
        const base: MediaTrackConstraints = { width: { ideal: 1280 }, height: { ideal: 720 } }
        try { stream = await navigator.mediaDevices.getUserMedia({ video: { ...base, facingMode: { ideal: 'environment' } }, audio: false }) }
        catch (e) { if ((e as Error).name === 'OverconstrainedError') stream = await navigator.mediaDevices.getUserMedia({ video: true }); else throw e }
        if (cancelled) { stream.getTracks().forEach(t => t.stop()); return }
        const v = video.current!
        v.srcObject = stream
        await v.play().catch(() => {})
        const tr = stream.getVideoTracks()[0]
        track.current = tr
        const caps = (tr.getCapabilities?.() ?? {}) as MediaTrackCapabilities & { torch?: boolean }
        setTorch(caps.torch ? false : null)
        setStatus('scanning')

        // Prefer the browser's built-in detector (Chrome on Android), else ZXing in JavaScript (iPhone).
        const BD = (window as unknown as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> } }).BarcodeDetector
        const want = ['ean_13', 'ean_8', 'upc_a', 'upc_e']
        const formats = BD?.getSupportedFormats ? (await BD.getSupportedFormats().catch(() => [])).filter(f => want.includes(f)) : []
        let last = ''
        const accept = (raw: string) => {
          // UPC-E and some readers give 12/13 digits; insist on a valid check digit and two matching reads
          const code = raw.replace(/\D/g, '')
          if (!validGtin(code)) return
          if (code === last) { setStatus('found'); void handle(code) } else last = code
        }
        if (BD && formats.length) {
          setEngine('built-in detector')
          const det = new BD({ formats })
          let busy = false
          const tick = async () => {
            if (cancelled || handled.current) return
            if (!busy && v.readyState >= 2) {
              busy = true
              try { const r = await det.detect(v); if (r[0]) accept(r[0].rawValue) } catch { /* frame not ready */ }
              busy = false
            }
            raf = requestAnimationFrame(tick)
          }
          raf = requestAnimationFrame(tick)
        } else {
          setEngine('ZXing')
          const { BrowserMultiFormatReader } = await import('@zxing/browser')
          const reader = new BrowserMultiFormatReader(undefined, { delayBetweenScanAttempts: 120 })
          const controls = await reader.decodeFromVideoElement(v, r => { if (r && !cancelled) accept(r.getText()) })
          zxStop = () => controls.stop()
          if (cancelled) zxStop()
        }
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
      zxStop?.()
      stream?.getTracks().forEach(t => t.stop())
      track.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt])

  const toggleTorch = async () => {
    const tr = track.current
    if (!tr || torch === null) return
    try { await tr.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] }); setTorch(!torch); haptic('selection') } catch { setTorch(null) }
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
    <Sheet title="Scan barcode" onClose={onClose} actions={torch !== null && live ? <button className="iconbtn" aria-label={torch ? 'Turn torch off' : 'Turn torch on'} aria-pressed={torch} onClick={toggleTorch}>{torch ? <FlashlightOff size={20} /> : <Flashlight size={20} />}</button> : undefined}>
      <div className={`scanwrap${status === 'found' ? ' found' : ''}`} style={{ display: live ? 'block' : 'none' }}>
        <video ref={video} className="scan" muted playsInline autoPlay aria-label="Camera preview" />
        <div className="scanframe" aria-hidden><i /></div>
        {status === 'starting' && <div className="scanmsg"><Loader2 className="spin" size={18} /> Starting camera…</div>}
      </div>
      {status === 'scanning' && <p className="small muted center">Line the barcode up inside the frame. Hold steady about 15 cm away.{engine && <span className="faint"> · {engine}</span>}</p>}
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
