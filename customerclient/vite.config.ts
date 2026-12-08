import { VitePWA } from 'vite-plugin-pwa'
import { docketPwaOptions } from '../pwa/config.mjs'
import { defineConfig } from 'vite';
import plugin from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [plugin(), tailwindcss(), VitePWA(docketPwaOptions('customer', '/'))],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 55434,
    proxy: {
      '/api/chat': {
        target: process.env.VITE_CHATBOT_API_URL || 'http://localhost:5004',
        changeOrigin: true,
        secure: false,
      },
      '/api/shipments': {
        target: process.env.VITE_SHIPMENT_API_URL || 'http://localhost:5001',
        changeOrigin: true,
        secure: false,
      },
      '/api/attempts': {
        target: process.env.VITE_DELIVERY_ATTEMPT_API_URL || 'http://localhost:5002',
        changeOrigin: true,
        secure: false,
      },
      '/api/evidence': {
        target: process.env.VITE_DELIVERY_ATTEMPT_API_URL || 'http://localhost:5002',
        changeOrigin: true,
        secure: false,
      },
      '/api': {
        target: process.env.VITE_IDENTITY_API_URL || 'http://localhost:5000',
        changeOrigin: true,
        secure: false,
      },
    },
  },
});
