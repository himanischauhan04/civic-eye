import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // In development the browser talks only to Vite (localhost:5173). Vite forwards /api to Django,
    // so the browser sees ONE origin and the refresh cookie works without any CORS tricks.
    proxy: {
      '/api': 'http://localhost:8000',
      '/media': 'http://localhost:8000', // uploaded report photos
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
  },
})
