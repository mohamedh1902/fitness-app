import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Send, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { db, uid, type ChatMessage } from '../../db/db'
import { useApp } from '../../app/ctx'
import { Sheet } from '../../ui/kit'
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

export default function Assistant({ onClose }: { onClose: () => void }) {
  const { settings, profile } = useApp()
  const msgs = useLiveQuery(() => db.chat.orderBy('at').toArray(), [], [] as ChatMessage[])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const end = useRef<HTMLDivElement>(null)
  const hasKey = !!settings?.ai.apiKey
  const allowData = settings?.ai.allowDataAccess !== false
  const unit = profile?.units.weight ?? 'kg'

  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [msgs.length, busy])

  async function ask(q: string) {
    q = q.trim()
    if (!q || busy) return
    setText('')
    const user: ChatMessage = { id: uid(), role: 'user', text: q, at: Date.now() }
    await db.chat.add(user)
    setBusy('Thinking…')
    let reply: string
    const used: string[] = []
    try {
      if (hasKey) {
        const history = [...msgs, user].slice(-16).map(m => ({ role: m.role, text: m.text }))
        reply = await coachReply({ apiKey: settings!.ai.apiKey, model: settings!.ai.model, history, allowData, onTool: n => { used.push(n); setBusy(`Reading your ${TOOL_LABEL[n] ?? 'data'}…`) } })
      } else {
        reply = (allowData ? await quickAnswer(q, unit) : undefined)
          ?? "Without an AI key I can answer quick questions from your own data, like calories or protein left, your weight trend, or what you did last time on an exercise. For open questions and meal ideas, add an Anthropic API key in You → AI coach."
      }
    } catch (e) {
      reply = aiErrorMessage(e)
    }
    await db.chat.add({ id: uid(), role: 'assistant', text: reply, at: Date.now(), tools: used.length ? [...new Set(used)] : undefined })
    setBusy(null)
  }

  return (
    <Sheet title="Coach" onClose={onClose} full
      actions={msgs.length ? <button className="btn icon ghost" aria-label="Clear conversation" onClick={() => db.chat.clear()}><Trash2 size={18} /></button> : undefined}
      footer={
        <form className="row" style={{ gap: 8 }} onSubmit={e => { e.preventDefault(); ask(text) }}>
          <input className="input grow" value={text} onChange={e => setText(e.target.value)} placeholder="Ask about your food, training or progress" aria-label="Message" />
          <button className="btn primary icon" type="submit" disabled={!text.trim() || !!busy} aria-label="Send"><Send size={18} /></button>
        </form>
      }>
      {!hasKey && (
        <p className="muted small">Quick answers from your own data work offline. For full coaching, <Link to="/profile/ai" onClick={onClose}>add an AI key</Link>.</p>
      )}
      {hasKey && !allowData && <p className="muted small">Data access is off, so the coach can't see your logs. Turn it on in You → AI coach.</p>}
      {!msgs.length && (
        <div className="chips wrap" style={{ marginTop: 12 }}>
          {SUGGESTIONS.map(s => <button key={s} className="chip" onClick={() => ask(s)}>{s}</button>)}
        </div>
      )}
      <div className="chat" role="log" aria-live="polite">
        {msgs.map(m => (
          <div key={m.id} className={`bubble ${m.role}`}>
            <div style={{ whiteSpace: 'pre-wrap' }}>{m.text}</div>
            {m.tools && <div className="muted tiny">Used: {m.tools.map(t => TOOL_LABEL[t] ?? t).join(', ')}</div>}
          </div>
        ))}
        {busy && <div className="bubble assistant muted">{busy}</div>}
        <div ref={end} />
      </div>
    </Sheet>
  )
}
