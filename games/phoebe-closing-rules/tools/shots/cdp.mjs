// 本机 Edge/Chrome 的无头启动与最小 CDP 客户端（Node 内置 WebSocket，无第三方依赖）。
import { spawn, execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const CANDIDATES = [
  process.env.SHOTS_BROWSER,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  (process.env.LOCALAPPDATA || '') + '/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'
]

export function findBrowser() {
  const hit = CANDIDATES.find((p) => p && existsSync(p))
  if (!hit) throw new Error('找不到 Chrome 或 Edge；可用环境变量 SHOTS_BROWSER 指定路径')
  return hit
}

// 列出用这个 profile 目录启动的浏览器进程（含 GPU/渲染子进程）
export function profilePids(profileDir) {
  const needle = profileDir.replace(/\//g, '\\').toLowerCase()
  try {
    const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      "Get-CimInstance Win32_Process -Filter \"Name='msedge.exe' or Name='chrome.exe'\" | ForEach-Object { \"$($_.ProcessId)`t$($_.CommandLine)\" }"],
    { encoding: 'utf8', windowsHide: true })
    return out.split(/\r?\n/).filter((l) => l.toLowerCase().includes(needle)).map((l) => Number(l.split('\t')[0])).filter(Boolean)
  } catch {
    return []
  }
}

export function killPids(pids) {
  for (const pid of pids) {
    try { execFileSync('taskkill', ['/F', '/T', '/PID', String(pid)], { stdio: 'ignore', windowsHide: true }) } catch {}
  }
}

export class Browser {
  constructor({ profileDir, soft = false, width = 1280, height = 720 }) {
    this.profileDir = profileDir
    this.soft = soft
    this.width = width
    this.height = height
  }

  async launch() {
    // 同一时刻只留一个实例：先清掉上次没关干净的同 profile 进程
    const stale = profilePids(this.profileDir)
    if (stale.length) {
      console.log(`[shots] 清理上次残留的浏览器进程 ${stale.join(',')}`)
      killPids(stale)
      await sleep(800)
    }
    mkdirSync(this.profileDir, { recursive: true })
    const portFile = join(this.profileDir, 'DevToolsActivePort')
    rmSync(portFile, { force: true })
    const gpu = this.soft
      ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
      : ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11', '--enable-gpu-rasterization']
    const args = [
      '--headless=new', ...gpu,
      '--remote-debugging-port=0', `--user-data-dir=${this.profileDir}`,
      '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync',
      '--no-proxy-server', '--mute-audio', '--autoplay-policy=no-user-gesture-required',
      '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
      `--window-size=${this.width},${this.height}`, '--hide-scrollbars', 'about:blank'
    ]
    this.exe = findBrowser()
    this.proc = spawn(this.exe, args, { stdio: 'ignore', windowsHide: true })
    let port = 0
    for (let i = 0; i < 100 && !port; i++) {
      await sleep(150)
      if (existsSync(portFile)) port = Number(readFileSync(portFile, 'utf8').split(/\r?\n/)[0]) || 0
    }
    if (!port) throw new Error('浏览器没有在 15 秒内打开调试端口')
    this.port = port
    const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
    const page = list.find((t) => t.type === 'page')
    this.page = new CDP(page.webSocketDebuggerUrl)
    await this.page.open()
    return this.page
  }

  async close() {
    try {
      if (this.page) {
        const v = await fetch(`http://127.0.0.1:${this.port}/json/version`).then((r) => r.json())
        const b = new CDP(v.webSocketDebuggerUrl)
        await b.open()
        await Promise.race([b.send('Browser.close'), sleep(2000)])
        b.close()
      }
    } catch {}
    this.page?.close()
    for (let i = 0; i < 20; i++) {
      if (!profilePids(this.profileDir).length) break
      await sleep(250)
    }
    if (this.proc && this.proc.exitCode === null) try { this.proc.kill() } catch {}
    // 再复查两次：子进程偶尔比主进程晚退出
    for (let i = 0; i < 2; i++) {
      const left = profilePids(this.profileDir)
      if (left.length) killPids(left)
      await sleep(1200)
    }
    return profilePids(this.profileDir)
  }
}

export class CDP {
  constructor(url) {
    this.url = url
    this.id = 0
    this.wait = new Map()
    this.handlers = new Map()
  }

  open() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.url)
      this.ws.onopen = () => resolve()
      this.ws.onerror = (e) => reject(new Error('CDP 连接失败 ' + (e.message || '')))
      this.ws.onmessage = (m) => {
        const msg = JSON.parse(m.data)
        if (msg.id && this.wait.has(msg.id)) {
          const { res, rej } = this.wait.get(msg.id)
          this.wait.delete(msg.id)
          if (msg.error) rej(new Error(msg.error.message))
          else res(msg.result)
        } else if (msg.method) {
          for (const fn of this.handlers.get(msg.method) || []) fn(msg.params)
        }
      }
    })
  }

  on(method, fn) {
    if (!this.handlers.has(method)) this.handlers.set(method, [])
    this.handlers.get(method).push(fn)
  }

  send(method, params = {}) {
    const id = ++this.id
    this.ws.send(JSON.stringify({ id, method, params }))
    return new Promise((res, rej) => this.wait.set(id, { res, rej }))
  }

  close() {
    try { this.ws.close() } catch {}
  }
}
