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

createRoot(document.getElementById('root')!).render(<StrictMode><ErrorBoundary><App /></ErrorBoundary></StrictMode>)
