import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { configDefaults } from 'vitest/config'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Playwright's browser tests live in e2e/ and run with `npm run test:e2e`, not Vitest.
  // Every page, so `vite build` ships the showcase site and the lab beside the demo app.
  build: { rollupOptions: { input: { index: resolve(import.meta.dirname, 'index.html'), site: resolve(import.meta.dirname, 'site.html'), lab: resolve(import.meta.dirname, 'lab.html'), preview: resolve(import.meta.dirname, 'preview/index.html'), embed: resolve(import.meta.dirname, 'embed.html') } } },
  test: { exclude: [...configDefaults.exclude, 'e2e/**'] },
  server: {
    // The voice server (../server), including its WebSocket.
    proxy: { '/api': { target: 'http://127.0.0.1:8000', ws: true } },
  },
})
