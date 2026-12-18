import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // Makes the site an installable app (PWA): a web manifest so phones offer
    // "Add to Home Screen" / "Install app", plus a service worker that caches
    // the app and the Stockfish engine, so it opens and analyzes games offline.
    VitePWA({
      registerType: 'autoUpdate', // new deploys take effect on the next launch
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Chess Review',
        short_name: 'Chess Review',
        description: 'Free in-browser game review for your chess.com games, powered by Stockfish.',
        theme_color: '#121316',
        background_color: '#121316',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          // The icon is full-bleed with content in the center, so Android can crop it to any shape.
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Precache the app shell, the engine (the .wasm is ~1.8 MB) and the move sounds.
        globPatterns: ['**/*.{js,css,html,svg,png,wasm,mp3}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        // The full Stockfish 19 (~95 MB) and the multi-threaded lite build are
        // only fetched when picked in Settings → Engine, so keep them out of
        // the install download. The full one is cached on first use below.
        globIgnores: ['**/engine/stockfish-19-single.*', '**/engine/stockfish-19-lite.*'],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => /\/engine\/stockfish-19(-single|-lite)\.(js|wasm)$/.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'engine-optional', expiration: { maxEntries: 4 } },
          },
          {
            // chess.com API: always try the network, but fall back to the last
            // response when offline so your game list still shows up.
            urlPattern: ({ url }) => url.origin === 'https://api.chess.com',
            handler: 'NetworkFirst',
            options: {
              cacheName: 'chesscom-api',
              networkTimeoutSeconds: 6,
              expiration: { maxEntries: 100, maxAgeSeconds: 7 * 24 * 3600 },
            },
          },
        ],
      },
    }),
  ],
  build: {
    // The lazily-loaded review screen bundles react-chessboard + recharts
    // (~150 KB gzipped). That's expected, so don't warn about it.
    chunkSizeWarningLimit: 700,
  },
})
