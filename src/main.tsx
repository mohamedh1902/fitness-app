import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { consumeAuthRedirect } from './services/auth'
import { installErrorMonitor } from './services/errors'
import { ErrorBoundary } from './app/ErrorBoundary'

installErrorMonitor()

// email links (confirm, password reset) return with tokens in the hash: read them before the router does
consumeAuthRedirect()
window.addEventListener('hashchange', () => { consumeAuthRedirect() })

// iPhone keyboard: Safari keeps the layout viewport full height and draws the keyboard over it, so fixed
// sheets would hide their last rows under it. --kb is the covered height, used as extra bottom padding.
const vv = window.visualViewport
if (vv) {
  const kb = () => document.documentElement.style.setProperty('--kb', `${Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))}px`)
  vv.addEventListener('resize', kb); vv.addEventListener('scroll', kb); kb()
}

createRoot(document.getElementById('root')!).render(<StrictMode><ErrorBoundary><App /></ErrorBoundary></StrictMode>)
