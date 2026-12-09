import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // «prompt»: la app decide cuándo cambiar de versión (nunca a mitad de una toma).
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: [
        'favicon.svg',
        'icons/icon-192.png',
        'icons/icon-512.png',
        'icons/apple-touch-icon.png',
      ],
      workbox: {
        importScripts: ['sw-ludo.js'],
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // El relay de control remoto nunca debe pasar por el service worker.
        navigateFallbackDenylist: [/^\/ws/, /^\/api/],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        // Los guiones de Ludólogos: siempre la versión más nueva, y sin red la última bajada.
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/guiones/'),
            handler: 'NetworkFirst',
            options: { cacheName: 'guiones', networkTimeoutSeconds: 6 },
          },
        ],
      },
      manifest: {
        name: 'Ludoprompter — Teleprompter para Ludólogos',
        short_name: 'Ludoprompter',
        description:
          'Teleprompter profesional con control remoto Bluetooth y desde otro teléfono, Google Drive e importación local.',
        theme_color: '#14110d',
        background_color: '#14110d',
        display: 'standalone',
        orientation: 'any',
        start_url: '/',
        scope: '/',
        categories: ['productivity', 'video'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icons/icon-512-maskable.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
    }),
  ],
  define: {
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  server: {
    host: true,
    proxy: {
      '/ws': { target: 'ws://localhost:8080', ws: true },
    },
  },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 1200,
  },
})
