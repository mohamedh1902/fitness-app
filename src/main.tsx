import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { consumeAuthRedirect } from './services/auth'

// email links (confirm, password reset) return with tokens in the hash: read them before the router does
consumeAuthRedirect()
window.addEventListener('hashchange', () => { consumeAuthRedirect() })

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
