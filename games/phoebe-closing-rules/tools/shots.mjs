#!/usr/bin/env node
// 无头浏览器截图 / 试玩工具。用本机 Chrome 或 Edge + CDP，不依赖 npm 包。
//
//   node tools/shots.mjs tour                 从启动页一路截到结局，输出 .shots/NN_*.png
//   node tools/shots.mjs eval "<js>" --shot n  在页面里执行 JS（可用 __shot / __dbg）后截图
//   node tools/shots.mjs probe                只打印渲染器、帧时间、钩子与指针锁定状态
//   node tools/shots.mjs kill                 结束残留的无头浏览器
//   node tools/shots.mjs run <脚本.mjs>        跑一段多步走查脚本：默认导出 async ({ s, P, sleep, W, H, url }) => {}
//                                             s 是下面的 Session（shot / press / clickSel / ev / load…）；--clean 先清本地存档
//
// 选项：--url <地址>（默认 http://127.0.0.1:5173/?debug）  --snap 先构建快照并自带静态服务（--port，默认 5199）
//       几个代理同时用 --snap 时各带 --profile：快照目录是 .tmp-browser/snap-<名字>，端口用 --port 错开
//       --profile <名字> 浏览器 profile 放在 .tmp-browser/<名字>（默认 profile）
//       --soft 用 SwiftShader 软件渲染  --play（eval 时先进入游玩） --wait <ms>  --size 1280x720
import { createServer } from 'node:http'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { Browser, profilePids, killPids, sleep } from './shots/cdp.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SHOTS = join(ROOT, '.shots')
const TMP = join(ROOT, '.tmp-browser')
const HELPER = readFileSync(join(ROOT, 'tools', 'shots', 'page-helper.js'), 'utf8')

// ---------- 参数 ----------
const argv = process.argv.slice(2)
const cmd = argv[0] || 'tour'
const opt = (name, def) => {
  const i = argv.indexOf('--' + name)
  if (i < 0) return def
  const v = argv[i + 1]
  return v === undefined || v.startsWith('--') ? true : v
}
const [W, H] = String(opt('size', '1280x720')).split('x').map(Number)
// --profile <名字>：几个代理同时用无头浏览器时各用各的 profile，互不抢锁
const PROFILE = join(TMP, String(opt('profile', 'profile')))
let URL_ = opt('url', 'http://127.0.0.1:5173/?debug')

// ---------- 快照服务（--snap） ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.json': 'application/json', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.webp': 'image/webp' }
let server = null
function buildSnap() {
  // 默认 profile 沿用 .tmp-browser/snap；带了 --profile 的各用各的目录，免得两边同时构建互相清空
  const out = join(TMP, opt('profile') ? 'snap-' + opt('profile') : 'snap')
  console.log('[shots] 构建快照（development 模式，保留 dev 全局）→ ' + out)
  const r = spawnSync(`npx vite build --mode development --outDir "${out}" --emptyOutDir`, { cwd: ROOT, stdio: 'inherit', shell: true })
  if (r.status !== 0) throw new Error('快照构建失败（src 可能正在被修改），稍后再试')
  return out
}
function serve(dir, port) {
  server = createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    if (p.endsWith('/')) p += 'index.html'
    const f = resolve(dir, '.' + p)
    if (!f.startsWith(resolve(dir) + sep) || !existsSync(f) || statSync(f).isDirectory()) {
      res.writeHead(404).end()
      return
    }
    res.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream' })
    res.end(readFileSync(f))
  })
  // 端口被别的代理占着就往后挪，最多试二十个；返回实际用上的端口
  return new Promise((ok, fail) => {
    let tries = 0
    server.on('error', (e) => {
      if (e.code !== 'EADDRINUSE' || ++tries > 20) return fail(e)
      server.listen(++port, '127.0.0.1')
    })
    server.on('listening', () => ok(port))
    server.listen(port, '127.0.0.1')
  })
}

// ---------- 会话 ----------
const KEYS = {
  Space: [' ', 32, ' '], Enter: ['Enter', 13, '\r'], Tab: ['Tab', 9], Escape: ['Escape', 27], Backspace: ['Backspace', 8],
  ShiftLeft: ['Shift', 16, undefined, 1], AltLeft: ['Alt', 18, undefined, 1]
}
function keyInfo(code) {
  if (KEYS[code]) return KEYS[code]
  let m = /^Key([A-Z])$/.exec(code)
  if (m) return [m[1].toLowerCase(), m[1].charCodeAt(0), m[1].toLowerCase()]
  m = /^Digit(\d)$/.exec(code)
  if (m) return [m[1], 48 + Number(m[1]), m[1]]
  throw new Error('未知按键 ' + code)
}

class Session {
  constructor(page) {
    this.page = page
    this.n = 0
    this.mouse = { x: W / 2, y: H / 2 }
    this.errors = []
    this.console = []
    this.files = []
    page.on('Runtime.exceptionThrown', (p) => this.errors.push((p.exceptionDetails.exception && p.exceptionDetails.exception.description) || p.exceptionDetails.text))
    page.on('Runtime.consoleAPICalled', (p) => {
      if (p.type === 'error' || p.type === 'warning') this.console.push(p.type + ': ' + p.args.map((a) => a.value ?? a.description ?? '').join(' '))
    })
    // dev 服务器在 src 被改时会整页重载（HMR）；之后的摆拍都不可信，记下来
    this.loaded = false
    this.reloads = []
    page.on('Page.frameNavigated', ({ frame }) => {
      if (frame.parentId || !this.loaded) return
      this.reloads.push(this.n)
      console.log('[shots] 警告：页面在第 ' + this.n + ' 张截图之后被重新加载（多半是 src 改动触发 HMR）')
    })
    page.on('Log.entryAdded', ({ entry }) => {
      if (entry.level === 'error') this.console.push('log: ' + entry.text + (entry.url ? ' ' + entry.url : ''))
    })
  }

  async init() {
    const p = this.page
    await Promise.all([p.send('Page.enable'), p.send('Runtime.enable'), p.send('Log.enable')])
    await p.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false })
    await p.send('Emulation.setFocusEmulationEnabled', { enabled: true })
    await p.send('Page.addScriptToEvaluateOnNewDocument', { source: HELPER })
  }

  async ev(expr) {
    const r = await this.page.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true })
    if (r.exceptionDetails) throw new Error('页面 JS 出错：' + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text))
    return r.result.value
  }

  async load(url) {
    this.errors.length = 0
    this.loaded = false
    await this.page.send('Page.navigate', { url })
    for (let i = 0; i < 60; i++) {
      await sleep(250)
      const ok = await this.ev("!!document.querySelector('#bootBtn') || !!(document.querySelector('#screen') && document.querySelector('#screen').className)").catch(() => false)
      if (ok) {
        this.loaded = true
        await this.ev(HELPER)
        return true
      }
    }
    return false
  }

  async shot(name) {
    const file = this.prefix ? `${this.prefix}_${name}.png` : String(++this.n).padStart(2, '0') + '_' + name + '.png'
    await this.ev('__shot.frames(2)').catch(() => {})
    const { data } = await this.page.send('Page.captureScreenshot', { format: 'png' })
    writeFileSync(join(SHOTS, file), Buffer.from(data, 'base64'))
    this.files.push(file)
    console.log('  shot ' + file)
    return file
  }

  async keyDown(code) {
    const [key, vk, text, location] = keyInfo(code)
    await this.page.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', code, key, text, unmodifiedText: text, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, location })
  }

  async keyUp(code) {
    const [key, vk, , location] = keyInfo(code)
    await this.page.send('Input.dispatchKeyEvent', { type: 'keyUp', code, key, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, location })
  }

  async press(code, holdMs = 60) {
    await this.keyDown(code)
    await sleep(holdMs)
    await this.keyUp(code)
  }

  async type(text) {
    for (const ch of text) {
      await this.press(/\d/.test(ch) ? 'Digit' + ch : 'Key' + ch.toUpperCase(), 40)
      await sleep(60)
    }
  }

  async mouse_(type, button = 'none', x = this.mouse.x, y = this.mouse.y, clickCount = 0) {
    this.mouse = { x, y }
    const buttons = { none: 0, left: 1, right: 2 }[button]
    await this.page.send('Input.dispatchMouseEvent', { type, x, y, button, buttons, clickCount })
  }

  async click(x, y, button = 'left') {
    await this.mouse_('mouseMoved', 'none', x, y)
    await this.mouse_('mousePressed', button, x, y, 1)
    await sleep(50)
    await this.mouse_('mouseReleased', button, x, y, 1)
  }

  async clickSel(selector, textMatch) {
    const box = await this.ev(`(() => {
      const els = [...document.querySelectorAll(${JSON.stringify(selector)})]
      const el = els.find((e) => ${textMatch ? `e.textContent.includes(${JSON.stringify(textMatch)})` : 'true'})
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
    })()`)
    if (!box) return false
    await this.click(box.x, box.y)
    return true
  }

  // 真实鼠标移动：从当前位置分步移动 dx/dy 像素（无锁定时 movementX 由位置差得出）
  async look(dx, dy = 0, steps = 8) {
    const { x, y } = this.mouse
    for (let i = 1; i <= steps; i++) await this.mouse_('mouseMoved', 'none', x + dx * i / steps, y + dy * i / steps)
    await sleep(80)
  }

  status() {
    return this.ev('__shot.status()')
  }

  async waitScreen(test, ms = 5000) {
    for (let t = 0; t < ms; t += 100) {
      const s = await this.ev('__shot.screen()')
      if (test(s || '')) return s
      await sleep(100)
    }
    return null
  }
}

// ---------- 公共流程 ----------
async function openPage(s, clean = false) {
  if (opt('snap')) {
    const dir = buildSnap()
    const port = await serve(dir, Number(opt('port', 5199)))
    URL_ = `http://127.0.0.1:${port}/?debug`
  }
  for (let attempt = 1; attempt <= 3; attempt++) {
    console.log(`[shots] 打开 ${URL_}（第 ${attempt} 次）`)
    // tour 从干净的本地存档开始，标题页不受上一轮进度影响
    if (clean) await s.page.send('Storage.clearDataForOrigin', { origin: new URL(URL_).origin, storageTypes: 'local_storage' })
    if (await s.load(URL_)) {
      if (s.errors.length) console.log('[shots] 页面已加载但有异常：\n  ' + s.errors.join('\n  '))
      return
    }
    console.log('[shots] 页面没有出现启动界面，异常：' + (s.errors.join(' | ') || '无'))
    if (attempt < 3) await sleep(20000)
  }
  throw new Error('页面打不开或报错。src 可能正在重构：等几分钟重试，或加 --snap 用快照')
}

async function report(s) {
  const r = await s.ev('__shot.renderer()')
  const hw = /swiftshader|basic render|llvmpipe|software/i.test(r.renderer) ? '软件渲染' : '硬件渲染'
  console.log(`[shots] WebGL: ${r.version} | ${r.vendor} | ${r.renderer} → ${hw}（${r.source}）`)
  return { ...r, hw }
}

async function frameReport(s, label, ms = 3000) {
  const f = await s.ev(`__shot.frameStats(${ms})`)
  const fr = f.frame
  console.log(`[shots] 帧时间（${label}，${ms}ms）：rAF 平均 ${fr.avg}ms，p95 ${fr.p95}ms，最大 ${fr.max}ms，共 ${fr.n} 帧` +
    (f.render ? `；scene.render() CPU 平均 ${f.render.avg}ms p95 ${f.render.p95}ms` : ''))
  return f
}

// 推过开场剧情 / 章节标题卡（旧版 screen 叫 intro，新版叫 story 与 card），每种界面截第一屏
const STORY = /\b(intro|story|card)\b/
async function advanceStory(s, prefix) {
  await s.waitScreen((c) => STORY.test(c), 4000)
  const seen = new Set()
  for (let i = 0; i < 60; i++) {
    const sc = (await s.ev('__shot.screen()')) || ''
    const m = STORY.exec(sc)
    if (!m) break
    const kind = m[1]
    if (prefix && !seen.has(kind)) {
      seen.add(kind)
      await sleep(1500)
      await s.shot(prefix + '_' + kind + '-first')
    }
    await s.press('Space')
    await sleep(260)
  }
}

// 从启动页走到可以操作的游玩状态。返回 { mode, notes }
async function enterPlay(s, shoot = true) {
  const notes = []
  if (shoot) await s.shot('boot')
  if (!await s.clickSel('#bootBtn')) notes.push('没找到启动按钮')
  await s.waitScreen((c) => c.includes('title'))
  await sleep(1300)
  if (shoot) await s.shot('title')
  // 新框架叫「新游戏」，旧版叫「开始夜班」
  if (!await s.clickSel('#screen button', '新游戏') && !await s.clickSel('#screen button', '开始夜班')) notes.push('没找到开始按钮')
  await advanceStory(s, shoot ? 'intro' : null)
  await sleep(1200)
  let st = await s.status()
  let mode = st.locked ? 'pointer-lock' : st.lockTip ? 'none' : 'free-fallback'
  if (mode === 'none') {
    // 无头下可能要一次真实点击才去请求锁定
    await s.click(W / 2, H / 2)
    await sleep(800)
    st = await s.status()
    mode = st.locked ? 'pointer-lock' : st.lockTip ? 'none' : 'free-fallback'
  }
  if (mode === 'none') {
    notes.push('指针锁定既没成功也没报错，手动派发 pointerlockerror 让游戏进入回退模式')
    await s.ev("document.dispatchEvent(new Event('pointerlockerror'))")
    await sleep(300)
    st = await s.status()
    mode = st.lockTip ? 'stuck' : 'free-fallback(forced)'
  }
  console.log(`[shots] 进入游玩：screen="${st.screen}" 指针=${mode}` + (notes.length ? '；' + notes.join('；') : ''))
  return { mode, notes, st }
}

// 真实输入自检：WASD、鼠标视角、秘籍
async function inputCheck(s) {
  const out = {}
  const a = await s.status()
  if (a.api) {
    await s.keyDown('KeyW')
    await sleep(700)
    await s.keyUp('KeyW')
    await sleep(200)
    const b = await s.status()
    out.wasd = Math.hypot(b.x - a.x, b.z - a.z) > 0.2 ? 'ok' : 'no-move'
    await s.mouse_('mouseMoved', 'none', W / 2, H / 2)
    await s.look(220, 0)
    await sleep(200)
    const c = await s.status()
    out.mouseLook = Math.abs(c.yaw - b.yaw) > 0.05 ? 'ok' : 'no-turn'
    if (out.mouseLook !== 'ok') {
      // 退路：页面内合成带 movementX 的事件（游戏只读 movementX，不查 isTrusted）
      await s.ev("dispatchEvent(new MouseEvent('mousemove', { movementX: 220, movementY: 0 }))")
      await sleep(200)
      const d = await s.status()
      out.mouseLook += Math.abs(d.yaw - c.yaw) > 0.05 ? '（合成 mousemove 可转）' : '（合成也不转）'
    }
  }
  await s.type('wjznb')
  await sleep(400)
  const g = await s.status()
  out.god = g.api ? (g.god ? 'on' : 'off') : 'unknown(no api)'
  console.log(`[shots] 输入自检：WASD=${out.wasd || '?'} 鼠标视角=${out.mouseLook || '?'} 秘籍无敌=${out.god}`)
  return out
}

// ---------- tour ----------
// 每个区域给几组候选机位 [x, z, 看向x, 看向z]；取第一组镜头没被墙压近、身边没有敌人的
const ROOMS = [
  ['A-locker', [[3.2, 5.2, 8.5, 3]]],
  ['B-corridor', [[15, 4, 32, 4], [13, 4, 30, 4]]],
  ['B-corpse', [[16, 3.5, 12.3, 1.2]]],
  ['F-security', [[37, 5.5, 42, 1.5], [38, 6, 42, 1.5]]],
  ['C-womenswear', [[9.5, 11, 13, 15.5], [7, 10, 13, 15.5]]],
  ['G-fitting', [[4.5, 21.5, 1.1, 19.1], [5, 22, 1.1, 19.1]]],
  ['E-toys', [[30.5, 12, 38, 19], [28, 10, 38, 19], [29, 16, 40, 16], [33, 10, 40, 20]]],
  ['H-electrical', [[14, 26.5, 15, 31.5], [12, 26, 16, 31]]],
  ['I-loading', [[27, 28, 45, 30.5], [30, 27, 45, 30.5], [26, 30, 45, 30.5]]]
]
const CAM_OK = 1.3

async function tour(s) {
  await openPage(s, true)
  // 页面确认能打开后才清掉上一轮的编号截图（eval_* 保留）
  for (const f of readdirSync(SHOTS)) if (/^\d+_.*\.png$/.test(f)) rmSync(join(SHOTS, f))
  const gl = await report(s)
  const play = await enterPlay(s)
  await s.shot('play-start')
  const inp = await inputCheck(s)
  await sleep(500)
  await s.shot('cheat-toast')
  const perf = await frameReport(s, '更衣室游玩中')
  const api = (await s.status()).api
  const skipped = []
  const P = (js) => s.ev(`(() => { const S = __shot, A = S.api(), g = A && A.game, p = g && g.p; ${js} })()`)

  if (!api) {
    console.log('[shots] 页面没有 __dbg 或 dev 全局：只用真实输入能走到的界面')
    await s.keyDown('KeyD'); await sleep(900); await s.keyUp('KeyD')
    await s.shot('walk-input-only')
    await s.press('Tab'); await sleep(500); await s.shot('ui-inventory')
    await s.press('Escape'); await sleep(400)
    await s.press('KeyM'); await sleep(500); await s.shot('ui-map')
    await s.press('Escape'); await sleep(400)
    await s.press('Escape'); await sleep(500); await s.shot('ui-pause')
    await s.press('Escape')
    skipped.push('区域/敌人/开枪/踢击/文档/键盘/死亡/结局（无调试钩子，无法摆拍）')
    return { gl, play, inp, perf, api, skipped }
  }

  await s.ev('__shot.hook()')
  await P(`S.arm(); if (g.read && g.read.add) ['rules', 'corpse', 'guard'].forEach((id) => g.read.add(id))`)
  const place = async (x, z, lx, lz, wait = 1300) => {
    await s.ev(`__shot.place(${x}, ${z}, ${lx}, ${lz})`)
    await sleep(wait)
  }

  // 每段摆拍独立兜底：src 重构导致字段变化时记一笔，不中断整轮
  const section = async (name, fn) => {
    try {
      await fn()
    } catch (e) {
      skipped.push(name + '：' + e.message.slice(0, 160))
      console.log('[shots] 段落「' + name + '」失败：' + e.message.slice(0, 160))
      await s.mouse_('mouseReleased', 'right').catch(() => {})
      await P('if (g) g.god = true').catch(() => {})
    }
  }

  // 选机位：镜头距离（scene.dist）够远、2 米内没有醒着或休眠的敌人
  const placeGood = async (cands) => {
    let best = null
    for (const c of cands) {
      await place(...c)
      const q = await P(`return { cam: A.scene.dist ?? 9, foe: Math.min(99, ...g.enemies.filter((e) => e.state !== 'hidden' && e.state !== 'dead').map((e) => Math.hypot(e.x - p.x, e.z - p.z))) }`)
      if (!best || q.cam > best.q.cam) best = { c, q }
      if (q.cam >= CAM_OK && q.foe > 2) return q
    }
    if (best.c !== cands[cands.length - 1]) await place(...best.c)
    console.log(`[shots] 机位都不理想，取镜头最远的一组（cam=${best.q.cam.toFixed(2)} 最近敌人=${best.q.foe.toFixed(1)}m）`)
    return best.q
  }

  // 区域
  await section('区域', async () => {
  for (const [name, cands] of ROOMS) {
    await placeGood(cands)
    await s.shot('room_' + name)
  }

  })
  // 敌人
  await section('敌人', async () => {
  await place(10.2, 12.2, 11.4, 15.5)
  await s.shot('enemy_mannequins')
  await place(11.6, 13.9, 11.4, 15.5)
  await s.shot('enemy_mannequin-close')
  await place(13.6, 12.6, 13, 15.5)
  await s.shot('enemy_stalker-dormant')
  await P(`S.wakeStalker()`)
  await place(13, 9.6, 13, 15.5, 1600)
  await P(`p.yaw; S.place(p.x, p.z, g.stalker.x, g.stalker.z)`)
  await sleep(300)
  await s.shot('enemy_stalker-walk')
  await P(`Object.assign(g.stalker, { state: 'dormant', x: 13, z: 15.5, yaw: 0, t: 0 })`)

  await place(36.6, 14.5, 40, 14.5)
  await s.shot('enemy_hollow-dormant')
  await P(`const e = S.enemy('h2'); Object.assign(e, { state: 'recover', t: -60, yaw: S.yawTo(e.x, e.z, p.x, p.z) })`)
  await sleep(900)
  await s.shot('enemy_hollow-standing')

  })
  // 开枪命中
  await section('开枪命中', async () => {
  let hit = null
  for (let tryN = 0; tryN < 3 && !hit; tryN++) {
    await P(`const e = S.enemy('h2'); Object.assign(e, { state: 'recover', t: -60, x: 40, z: 14.5, hp: 99, yaw: S.yawTo(40, 14.5, p.x, p.z) }); S.place(36.6, 14.5, 40, 14.5)`)
    await sleep(500)
    await s.mouse_('mousePressed', 'right', W / 2, H / 2, 1)
    await sleep(700)
    // 镜头在右肩后面，人朝着敌人时准星并不在敌人身上：按镜头位置把准星压到它胸口，迭代几次对齐
    for (let i = 0; i < 6; i++) {
      await P(`if (A.look) { const c = A.scene.camera.position, dx = 40 - c.x, dy = 1.15 - c.y, dz = 14.5 - c.z; A.look(Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz))) }`)
      await sleep(120)
    }
    await sleep(300)
    if (tryN === 0) await s.shot('combat_aim')
    const t0 = await s.ev('performance.now()')
    await s.mouse_('mousePressed', 'left', W / 2, H / 2, 1)
    await sleep(40)
    await s.mouse_('mouseReleased', 'left', W / 2, H / 2, 1)
    await sleep(20)
    await s.shot('combat_fire' + (tryN ? '-retry' + tryN : ''))
    await sleep(140)
    const ev = await s.ev(`__shot.since(${t0})`)
    const shotEv = ev.find((e) => e.type === 'shot')
    hit = ev.find((e) => e.type === 'hit')
    await s.shot('combat_hit-reaction' + (tryN ? '-retry' + tryN : ''))
    console.log(`[shots] 开枪 #${tryN + 1}：${shotEv ? '已开火' : '没开火'}，${hit ? '命中 ' + (hit.bodyZone || hit.zone) : '未命中'}`)
    await s.mouse_('mouseReleased', 'right', W / 2, H / 2, 1)
    if (!hit) await s.look(0, 40)
  }
  if (!hit) skipped.push('开枪三次都没记录到 hit 事件')

  })
  // 踢击
  await section('踢击', async () => {
  await P(`const e = S.enemy('h2'); Object.assign(e, { state: 'kneel', t: -60, x: 40, z: 14.5, hp: 99, kx: 0, kz: 0, yaw: S.yawTo(40, 14.5, 38.7, 14.5) }); S.place(38.7, 14.5, 40, 14.5)`)
  await sleep(700)
  const pr = await P(`return g.prompt && g.prompt.kind`)
  await s.shot('combat_kick-prompt')
  const tk = await s.ev('performance.now()')
  await s.press('KeyE', 50)
  await sleep(170)
  await s.shot('combat_kick-contact')
  await sleep(450)
  await s.shot('combat_kick-after')
  const kick = (await s.ev(`__shot.since(${tk})`)).find((e) => e.type === 'kick')
  console.log(`[shots] 踢击：提示=${pr} ${kick ? '踢中 ' + kick.count + ' 个' : '没有记录到踢中'}`)
  if (!kick) skipped.push('踢击未记录到 kick 事件（提示=' + pr + '）')
  await P(`const e = S.enemy('h2'); Object.assign(e, { state: 'dormant', x: 40, z: 14.5, hp: 6, t: 0 }); g.stage = 0`)

  })
  // 界面
  await section('界面', async () => {
  await place(30, 12, 38, 19, 600)
  await s.press('Tab')
  await sleep(500)
  await s.clickSel('#screen .cell', '手枪')
  await sleep(200)
  await s.shot('ui_inventory')
  await s.clickSel('#screen .tabs i', '文档')
  await sleep(300)
  await s.shot('ui_inventory-docs')
  await s.clickSel('#screen .tabs i', '物品')
  await s.press('Escape')
  await sleep(500)
  await s.press('KeyM')
  await sleep(600)
  await s.shot('ui_map')
  await s.press('Escape')
  await sleep(500)
  await place(5, 5.4, 5, 4.3, 700)
  await s.press('KeyE')
  await sleep(700)
  const noteScreen = await s.ev('__shot.screen()')
  await s.shot('ui_note-rules')
  if (!noteScreen.includes('note')) skipped.push('守则文档没有打开（screen=' + noteScreen + '）')
  await s.press('Escape')
  await sleep(500)
  await P(`g.stage = 2; g.flags.sawCase = true`)
  await place(38, 17.7, 38, 19, 700)
  await s.press('KeyE')
  await sleep(600)
  let pad = await s.ev('__shot.screen()')
  if (pad.includes('keypad')) {
    await s.type('21')
    await sleep(200)
    await s.shot('ui_keypad')
    await s.press('Escape')
  } else skipped.push('密码盘没有打开（screen=' + pad + '）')
  await sleep(500)
  await s.press('Escape')
  await sleep(600)
  await s.shot('ui_pause')
  await s.clickSel('#screen button', '设置')
  await sleep(500)
  await s.shot('ui_settings')
  await s.clickSel('#screen .tabs i', '按键')
  await sleep(300)
  await s.shot('ui_settings-keys')
  await s.press('Escape')
  await sleep(400)
  await s.press('Escape')
  await sleep(800)
  const back = await s.status()
  if (back.screen) await s.click(W / 2, H / 2)

  })
  // 通电后的卸货口与镜头贴墙
  await section('通电后的卸货口与镜头贴墙', async () => {
  await P(`g.stage = 3; if (!g.power) S.power()`)
  await sleep(600)
  await placeGood(ROOMS.find((r) => r[0] === 'I-loading')[1])
  await s.shot('room_I-loading-powered')
  await placeGood(ROOMS.find((r) => r[0] === 'E-toys')[1])
  await s.shot('room_E-toys-powered')
  await place(0.45, 4, 8, 4)
  await s.shot('camera_wall-A-west')
  await place(20, 0.45, 20, 7)
  await s.shot('camera_wall-B-north')
  await place(25.5, 16, 10, 16)
  await s.shot('camera_wall-C-east')

  })
  // 死亡
  await section('死亡', async () => {
  await P(`g.god = false; p.invuln = 0; S.place(10, 12, 13, 15.5); g.stage = 2`)
  await sleep(400)
  await P(`g.hurt(999, 11, 13, 'hollow')`)
  await sleep(700)
  await s.shot('death_falling')
  await s.waitScreen((c) => c.includes('death'), 5000)
  await sleep(800)
  const dead = await s.ev('__shot.screen()')
  await s.shot('death_screen')
  if (!dead.includes('death')) skipped.push('死亡页没有出现（screen=' + dead + '）')

  })
  // 结局
  await section('结局', async () => {
  if (!await s.clickSel('#screen button', '回到上一次记录')) await s.clickSel('#screen button', '回到上一次打卡')
  await sleep(1200)
  const chaptered = await P('return !!g.finish')
  if (chaptered) {
    // 多章节框架：走出卸货口 → 章末收尾 → 下一章标题卡；再直接跳到最后一章触发结局
    await P(`g.stage = 6; S.place(46.7, 28, 48, 28)`)
    await sleep(300)
    await P(`if (!g.ended) g.finish()`)
    await sleep(1500)
    await s.shot('ending_ch1-exit')
    await advanceStory(s, 'chapter2')
    await sleep(1200)
    await s.shot('chapter2_play')
    const ok = await P(`return A.goto ? A.goto('ch3', 0) : false`)
    await sleep(1500)
    await advanceStory(s, 'chapter3')
    await sleep(800)
    await s.shot('chapter3_play')
    if (!ok) skipped.push('__dbg.goto(ch3) 失败')
    await P(`if (!g.ended) g.finish({ ending: 'A' })`)
    await sleep(1500)
    await advanceStory(s, 'ending')
    await s.waitScreen((c) => /results|ending/.test(c), 6000)
    await sleep(1000)
  } else {
    await P(`g.stage = 6; S.place(44.8, 30.6, 47, 30.6)`)
    await sleep(400)
    await P(`g.ended = true; g.emit('escape')`)
    await sleep(1200)
    await s.shot('ending_fade')
    await s.waitScreen((c) => c.includes('ending'), 6000)
    await sleep(1000)
  }
  const end = await s.ev('__shot.screen()')
  await s.shot('ending_screen')
  if (!/results|ending/.test(end)) skipped.push('结局页没有出现（screen=' + end + '）')

  })

  return { gl, play, inp, perf, api, skipped }
}

// ---------- 入口 ----------
async function main() {
  mkdirSync(SHOTS, { recursive: true })
  mkdirSync(TMP, { recursive: true })
  if (cmd === 'kill') {
    const pids = profilePids(PROFILE)
    killPids(pids)
    console.log(pids.length ? '已结束 ' + pids.join(',') : '没有残留进程')
    return
  }
  const browser = new Browser({ profileDir: PROFILE, soft: !!opt('soft'), width: W, height: H })
  let cleaned = false
  const cleanup = async () => {
    if (cleaned) return
    cleaned = true
    const left = await browser.close()
    if (server) server.close()
    console.log(left.length ? `[shots] 警告：仍有浏览器进程 ${left.join(',')}` : '[shots] 浏览器已关闭，无残留进程')
  }
  process.on('SIGINT', async () => { await cleanup(); process.exit(130) })
  try {
    const page = await browser.launch()
    console.log('[shots] 浏览器：' + browser.exe + (opt('soft') ? '（SwiftShader）' : '（GPU 参数）'))
    const s = new Session(page)
    await s.init()
    if (cmd === 'tour') {
      const r = await tour(s)
      if (s.reloads.length) r.skipped.push('页面在第 ' + s.reloads.join('、') + ' 张之后被重载，之后的截图作废，请在 src 稳定后重跑')
      const meta = { when: new Date().toISOString(), url: URL_, size: `${W}x${H}`, ...r, reloads: s.reloads, files: s.files, errors: s.errors, console: s.console.slice(0, 50) }
      writeFileSync(join(SHOTS, 'tour.json'), JSON.stringify(meta, null, 2))
      console.log(`[shots] 完成 ${s.files.length} 张；未完成：${r.skipped.join('；') || '无'}；页面异常 ${s.errors.length} 条（见 .shots/tour.json）`)
    } else if (cmd === 'probe') {
      await openPage(s)
      await report(s)
      await frameReport(s, '启动页')
      await enterPlay(s, false)
      await inputCheck(s)
      await frameReport(s, '游玩中')
      console.log('[shots] 状态 ' + JSON.stringify(await s.status()))
      if (s.errors.length) console.log('[shots] 页面异常：\n  ' + s.errors.join('\n  '))
    } else if (cmd === 'eval') {
      const js = argv[1]
      if (!js || js.startsWith('--')) throw new Error('用法：node tools/shots.mjs eval "<js>" [--shot 名字] [--play] [--wait ms]')
      await openPage(s)
      await report(s)
      if (opt('play')) await enterPlay(s, false)
      const body = /\breturn\b|;|\n/.test(js) ? js : `return (${js})`
      const val = await s.ev(`(async () => { const S = __shot, A = S.api(), g = A && A.game, p = g && g.p; ${body} })()`)
      console.log('[shots] 返回值：' + JSON.stringify(val, null, 2))
      await sleep(Number(opt('wait', 500)))
      const name = opt('shot', null)
      s.prefix = 'eval'
      if (name) await s.shot(String(name))
      if (s.errors.length) console.log('[shots] 页面异常：\n  ' + s.errors.join('\n  '))
    } else if (cmd === 'run') {
      const file = argv[1]
      if (!file || file.startsWith('--')) throw new Error('用法：node tools/shots.mjs run <脚本.mjs> [--clean] [--snap --port n] [--profile 名字]')
      const mod = await import(pathToFileURL(resolve(file)).href)
      await openPage(s, !!opt('clean'))
      await report(s)
      s.prefix = String(opt('prefix', 'flow'))
      const P = (js) => s.ev(`(async () => { const S = __shot, A = S.api(), g = A && A.game, p = g && g.p; ${js} })()`)
      await mod.default({ s, P, sleep, W, H, url: URL_ })
      if (s.reloads.length) console.log('[shots] 警告：页面中途被重载过，之后的结果不可信')
      if (s.errors.length) console.log('[shots] 页面异常：\n  ' + s.errors.join('\n  '))
      if (s.console.length) console.log('[shots] 控制台 warning / error：\n  ' + s.console.slice(0, 30).join('\n  '))
      console.log(`[shots] 完成 ${s.files.length} 张，页面异常 ${s.errors.length} 条`)
    } else {
      throw new Error('未知命令 ' + cmd + '（tour | eval | probe | run | kill）')
    }
  } catch (e) {
    console.error('[shots] 失败：' + (e && e.message))
    process.exitCode = 1
  } finally {
    await cleanup()
  }
}

main()
