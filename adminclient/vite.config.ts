import tailwindcss from '@tailwindcss/vite';
import { defineConfig, loadEnv } from 'vite';
import plugin from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath, URL } from 'node:url';

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, process.cwd(), 'VITE_');
    const deliveryAttemptService = env.VITE_DELIVERY_ATTEMPT_API_URL || 'http://localhost:5002';

    return {
        plugins: [
            plugin(),
            tailwindcss(),
            VitePWA({
                registerType: 'prompt',
                includeAssets: ['favicon.svg', 'apple-touch-icon.png', 'icons.svg'],
                manifest: {
                    name: 'Docket Admin',
                    short_name: 'Docket Admin',
                    description:
                        'Docket delivery operations dashboard for monitoring shipments, exceptions, and evidence reviews.',
                    theme_color: '#5741d8',
                    background_color: '#ffffff',
                    display: 'standalone',
                    scope: '/',
                    start_url: '/overview',
                    icons: [
                        {
                            src: '/pwa-192x192.png',
                            sizes: '192x192',
                            type: 'image/png',
                            purpose: 'any',
                        },
                        {
                            src: '/pwa-512x512.png',
                            sizes: '512x512',
                            type: 'image/png',
                            purpose: 'any',
                        },
                        {
                            src: '/pwa-maskable-512x512.png',
                            sizes: '512x512',
                            type: 'image/png',
                            purpose: 'maskable',
                        },
                    ],
                },
                workbox: {
                    globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
                    navigateFallback: '/index.html',
                    navigateFallbackDenylist: [/^\/api/],
                    runtimeCaching: [
                        {
                            urlPattern: ({ url }) => url.pathname.startsWith('/api/'),
                            handler: 'NetworkOnly',
                        },
                        {
                            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
                            handler: 'StaleWhileRevalidate',
                            options: {
                                cacheName: 'google-fonts-stylesheets',
                            },
                        },
                        {
                            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
                            handler: 'CacheFirst',
                            options: {
                                cacheName: 'google-fonts-webfonts',
                                expiration: {
                                    maxEntries: 16,
                                    maxAgeSeconds: 60 * 60 * 24 * 365,
                                },
                                cacheableResponse: {
                                    statuses: [0, 200],
                                },
                            },
                        },
                    ],
                },
            }),
        ],
        resolve: {
            alias: {
                '@': fileURLToPath(new URL('./src', import.meta.url)),
                'src': fileURLToPath(new URL('./src', import.meta.url)),
            },
        },
        server: {
            port: 55776,
            proxy: {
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
        preview: {
            allowedHosts: ['.trycloudflare.com'],
        },
    }
})
