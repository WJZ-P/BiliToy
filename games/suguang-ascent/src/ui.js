// 界面层：启动页、标题、设置、暂停、结算与 HUD。全部是 DOM，叠在画布之上。
import { ACTIONS, keyName } from './store.js'

const SCHEMA = [
  ['操作', [
    ['sens', '视角灵敏度', 'range', 0.2, 3, 0.05],
    ['invertY', '反转 Y 轴', 'toggle'],
    ['autoSprint', '始终疾跑（按住疾跑键改为步行）', 'toggle'],
    ['fov', '视野 FOV', 'range', 60, 100, 1],
    ['fovFx', '速度感镜头（FOV 拉伸与色散）', 'toggle'],
    ['bob', '镜头晃动', 'toggle'],
    ['shake', '屏幕震动', 'toggle']
  ]],
  ['画面', [
    ['quality', '画质', 'choice', [['low', '流畅'], ['mid', '均衡'], ['high', '精致']]],
    ['scale', '渲染分辨率', 'range', 0.5, 1, 0.05],
    ['bloom', '泛光', 'toggle'],
    ['speedLines', '速度线', 'toggle'],
    ['showTimer', '显示计时与统计', 'toggle'],
    ['showSpeed', '显示速度', 'toggle']
  ]],
  ['声音', [
    ['master', '主音量', 'range', 0, 1, 0.01],
    ['music', '音乐', 'range', 0, 1, 0.01],
    ['sfx', '音效', 'range', 0, 1, 0.01]
  ]],
  ['按键', null]
]

const h = (tag, cls, html) => {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (html !== undefined) e.innerHTML = html
  return e
}

export const fmtTime = (t) => {
  const m = Math.floor(t / 60)
  const s = t - m * 60
  return `${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`
}

export class UI {
  constructor(root, store, input, hooks) {
    this.root = root
    this.store = store
    this.input = input
    this.hooks = hooks
    this.screen = null
    this.back = null
    this.tab = 0
    root.innerHTML = `
      <canvas id="lines"></canvas>
      <div id="fade"></div>
      <div id="hud" hidden>
        <div class="cross"></div>
        <div class="hud-tl"><b id="hZone"></b><span id="hHeight"></span></div>
        <div class="hud-tr"><span id="hTime"></span><span id="hStats"></span><span id="hSpeed"></span></div>
        <div class="meter"><i id="hFill"></i><div id="hTicks"></div><em id="hMark"></em></div>
        <div id="wind" hidden><i></i><span>阵风</span></div>
        <div id="card"></div>
        <div id="toast"></div>
        <div id="hint"></div>
        <div id="sub"></div>
        <div id="lockTip" hidden>点击画面以继续</div>
      </div>
      <div id="screen"></div>`
    this.$ = (id) => root.querySelector('#' + id)
    this.lines = this.$('lines')
    this.lctx = this.lines.getContext('2d')
    this.subQ = []
    this.subT = 0
    root.addEventListener('mouseover', (e) => {
      if (e.target.closest('button,.seg i,.tabs i') && e.target !== this.lastHover) {
        this.lastHover = e.target
        hooks.sound('hover')
      }
    })
  }

  // ---------- 屏幕 ----------
  show(name, data) {
    this.screen = name
    this.back = null
    const s = this.$('screen')
    s.className = name ? 'on ' + name : ''
    s.innerHTML = ''
    if (!name) return
    this[name](s, data)
  }

  menu(parent, items) {
    const m = h('div', 'menu')
    for (const [label, fn, cls] of items) {
      if (!label) continue
      const b = h('button', cls || '', label)
      b.addEventListener('click', () => {
        this.hooks.sound(cls === 'ghost' ? 'back' : 'click')
        fn()
      })
      m.appendChild(b)
    }
    parent.appendChild(m)
    return m
  }

  boot(s) {
    s.appendChild(h('div', 'bootbox', `
      <div class="logo-sm">溯光</div>
      <p>建议佩戴耳机 · 键鼠体验最佳</p>
      <button id="bootBtn">点击开始</button>
      <small>本作所有画面与声音均为程序实时生成</small>`))
    s.querySelector('#bootBtn').addEventListener('click', () => this.hooks.boot())
  }

  title(s) {
    const st = this.store
    const box = h('div', 'titlebox', `
      <div class="kicker">CHAPTER ONE</div>
      <h1>溯光</h1>
      <div class="subtitle">第一章 · 深井</div>`)
    s.appendChild(box)
    const p = st.progress
    this.menu(box, [
      p && p.cp > 0 ? [`继续攀登 <small>检查点 ${p.cp} · ${fmtTime(p.time)}</small>`, () => this.hooks.start(true)] : [],
      ['从井底开始', () => this.hooks.start(false)],
      ['设置', () => this.openSettings('title')],
      ['制作说明', () => this.show('credits')]
    ])
    if (st.best) box.appendChild(h('div', 'best', `最佳纪录 <b>${fmtTime(st.best.time)}</b> · 评级 <b>${st.best.rank}</b> · 光屑 ${st.best.orbs}/${st.best.orbTotal}`))
    s.appendChild(h('div', 'foot', 'WASD 移动 · 鼠标视角 · 空格 跳 · Shift 疾跑 · C / 右键 滑铲 · Esc 暂停'))
  }

  credits(s) {
    const box = h('div', 'panel', `
      <h2>制作说明</h2>
      <p>《溯光》第一章「深井」。你是第 7 号信使，在井底沉睡了三百年，背包里还有一封没有送到的信——收件地址：天空。</p>
      <p>沉水区 → 锅炉廊 → 霓虹街 → 风口 → 云上。一路向上，越高越难。</p>
      <p>画面由 Three.js 实时渲染，贴图由 Canvas 程序绘制；配乐与全部音效由 Web Audio 实时合成，不含任何外部素材。</p>
      <p class="dim">进度、设置与最佳成绩只保存在本机浏览器。</p>`)
    s.appendChild(box)
    this.menu(box, [['返回', () => this.show('title'), 'ghost']])
    this.back = () => this.show('title')
  }

  pause(s) {
    const box = h('div', 'panel narrow', '<h2>已暂停</h2>')
    s.appendChild(box)
    this.menu(box, [
      ['继续', () => this.hooks.resume()],
      ['回到检查点', () => this.hooks.restartCp()],
      ['设置', () => this.openSettings('pause')],
      ['返回标题', () => this.hooks.toTitle(), 'ghost']
    ])
    this.back = () => this.hooks.resume()
  }

  results(s, d) {
    const box = h('div', 'panel results', `
      <div class="kicker">CHAPTER ONE COMPLETE</div>
      <h2>信已送达</h2>
      <div class="rank r${d.rank}">${d.rank}</div>
      <div class="grid">
        <span>用时</span><b>${fmtTime(d.time)}${d.newBest ? ' <em>新纪录</em>' : ''}</b>
        <span>坠落</span><b>${d.falls} 次</b>
        <span>光屑</span><b>${d.orbs} / ${d.orbTotal}</b>
        <span>攀升</span><b>${d.height.toFixed(0)} m</b>
      </div>
      <p class="dim">第二章 · 敬请期待</p>`)
    s.appendChild(box)
    this.menu(box, [
      ['再爬一次', () => this.hooks.start(false)],
      ['返回标题', () => this.hooks.toTitle(), 'ghost']
    ])
    this.back = null
  }

  openSettings(from) {
    this.settingsFrom = from
    this.show('settings')
  }

  settings(s) {
    const st = this.store.settings
    const box = h('div', 'panel wide', '<h2>设置</h2>')
    const tabs = h('div', 'tabs')
    const body = h('div', 'rows')
    SCHEMA.forEach(([name], i) => {
      const t = h('i', i === this.tab ? 'on' : '', name)
      t.addEventListener('click', () => {
        this.tab = i
        this.hooks.sound('click')
        this.show('settings')
      })
      tabs.appendChild(t)
    })
    box.append(tabs, body)
    const rows = SCHEMA[this.tab][1]
    const changed = (key) => {
      this.store.save()
      this.hooks.changed(key)
    }
    if (rows) {
      for (const [key, label, type, a, b, step] of rows) {
        const row = h('label', 'row', `<span>${label}</span>`)
        if (type === 'range') {
          const val = h('output', '', '')
          const inp = h('input')
          Object.assign(inp, { type: 'range', min: a, max: b, step, value: st[key] })
          const fmt = () => { val.textContent = b <= 1 && a < 0.6 ? Math.round(st[key] * 100) + '%' : Number(st[key]).toFixed(step < 1 ? 2 : 0) }
          inp.addEventListener('input', () => {
            st[key] = Number(inp.value)
            fmt()
            changed(key)
          })
          fmt()
          row.append(inp, val)
        } else if (type === 'toggle') {
          const btn = h('button', 'tog' + (st[key] ? ' on' : ''), st[key] ? '开' : '关')
          btn.addEventListener('click', (e) => {
            e.preventDefault()
            st[key] = !st[key]
            btn.className = 'tog' + (st[key] ? ' on' : '')
            btn.textContent = st[key] ? '开' : '关'
            this.hooks.sound('click')
            changed(key)
          })
          row.append(btn)
        } else {
          const seg = h('div', 'seg')
          for (const [v, text] of a) {
            const o = h('i', st[key] === v ? 'on' : '', text)
            o.addEventListener('click', () => {
              st[key] = v
              seg.querySelectorAll('i').forEach((x) => x.classList.toggle('on', x === o))
              this.hooks.sound('click')
              changed(key)
            })
            seg.appendChild(o)
          }
          row.append(seg)
        }
        body.appendChild(row)
      }
    } else {
      for (const [act, label] of ACTIONS) {
        const row = h('div', 'row', `<span>${label}</span>`)
        const btn = h('button', 'key', keyName(st.keys[act]))
        btn.addEventListener('click', () => {
          btn.textContent = '按下新按键…'
          btn.classList.add('on')
          this.input.capture = (code) => {
            if (code) {
              for (const k in st.keys) if (st.keys[k] === code && k !== act) st.keys[k] = st.keys[act]
              st.keys[act] = code
              changed('keys')
            }
            this.show('settings')
          }
        })
        row.append(btn)
        body.appendChild(row)
      }
      body.appendChild(h('p', 'dim', '滑铲同时固定支持鼠标右键。Esc 取消改键。为避免误触浏览器快捷键，不建议绑定 Ctrl。'))
    }
    s.appendChild(box)
    const close = () => this.settingsFrom === 'pause' ? this.show('pause') : this.show('title')
    this.menu(box, [
      ['恢复默认', () => {
        this.store.resetSettings()
        this.hooks.changed('all')
        this.show('settings')
      }, 'ghost'],
      ['完成', close]
    ]).classList.add('hrow')
    this.back = close
  }

  // ---------- HUD ----------
  hud(on) {
    this.$('hud').hidden = !on
  }

  setupMeter(level) {
    const ticks = this.$('hTicks')
    ticks.innerHTML = ''
    for (const z of level.zones.slice(1)) {
      const t = h('s')
      t.style.bottom = (z.y0 / level.height * 100) + '%'
      ticks.appendChild(t)
    }
  }

  updateHud(d) {
    const st = this.store.settings
    this.$('hZone').textContent = d.zoneName
    this.$('hHeight').textContent = `${Math.max(0, d.y).toFixed(0)} m`
    const k = Math.max(0, Math.min(1, d.y / d.height))
    this.$('hFill').style.height = (d.cpY / d.height * 100) + '%'
    this.$('hMark').style.bottom = (k * 100) + '%'
    this.$('hTime').textContent = st.showTimer ? fmtTime(d.time) : ''
    this.$('hStats').textContent = st.showTimer ? `光屑 ${d.orbs}/${d.orbTotal} · 坠落 ${d.falls}` : ''
    this.$('hSpeed').textContent = st.showSpeed ? `${d.speed.toFixed(1)} m/s` : ''
    const w = this.$('wind')
    w.hidden = d.wind === 'calm'
    if (!w.hidden) {
      w.className = d.wind
      w.firstElementChild.style.transform = `rotate(${d.windAngle}rad)`
    }
    this.$('lockTip').hidden = d.locked
  }

  card(title, sub) {
    const c = this.$('card')
    c.innerHTML = `<small>${sub}</small><b>${title}</b>`
    c.classList.remove('on')
    void c.offsetWidth
    c.classList.add('on')
  }

  toast(text) {
    const c = this.$('toast')
    c.textContent = text
    c.classList.remove('on')
    void c.offsetWidth
    c.classList.add('on')
  }

  hint(html) {
    const c = this.$('hint')
    if (html) c.innerHTML = html
    c.classList.toggle('on', !!html)
  }

  say(lines) {
    this.subQ.push(...lines)
  }

  clearSay() {
    this.subQ.length = 0
    this.subT = 0
    this.$('sub').classList.remove('on')
  }

  fade(color, alpha) {
    const f = this.$('fade')
    f.style.background = color
    f.style.opacity = alpha
  }

  tick(dt) {
    const sub = this.$('sub')
    this.subT -= dt
    if (this.subT <= 0) {
      if (this.subQ.length) {
        const line = this.subQ.shift()
        sub.textContent = line
        sub.classList.add('on')
        this.subT = 1.6 + line.length * 0.13
      } else sub.classList.remove('on')
    }
  }

  // 速度线：低分辨率画布上的放射短线
  speedLines(k, w, hgt) {
    const c = this.lines
    const g = this.lctx
    const W = 480
    const H = Math.round(480 * hgt / w)
    if (c.width !== W || c.height !== H) {
      c.width = W
      c.height = H
    }
    g.clearRect(0, 0, W, H)
    if (k < 0.03) return
    g.strokeStyle = `rgba(255,255,255,${0.1 + k * 0.22})`
    g.lineWidth = 1
    g.beginPath()
    const n = Math.floor(10 + k * 34)
    const R0 = Math.hypot(W, H) / 2
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283
      const r0 = R0 * (0.55 + Math.random() * 0.4)
      const r1 = r0 + 10 + Math.random() * 50 * k
      g.moveTo(W / 2 + Math.cos(a) * r0, H / 2 + Math.sin(a) * r0)
      g.lineTo(W / 2 + Math.cos(a) * r1, H / 2 + Math.sin(a) * r1)
    }
    g.stroke()
  }
}
