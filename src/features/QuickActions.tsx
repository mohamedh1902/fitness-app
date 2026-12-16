import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Barcode, Bike, Droplet, Dumbbell, Footprints, HeartPulse, ListPlus, Scale, Sparkles, Utensils, MessageCircle, Search as SearchIcon, Zap } from 'lucide-react'
import { useApp } from '../app/ctx'
import { db } from '../db/db'
import type { QuickActionId } from '../core/prefs'
import { Sheet, haptic, sheetSwap } from '../ui/kit'
import { AddFoodSheet } from './food/AddFood'
import { guessMeal } from './food/FoodDetail'
import { CardioSheet, CheckinSheet, StepsSheet, WeightSheet, useWater } from './sheets'
import { startWorkout } from '../db/repo'

export const QUICK_ACTIONS: Record<QuickActionId, { label: string; icon: ReactNode; hint: string }> = {
  food: { label: 'Log food', icon: <Utensils size={22} />, hint: 'Search, recent, favourites' },
  scan: { label: 'Scan barcode', icon: <Barcode size={22} />, hint: 'Camera or type the number' },
  'ai-food': { label: 'Describe a meal', icon: <Sparkles size={22} />, hint: 'AI estimate you can edit' },
  weight: { label: 'Log weight', icon: <Scale size={22} />, hint: 'Morning weigh-in' },
  workout: { label: 'Start workout', icon: <Dumbbell size={22} />, hint: 'Resume or start' },
  exercise: { label: 'Add exercise', icon: <ListPlus size={22} />, hint: 'To your current workout' },
  water: { label: 'Add water', icon: <Droplet size={22} />, hint: '+250 ml' },
  activity: { label: 'Log activity', icon: <Bike size={22} />, hint: 'Run, ride, swim, sport' },
  'quick-cal': { label: 'Quick add calories', icon: <Zap size={22} />, hint: 'Calories and macros' },
  steps: { label: 'Log steps', icon: <Footprints size={22} />, hint: 'Steps and distance' },
  checkin: { label: 'Wellness check-in', icon: <HeartPulse size={22} />, hint: 'Sleep, energy, soreness' },
  search: { label: 'Search', icon: <SearchIcon size={22} />, hint: 'Exercises, routines, settings' },
  coach: { label: 'Ask the coach', icon: <MessageCircle size={22} />, hint: 'Questions about your data' },
}

type Open = null | 'food' | 'scan' | 'ai-food' | 'weight' | 'steps' | 'checkin' | 'activity' | 'quick-cal'

/** One sheet that runs any quick action, opened from the tab bar's + button or a Home shortcut. */
export function QuickActionRunner({ action, onClose }: { action: Exclude<Open, null>; onClose: () => void }) {
  const { today } = useApp()
  if (action === 'food') return <AddFoodSheet date={today} meal={guessMeal()} onClose={onClose} />
  if (action === 'scan') return <AddFoodSheet date={today} meal={guessMeal()} onClose={onClose} start="scan" />
  if (action === 'ai-food') return <AddFoodSheet date={today} meal={guessMeal()} onClose={onClose} start="ai" />
  if (action === 'weight') return <WeightSheet onClose={onClose} />
  if (action === 'steps') return <StepsSheet onClose={onClose} />
  if (action === 'activity') return <CardioSheet onClose={onClose} />
  if (action === 'quick-cal') return <AddFoodSheet date={today} meal={guessMeal()} onClose={onClose} start="quick" />
  return <CheckinSheet onClose={onClose} />
}

/** Runs actions that need no sheet; returns true when handled. */
export function useInstantAction() {
  const { today } = useApp()
  const nav = useNavigate()
  const water = useWater({ date: today })
  const active = useLiveQuery(() => db.sessions.where('status').equals('active').first())
  return (id: QuickActionId) => {
    if (id === 'water') { void water.add(250); return true }
    if (id === 'search') { window.dispatchEvent(new Event('open-search')); return true }
    if (id === 'coach') { window.dispatchEvent(new Event('open-coach')); return true }
    if (id === 'workout') { haptic('medium'); nav(active ? '/live' : '/workout'); return true }
    if (id === 'exercise') { haptic('medium'); void (active ? Promise.resolve() : startWorkout(undefined, today)).then(() => nav('/live?add=1')); return true }
    return false
  }
}

export default function QuickActions({ onClose }: { onClose: () => void }) {
  const { prefs } = useApp()
  const [open, setOpen] = useState<Open>(null)
  const instant = useInstantAction()
  const ids = prefs.navigation.fabActions.length ? prefs.navigation.fabActions : (Object.keys(QUICK_ACTIONS) as QuickActionId[])
  const all = [...ids, ...(Object.keys(QUICK_ACTIONS) as QuickActionId[]).filter(i => !ids.includes(i))]
  if (open) return <QuickActionRunner action={open} onClose={onClose} />
  return (
    <Sheet title="Quick add" onClose={onClose}>
      <div className="qa-grid">
        {all.map((id, i) => {
          const a = QUICK_ACTIONS[id]
          return (
            <button key={id} className={`qa${i < ids.length ? ' pinned' : ''}`} onClick={() => {
              haptic('light')
              if (instant(id)) { onClose(); return }
              sheetSwap()
              setOpen(id as Exclude<Open, null>)
            }}>
              <span className="icon-badge">{a.icon}</span>
              <span className="title">{a.label}</span>
              <span className="tiny muted">{a.hint}</span>
            </button>
          )
        })}
      </div>
      <p className="tiny faint">Pin and reorder these in Settings → Personalise → Navigation.</p>
    </Sheet>
  )
}
