// Error monitoring that stays on the device: the last 50 problems (uncaught errors, failed promises, screens
// that crashed, failed syncs) are kept in localStorage so they can be seen and copied from Settings > Data >
// Problem log. Nothing is sent anywhere. Messages are trimmed and never include form contents.
export type Problem = { at: number; kind: 'error' | 'promise' | 'screen' | 'sync'; message: string; where?: string; build: string }
const KEY = 'problem-log'
const MAX = 50
const listeners = new Set<() => void>()
const build = typeof __APP_BUILD__ === 'string' ? __APP_BUILD__ : 'dev'

export function problems(): Problem[] {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '[]') as Problem[] } catch { return [] }
}
export function recordProblem(kind: Problem['kind'], err: unknown, where?: string) {
  const message = (err instanceof Error ? `${err.name}: ${err.message}` : String(err)).slice(0, 300)
  const list = problems()
  const last = list[list.length - 1]
  // the same failure repeating (e.g. every render) is counted once a minute
  if (last && last.message === message && Date.now() - last.at < 60_000) return
  list.push({ at: Date.now(), kind, message, where: where?.slice(0, 200), build })
  try { localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX))) } catch { /* storage full: drop it */ }
  for (const l of listeners) l()
}
export function clearProblems() { localStorage.removeItem(KEY); for (const l of listeners) l() }
export function onProblems(l: () => void) { listeners.add(l); return () => { listeners.delete(l) } }

let installed = false
export function installErrorMonitor() {
  if (installed) return
  installed = true
  window.addEventListener('error', e => {
    // resource load failures (images etc.) have no error object and aren't app bugs
    if (!e.error && !e.message) return
    recordProblem('error', e.error ?? e.message, `${location.hash || '#/'} ${e.filename?.split('/').pop() ?? ''}:${e.lineno ?? ''}`)
  })
  window.addEventListener('unhandledrejection', e => recordProblem('promise', e.reason, location.hash || '#/'))
}
