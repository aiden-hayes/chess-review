import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    // The lazily-loaded review screen bundles react-chessboard + recharts
    // (~150 KB gzipped). That's expected, so don't warn about it.
    chunkSizeWarningLimit: 700,
  },
})
