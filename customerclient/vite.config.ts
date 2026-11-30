import { defineConfig } from 'vite';
import plugin from '@vitejs/plugin-react';

// https://vitejs.dev/config/
export default defineConfig({
    plugins: [plugin()],
    server: {
        port: 55434,
        proxy: {
            '/api': {
                target: process.env.VITE_IDENTITY_API_URL || 'http://localhost:5000',
                changeOrigin: true,
                secure: false,
            },
        },
    },
});
