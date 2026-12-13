// Monte-Carlo playthroughs of the real script: random choices and free-time picks, many runs.
// Fails if any registered ending is never reached, if a run falls off a scene, or if a run loops.
// Also prints how often each ending occurs and the scene count per run (rough playtime proxy).
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildProject } from '../src/engine/project.js'
import { Runner, createState } from '../src/engine/vm.js'
import { REGISTRY, registerFiles } from '../src/assets.js'
import { ENDINGS } from '../src/endings.js'
import { START_SCENE } from '../src/config.js'
import { listPublicFiles } from '../tools/public-files.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const walk = (d, out = []) => {
  for (const n of readdirSync(d)) {
    const f = join(d, n)
    if (statSync(f).isDirectory()) walk(f, out)
    else if (n.endsWith('.vn')) out.push(f)
  }
  return out
}
const sources = walk(join(root, 'src/script')).sort().map((f) => ({ file: relative(root, f).split(sep).join('/'), text: readFileSync(f, 'utf8') }))
registerFiles(listPublicFiles())
const project = buildProject(sources, REGISTRY)
if (project.errors.length) {
  console.log(project.errors.join('\n'))
  process.exit(1)
}

// xorshift so failures are reproducible
let seed = 12345
const rnd = (n) => {
  seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5
  return ((seed >>> 0) % n)
}

// a run can also be biased toward one heroine to make sure route endings are reachable
const HEROINES = ['claude', 'gpt', 'gemini', 'deepseek']
function play(bias) {
  const r = new Runner(project, REGISTRY, createState(REGISTRY, '小咪'))
  r.start(START_SCENE)
  const scenes = new Set()
  let lines = 0
  for (let i = 0; i < 20000; i++) {
    const ev = r.next()
    if (ev.type === 'scene') scenes.add(ev.id)
    else if (ev.type === 'say') { lines++; r.proceed() }
    else if (ev.type === 'choice') r.choose(rnd(ev.options.length))
    else if (ev.type === 'free') {
      const pref = bias ? ev.options.findIndex((o) => o.who.includes(bias)) : -1
      r.chooseFree(pref >= 0 && rnd(10) < 9 ? pref : rnd(ev.options.length))
    } else if (ev.type === 'end') return { end: ev.id, scenes: scenes.size, lines }
    else if (ev.type === 'eof') throw new Error(`fell off the end of ${ev.scene}`)
    else if (r.proceed && ['wait', 'title'].includes(ev.type)) { /* non-blocking in the VM */ }
  }
  throw new Error('run did not finish (loop?)')
}

const RUNS = Number(process.argv[2] || 4000)
const count = {}
const sceneCounts = []
const lineCounts = []
for (let i = 0; i < RUNS; i++) {
  const res = play(i % 5 === 4 ? null : HEROINES[i % 5])
  count[res.end] = (count[res.end] || 0) + 1
  if (res.end !== 'ending_ban') { sceneCounts.push(res.scenes); lineCounts.push(res.lines) }
}
const avg = (a) => (a.reduce((s, x) => s + x, 0) / a.length).toFixed(1)
console.log(`routes: ${RUNS} random runs (80% biased toward one heroine's free-time picks)`)
for (const id of Object.keys(ENDINGS)) console.log(`  ${id.padEnd(16)} ${String(count[id] || 0).padStart(5)}`)
console.log(`  non-ban runs: avg ${avg(sceneCounts)} scenes, avg ${avg(lineCounts)} lines`)
const missing = Object.keys(ENDINGS).filter((id) => !count[id])
if (missing.length) {
  console.log(`routes: FAILED, never reached: ${missing.join(', ')}`)
  process.exit(1)
}
console.log('routes: OK')
