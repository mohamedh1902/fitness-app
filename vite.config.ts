/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Content Security Policy for the hosted app (GitHub Pages can't send headers, so it goes in a meta tag).
// Scripts only from the app itself; network only to the services the app actually uses.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://*.supabase.co https://api.anthropic.com https://*.openfoodfacts.org",
  "frame-src https://www.youtube-nocookie.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ')

export default defineConfig({
  plugins: [
    react(),
    !process.env.ARTIFACT_PREVIEW && { name: 'csp', transformIndexHtml: (html: string) => html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`) },
    // ARTIFACT_PREVIEW builds for sandboxed viewers that refuse service workers.
    !process.env.ARTIFACT_PREVIEW && VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Fitness & Wellness',
        short_name: 'Fitness',
        description: 'Food, adaptive calorie coaching, strength training, activity and wellness in one app.',
        theme_color: '#111827',
        background_color: '#111827',
        display: 'standalone',
        orientation: 'portrait',
        start_url: './',
        scope: './',
        lang: 'en-GB',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png}'],
        importScripts: ['sw-notify.js'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        navigateFallback: 'index.html',
        // Food lookups are live data: always go to the network, never serve a stale cached answer.
        runtimeCaching: [
          { urlPattern: /openfoodfacts\.org/, handler: 'NetworkOnly' },
          // Large static data fetched only when needed (the food database shards and the 3D body): kept after
          // the first download, refreshed in the background when a new build changes them.
          { urlPattern: /\/(fooddb|figure)\/[^?]+$/, handler: 'StaleWhileRevalidate', options: { cacheName: 'static-data', expiration: { maxEntries: 80 } } },
        ],
      },
    }),
  ],
  base: './',
  define: { __APP_BUILD__: JSON.stringify(new Date().toISOString().slice(0, 16)) },
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node' },
})
