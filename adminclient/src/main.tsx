import { registerDocketPwa } from '../../pwa/register'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { Toaster } from '@/components/ui/sonner'
import { GeoDatalists } from '@/components/geo-datalists'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <App />
      <Toaster position="bottom-right" richColors />
      <GeoDatalists />
    </BrowserRouter>
  </StrictMode>,
)

registerDocketPwa('Docket Admin')
