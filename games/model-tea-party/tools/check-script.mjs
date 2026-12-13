#!/usr/bin/env node
// Validates every scene in src/script/ against the asset registry.
//   node tools/check-script.mjs [--files] [--pending]
// Exit code 1 on errors. Warnings (unreachable scenes, unused labels) do not fail.
//   --files    list ids auto-registered from disk and every expected file still missing
//   --pending  list every line still marked @@ (waiting for the voice pipeline)

import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildProject } from '../src/engine/project.js'
import { REGISTRY, expectedFiles, registerFiles } from '../src/assets.js'
import { listPublicFiles } from './public-files.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const scriptDir = join(root, 'src', 'script')
const args = new Set(process.argv.slice(2))

function walk(dir, out = []) {
  if (!existsSync(dir)) return out
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full, out)
    else if (name.endsWith('.vn')) out.push(full)
  }
  return out
}

const sources = walk(scriptDir)
  .sort()
  .map((full) => ({ file: relative(root, full).split(sep).join('/'), text: readFileSync(full, 'utf8') }))

// Same as the game at boot: ids whose files exist under public/ become valid.
const publicFiles = listPublicFiles()
const autoRegistered = registerFiles(publicFiles)
const project = buildProject(sources, REGISTRY)
const scenes = Object.values(project.scenes)
const lines = scenes.reduce((n, s) => n + s.instrs.filter((i) => i.op === 'say').length, 0)

console.log(`check-script: ${sources.length} files, ${scenes.length} scenes, ${lines} lines of text, start = ${REGISTRY.start}`)

if (autoRegistered.length) {
  console.log(`  files    ${autoRegistered.length} id(s) registered from files on disk${args.has('--files') ? ': ' + autoRegistered.join(', ') : ''}`)
}
for (const w of project.warnings) console.log(`  warning  ${w}`)
for (const e of project.errors) console.log(`  ERROR    ${e}`)

if (project.pending.length) {
  console.log(`  pending  ${project.pending.length} line(s) marked @@ await the voice pipeline${args.has('--pending') ? ':' : ' (--pending to list)'}`)
  if (args.has('--pending')) for (const p of project.pending) console.log(`           ${p}`)
}

const expected = expectedFiles()
const present = new Set(publicFiles)
const missing = expected.filter(([, , path]) => !present.has(path))
const byKind = {}
for (const [kind] of expected) byKind[kind] = byKind[kind] ?? { total: 0, missing: 0 }
for (const [kind] of expected) byKind[kind].total++
for (const [kind] of missing) byKind[kind].missing++
console.log(
  '  assets   ' +
    Object.entries(byKind)
      .map(([k, v]) => `${k} ${v.total - v.missing}/${v.total}`)
      .join(', ') +
    (missing.length ? ` present (missing ones render as placeholders${args.has('--files') ? '' : '; --files to list'})` : ' present')
)
if (args.has('--files')) for (const [kind, id, path] of missing) console.log(`           ${kind.padEnd(7)} ${id.padEnd(24)} public/${path}`)

if (project.errors.length) {
  console.log(`check-script: FAILED with ${project.errors.length} error(s)`)
  process.exit(1)
}
console.log(`check-script: OK (${project.warnings.length} warning(s))`)
