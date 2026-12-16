// In-app reminders. A web app on iPhone can't schedule notifications for when it's closed (that needs
// push from a server, or the native build), so these are checked while the app is open or recently in
// the background: due reminders show as a notification if allowed and the app is hidden, otherwise in-app.
import { db } from '../db/db'
import { upcoming } from '../core/programme'
import type { AppSettings, Profile } from '../core/types'
import type { TargetsSnapshot as Targets } from '../core/targets'

export interface Reminder { key: string; title: string; body: string; to?: string }
type Cat = keyof AppSettings['notifications']['categories']

const mins = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + (m || 0) }
export function inQuiet(now: number, start: string, end: string) {
  const s = mins(start), e = mins(end)
  return s === e ? false : s < e ? now >= s && now < e : now >= s || now < e
}

export interface ReminderData {
  minutes: number // minutes since midnight, local
  weekday: number // 1 = Monday … 7 = Sunday
  entries: { meal: string; protein: number }[]
  weighedToday: boolean
  waterMl: number
  steps?: number
  workoutScheduled?: string // routine name
  workoutDone: boolean
  supplementsDue: { id: string; name: string; time: string }[]
}

/** Pure: which reminders are due, given the settings, targets and today's data. */
export function dueReminders(s: AppSettings, p: Pick<Profile, 'waterGoalMl' | 'stepGoal'>, t: Pick<Targets, 'macros'>, d: ReminderData, fired: string[]): Reminder[] {
  const n = s.notifications
  if (!n.enabled || inQuiet(d.minutes, n.quietStart, n.quietEnd)) return []
  const out: Reminder[] = []
  const on = (c: Cat, fallback?: string) => n.categories[c]?.on && d.minutes >= mins(n.categories[c].time ?? fallback ?? '00:00')
  if (on('weighin', '07:30') && !d.weighedToday) out.push({ key: 'weighin', title: 'Morning weigh-in', body: 'Step on the scale before breakfast to keep your trend accurate.', to: '/progress' })
  if (on('meals', '19:30') && !d.entries.some(e => e.meal === 'dinner')) out.push({ key: 'meals', title: 'Log your meals', body: d.entries.length ? 'Nothing logged for dinner yet.' : 'Nothing logged today yet.', to: '/food' })
  const protein = d.entries.reduce((a, e) => a + e.protein, 0)
  if (on('protein', '18:00') && protein < t.macros.protein * 0.7) out.push({ key: 'protein', title: 'Protein check', body: `${Math.round(protein)} g of ${t.macros.protein} g so far today.`, to: '/food' })
  if (on('water', '15:00') && d.waterMl < p.waterGoalMl / 2) out.push({ key: 'water', title: 'Water', body: `${(d.waterMl / 1000).toFixed(1)} L of ${(p.waterGoalMl / 1000).toFixed(1)} L so far.`, to: '/' })
  if (on('workout', '17:00') && d.workoutScheduled && !d.workoutDone) out.push({ key: 'workout', title: 'Workout today', body: `${d.workoutScheduled} is scheduled for today.`, to: '/workout' })
  if (on('steps', '18:00') && d.steps != null && d.steps < p.stepGoal) out.push({ key: 'steps', title: 'Step goal', body: `${d.steps.toLocaleString('en-GB')} of ${p.stepGoal.toLocaleString('en-GB')} steps.`, to: '/' })
  if (on('sleep', '22:30')) out.push({ key: 'sleep', title: 'Time to wind down', body: 'Screens off soon for better sleep.' })
  if (n.categories.supplements?.on) for (const x of d.supplementsDue) if (d.minutes >= mins(x.time) + 15) out.push({ key: `supp:${x.id}:${x.time}`, title: 'Supplements', body: `${x.name} (${x.time})`, to: '/profile/supplements' })
  if (on('weekly', '09:00') && d.weekday === 1) out.push({ key: 'weekly', title: 'Weekly check-in', body: 'Your weekly report and check-in are ready.', to: '/profile/targets' })
  const left = Math.max(0, n.maxPerDay - fired.length)
  return out.filter(r => !fired.includes(r.key)).slice(0, left)
}

export async function gatherReminderData(today: string, now = new Date()): Promise<ReminderData> {
  const [entries, w, water, act, prog, sessions, supps, slogs] = await Promise.all([
    db.entries.where('date').equals(today).toArray(), db.weights.where('date').equals(today).count(), db.water.where('date').equals(today).toArray(),
    db.activity.get(today), db.programmes.filter(x => x.active).first(), db.sessions.where('date').equals(today).toArray(),
    db.supplements.filter(x => x.active && x.frequency === 'daily').toArray(), db.supplementLogs.where('date').equals(today).toArray(),
  ])
  const sched = upcoming(prog, today, 1).find(u => u.date === today)
  const tpl = sched ? await db.templates.get(sched.templateId) : undefined
  const taken = new Set(slogs.map(l => l.supplementId))
  return {
    minutes: now.getHours() * 60 + now.getMinutes(), weekday: ((now.getDay() + 6) % 7) + 1,
    entries: entries.map(e => ({ meal: e.meal, protein: e.nutrients.protein })), weighedToday: w > 0, waterMl: water.reduce((a, x) => a + x.ml, 0), steps: act?.steps,
    workoutScheduled: tpl?.name, workoutDone: sessions.some(s => s.status === 'completed'),
    supplementsDue: supps.filter(x => !taken.has(x.id)).flatMap(x => x.times.map(time => ({ id: x.id, name: x.name, time }))),
  }
}

const KEY = (d: string) => `reminders:${d}`
export const firedToday = (d: string): string[] => { try { return JSON.parse(localStorage.getItem(KEY(d)) ?? '[]') } catch { return [] } }
export const markFired = (d: string, k: string) => { localStorage.setItem(KEY(d), JSON.stringify([...firedToday(d), k])); for (let i = 0; i < localStorage.length; i++) { const x = localStorage.key(i); if (x?.startsWith('reminders:') && x !== KEY(d)) localStorage.removeItem(x) } }

/** Show as a system notification when the app is in the background and allowed; otherwise return false. */
export async function notify(r: Reminder): Promise<boolean> {
  if (document.visibilityState !== 'hidden' || !('Notification' in window) || Notification.permission !== 'granted') return false
  try {
    const reg = await navigator.serviceWorker?.getRegistration()
    if (reg) await reg.showNotification(r.title, { body: r.body, tag: r.key, data: { to: r.to } })
    else new Notification(r.title, { body: r.body, tag: r.key })
    return true
  } catch { return false }
}
