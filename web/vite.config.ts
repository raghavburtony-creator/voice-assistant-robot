import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { configDefaults } from 'vitest/config'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Playwright's browser tests live in e2e/ and run with `npm run test:e2e`, not Vitest.
  // Every page, so `vite build` ships the showcase site and the lab beside the demo app.
  build: { rollupOptions: { input: { index: resolve(__dirname, 'index.html'), site: resolve(__dirname, 'site.html'), lab: resolve(__dirname, 'lab.html'), preview: resolve(__dirname, 'preview/index.html') } } },
  test: { exclude: [...configDefaults.exclude, 'e2e/**'] },
  server: {
    // The voice server (../server), including its WebSocket.
    proxy: { '/api': { target: 'http://127.0.0.1:8000', ws: true } },
  },
})
