import { VitePWA } from 'vite-plugin-pwa'
import { docketPwaOptions } from '../pwa/config.mjs'

import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  base: '/driver/',
  plugins: [react(), tailwindcss(), VitePWA(docketPwaOptions('driver', '/driver/'))],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    host: '0.0.0.0',
    port: 55478,
    proxy: {
      '/identity': {
        target: 'http://localhost:5000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/identity/, ''),
      },
      '/delivery': {
        target: 'http://localhost:5002',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/delivery/, ''),
      },
    },
  },
})
