// Find routines that are no longer here (deleted, or imported but missing) and put them back from a
// backup or the account. Shows where each copy came from before anything is restored.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronLeft, Loader2, RotateCcw, Upload } from 'lucide-react'
import { useApp } from '../../app/ctx'
import { findMissingRoutines, restoreRoutine, type MissingRoutine, type RecoveryReport } from '../../services/recoverRoutines'
import { haptic } from '../../ui/kit'
import { useLib } from './shared'

const fmt = (t: number) => new Date(t).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const SRC: Record<string, string> = { strong: 'Strong', mfp: 'MyFitnessPal', 'apple-health': 'Apple Health' }

export default function RecoverRoutines() {
  const nav = useNavigate()
  const { toast } = useApp()
  const lib = useLib()
  const [report, setReport] = useState<RecoveryReport>()
  const [busy, setBusy] = useState(true)
  const [restored, setRestored] = useState<string[]>([])
  const [err, setErr] = useState('')
  const run = async () => { setBusy(true); setErr(''); try { setReport(await findMissingRoutines()) } catch (e) { setErr((e as Error).message) } finally { setBusy(false) } }
  useEffect(() => { void run() }, [])

  const restore = async (m: MissingRoutine) => {
    try { await restoreRoutine(m); haptic('success'); toast(`${m.name} restored`); setRestored(r => [...r, m.id]) }
    catch (e) { setErr((e as Error).message) }
  }
  const withCopy = report?.missing.filter(m => m.template) ?? []
  const noCopy = report?.missing.filter(m => !m.template) ?? []

  return (
    <div className="page">
      <header className="pagehead"><button className="iconbtn" aria-label="Back" onClick={() => nav(-1)}><ChevronLeft /></button><h1 className="grow">Missing routines</h1></header>
      <p className="small muted">Checks your import records, the backups kept on this device and{report?.account === 'signed-out' ? ' (once you sign in) ' : ' '}your account for routines that are no longer in your list. Nothing changes until you tap Restore.</p>
      {busy && <p className="small row" style={{ gap: 8 }}><Loader2 size={16} className="spin" /> Looking…</p>}
      {err && <p className="note warn" role="alert">{err}</p>}
      {report && !busy && <>
        {!report.missing.length && <div className="card"><h3>Nothing missing</h3><p className="small muted">Every routine found in your backups{report.account === 'checked' ? ', your account' : ''} and import records is already in your list.</p></div>}
        {withCopy.map(m => {
          const done = restored.includes(m.id)
          const t = m.template!
          return <div key={m.id} className="card" data-testid="missing-routine">
            <div className="row between"><h3>{m.name}</h3>{done ? <span className="tag good">Restored</span> : <button className="btn primary sm" onClick={() => void restore(m)}><RotateCcw size={16} /> Restore</button>}</div>
            <p className="tiny muted">
              Copy found in {m.from?.label}.{m.importBatch ? ` Originally added by your ${SRC[m.importBatch.source] ?? m.importBatch.source} import on ${fmt(m.importBatch.at)}.` : ''}
              {m.deletedAt ? ` Your account recorded it as deleted on ${fmt(m.deletedAt)}.` : ''}
            </p>
            <ol className="small" style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 4 }} aria-label={`Exercises in ${m.name}`}>
              {t.exercises.map(e => {
                const name = lib.get(e.exerciseId)?.name ?? m.exercises.find(x => x.id === e.exerciseId)?.name ?? 'Unknown exercise'
                const sets = e.sets.map(s => s.targetKg ? `${s.targetKg} kg × ${s.repMin === s.repMax ? s.repMin : `${s.repMin}–${s.repMax}`}` : `${s.repMin}–${s.repMax} reps`).join(', ')
                return <li key={e.key}><b>{name}</b><div className="tiny muted">{sets} · rest {Math.round(e.restSec / 15) / 4} min</div></li>
              })}
            </ol>
            {m.exercises.length > 0 && <p className="tiny muted">Also brings back {m.exercises.length === 1 ? 'your exercise' : 'your exercises'} {m.exercises.map(e => e.name).join(', ')}, which {m.exercises.length === 1 ? 'it uses' : 'they use'}.</p>}
          </div>
        })}
        {noCopy.length > 0 && <div className="card">
          <h3>{noCopy.length === 1 ? 'One imported routine has no copy left' : `${noCopy.length} imported routines have no copy left`}</h3>
          <p className="small muted">{noCopy.map(m => `From your ${SRC[m.importBatch?.source ?? ''] ?? ''} import on ${m.importBatch ? fmt(m.importBatch.at) : 'an earlier date'}${m.deletedAt ? `, deleted on ${fmt(m.deletedAt)}` : ''}.`).join(' ')} It isn't in any backup on this device{report.account === 'checked' ? ' or in your account' : ''}, so it can only come back by importing it again. Choose only the routine you're missing; ones you already have are left unticked.</p>
          <button className="btn" onClick={() => nav('/profile/data/import/strong')}><Upload size={16} /> Import from your Strong file</button>
        </div>}
        <details className="small muted"><summary>Where this looked</summary><ul>{report.checked.map(c => <li key={c}>{c}</li>)}{report.account === 'signed-out' && <li>Your account: not signed in on this device</li>}{report.account === 'failed' && <li>Your account: couldn't be reached</li>}</ul></details>
        <button className="btn ghost" onClick={() => void run()}>Check again</button>
      </>}
    </div>
  )
}
