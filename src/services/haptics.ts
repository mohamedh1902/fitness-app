// Haptic feedback with honest capability detection.
//
// Where it can work:
//  - Native build (Capacitor Haptics plugin present): full range of impact/notification styles.
//  - Android browsers (Chrome, Samsung Internet, Firefox): the Vibration API, with strength
//    approximated by pulse length.
//  - iPhone Safari / home-screen app on iOS 18+: Safari has no Vibration API, but toggling a native
//    <input type="checkbox" switch> plays the system "selection" haptic. One fixed strength only.
//    Until iOS 26.5 a script could toggle a hidden switch from a tap handler (label.click()). Apple
//    closed that in iOS 26.5: only a real finger tap on the switch itself plays the haptic. That, plus
//    calls that ran after an `await` (outside the tap), is why haptics did nothing on iPhone.
//    Fix: installIosTapHaptics() puts an invisible native switch inside the buttons that deserve
//    feedback, so the user's own tap lands on it. The click still bubbles to the button as normal.
//    Feedback that isn't a tap (rest timer ending, a barcode found) can't vibrate an iPhone from a
//    web page at all; only the native app can.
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
    if (iosMajor() >= 18 || /Version\/(1[89]|[2-9]\d)/.test(navigator.userAgent)) return { support: 'ios-switch', note: 'On iPhone, the web app gives one light tick when you tap the main buttons: complete a set, +, the menu, quick actions, save and add buttons, and switches. Safari has no strength control and can\'t vibrate for things that aren\'t a tap (rest timer ending, barcode found, a record); those need the native app.' }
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
/** time of the last tap that landed on one of our native switches (it already played the system tick) */
let nativeTickAt = -1e9

// Buttons that get a native switch on iPhone: the brief's "important" moments, not every tap.
// Submit buttons in forms are left out (a tap on the switch wouldn't submit the form).
// Small controls only. A native switch over a large button or a whole list row can catch the start of a
// scroll on iPhone, so full-width buttons, menu rows and quick-add tiles don't get one (Phase 5 scroll fix).
export const IOS_HAPTIC_TARGETS = 'button.check, button.plusbtn, button.menubtn, button.switch, button[data-haptic]'
let observer: MutationObserver | null = null

function addSwitch(b: Element) {
  if (b.closest('form')) return
  if (b.querySelector(':scope > input.hapsw')) return
  const i = document.createElement('input')
  i.type = 'checkbox'; i.setAttribute('switch', ''); i.className = 'hapsw'; i.tabIndex = -1; i.setAttribute('aria-hidden', 'true')
  b.classList.add('hap-host')
  b.appendChild(i)
}

/** iPhone only: give the important buttons a real (invisible) native switch to tap. Off removes them. */
export function installIosTapHaptics(on: boolean, force = false) {
  support ??= detectHaptics().support
  if (!force && support !== 'ios-switch') return
  if (!on) {
    observer?.disconnect(); observer = null
    document.querySelectorAll('input.hapsw').forEach(i => i.remove())
    return
  }
  if (observer) return
  document.querySelectorAll(IOS_HAPTIC_TARGETS).forEach(addSwitch)
  observer = new MutationObserver(ms => {
    for (const m of ms) for (const n of m.addedNodes) {
      if (!(n instanceof Element)) continue
      if (n.matches(IOS_HAPTIC_TARGETS)) addSwitch(n)
      n.querySelectorAll?.(IOS_HAPTIC_TARGETS).forEach(addSwitch)
    }
  })
  observer.observe(document.body, { childList: true, subtree: true })
  document.addEventListener('click', e => { if ((e.target as Element | null)?.classList?.contains('hapsw')) nativeTickAt = performance.now() }, true)
}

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
      // the tap itself already played the tick on a native switch; older iOS can still be ticked by script
      if (now - nativeTickAt < 1500) return
      iosTick()
      if (kind === 'success' || kind === 'warning' || kind === 'error' || (kind === 'heavy' && level !== 'light')) setTimeout(iosTick, 90)
    }
  } catch { /* never let feedback break an action */ }
}
