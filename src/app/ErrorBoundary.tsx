import { Component, type ReactNode } from 'react'
import { recordProblem } from '../services/errors'

/**
 * Keeps one broken screen from taking down the whole app: shows a recovery card instead, logs the problem,
 * and resets when the user goes to another page (resetKey). Saved data is never touched.
 */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { error: Error | null; key?: string }> {
  state: { error: Error | null; key?: string } = { error: null }
  static getDerivedStateFromError(error: Error) { return { error } }
  static getDerivedStateFromProps(p: { resetKey?: string }, s: { error: Error | null; key?: string }) {
    return p.resetKey !== s.key ? { error: s.key === undefined ? s.error : null, key: p.resetKey } : null
  }
  componentDidCatch(error: Error, info: { componentStack?: string | null }) {
    recordProblem('screen', error, `${location.hash || '#/'}${info.componentStack?.split('\n').find(l => l.trim())?.trim() ? ' ' + info.componentStack.split('\n').find(l => l.trim())!.trim() : ''}`)
  }
  render() {
    if (!this.state.error) return this.props.children
    return <div className="page" role="alert">
      <div className="card">
        <h3>This screen hit a problem</h3>
        <p className="small muted">Your data is safe: nothing was lost or changed. The problem has been noted in Settings › Data › Problem log.</p>
        <p className="tiny faint" style={{ wordBreak: 'break-word' }}>{this.state.error.message.slice(0, 200)}</p>
        <div className="row" style={{ gap: 8 }}>
          <button className="btn primary" onClick={() => this.setState({ error: null })}>Try again</button>
          <button className="btn" onClick={() => { location.hash = '#/' }}>Go Home</button>
        </div>
      </div>
    </div>
  }
}
