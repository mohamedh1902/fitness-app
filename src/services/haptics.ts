// Haptic feedback with honest capability detection.
//
// Where it can work:
//  - Native build (Capacitor Haptics plugin present): full range of impact/notification styles.
//  - Android browsers (Chrome, Samsung Internet, Firefox): the Vibration API, with strength
//    approximated by pulse length.
//  - iPhone Safari / home-screen app on iOS 18+: Safari has no Vibration API, but toggling a native
//    <input type="checkbox" switch> during a tap plays the system "selection" haptic. One fixed
//    strength only.
//  - Anywhere else (desktop, older iOS, a sandboxed preview frame): nothing. Settings says so.
import type { HapticLevel } from '../core/prefs'

export type HapticKind = 'selection' | 'light' | 'medium' | 'heavy' | 'success' | 'warning' | 'error'
export type HapticSupport = 'native' | 'vibration' | 'ios-switch' | 'none'

interface CapHaptics {
  impact(o: { style: 'LIGHT' | 'MEDIUM' | 'HEAVY' }): Promise<void>
  notification(o: { type: 'SUCCESS' | 'WARNING' | 'ERROR' }): Promise<void>
  selectionStart?(): Promise<void>; selectionChanged?(): Promise<void>; selectionEnd?(): Promise<void>
}

let level: HapticLevel = 'normal'
export const setHapticLevel = (l: HapticLevel) => { level = l }
export const getHapticLevel = () => level

const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const iosMajor = () => { const m = /OS (\d+)_/.exec(navigator.userAgent); return m ? Number(m[1]) : 0 }
const inFrame = () => { try { return window.self !== window.top } catch { return true } }
const cap = (): CapHaptics | undefined => (window as unknown as { Capacitor?: { Plugins?: { Haptics?: CapHaptics } } }).Capacitor?.Plugins?.Haptics

export function detectHaptics(): { support: HapticSupport; note: string } {
  if (cap()) return { support: 'native', note: 'Device haptics via the native app.' }
  if (isIOS()) {
    if (iosMajor() >= 18 || /Version\/(1[89]|[2-9]\d)/.test(navigator.userAgent)) return { support: 'ios-switch', note: 'iPhone web haptics: one light tap style (Safari has no adjustable vibration). The native app adds full haptics.' }
    return { support: 'none', note: 'This iOS version gives web apps no haptics. Update to iOS 18 or use the native app.' }
  }
  if (typeof navigator.vibrate === 'function') {
    if (inFrame()) return { support: 'none', note: 'Blocked here: this preview runs inside another page, and browsers block vibration in embedded frames. It works when the app is opened on its own site.' }
    return { support: 'vibration', note: 'Vibration motor via the browser. Strength is approximated by pulse length.' }
  }
  return { support: 'none', note: 'This device or browser has no vibration support (most desktops).' }
}

let iosEl: HTMLLabelElement | null = null
function iosTick() {
  if (!iosEl) {
    iosEl = document.createElement('label')
    iosEl.setAttribute('aria-hidden', 'true')
    iosEl.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none'
    const input = document.createElement('input')
    input.type = 'checkbox'; input.setAttribute('switch', ''); input.tabIndex = -1
    iosEl.appendChild(input)
    document.body.appendChild(iosEl)
  }
  iosEl.click()
}

const PATTERNS: Record<HapticKind, number[]> = {
  selection: [6], light: [10], medium: [18], heavy: [30],
  success: [14, 60, 22], warning: [24, 80, 24], error: [30, 60, 30, 60, 30],
}
const SCALE: Record<Exclude<HapticLevel, 'off'>, number> = { light: 0.6, normal: 1, strong: 1.6 }

let last = 0
let support: HapticSupport | null = null

/** Play a haptic. Call from a user gesture (tap) for it to fire on iPhone and most Android browsers. */
export function haptic(kind: HapticKind = 'light') {
  if (level === 'off') return
  const now = performance.now()
  if (now - last < 35) return
  last = now
  support ??= detectHaptics().support
  try {
    if (support === 'native') {
      const h = cap()!
      if (kind === 'success' || kind === 'warning' || kind === 'error') void h.notification({ type: kind.toUpperCase() as 'SUCCESS' })
      else if (kind === 'selection' && h.selectionChanged) void h.selectionChanged()
      else void h.impact({ style: kind === 'heavy' || (level === 'strong' && kind === 'medium') ? 'HEAVY' : kind === 'medium' || level === 'strong' ? 'MEDIUM' : 'LIGHT' })
    } else if (support === 'vibration') {
      navigator.vibrate(PATTERNS[kind].map((v, i) => (i % 2 ? v : Math.round(v * SCALE[level as 'normal']))))
    } else if (support === 'ios-switch') {
      iosTick()
      if (kind === 'success' || kind === 'warning' || kind === 'error' || (kind === 'heavy' && level !== 'light')) setTimeout(iosTick, 90)
    }
  } catch { /* never let feedback break an action */ }
}
