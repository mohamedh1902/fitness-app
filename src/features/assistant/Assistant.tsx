import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Check, Minus, Send, Sparkles, Trash2, X } from 'lucide-react'
import { db, uid, type ChatMessage } from '../../db/db'
import { useApp } from '../../app/ctx'
import { Sheet, haptic } from '../../ui/kit'
import { describe, execute, quickCommand, type CoachAction, type ProposedAction } from '../../services/coachActions'
import { useMealLabels } from '../food/FoodDetail'
import { tools, findExercise } from '../../services/dataTools'
import { coachReply, aiErrorMessage } from '../../services/ai'
import { fmtWeight } from '../../core/units'

const SUGGESTIONS = [
  'How many calories do I have left today?',
  'How much protein do I still need?',
  'How is my weight trending?',
  'What did I do last time on bench press?',
  'How was my training this week?',
]

/** What the person is looking at, in words, so "this exercise" or "here" make sense to the coach. */
export async function describePage(path: string): Promise<{ text: string; suggestions: string[] }> {
  const seg = path.split('/').filter(Boolean)
  if (seg[0] === 'food') return { text: 'the food diary', suggestions: ['How many calories do I have left today?', 'Suggest a high-protein dinner that fits what I have left', 'Log 500 ml of water'] }
  if (seg[0] === 'workout' && seg[1] === 'exercise' && seg[2]) {
    const ex = await db.exercises.get(decodeURIComponent(seg[2]))
    if (ex) return { text: `the exercise page for ${ex.name}`, suggestions: [`What did I do last time on ${ex.name}?`, `What can I swap ${ex.name} for?`, `How should I progress ${ex.name}?`] }
  }
  if (seg[0] === 'workout' && seg[1] === 'session' && seg[2]) {
    const s = await db.sessions.get(seg[2])
    if (s) return { text: `a past workout, "${s.name}" on ${s.date}`, suggestions: ['How did this workout compare to last time?', 'How was my training this week?'] }
  }
  if (seg[0] === 'workout' && seg[1] === 'routine' && seg[2]) {
    const t = await db.templates.get(seg[2])
    if (t) return { text: `the editor for the routine "${t.name}"`, suggestions: ['Is this routine balanced across muscles?', 'How was my training this week?'] }
  }
  if (seg[0] === 'workout') return { text: 'the training home screen', suggestions: ['How was my training this week?', 'Which muscles am I under-training?', 'Start a workout'] }
  if (seg[0] === 'progress') return { text: 'the progress charts', suggestions: ['How is my weight trending?', 'Is my expenditure estimate reliable yet?', 'How was my sleep this week?'] }
  if (seg[0] === 'profile') return { text: 'settings', suggestions: SUGGESTIONS.slice(0, 3) }
  return { text: "today's dashboard", suggestions: SUGGESTIONS }
}

const TOOL_LABEL: Record<string, string> = {
  today_overview: "today's log", nutrition_range: 'nutrition history', frequent_foods: 'frequent foods',
  weight_and_expenditure: 'weight and expenditure', training_overview: 'training', exercise_history: 'exercise history', wellness_recent: 'wellness',
}

/** Answers common questions straight from stored data, with no AI. Returns undefined when it cannot. */
export async function quickAnswer(q: string, unit: 'kg' | 'lb' | 'st'): Promise<string | undefined> {
  const s = q.toLowerCase()
  if (/(calorie|kcal).*(left|remaining)|left.*(calorie|kcal)|how many calories/.test(s)) {
    const t = await tools.today_overview()
    return `You've had ${Math.round(t.eaten.kcal)} kcal of your ${t.targets.kcal} kcal target today, so ${t.remaining.kcal >= 0 ? `${t.remaining.kcal} kcal left` : `${-t.remaining.kcal} kcal over`}. (${t.entriesLogged} item${t.entriesLogged === 1 ? '' : 's'} logged.)`
  }
  if (/protein/.test(s)) {
    const t = await tools.today_overview()
    return `Protein so far: ${Math.round(t.eaten.protein)} g of ${t.targets.protein} g. ${t.remaining.protein > 0 ? `${t.remaining.protein} g to go.` : 'Target reached.'}`
  }
  if (/weight|trend|losing|gaining/.test(s)) {
    const w = await tools.weight_and_expenditure()
    if (w.latestWeighInKg == null) return 'No weigh-ins logged yet. Add one from Home to start your trend.'
    const parts = [`Latest weigh-in: ${fmtWeight(w.latestWeighInKg, unit)} on ${w.latestDate}.`]
    if (w.trendWeightKg != null) parts.push(`Trend weight: ${fmtWeight(w.trendWeightKg, unit)}.`)
    if (w.ratePerWeekKg_last3Weeks != null) parts.push(`Trend is changing ${w.ratePerWeekKg_last3Weeks > 0 ? '+' : ''}${w.ratePerWeekKg_last3Weeks.toFixed(2)} kg per week over the last 3 weeks.`)
    if (w.expenditureEstimate) parts.push(`Estimated expenditure: ${w.expenditureEstimate.kcalPerDay} kcal/day (${w.expenditureEstimate.confidence} confidence, an estimate).`)
    return parts.join(' ')
  }
  const m = s.match(/last time (?:on|i did|doing)?\s*(.+?)\??$/) ?? s.match(/(?:history|pr|record)s? (?:for|on) (.+?)\??$/)
  if (m) {
    const ex = await findExercise(m[1])
    if (!ex) return undefined
    const h = await tools.exercise_history({ exercise: ex.name })
    if ('error' in h) return h.error as string
    if (!h.lastTime) return `You haven't logged ${h.exercise} yet.`
    return `${h.exercise}, last time (${h.lastTime.date}): ${h.lastTime.sets.join(', ')}.${h.records.bestE1rmKg ? ` Best estimated 1RM: ${h.records.bestE1rmKg} kg.` : ''}`
  }
  if (/training|workout|this week|sessions/.test(s)) {
    const t = await tools.training_overview({ days: 7 })
    if (!t.sessionsInPeriod) return 'No completed workouts in the last 7 days.'
    return `${t.sessionsInPeriod} workout${t.sessionsInPeriod === 1 ? '' : 's'} in the last 7 days: ${t.sessions.map(x => `${x.name} (${x.date})`).join(', ')}.${t.insights.length ? ' ' + t.insights.slice(0, 2).join(' ') : ''}`
  }
  return undefined
}

export default function Assistant({ onClose, minimised, onMinimise, onRestore, path }: { onClose: () => void; minimised: boolean; onMinimise: () => void; onRestore: () => void; path: string }) {
  const { settings, profile, today, toast } = useApp()
  const nav = useNavigate()
  const mealLabel = useMealLabels()
  const msgs = useLiveQuery(() => db.chat.orderBy('at').toArray(), [], [] as ChatMessage[])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [page, setPage] = useState<{ text: string; suggestions: string[] }>({ text: '', suggestions: SUGGESTIONS })
  const end = useRef<HTMLDivElement>(null)
  const hasKey = !!settings?.ai.apiKey
  const allowData = settings?.ai.allowDataAccess !== false
  const unit = profile?.units.weight ?? 'kg'

  useEffect(() => { let live = true; describePage(path).then(p => { if (live) setPage(p) }); return () => { live = false } }, [path])
  useEffect(() => { if (!minimised) end.current?.scrollIntoView({ block: 'end' }) }, [msgs.length, busy, minimised])

  async function ask(q: string) {
    q = q.trim()
    if (!q || busy) return
    setText('')
    const user: ChatMessage = { id: uid(), role: 'user', text: q, at: Date.now() }
    await db.chat.add(user)
    setBusy('Thinking…')
    let reply: string
    const used: string[] = []
    const proposed: CoachAction[] = []
    try {
      const cmd = quickCommand(q)
      if (!hasKey && cmd) { proposed.push(cmd); reply = 'Tap Confirm to do this.' }
      else if (hasKey) {
        const history = [...msgs, user].slice(-16).map(m => ({ role: m.role, text: m.text }))
        reply = await coachReply({ apiKey: settings!.ai.apiKey, model: settings!.ai.model, history, allowData, page: page.text, onAction: a => proposed.push(a), onTool: n => { used.push(n); setBusy(`Reading your ${TOOL_LABEL[n] ?? 'data'}…`) } })
      } else {
        reply = (allowData ? await quickAnswer(q, unit) : undefined)
          ?? "Without an AI key I can answer quick questions from your own data, like calories or protein left, your weight trend, or what you did last time on an exercise. I can also log water or a weigh-in (\"log 500 ml water\", \"log weight 82.4 kg\"). For open questions and meal ideas, add an Anthropic API key in You → AI coach."
      }
    } catch (e) {
      reply = aiErrorMessage(e)
    }
    const actions: ProposedAction[] = proposed.map(a => ({ id: uid(), action: a, status: 'pending' }))
    await db.chat.add({ id: uid(), role: 'assistant', text: reply, at: Date.now(), tools: used.length ? [...new Set(used)] : undefined, actions: actions.length ? actions : undefined })
    setBusy(null)
    if (minimised) { haptic('light'); toast('The coach replied', { undo: false }) }
  }

  async function decide(m: ChatMessage, a: ProposedAction, ok: boolean) {
    let next: ProposedAction = { ...a, status: ok ? 'done' : 'dismissed' }
    let go: string | undefined
    if (ok) {
      try { const r = await execute(a.action, today); next.result = r.result; go = r.go; haptic('success') }
      catch (e) { next = { ...a, status: 'pending', result: (e as Error).message }; toast((e as Error).message, { undo: false }) }
    }
    await db.chat.update(m.id, { actions: (m.actions ?? []).map(x => (x.id === a.id ? next : x)) })
    if (go) { onMinimise(); nav(go) }
  }

  const last = msgs[msgs.length - 1]
  if (minimised) return (
    <div className="coach-pill" role="region" aria-label="Coach (minimised)">
      <button className="grow" onClick={onRestore} aria-label="Open coach"><Sparkles size={18} /><span className="clamp1">{busy ?? (last?.actions?.some(a => a.status === 'pending') ? 'Coach: waiting for you to confirm' : last?.role === 'assistant' ? last.text : 'Coach')}</span></button>
      <button className="iconbtn" aria-label="Close coach" onClick={onClose}><X size={18} /></button>
    </div>
  )

  return (
    <Sheet title="Coach" onClose={onClose} full
      actions={<>
        {msgs.length > 0 && <button className="btn icon ghost" aria-label="Clear conversation" onClick={() => db.chat.clear()}><Trash2 size={18} /></button>}
        <button className="btn icon ghost" aria-label="Minimise coach" onClick={onMinimise}><Minus size={18} /></button>
      </>}
      footer={
        <form className="row" style={{ gap: 8 }} onSubmit={e => { e.preventDefault(); ask(text) }}>
          <input className="input grow" value={text} onChange={e => setText(e.target.value)} placeholder="Ask about your food, training or progress" aria-label="Message" />
          <button className="btn primary icon" type="submit" disabled={!text.trim() || !!busy} aria-label="Send"><Send size={18} /></button>
        </form>
      }>
      {!hasKey && (
        <p className="muted small">Quick answers from your own data work offline. For full coaching, <a href="#/profile/ai" onClick={onClose}>add an AI key</a>.</p>
      )}
      {hasKey && !allowData && <p className="muted small">Data access is off, so the coach can't see your logs. Turn it on in You → AI coach.</p>}
      {page.text && <p className="tiny faint">Looking at: {page.text}</p>}
      {!msgs.length && (
        <div className="chips wrap" style={{ marginTop: 4 }}>
          {page.suggestions.map(s => <button key={s} className="chip" onClick={() => ask(s)}>{s}</button>)}
        </div>
      )}
      <div className="chat" role="log" aria-live="polite">
        {msgs.map(m => (
          <div key={m.id} className={`bubble ${m.role}`}>
            <div style={{ whiteSpace: 'pre-wrap' }}>{m.text}</div>
            {m.actions?.map(a => {
              const d = describe(a.action, kg => fmtWeight(kg, unit), s => mealLabel[s])
              return <div key={a.id} className="action-card" data-status={a.status}>
                <b className="small">{d.title}</b>
                {d.detail && <span className="tiny muted">{d.detail}</span>}
                {a.status === 'pending' ? <>
                  {a.result && <span className="tiny" style={{ color: 'var(--bad)' }}>{a.result}</span>}
                  <div className="row" style={{ gap: 8 }}><button className="btn sm primary" onClick={() => decide(m, a, true)}><Check size={14} /> Confirm</button><button className="btn sm" onClick={() => decide(m, a, false)}>Dismiss</button></div>
                </> : <span className="tiny muted">{a.status === 'done' ? `Done. ${a.result ?? ''}` : 'Dismissed'}</span>}
              </div>
            })}
            {m.tools && <div className="muted tiny">Used: {m.tools.map(t => TOOL_LABEL[t] ?? t).join(', ')}</div>}
          </div>
        ))}
        {busy && <div className="bubble assistant muted">{busy}</div>}
        <div ref={end} />
      </div>
      {msgs.length > 0 && <div className="chips wrap">{page.suggestions.slice(0, 2).map(s => <button key={s} className="chip" onClick={() => ask(s)} disabled={!!busy}>{s}</button>)}</div>}
    </Sheet>
  )
}
