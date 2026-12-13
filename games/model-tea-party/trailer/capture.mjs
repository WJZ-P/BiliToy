#!/usr/bin/env node
// 预告片逐帧截图：自己起一个 vite dev server，无头浏览器（tools/shots/cdp.mjs，硬件 GPU 参数）打开游戏，
// 注入 trailer/director.js，按 shots.mjs 的时间线每帧摆好舞台再截图。不改游戏源码。
//
//   node trailer/capture.mjs                  全片 → trailer/build/frames/000000.jpg …，封面 → trailer/build/cover.png
//   node trailer/capture.mjs --stills 1,9.5   只截这些时刻（秒）→ trailer/build/stills/t<秒>.jpg（调镜头用）
//   node trailer/capture.mjs --from 30 --to 46  只重截这一段的帧（文件名仍按全片帧号）
//   node trailer/capture.mjs --cover          只重截封面
//   选项：--port 5181  --nocover
import { spawn, execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, readdirSync, writeFileSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Browser, sleep, profilePids } from '../tools/shots/cdp.mjs'
import { SHOTS, GLOBAL_STICKERS, GLOBAL_CARDS, FPS, W, H, TOTAL, PLAYER, LINES, charTimes } from './shots.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..')
const BUILD = join(HERE, 'build')
const argv = process.argv.slice(2)
const opt = (name, def) => {
  const i = argv.indexOf('--' + name)
  if (i < 0) return def
  const v = argv[i + 1]
  return v === undefined || v.startsWith('--') ? true : v
}
const PORT = Number(opt('port', 5181))
const URL = `http://127.0.0.1:${PORT}/`
const PROFILE = join(ROOT, '.tmp-browser', 'trailer')

// ---------------------------------------------------------------- 1. 台词逐句核对剧本
function verifyLines() {
  const dir = join(ROOT, 'src', 'script')
  const all = readdirSync(dir).filter((f) => f.endsWith('.vn')).map((f) => [f, readFileSync(join(dir, f), 'utf8').split(/\r?\n/)])
  const bad = []
  for (const [key, l] of Object.entries(LINES)) {
    const want = l.text.replace(/\n/g, '\\n')
    // 说话人行：who[expr](tag): text —— 要求说话人一致、正文完全一致
    const re = new RegExp(`^${l.who}(\\[[^\\]]*\\])?(\\([^)]*\\))?:\\s*(.*)$`)
    const hit = all.flatMap(([f, rows]) => rows.map((r, i) => [f, i + 1, r])).find(([, , r]) => { const m = r.match(re); return m && m[3] === want })
    if (!hit) bad.push(`${key}: ${l.who}: ${want}`)
    else console.log(`[lines] ${key.padEnd(11)} ← ${hit[0]}:${hit[1]}`)
  }
  if (bad.length) throw new Error('这些台词在剧本里找不到原句：\n' + bad.join('\n'))
}

// ---------------------------------------------------------------- 2. dev server
async function startVite() {
  const proc = spawn(`npx vite --port ${PORT} --strictPort --host 127.0.0.1`, { cwd: ROOT, shell: true, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  proc.stdout.on('data', (d) => (log += d))
  proc.stderr.on('data', (d) => (log += d))
  for (let i = 0; i < 100; i++) {
    await sleep(200)
    try { if ((await fetch(URL)).ok) return proc } catch {}
    if (proc.exitCode !== null) break
  }
  killTree(proc.pid)
  throw new Error('vite 没有启动：\n' + log)
}
function killTree(pid) {
  try { execFileSync('taskkill', ['/F', '/T', '/PID', String(pid)], { stdio: 'ignore', windowsHide: true }) } catch {}
}
function portPids() {
  try {
    const out = execFileSync('netstat', ['-ano', '-p', 'TCP'], { encoding: 'utf8', windowsHide: true })
    return [...new Set(out.split(/\r?\n/).filter((l) => l.includes(`127.0.0.1:${PORT} `) && /LISTENING/.test(l)).map((l) => Number(l.trim().split(/\s+/).pop())))]
  } catch { return [] }
}

// ---------------------------------------------------------------- 3. 截图
async function main() {
  verifyLines()
  const stills = opt('stills') ? String(opt('stills')).split(',').map(Number) : null
  const from = Number(opt('from', 0))
  const to = Math.min(Number(opt('to', TOTAL)), TOTAL)
  const vite = await startVite()
  console.log(`[cap] vite pid ${vite.pid} on ${URL}`)
  const browser = new Browser({ profileDir: PROFILE, width: W, height: H })
  const errors = []
  try {
    const page = await browser.launch()
    page.on('Runtime.exceptionThrown', (e) => errors.push(e.exceptionDetails.exception?.description || e.exceptionDetails.text))
    page.on('Runtime.consoleAPICalled', (e) => { if (e.type === 'error' || e.type === 'warning') errors.push(`${e.type}: ${e.args.map((a) => a.value ?? a.description).join(' ')}`) })
    await page.send('Runtime.enable')
    await page.send('Page.enable')
    await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false })
    await page.send('Page.navigate', { url: URL })
    const evaluate = async (expression) => {
      const r = await page.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
      return r.result.value
    }
    for (let i = 0; i < 60; i++) {
      await sleep(250)
      try { if (await evaluate('!!window.__game')) break } catch {}
    }
    // 镜头表 → 页面数据（台词附上逐字时刻）
    const shots = SHOTS.map((s) => ({ ...s, lines: (s.lines || []).map((l) => ({ ...l, times: charTimes(l) })) }))
    const data = { shots, globalStickers: GLOBAL_STICKERS, globalCards: GLOBAL_CARDS, player: PLAYER }
    await evaluate(`window.__TR_DATA = ${JSON.stringify(data)}; 'ok'`)
    console.log('[cap]', await evaluate(readFileSync(join(HERE, 'director.js'), 'utf8')))

    const shoot = async (file, quality = 92) => {
      const { data: b64 } = await page.send('Page.captureScreenshot', { format: 'jpeg', quality, optimizeForSpeed: true })
      writeFileSync(file, Buffer.from(b64, 'base64'))
    }
    if (opt('cover')) {
      await evaluate('__tr.cover()')
      const { data: b64 } = await page.send('Page.captureScreenshot', { format: 'png' })
      writeFileSync(join(BUILD, 'cover.png'), Buffer.from(b64, 'base64'))
      console.log('[cap] cover → build/cover.png')
    } else if (stills) {
      mkdirSync(join(BUILD, 'stills'), { recursive: true })
      for (const t of stills) {
        const id = await evaluate(`__tr.frame(${t})`)
        await shoot(join(BUILD, 'stills', `t${t.toFixed(2)}.jpg`))
        console.log(`[cap] still ${t}s (${id})`)
      }
    } else {
      const dir = join(BUILD, 'frames')
      const n = Math.round(TOTAL * FPS)
      if (from === 0 && to >= TOTAL) rmSync(dir, { recursive: true, force: true })
      mkdirSync(dir, { recursive: true })
      const f0 = Math.round(from * FPS)
      const f1 = Math.min(n, Math.round(to * FPS))
      const t0 = Date.now()
      for (let f = f0; f < f1; f++) {
        await evaluate(`__tr.frame(${f / FPS})`)
        await shoot(join(dir, String(f).padStart(6, '0') + '.jpg'))
        if (f % 150 === 0) console.log(`[cap] frame ${f}/${n}  ${((Date.now() - t0) / 1000).toFixed(0)} s`)
      }
      console.log(`[cap] ${f1 - f0} frames in ${((Date.now() - t0) / 1000).toFixed(0)} s`)
      if (!opt('nocover')) {
        await evaluate('__tr.cover()')
        const { data: b64 } = await page.send('Page.captureScreenshot', { format: 'png' })
        writeFileSync(join(BUILD, 'cover.png'), Buffer.from(b64, 'base64'))
        console.log('[cap] cover → build/cover.png')
      }
    }
  } finally {
    if (errors.length) console.log('[cap] page errors/warnings:\n  ' + [...new Set(errors)].slice(0, 20).join('\n  '))
    const left = await browser.close()
    killTree(vite.pid)
    await sleep(800)
    const portLeft = portPids()
    for (const pid of portLeft) killTree(pid)
    console.log(`[cap] cleanup: browser processes left ${left.length ? left.join(',') : 'none'}; port ${PORT} listeners left ${portLeft.length ? portLeft.join(',') + ' (killed)' : 'none'}`)
    if (profilePids(PROFILE).length) console.log('[cap] WARNING browser still running')
  }
}

main().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
