import type { CardioSession } from '../core/types'

/** Local "YYYY-MM-DD HH:MM" for a timestamp, used to recognise the same workout from different routes. */
export const minuteKey = (ms: number) => { const d = new Date(ms), p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}` }

/** HealthKit workout type (camelCase or HKWorkoutActivityType… name) → cardio type; undefined = not cardio. */
export function cardioTypeFromHK(raw: string): CardioSession['type'] | undefined {
  const t = raw.replace('HKWorkoutActivityType', '').toLowerCase()
  if (/strength|weightlifting|core|flexibility|cooldown|mindandbody|preparation|stretch|yoga|pilates|taichi|meditation|breathing/.test(t)) return undefined
  if (/run/.test(t)) return 'run'
  if (/walk|hik/.test(t)) return 'walk'
  if (/cycl|biking/.test(t)) return 'cycle'
  if (/swim/.test(t)) return 'swim'
  if (/row/.test(t)) return 'row'
  if (/elliptical/.test(t)) return 'elliptical'
  if (/highintensity|mixedcardio|crosstraining|bootcamp|jumprope/.test(t)) return 'hiit'
  if (/soccer|tennis|basketball|badminton|golf|squash|rugby|cricket|hockey|volleyball|football|pickleball/.test(t)) return 'sport'
  return 'other'
}
