import { existsSync } from 'node:fs'
import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  define: { __HAS_PROLOGUE_ART__: existsSync(new URL('./public/art/prologue.webp', import.meta.url)) },
  server: { host: '127.0.0.1' },
  preview: { host: '127.0.0.1' },
  build: { target: 'es2022', sourcemap: false, assetsInlineLimit: 2048 }
})
