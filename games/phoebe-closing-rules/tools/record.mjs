#!/usr/bin/env node
// 预告片逐帧录制：无头 Edge/Chrome + CDP（复用 tools/shots/cdp.mjs），不改 src。
//
// 做法：页面加载前接管 requestAnimationFrame。录制时不让浏览器自己跑帧，而是由本脚本
// 每张截图手动推进固定的虚拟时间（60 Hz × 2 步 = 30 fps），所以成片的运动是匀速的，
// 与截图本身花多久无关。镜头、站位、敌人摆位写在 trailer/director.js（框架）与 trailer/shots.js（各镜头），都注入页面。
//
//   node tools/record.mjs                       录全部镜头 → trailer/raw/<镜头名>/000000.jpg
//   node tools/record.mjs --shots m1,m2         只录这几个
//   node tools/record.mjs --shots m1 --stills 0,1.5,3   只截这几个时刻（秒）→ trailer/stills/<镜头名>_<t>.jpg
//   选项：--size 1920x1080  --fps 30  --port 5211  --nobuild（沿用上次的快照）
import { createServer } from 'node:http'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync, statSync } from 'node:fs'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Browser, sleep } from './shots/cdp.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const TMP = join(ROOT, '.tmp-browser')
const TRAILER = join(ROOT, 'trailer')
const argv = process.argv.slice(2)
const opt = (name, def) => {
  const i = argv.indexOf('--' + name)
  if (i < 0) return def
  const v = argv[i + 1]
  return v === undefined || v.startsWith('--') ? true : v
}
const [W, H] = String(opt('size', '1920x1080')).split('x').map(Number)
const FPS = Number(opt('fps', 30))
const SUB = 2 // 每张截图推进几个 60 Hz 模拟帧
const PROFILE = join(TMP, 'trailer')
const SNAP = join(TMP, 'snap-trailer')

// 页面加载前注入：接管 rAF。auto=true 时照常转发；auto=false 时回调只排队，由 __rec.step 推进虚拟时钟
const HIJACK = `(() => {
  if (globalThis.__rec) return
  const real = globalThis.requestAnimationFrame.bind(globalThis)
  const R = globalThis.__rec = { auto: true, vt: 0, q: [], real,
    run(ts) { const q = R.q; R.q = []; for (const fn of q) fn(ts) },
    step(n) { for (let i = 0; i < n; i++) { R.vt += 1000 / 60; R.run(R.vt) } return R.vt }
  }
  let pending = false
  const pump = (ts) => { pending = false; if (!R.auto) return; R.vt = Math.max(R.vt + 1, ts); R.run(R.vt) ; if (R.q.length) arm() }
  const arm = () => { if (!pending && R.auto) { pending = true; real(pump) } }
  R.arm = arm
  globalThis.requestAnimationFrame = (fn) => { R.q.push(fn); arm(); return R.q.length }
})()`

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json', '.ogg': 'audio/ogg', '.webp': 'image/webp' }
function serve(dir, port) {
  const server = createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    if (p.endsWith('/')) p += 'index.html'
    const f = resolve(dir, '.' + p)
    if (!f.startsWith(resolve(dir) + sep) || !existsSync(f) || statSync(f).isDirectory()) return res.writeHead(404).end()
    res.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream' })
    res.end(readFileSync(f))
  })
  return new Promise((ok, fail) => {
    server.on('error', fail)
    server.on('listening', () => ok(server))
    server.listen(port, '127.0.0.1')
  })
}

async function main() {
  if (!opt('nobuild') || !existsSync(join(SNAP, 'index.html'))) {
    console.log('[rec] 构建快照 → ' + SNAP)
    const r = spawnSync(`npx vite build --mode development --outDir "${SNAP}" --emptyOutDir`, { cwd: ROOT, stdio: 'inherit', shell: true })
    if (r.status !== 0) throw new Error('快照构建失败')
  }
  const port = Number(opt('port', 5211))
  const server = await serve(SNAP, port)
  const browser = new Browser({ profileDir: PROFILE, width: W, height: H })
  let failed = false
  try {
    const page = await browser.launch()
    const errors = []
    page.on('Runtime.exceptionThrown', (p) => errors.push((p.exceptionDetails.exception && p.exceptionDetails.exception.description) || p.exceptionDetails.text))
    const ev = async (expr) => {
      const r = await page.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true })
      if (r.exceptionDetails) throw new Error('页面 JS 出错：' + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text))
      return r.result.value
    }
    await Promise.all([page.send('Page.enable'), page.send('Runtime.enable')])
    await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false })
    await page.send('Emulation.setFocusEmulationEnabled', { enabled: true })
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: HIJACK })
    await page.send('Page.navigate', { url: `http://127.0.0.1:${port}/?debug` })
    let ok = false
    for (let i = 0; i < 80 && !ok; i++) {
      await sleep(250)
      ok = await ev("!!document.querySelector('#bootBtn') && !!globalThis.__dbg").catch(() => false)
    }
    if (!ok) throw new Error('页面没有出现启动界面：' + errors.join(' | '))
    await ev("document.querySelector('#bootBtn').click()")
    await sleep(600)
    await ev(readFileSync(join(TRAILER, 'director.js'), 'utf8'))
    await ev(readFileSync(join(TRAILER, 'shots.js'), 'utf8'))
    const all = await ev('Object.keys(__tr.shots)')
    const want = opt('shots') ? String(opt('shots')).split(',') : all
    const stills = opt('stills') ? String(opt('stills')).split(',').map(Number) : null
    console.log('[rec] 渲染器：' + await ev('__tr.renderer()'))

    const grab = async (file) => {
      // 让合成器真的出一帧再截：虚拟帧是在 evaluate 里同步画的
      await ev('new Promise((r) => __rec.real(() => r()))')
      const { data } = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 96 })
      writeFileSync(file, Buffer.from(data, 'base64'))
    }

    for (const name of want) {
      if (!all.includes(name)) throw new Error('没有这个镜头：' + name)
      const t0 = Date.now()
      const info = await ev(`__tr.begin(${JSON.stringify(name)})`)
      const total = Math.round(info.dur * FPS)
      if (stills) {
        mkdirSync(join(TRAILER, 'stills'), { recursive: true })
        let i = 0
        for (const ts of [...stills].sort((a, b) => a - b)) {
          const target = Math.min(total - 1, Math.round(ts * FPS))
          for (; i <= target; i++) await ev(`__tr.frame(${i / FPS}, ${SUB})`)
          const f = join(TRAILER, 'stills', `${name}_${String(ts).replace('.', '_')}.jpg`)
          await grab(f)
          console.log('  still ' + f)
        }
      } else {
        const dir = join(TRAILER, 'raw', name)
        rmSync(dir, { recursive: true, force: true })
        mkdirSync(dir, { recursive: true })
        for (let i = 0; i < total; i++) {
          await ev(`__tr.frame(${i / FPS}, ${SUB})`)
          await grab(join(dir, String(i).padStart(6, '0') + '.jpg'))
        }
        console.log(`[rec] ${name}: ${total} 帧（${info.dur}s），用时 ${((Date.now() - t0) / 1000).toFixed(1)}s`)
      }
      await ev('__tr.end()')
    }
    if (errors.length) console.log('[rec] 页面异常：\n  ' + [...new Set(errors)].slice(0, 10).join('\n  '))
  } catch (e) {
    console.error('[rec] 失败：' + (e && e.message))
    failed = true
  } finally {
    const left = await browser.close()
    server.close()
    if (left.length) console.log('[rec] 警告：还有浏览器进程没退出 ' + left.join(','))
  }
  process.exit(failed ? 1 : 0)
}

main()
