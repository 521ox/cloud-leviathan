import { defineConfig } from 'vite'
import wasm from 'vite-plugin-wasm'

export default defineConfig({
  base: './',
  plugins: [wasm()],
  optimizeDeps: { exclude: ['@dimforge/rapier3d'] },
  build: { target: ['chrome93','safari16','firefox100','edge93'] },
})
