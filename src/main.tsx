import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import ErrorBoundary from './components/ErrorBoundary'
import { installSessionKeeper } from './services/session'
import { installTheme } from './services/theme'

installTheme()

// Renews the 15-minute access token silently while the user is active.
installSessionKeeper()

// Tills that still run the former offline version: ask for its off switch.
if ('serviceWorker' in navigator) {
  void navigator.serviceWorker.getRegistrations()
    .then((registrations) => registrations.forEach((registration) => { void registration.unregister() }))
    .catch(() => undefined)
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
