// One exercise demonstration, reachable from anywhere in the workout area: tap an exercise's picture (in a
// live workout, the routine editor, the picker, the library, programmes or history) and it opens over the
// current screen. Nothing underneath is unmounted, so a workout in progress keeps its sets, timers, unsaved
// edits and scroll position; closing the demo just takes it away.
import { lazy, Suspense, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Box, PenLine } from 'lucide-react'
import { db } from '../../db/db'
import type { Exercise } from '../../core/types'
import { useApp } from '../../app/ctx'
import { Sheet } from '../../ui/kit'
import { Figure } from '../../ui/figure/Figure'
import { MuscleMap } from '../../ui/figure/MuscleMap'
import { breathingCue, patternFor } from '../../ui/figure/patterns'
import { MUSCLE_LABEL } from '../../data/exercises'

const Figure3D = lazy(() => import('../../ui/figure3d/Figure3D'))
export const canWebGL = () => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')) } catch { return false } }

export default function DemoSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const [ex, setEx] = useState<Exercise | null | undefined>(undefined)
  useEffect(() => { void db.exercises.get(id).then(e => setEx(e ?? null)) }, [id])
  const nav = useNavigate()
  if (ex === undefined) return null
  if (ex === null) return <Sheet title="Exercise" onClose={onClose}><p className="small muted">This exercise is no longer in your library.</p></Sheet>
  const steps = ex.instructions.filter(Boolean)
  const pat = patternFor(ex)
  const onDetail = location.hash.includes(`/workout/exercise/${ex.id}`)
  return (
    <Sheet title={ex.name} onClose={onClose} full>
      <div data-testid="exercise-demo" className="stack" style={{ gap: 12 }}>
        <DemoView ex={ex} />
        <div className="row wrap">
          {ex.primary.map(m => <span key={m} className="tag accent">{MUSCLE_LABEL[m]}</span>)}
          {ex.secondary.map(m => <span key={m} className="tag">{MUSCLE_LABEL[m]}</span>)}
        </div>
        {steps.length > 0 && <ol style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 4 }}>{steps.map(x => <li key={x} className="small">{x}</li>)}</ol>}
        <p className="small"><b>Breathing:</b> {breathingCue(pat, ex.category)}</p>
        {ex.mistakes.filter(Boolean).length > 0 && <><h4 style={{ margin: 0 }}>Common mistakes</h4><ul style={{ margin: 0, paddingLeft: 20 }}>{ex.mistakes.filter(Boolean).map(x => <li key={x} className="small">{x}</li>)}</ul></>}
        {!onDetail && !location.hash.includes('/live') && <button className="btn" onClick={() => { onClose(); nav(`/workout/exercise/${ex.id}`) }}>Full details and history</button>}
      </div>
    </Sheet>
  )
}

/** The movement itself: the 3D model where the device can draw it, otherwise the drawing, plus the muscle map. */
export function DemoView({ ex }: { ex: Exercise }) {
  const { prefs } = useApp()
  const pat = patternFor(ex)
  const [webgl] = useState(canWebGL)
  const [mode, setMode] = useState<'3d' | '2d'>(() => (webgl ? '3d' : '2d'))
  if (!pat) return <div className="card figure-hero"><MuscleMap primary={ex.primary} secondary={ex.secondary} size={150} /><p className="small muted">There's no demonstration for this movement yet, so the map shows the muscles it works. You can add your own photo or a licensed video on the exercise's page.</p></div>
  if (!prefs.workout.showImages) return <div className="card figure-hero"><MuscleMap primary={ex.primary} secondary={ex.secondary} size={150} /><p className="small muted">Exercise pictures are turned off in Personalise → Workouts.</p></div>
  return (
    <div className="card stack" style={{ gap: 8 }}>
      {mode === '3d'
        ? <Suspense fallback={<div className="fig3d-stage sk" />}><Figure3D patternId={pat} primary={ex.primary} secondary={ex.secondary} label={ex.name} onFallback={() => setMode('2d')} /></Suspense>
        : <div className="figure-hero"><Figure id={pat} size={210} label={`Illustration of ${ex.name}`} /><MuscleMap primary={ex.primary} secondary={ex.secondary} size={120} /></div>}
      {webgl && <button className="btn sm ghost" onClick={() => setMode(m => (m === '3d' ? '2d' : '3d'))}>{mode === '3d' ? <><PenLine size={16} /> Show the drawing</> : <><Box size={16} /> Show in 3D</>}</button>}
      <p className="tiny faint">Original model and animation made for this app from the movement's key positions. Use the cues for technique.</p>
    </div>
  )
}
