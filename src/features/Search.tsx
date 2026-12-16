// Search across the app: screens and settings, exercises, routines, recipes, past workouts and foods you've logged.
import { useDeferredValue, useEffect, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { BookOpen, ChevronRight, Dumbbell, History, ListChecks, Settings, Utensils } from 'lucide-react'
import { db } from '../db/db'
import { Sheet } from '../ui/kit'
import { normName } from '../core/importers/strong'
import { formatDay } from '../core/dates'
import { searchExercises } from './workout/ExercisePicker'

const PAGES: [string, string, string][] = [
  ['Today dashboard', '/', 'home summary'], ['Food diary', '/food', 'log meals calories macros'], ['Recipes', '/food/recipes', 'cook'], ['Meal plan', '/food/plan', 'shopping list'],
  ['Workouts', '/workout', 'train workout programme today'], ['Exercise library', '/workout/library', 'exercises'], ['Workout history', '/workout/history', 'past sessions'], ['Training programmes', '/workout/programmes', 'programme schedule weeks periodisation'],
  ['Muscle analytics', '/workout/muscles', 'sets per muscle volume heat map'], ['Progress', '/progress', 'charts weight trend strength'], ['Body measurements', '/progress?tab=body', 'waist tape'],
  ['Targets and check-in', '/profile/targets', 'calories macros expenditure weekly'], ['Goals', '/profile/goals', 'goal weight rate habits streaks'], ['Supplements', '/profile/supplements', 'creatine vitamins'],
  ['Account', '/profile/account', 'sign in sign out password email sync delete account'], ['Units and profile', '/profile/settings', 'settings units time zone kg stone lb step goal water'],
  ['Appearance', '/profile/personalise/appearance', 'theme dark mode colour palette text size motion haptics'], ['Dashboard', '/profile/personalise/dashboard', 'widgets cards layout presets'],
  ['Navigation', '/profile/personalise/navigation', 'side menu start page quick add coach button swipe'], ['Workout preferences', '/profile/personalise/workout', 'rest timer rir rpe warm-up'],
  ['Exercise library settings', '/profile/library', 'pictures custom exercises favourites'], ['Nutrition preferences', '/profile/personalise/nutrition', 'macros meals rename diary'], ['Chart preferences', '/profile/personalise/charts', 'range trend line'],
  ['Notifications and reminders', '/profile/notifications', 'reminders quiet hours'], ['Integrations', '/profile/integrations', 'apple health fitbit connect'], ['AI assistant settings', '/profile/ai', 'api key anthropic claude coach'],
  ['Privacy', '/profile/privacy', 'data cloud tracking gdpr'], ['Your data', '/profile/data', 'export backup delete gdpr'], ['Import from other apps', '/profile/data/import', 'strong myfitnesspal apple health fitbit csv'], ['How the maths works', '/profile/about', 'formula trend expenditure'],
]

const score = (q: string[], text: string) => { const t = normName(text); if (!q.every(w => t.includes(w))) return 0; return t.startsWith(q[0]) ? 3 : q.every(w => ` ${t}`.includes(` ${w}`)) ? 2 : 1 }

export default function Search({ onClose }: { onClose: () => void }) {
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const dq = useDeferredValue(q)
  const words = normName(dq).split(' ').filter(Boolean)
  const data = useLiveQuery(async () => ({
    ex: await db.exercises.toArray(), tpl: await db.templates.toArray(), rec: await db.recipes.toArray(),
    ses: (await db.sessions.where('status').equals('completed').toArray()).sort((a, b) => b.startedAt - a.startedAt).slice(0, 300),
  }), [])
  const foods = useLiveQuery(() => (words.length ? db.foods.filter(f => score(words, `${f.name} ${f.brand ?? ''}`) > 0).limit(40).toArray() : []), [words.join(' ')], [])
  useEffect(() => { document.querySelector<HTMLInputElement>('#global-search')?.focus() }, [])
  const go = (to: string) => { onClose(); nav(to) }
  const groups: { title: string; icon: ReactNode; items: { key: string; title: string; meta?: string; to: string }[] }[] = []
  if (words.length && data) {
    const pick = <T,>(xs: T[], text: (x: T) => string, n = 6) => xs.map(x => [x, score(words, text(x))] as const).filter(([, s]) => s).sort((a, b) => b[1] - a[1]).slice(0, n).map(([x]) => x)
    groups.push({ title: 'Screens and settings', icon: <Settings size={16} />, items: pick(PAGES, p => `${p[0]} ${p[2]}`).map(p => ({ key: p[1], title: p[0], to: p[1] })) })
    groups.push({ title: 'Exercises', icon: <Dumbbell size={16} />, items: searchExercises(data.ex, dq.trim()).slice(0, 12).map(e => ({ key: e.id, title: e.name, meta: e.custom ? 'Your exercise' : undefined, to: `/workout/exercise/${e.id}` })) })
    groups.push({ title: 'Routines', icon: <ListChecks size={16} />, items: pick(data.tpl, t => t.name).map(t => ({ key: t.id, title: t.name, meta: `${t.exercises.length} exercises`, to: `/workout/routine/${t.id}` })) })
    groups.push({ title: 'Recipes', icon: <BookOpen size={16} />, items: pick(data.rec, r => r.name).map(r => ({ key: r.id, title: r.name, to: `/food/recipes/${r.id}` })) })
    groups.push({ title: 'Past workouts', icon: <History size={16} />, items: pick(data.ses, s => `${s.name} ${s.date}`, 5).map(s => ({ key: s.id, title: s.name, meta: formatDay(s.date, { day: 'numeric', month: 'short', year: 'numeric' }), to: `/workout/session/${s.id}` })) })
    groups.push({ title: 'Your foods', icon: <Utensils size={16} />, items: pick(foods, f => `${f.name} ${f.brand ?? ''}`, 5).map(f => ({ key: f.id, title: f.name, meta: [f.brand, `${Math.round(f.per100.kcal)} kcal per 100 ${f.basis}`].filter(Boolean).join(' · '), to: `/food?food=${encodeURIComponent(f.id)}` })) })
  }
  const shown = groups.filter(g => g.items.length)
  return (
    <Sheet title="Search" onClose={onClose} full>
      <input id="global-search" className="input" type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Exercises, routines, recipes, settings…" aria-label="Search the app" autoComplete="off" enterKeyHint="search" />
      {words.length > 0 && !shown.length && <p className="small muted">Nothing found for "{dq}". To find a food to log, use Log food, which also searches Open Food Facts.</p>}
      {shown.map(g => (
        <section key={g.title} aria-label={g.title}>
          <h3 className="label small muted row" style={{ gap: 6, margin: '6px 0' }}>{g.icon}{g.title}</h3>
          <div className="list">{g.items.map(i => <button key={i.key} className="li" onClick={() => go(i.to)}><span className="main"><span className="title">{i.title}</span>{i.meta && <span className="meta">{i.meta}</span>}</span><ChevronRight size={16} className="faint" /></button>)}</div>
        </section>
      ))}
    </Sheet>
  )
}
