// Lists every file under public/ as 'img/bg/classroom.webp' style paths.
// Shared by vite.config.js (runtime asset manifest) and tools/check-script.mjs.
import { readdirSync, statSync, existsSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export const publicDir = fileURLToPath(new URL('../public', import.meta.url))

export function listPublicFiles(dir = publicDir, out = []) {
  if (!existsSync(dir)) return out
  for (const name of readdirSync(dir)) {
    if (name.startsWith('.')) continue
    const full = join(dir, name)
    if (statSync(full).isDirectory()) listPublicFiles(full, out)
    else out.push(relative(publicDir, full).split(sep).join('/'))
  }
  return out.sort()
}
