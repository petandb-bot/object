import { defineConfig } from 'vite'
export default defineConfig({
  base: './',
  server: { allowedHosts: true },
  worker: { format: 'es' },
  build: { assetsInlineLimit: 0 }
})
