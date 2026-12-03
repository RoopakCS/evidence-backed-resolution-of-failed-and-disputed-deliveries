import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { DeviceGate } from './components/device-gate'
import './driver.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <DeviceGate><App /></DeviceGate>
  </StrictMode>,
)
