import { defineConfig } from 'vite'
import { relative } from 'node:path'
import { listPublicFiles, publicDir } from './tools/public-files.mjs'

// `virtual:asset-manifest` = the list of files under public/ at build (or dev-server)
// time. The game uses it to register assets that exist on disk and to draw
// placeholders for missing ones without firing 404 requests.
function assetManifest() {
  const id = 'virtual:asset-manifest'
  const resolved = '\0' + id
  return {
    name: 'asset-manifest',
    resolveId(source) {
      if (source === id) return resolved
    },
    load(source) {
      if (source === resolved) return `export default ${JSON.stringify(listPublicFiles())}`
    },
    configureServer(server) {
      const onChange = (file) => {
        if (relative(publicDir, file).startsWith('..')) return
        for (const graph of [server.moduleGraph, server.environments?.client?.moduleGraph]) {
          const mod = graph?.getModuleById?.(resolved)
          if (mod) graph.invalidateModule(mod)
        }
        server.ws.send({ type: 'full-reload' })
      }
      server.watcher.on('add', onChange)
      server.watcher.on('unlink', onChange)
    }
  }
}

export default defineConfig({
  base: './',
  plugins: [assetManifest()],
  server: { host: '127.0.0.1' },
  preview: { host: '127.0.0.1' },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
    assetsInlineLimit: 2048
  }
})
