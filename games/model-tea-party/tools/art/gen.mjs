// Batch image generation through the Codex CLI (GPT image tool).
// usage: node tools/art/gen.mjs <jobs.json> [--only id,id] [--par 3] [--force]
// jobs.json: [{ "id": "gpt_normal", "out": "art/gen/gpt_normal.png", "refs": ["art/ref/gpt.png"], "prompt": "..." }]
import { spawn } from 'node:child_process'
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve, dirname } from 'node:path'

const ROOT = resolve(dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '../..')
const CODEX = 'C:/Program Files/WindowsApps/OpenAI.Codex_26.1209.2770.0_x64__2p2nqsd0c76g0/app/resources/codex.exe'
const PROXY = 'http://127.0.0.1:7890'

const args = process.argv.slice(2)
const jobsFile = args[0]
const opt = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt }
const only = opt('--only', '')?.split(',').filter(Boolean)
const par = Number(opt('--par', 3))
const force = args.includes('--force')

let jobs = JSON.parse(readFileSync(resolve(ROOT, jobsFile), 'utf8'))
if (only?.length) jobs = jobs.filter((j) => only.includes(j.id))
if (!force) jobs = jobs.filter((j) => !existsSync(resolve(ROOT, j.out)))

const STYLE_TAIL = `
Rules:
- Use your image generation tool. Do not write or run code.
- Save the image to ${'`'}OUT${'`'} (relative to the working directory), creating folders if needed. Overwrite if it exists.
- No text, captions, signatures, watermarks or borders in the image unless the prompt explicitly asks for text.
- Reply with only the saved path.`

function runJob(job) {
  return new Promise((done) => {
    mkdirSync(dirname(resolve(ROOT, job.out)), { recursive: true })
    const prompt = `${job.prompt}\n${STYLE_TAIL.replace('OUT', job.out)}`
    const a = ['exec', '-m', 'gpt-6.3-astra', '-s', 'workspace-write', '--skip-git-repo-check', '--ephemeral', '-C', ROOT]
    for (const r of job.refs || []) a.push('-i', resolve(ROOT, r))
    a.push('-')
    const t = Date.now()
    const p = spawn(CODEX, a, { env: { ...process.env, HTTPS_PROXY: PROXY, HTTP_PROXY: PROXY, ALL_PROXY: PROXY }, windowsHide: true })
    let log = ''
    p.stdout.on('data', (d) => { log += d })
    p.stderr.on('data', (d) => { log += d })
    p.stdin.end(prompt)
    p.on('close', (code) => {
      const ok = code === 0 && existsSync(resolve(ROOT, job.out))
      const logPath = resolve(ROOT, 'art/gen/logs', `${job.id}.log`)
      mkdirSync(dirname(logPath), { recursive: true })
      writeFileSync(logPath, log)
      console.log(`${ok ? 'OK  ' : 'FAIL'} ${job.id} ${((Date.now() - t) / 1000).toFixed(0)}s${ok ? '' : ` (code ${code}, see art/gen/logs/${job.id}.log)`}`)
      done(ok)
    })
  })
}

const queue = [...jobs]
let failed = 0
console.log(`${jobs.length} job(s), parallel ${par}`)
await Promise.all(Array.from({ length: Math.min(par, queue.length) }, async () => {
  while (queue.length) if (!(await runJob(queue.shift()))) failed++
}))
console.log(`done, ${failed} failed`)
process.exit(failed ? 1 : 0)
