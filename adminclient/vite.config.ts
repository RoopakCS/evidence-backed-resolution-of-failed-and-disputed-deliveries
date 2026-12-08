import { VitePWA } from 'vite-plugin-pwa'
import { docketPwaOptions } from '../pwa/config.mjs'
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, loadEnv } from 'vite';
import plugin from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, process.cwd(), 'VITE_');
    const deliveryAttemptService = env.VITE_DELIVERY_ATTEMPT_API_URL || 'http://localhost:5002';

    return {
	base: '/admin/',
        plugins: [plugin(), tailwindcss(), VitePWA(docketPwaOptions('admin', '/admin/'))],
        resolve: {
            alias: {
                '@': fileURLToPath(new URL('./src', import.meta.url)),
                'src': fileURLToPath(new URL('./src', import.meta.url)),
            },
        },
        server: {
            port: 55776,
            proxy: {
                '/identity': { target: 'http://localhost:5000', changeOrigin: true, rewrite: (path: string) => path.replace(/^\/identity/, '') },
                '/api/v1/tickets': { target: env.VITE_TICKET_API_URL || 'http://localhost:5003', changeOrigin: true },
                '/api/auth': {
                    target: env.VITE_IDENTITY_API_URL || 'http://localhost:5000',
                    changeOrigin: true,
                },
                '/api/users': {
                    target: env.VITE_IDENTITY_API_URL || 'http://localhost:5000',
                    changeOrigin: true,
                },
                '/api/drivers': {
                    target: env.VITE_IDENTITY_API_URL || 'http://localhost:5000',
                    changeOrigin: true,
                },
                '/api/shipments': {
                    target: env.VITE_SHIPMENT_API_URL || 'http://localhost:5001',
                    changeOrigin: true,
                },
                '/api/driver': {
                    target: deliveryAttemptService,
                    changeOrigin: true,
                },
                '/api/attempts': {
                    target: deliveryAttemptService,
                    changeOrigin: true,
                },
                '/api/evidence': {
                    target: deliveryAttemptService,
                    changeOrigin: true,
                },
                '/api/dispatch': {
                    target: deliveryAttemptService,
                    changeOrigin: true,
                },
            },
        },
    }
})
