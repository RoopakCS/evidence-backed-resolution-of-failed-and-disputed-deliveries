import { registerDocketPwa } from '../../pwa/register'
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './index.css';
import App from './App.tsx';
import { Toaster } from './components/ui/sonner';
import { GeoDatalists } from './components/geo-datalists';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
      <Toaster position="bottom-right" />
      <GeoDatalists />
    </BrowserRouter>
  </StrictMode>
);

registerDocketPwa('Docket Customer')
