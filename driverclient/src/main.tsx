import { registerDocketPwa } from '../../pwa/register'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { Toaster } from './components/ui/sonner'
import { DeviceGate } from './components/device-gate'
import './driver.css'

const isOnboarding = ['apply', 'account'].some(page => window.location.pathname.replace(/\/$/, '') === `${import.meta.env.BASE_URL}${page}`)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isOnboarding ? <App /> : <DeviceGate><App /></DeviceGate>}
    <Toaster position="bottom-right" />
  </StrictMode>,
)

registerDocketPwa('Docket Driver')
