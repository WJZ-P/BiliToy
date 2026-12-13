// One text-in/text-out call per backend. Each heroine is voiced by the real model she parodies:
// claude -> Claude Code CLI (own subscription), gpt -> Codex CLI, gemini -> agy, deepseek -> Atlas Cloud API.
import { spawn } from 'node:child_process'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const PROXY = 'http://127.0.0.1:7890'
const CODEX = 'C:/Program Files/WindowsApps/OpenAI.Codex_26.1209.2770.0_x64__2p2nqsd0c76g0/app/resources/codex.exe'
const KEY_FILE = 'W:/data/api-keys/atlascloud.env'

export const MODELS = {
  claude: 'claude-opus-5-5',
  gpt: 'gpt-6.3-astra',
  gemini: 'gemini-4-neon-high',
  deepseek: 'deepseek-ai/deepseek-v4.1-flash-1017'
}

function run(cmd, args, { input, env, timeout = 600000 } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { env: { ...process.env, ...env }, windowsHide: true, shell: false })
    let out = ''
    let err = ''
    const timer = setTimeout(() => { p.kill(); reject(new Error(`${cmd} timed out`)) }, timeout)
    p.stdout.on('data', (d) => { out += d })
    p.stderr.on('data', (d) => { err += d })
    p.on('error', (e) => { clearTimeout(timer); reject(e) })
    p.on('close', (code) => {
      clearTimeout(timer)
      if (code !== 0) reject(new Error(`${cmd} exited ${code}: ${err.slice(-800)}`))
      else resolve(out)
    })
    if (input != null) p.stdin.end(input)
  })
}

async function askClaude(prompt) {
  // native binary of the npm-installed CLI; avoids the .ps1 shim
  const cli = join(process.env.APPDATA, 'npm/node_modules/@anthropic-ai/claude-code/bin/claude.exe')
  return run(cli, ['-p', '--model', MODELS.claude, '--tools', '', '--output-format', 'text'], { input: prompt })
}

async function askGpt(prompt) {
  const dir = mkdtempSync(join(tmpdir(), 'mtp-gpt-'))
  const outFile = join(dir, 'last.txt')
  try {
    await run(CODEX, ['exec', '-m', MODELS.gpt, '-s', 'read-only', '--skip-git-repo-check', '--ephemeral', '-C', dir, '-o', outFile, '-'], {
      input: prompt,
      env: { HTTPS_PROXY: PROXY, HTTP_PROXY: PROXY, ALL_PROXY: PROXY }
    })
    return readFileSync(outFile, 'utf8')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

async function askGemini(prompt) {
  const dir = mkdtempSync(join(tmpdir(), 'mtp-gem-'))
  try {
    // agy takes the prompt as an argument; keep cwd in an empty dir so it has nothing to edit
    return await new Promise((resolve, reject) => {
      const p = spawn('agy', ['-p', prompt, '--model', MODELS.gemini, '--print-timeout', '600s'], { cwd: dir, windowsHide: true })
      let out = ''
      let err = ''
      p.stdout.on('data', (d) => { out += d })
      p.stderr.on('data', (d) => { err += d })
      p.on('error', reject)
      p.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`agy exited ${code}: ${err.slice(-800)}`))))
    })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

async function askDeepseek(prompt) {
  const key = readFileSync(KEY_FILE, 'utf8').match(/ATLASCLOUD_API_KEY=(\S+)/)[1]
  const r = await fetch('https://api.atlascloud.ai/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
    body: JSON.stringify({ model: MODELS.deepseek, messages: [{ role: 'user', content: prompt }], max_tokens: 16384, temperature: 1 })
  })
  const j = await r.json()
  if (!r.ok) throw new Error(`deepseek ${r.status}: ${JSON.stringify(j).slice(0, 400)}`)
  return j.choices[0].message.content
}

export const ask = { claude: askClaude, gpt: askGpt, gemini: askGemini, deepseek: askDeepseek }
