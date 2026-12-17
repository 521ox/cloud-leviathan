import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { defineConfig, normalizePath, type Plugin } from 'vite'
import wasm from 'vite-plugin-wasm'

// Emit public files once, letting Vite name only the streamed assets by content.
function publicAssets(): Plugin {
  let publicDir: string
  let urls: Record<string, string>
  return {
    name: 'public-assets',
    apply: 'build',
    configResolved(config) { publicDir = config.publicDir },
    buildStart() {
      urls = {}
      for (const entry of readdirSync(publicDir, { recursive: true, withFileTypes: true })) {
        if (!entry.isFile()) continue
        const file = join(entry.parentPath, entry.name)
        const path = normalizePath(relative(publicDir, file))
        const source = readFileSync(file)
        if (/\.(glb|ktx2)$/i.test(path)) {
          const id = this.emitFile({ type: 'asset', name: entry.name, source })
          urls[path] = `./${this.getFileName(id).split('/').map(encodeURIComponent).join('/')}`
        } else {
          this.emitFile({ type: 'asset', fileName: path, source })
        }
      }
    },
    transform(code, id) {
      if (id.endsWith('/src/assetUrl.ts')) return `const __ASSET_URLS__ = ${JSON.stringify(urls)};\n${code}`
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [wasm(), publicAssets()],
  optimizeDeps: { exclude: ['@dimforge/rapier3d'] },
  build: { copyPublicDir: false, target: ['chrome93','safari16','firefox100','edge93'] },
})
