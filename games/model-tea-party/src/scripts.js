// Bundles every .vn scene under src/script/ at build time.
const files = import.meta.glob('./script/**/*.vn', { query: '?raw', import: 'default', eager: true })

export const SOURCES = Object.entries(files)
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([path, text]) => ({ file: path.replace(/^\.\//, 'src/'), text }))
