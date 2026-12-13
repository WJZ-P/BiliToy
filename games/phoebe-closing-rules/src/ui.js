// 界面层：启动、标题、章节选择、标题卡、过场、暂停、设置、文档、密码盘、背包、地图、死亡与结算，以及游玩 HUD。
// 只读「当前章节」和注册表，不认识任何具体章节。
import { ACTIONS, keyName } from './store.js'
import { bounds } from './map.js'
import { WEAPONS, AMMO, KINDS } from './registry.js'
import { CHAPTERS, getChapter } from './chapters/index.js'

const SCHEMA = [
  ['操作', [
    ['sens', '视角灵敏度', 'range', 0.2, 3, 0.05],
    ['invertY', '反转 Y 轴', 'toggle'],
    ['fov', '视野 FOV', 'range', 50, 80, 1],
    ['shake', '镜头震动', 'toggle']
  ]],
  ['画面', [
    ['quality', '画质（影响阴影精度）', 'choice', [['low', '流畅'], ['mid', '均衡'], ['high', '精致']]],
    ['scale', '渲染分辨率', 'range', 0.5, 1, 0.05],
    ['grain', '胶片颗粒', 'toggle']
  ]],
  ['声音', [
    ['master', '主音量', 'range', 0, 1, 0.01],
    ['music', '配乐与环境', 'range', 0, 1, 0.01],
    ['sfx', '音效', 'range', 0, 1, 0.01],
    // 调到 0 就是只看字幕：字幕本来就和语音同时出，不需要另一个开关
    ['voice', '语音（0% 为只看字幕）', 'range', 0, 1, 0.01]
  ]],
  ['按键', null]
]

const h = (tag, cls, html) => {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (html !== undefined) e.innerHTML = html
  return e
}

// 小地图半径（米）：圈里看得到菲比周围这么远
const MINI_R = 14
const DEG = 180 / Math.PI
const f1 = (v) => Math.round(v * 100) / 100

// 当前目标在地图上的位置：目标可以是物件，也可以是门
function goalPos(g) {
  const target = g.objectiveTarget()
  const goal = target && (g.thing(target) || g.doors[target])
  if (!goal) return null
  return {
    x: goal.x ?? (goal.axis === 'x' ? goal.at : goal.pos),
    z: goal.z ?? (goal.axis === 'x' ? goal.pos : goal.at)
  }
}

const write = (node, value) => {
  if (node.textContent !== value) node.textContent = value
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
    this.subQ = []
    this.subT = 0
    root.innerHTML = `
      <div id="fade"></div>
      <div id="hud" hidden>
        <div id="cross"><i></i><i></i><i></i><i></i></div>
        <div id="impact"></div>
        <div id="mini"><svg viewBox="${-MINI_R} ${-MINI_R} ${MINI_R * 2} ${MINI_R * 2}"><g id="miniWorld"></g><circle id="miniRing" r="1.1"/><polygon id="miniPin" points="0,-1.2 0.9,0.7 -0.9,0.7"/><polygon id="miniMe" points="0,-1.15 0.78,0.9 0,0.45 -0.78,0.9"/></svg></div>
        <div id="objective"><small><span id="objHead"></span><em id="objMap"></em></small><p id="objText"></p></div>
        <div id="room"></div>
        <div class="status">
          <div class="ecg"><i id="hp"></i></div>
          <div class="stam"><i id="stam"></i></div>
          <span id="bands"></span>
        </div>
        <div id="ammo"><small id="weaponState"></small><em id="weaponName"></em><b id="mag"></b><span id="reserve"></span><i id="reloadBar" hidden></i></div>
        <div id="prompt"><kbd></kbd><span></span></div>
        <div id="hoist" hidden><i></i><span>按住</span></div>
        <div id="boss" hidden><small><b>店长</b><span></span></small><div class="bar"><i></i><u></u><u></u></div></div>
        <div id="notice" hidden><b></b><i></i></div>
        <div id="toast"></div>
        <div id="sub"></div>
        <div id="lockTip" hidden>点击画面以继续</div>
      </div>
      <div id="screen"></div>`
    const hudNodes = Object.fromEntries([...root.querySelectorAll('[id]')].map((node) => [node.id, node]))
    this.$ = (id) => hudNodes[id]
    root.addEventListener('mouseover', (e) => {
      const b = e.target.closest('button,.seg i,.tabs i')
      if (b && b !== this.lastHover) {
        this.lastHover = b
        hooks.sound('hover')
      }
    })
  }

  show(name, data) {
    this.screen = name
    this.back = null
    this.padKey = null
    this.$('hud').classList.toggle('covered', !!name)
    const s = this.$('screen')
    s.className = name ? 'on ' + name : ''
    s.style.backgroundImage = ''
    s.innerHTML = ''
    if (name) this[name](s, data)
  }

  menu(parent, items, cls = '') {
    const m = h('div', 'menu ' + cls)
    for (const [label, fn, kind] of items) {
      if (!label) continue
      const b = h('button', kind || '', label)
      b.addEventListener('click', () => {
        this.hooks.sound(kind === 'ghost' ? 'back' : 'click')
        fn()
      })
      m.appendChild(b)
    }
    parent.appendChild(m)
    return m
  }

  boot(s) {
    // 没有做触屏操作：手机 / 平板进来先说清楚，但不拦着
    const touch = this.hooks.touch && this.hooks.touch()
    s.appendChild(h('div', 'bootbox', `
      ${touch ? '<p class="mobile">这个游戏需要键盘和鼠标<br>请用电脑打开</p>' : ''}
      <p class="warn">本作包含惊吓、黑暗与闪烁画面</p>
      <p>请佩戴耳机 · 调暗房间的灯</p>
      <button id="bootBtn">${touch ? '仍然进入' : '进入百货'}</button>`))
    s.querySelector('#bootBtn').addEventListener('click', () => this.hooks.boot())
  }

  title(s) {
    const box = h('div', 'titlebox', `
      <div class="kicker">白鲸百货 · 夜班</div>
      <h1>闭店守则</h1>
      <div class="subtitle">${this.store.progress.voice === 'phoebe' ? '今晚的播音：菲比' : '菲比 · 第一夜'}</div>`)
    s.appendChild(box)
    // 有封面图（public/cover.jpg）就铺在标题画面后面
    const cover = () => {
      if (this.screen === 'title') s.style.backgroundImage = 'linear-gradient(90deg, rgba(0,0,0,.9) 0%, rgba(0,0,0,.45) 42%, rgba(0,0,0,0) 72%), url(./cover.jpg)'
    }
    if (this.hasCover) cover()
    else if (this.hasCover === undefined) {
      this.hasCover = false
      const img = new Image()
      img.onload = () => {
        this.hasCover = true
        cover()
      }
      img.src = './cover.jpg'
    }
    const sv = this.store.save
    const pg = this.store.progress
    const at = sv && CHAPTERS.find((c) => c.id === sv.chapter)
    this.menu(box, [
      sv ? [`继续 <small>${at ? at.kicker + ' · ' : ''}上一次记录</small>`, () => this.hooks.start(true)] : [],
      ['新游戏', () => this.hooks.start(false)],
      pg.unlocked.length > 1 ? ['章节选择', () => this.show('chapters')] : [],
      pg.endings.length ? [`回到最后的选择 <small>${pg.endings.length < 2 ? '还有另一个结局' : '店长倒下以后'}</small>`, () => this.hooks.choice()] : [],
      ['设置', () => this.openSettings('title')],
      ['说明', () => this.show('about')]
    ])
    const last = CHAPTERS.filter((c) => pg.unlocked.includes(c.id)).pop()
    const done = pg.endings.length ? '已到达结局 ' + [...pg.endings].sort().join(' / ') : pg.unlocked.length > 1 ? '已抵达 ' + last.kicker + '「' + last.title + '」' : ''
    if (done) box.appendChild(h('div', 'best', done))
    s.appendChild(h('div', 'foot', '本机自动记录进度　·　可在设置中查看操作'))
  }

  // 章节选择：到过的章节可以直接进，装备沿用上一次走到那里时的样子
  chapters(s) {
    const pg = this.store.progress
    const box = h('div', 'panel narrow', '<h2>章节</h2>')
    s.appendChild(box)
    this.menu(box, CHAPTERS.map((c) => pg.unlocked.includes(c.id)
      ? [`${c.kicker}　${c.title}`, () => this.hooks.chapter(c.id)]
      : [`${c.kicker}　——`, () => {}, 'ghost locked']))
    box.appendChild(h('p', 'dim', '从章节开头进入；生命、弹药和武器沿用上一次抵达那一章时的状态。'))
    this.menu(box, [['返回', () => this.show('title'), 'ghost']])
    this.back = () => this.show('title')
  }

  // 章间标题卡：停几秒自己走，也可以点一下跳过。d: { kicker, title, sub, done }
  card(s, d) {
    const box = h('div', 'cardbox', `
      <div class="kicker">${d.kicker || ''}</div>
      <h1>${d.title}</h1>
      <div class="subtitle">${d.sub || ''}</div>`)
    s.appendChild(box)
    let over = false
    let timer = 0
    const go = () => {
      if (over) return
      over = true
      clearTimeout(timer)
      this.advance = null
      d.done()
    }
    // 标题卡盖着的头一两帧正在换场景（重建几何、编译着色器），慢的机器上要卡一两秒。
    // 淡入和计时从这两帧之后才开始，免得标题卡被卡顿吃掉，一闪就进了游戏。
    box.style.animationPlayState = 'paused'
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (over) return
      box.style.animationPlayState = ''
      timer = setTimeout(go, 3400)
    }))
    box.addEventListener('click', go)
    this.advance = go
    this.back = go
  }

  about(s) {
    const box = h('div', 'panel', `
      <h2>说明</h2>
      <p>菲比来白鲸百货找一位没能交班的保安。更衣室的长凳上放着一份《夜班守则》。</p>
      <p>右键举枪，左键射击。贴近跪地或捂住头的空壳，按 ${keyName(this.store.settings.keys.interact)} 踢开。</p>
      <p>模特不会动——只要你一直看着它。</p>
      <p class="dim">配乐与音效实时合成，语音为 AI 合成。进度只保存在本机浏览器。</p>`)
    s.appendChild(box)
    this.menu(box, [['返回', () => this.show('title'), 'ghost']])
    this.back = () => this.show('title')
  }

  pause(s) {
    const box = h('div', 'panel narrow', '<h2>暂停</h2>')
    s.appendChild(box)
    this.menu(box, [
      ['继续', () => this.hooks.resume()],
      ['背包', () => this.show('inventory', 'pause')],
      ['设置', () => this.openSettings('pause')],
      ['回到上一次记录', () => this.hooks.retry()],
      ['返回标题', () => this.hooks.toTitle(), 'ghost']
    ])
    this.back = () => this.hooks.resume()
  }

  // data: 文档 id（当前章节），或背包里点开的 { id, ch, from }
  note(s, data) {
    const g = this.hooks.game()
    const n = getChapter((typeof data !== 'string' && data.ch) || g.ch.id).notes[typeof data === 'string' ? data : data.id]
    const box = h('div', 'paper', `<h3>${n.title}</h3>${n.body.map((l) => `<p>${l}</p>`).join('')}`)
    s.appendChild(box)
    const fromBag = typeof data !== 'string'
    const close = () => fromBag ? this.show('inventory', data.from) : this.hooks.resume()
    this.menu(box, [[fromBag ? '收进档案' : '放下', close, 'ghost']])
    this.back = close
  }

  // 过场文字：逐句打字，点击或按键继续。d: { lines: [[说话人, 台词]…], done }
  story(s, d) {
    const lines = d.lines
    const box = h('div', 'introbox', '<div class="who"></div><p class="line"></p><div class="hint">点击 / 空格 继续　·　Esc 跳过</div>')
    s.appendChild(box)
    const who = box.querySelector('.who')
    const line = box.querySelector('.line')
    let i = -1
    let full = ''
    let shown = 0
    let over = false
    const finish = () => {
      if (over) return
      over = true
      clearInterval(timer)
      this.advance = null
      // 跳过或走完时把还在说的那句停掉，别让留言盖住标题卡
      this.hooks.storyLine?.(null)
      d.done()
    }
    const next = () => {
      if (shown < full.length) {
        shown = full.length
        line.textContent = full
        return
      }
      if (++i >= lines.length) return finish()
      // 第三项是可选的语音 id：[说话人, 台词, 语音 id]
      this.hooks.storyLine?.(lines[i])
      who.textContent = lines[i][0]
      who.className = 'who ' + (lines[i][0] === '菲比' ? 'me' : 'other')
      full = lines[i][1]
      shown = 0
      line.textContent = ''
      line.className = 'line' + (lines[i][0] ? '' : ' narr')
      this.hooks.sound('key')
    }
    const timer = setInterval(() => {
      if (this.screen !== 'story' || over) return clearInterval(timer)
      if (shown < full.length) line.textContent = full.slice(0, ++shown)
    }, 34)
    box.addEventListener('click', next)
    this.advance = next
    next()
    this.back = finish
  }

  // 背包：物品格子 + 已读文档
  inventory(s, from) {
    const g = this.hooks.game()
    const p = g.p
    const box = h('div', 'panel wide', '<h2>背包</h2>')
    const tabs = h('div', 'tabs')
    ;['物品', '文档'].forEach((name, i) => {
      const t = h('i', i === (this.invTab || 0) ? 'on' : '', name)
      t.addEventListener('click', () => {
        this.invTab = i
        this.hooks.sound('click')
        this.show('inventory', from)
      })
      tabs.appendChild(t)
    })
    box.appendChild(tabs)
    const close = () => from === 'pause' ? this.show('pause') : this.hooks.resume()
    if (!this.invTab) {
      const guns = g.weaponList().map((id) => WEAPONS[id])
      // 钥匙类物品的说明在各章节的 items 表里；跨章带过来的要去原来那一章找
      const meta = (id) => g.ch.items?.[id] || CHAPTERS.map((c) => getChapter(c.id)?.items?.[id]).find(Boolean) || { glyph: '物', name: id, desc: '' }
      const items = [
        ['灯', '手电', '替班时发的警用手电。电池够撑一晚——大概。'],
        ...guns.map((W) => [W.glyph, `${W.name}　${g.god ? '∞' : p.weapons[W.id].mag} / ${W.mag}`, W.desc]),
        ...Object.keys(AMMO).filter((k) => p.ammo[k] > 0 && guns.some((W) => W.ammo === k)).map((k) => [AMMO[k].glyph, `${AMMO[k].name} × ${p.ammo[k]}`, AMMO[k].desc]),
        p.bands > 0 && ['药', `急救绷带 × ${p.bands}`, '包扎需要一点时间，期间只能慢慢走。', 'band'],
        ...Object.keys(p.items).filter((id) => p.items[id]).map((id) => [meta(id).glyph, meta(id).name, meta(id).desc])
      ].filter(Boolean)
      const grid = h('div', 'bag')
      const desc = h('p', 'dim bagdesc', '点选物品查看说明。')
      for (const [glyph, name, text, use] of items) {
        const cell = h('button', 'cell', `<b>${glyph}</b><span>${name}</span>`)
        cell.addEventListener('click', () => {
          this.hooks.sound('click')
          grid.querySelectorAll('.cell').forEach((x) => x.classList.toggle('on', x === cell))
          desc.textContent = text
          if (use === 'band' && p.hp < 100) {
            const b = h('button', 'usebtn', '使用')
            b.addEventListener('click', () => this.hooks.useBand())
            desc.appendChild(b)
          }
        })
        grid.appendChild(cell)
      }
      for (let i = items.length; i < 12; i++) grid.appendChild(h('div', 'cell empty'))
      box.append(grid, desc)
      box.appendChild(h('p', 'dim', `夜班评级（动态难度）　${g.rank.toFixed(1)} / 10${g.god ? '　·　无敌模式' : ''}`))
    } else {
      const list = h('div', 'doclist')
      // 按章节顺序列：前面章节读过的也留在档案里
      for (const c of CHAPTERS) {
        const ids = c.id === g.ch.id ? [...g.read] : g.archive[c.id] || []
        const notes = getChapter(c.id)?.notes
        if (!notes) continue
        for (const id of ids) {
          if (!notes[id]) continue
          const b = h('button', '', notes[id].title)
          b.addEventListener('click', () => {
            this.hooks.sound('click')
            this.show('note', { id, ch: c.id, from })
          })
          list.appendChild(b)
        }
      }
      if (!list.children.length) list.appendChild(h('p', 'dim', '还没有读过任何东西。'))
      box.appendChild(list)
    }
    s.appendChild(box)
    box.appendChild(h('p', 'dim', g.objective()))
    this.menu(box, [['返回', close, 'ghost']])
    this.back = close
  }

  // 地图：只画去过的房间；红圈是当前目标
  map(s, d) {
    const g = this.hooks.game()
    const ch = g.ch
    const p = g.p
    const b = bounds(ch)
    const w = b.x1 - b.x0
    let svg = `<svg viewBox="${b.x0 - 1} ${b.z0 - 1} ${w + 2} ${b.z1 - b.z0 + 2}" class="mapsvg" style="font-size:${Math.max(0.45, Math.min(1.15, w / 40))}px">`
    const rooms = ch.rooms.filter((r) => !r.outside)
    // 套在大房间里的小间画在大房间上面。「去过」是按人站在哪一间记的：在仓储区里转了半天，也不算进过值班室。
    // 旧写法要等人走进小间才画它，在那之前地图上只有两扇悬在大房间中央的门和一个没着落的目标圈。
    // 现在大房间去过就画出小间的轮廓：没进去过的是虚线问号（和别的没去过的房间一个规矩），进去过才有名字；
    // 底色与大房间不同（.inner），叠在上面分得出来
    const outer = (r) => rooms.find((o) => !o.inner && o.x0 <= r.x0 && o.z0 <= r.z0 && o.x1 >= r.x1 && o.z1 >= r.z1)
    for (const r of [...rooms.filter((r) => !r.inner), ...rooms.filter((r) => r.inner)]) {
      const seen = d.visited.has(r.id)
      if (r.inner && !seen && !d.visited.has(outer(r)?.id)) continue
      svg += `<rect x="${r.x0}" y="${r.z0}" width="${r.x1 - r.x0}" height="${r.z1 - r.z0}" class="${r.inner ? 'inner ' : ''}${seen ? 'seen' : 'unseen'}"/>`
      svg += `<text x="${(r.x0 + r.x1) / 2}" y="${(r.z0 + r.z1) / 2 + 0.4}">${seen ? r.name : '？'}</text>`
    }
    for (const id in g.doors) {
      const o = g.doors[id]
      if (!o.rooms.some((r) => d.visited.has(r))) continue
      const a = o.pos - o.w / 2
      const b = o.pos + o.w / 2
      const cls = o.open ? 'open' : o.locked ? 'locked' : 'closed'
      svg += o.axis === 'x' ? `<line x1="${o.at}" y1="${a}" x2="${o.at}" y2="${b}" class="door ${cls}"/>` : `<line x1="${a}" y1="${o.at}" x2="${b}" y2="${o.at}" class="door ${cls}"/>`
    }
    const saves = ch.things.filter((t) => t.device === 'save')
    for (const t of saves) {
      const r = g.room(g.roomAt(t.x, t.z))
      if (!r || !d.visited.has(r.id)) continue
      svg += `<rect x="${Math.max(r.x0 + 0.1, Math.min(t.x - 0.45, r.x1 - 1))}" y="${Math.max(r.z0 + 0.1, Math.min(t.z - 0.45, r.z1 - 1))}" width="0.9" height="0.9" class="save"/>`
    }
    const goal = goalPos(g)
    if (goal) svg += `<circle cx="${goal.x}" cy="${goal.z}" r="1.1" class="goal"/>`
    svg += `<polygon points="0,-0.9 0.6,0.7 0,0.35 -0.6,0.7" class="me" transform="translate(${p.x} ${p.z}) rotate(${-p.yaw * 180 / Math.PI})"/></svg>`
    const legend = saves.length ? `<span style="color:#6fae7c">■</span> ${saves[0].label}　` : ''
    const box = h('div', 'panel wide', `<h2>${ch.mapTitle || ch.title}</h2>${svg}<p>${g.objective()}</p><p class="dim">▲ 菲比　<span style="color:#c9141f">○</span> 当前目标　${legend}红线：锁着的门</p>`)
    s.appendChild(box)
    this.menu(box, [['返回', () => this.hooks.resume(), 'ghost']])
    this.back = () => this.hooks.resume()
  }

  // d: keypad 事件 { title, digits }
  keypad(s, d = {}) {
    const g = this.hooks.game()
    const n = d.digits || 4
    const box = h('div', 'panel narrow pad', `<h2>${d.title || '密码锁'}</h2><div id="code">${'_'.repeat(n)}</div>`)
    let code = ''
    const grid = h('div', 'keys')
    const hint = h('p', 'dim padhint', g.codeHint())
    const draw = () => { box.querySelector('#code').textContent = code.padEnd(n, '_') }
    const press = (k) => {
      if (k === '←') code = code.slice(0, -1)
      else if (k === '✓') {
        if (code.length !== n) {
          hint.textContent = `锁上有 ${n} 个数字位。`
          return
        }
        if (this.hooks.code(code)) return
        code = ''
        hint.textContent = g.codeHint()
        box.classList.remove('wrong')
        void box.offsetWidth
        box.classList.add('wrong')
      } else if (code.length < n) code += k
      this.hooks.sound('key')
      draw()
    }
    for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '←', '0', '✓']) {
      const b = h('button', '', k)
      b.addEventListener('click', () => press(k))
      grid.appendChild(b)
    }
    this.padKey = (e) => {
      const k = /^\d$/.test(e.key) ? e.key : { Backspace: '←', Enter: '✓' }[e.key]
      if (!k) return
      e.preventDefault()
      press(k)
    }
    box.append(grid, hint)
    s.appendChild(box)
    this.menu(box, [['离开', () => this.hooks.resume(), 'ghost']])
    this.back = () => this.hooks.resume()
  }

  death(s, kind) {
    const line = KINDS[kind]?.deathLine || '你没有应答。'
    const box = h('div', 'deathbox', `<h1>${line}</h1><p>未能交班</p>`)
    s.appendChild(box)
    this.menu(box, [['回到上一次记录', () => this.hooks.retry()], ['返回标题', () => this.hooks.toTitle(), 'ghost']])
  }

  // 结算：全篇通关，或者后面的章节还没做完（tbc）。
  // d: { time, deaths, read, total, ending, tbc, kicker, title, lines }
  results(s, d) {
    const text = d.tbc ? ['后面的楼层还在布置。'] : d.lines || []
    const box = h('div', 'panel results', `
      <div class="kicker">${d.tbc ? '未完待续' : d.kicker || '夜班结束'}</div>
      <h2>${d.title || '21:17'}</h2>
      ${text.map((l) => `<p>${l}</p>`).join('')}
      <p class="dim">用时 ${Math.floor(d.time / 60)} 分 ${Math.floor(d.time % 60)} 秒 · 读过 ${d.read} / ${d.total} 份文档 · 倒下 ${d.deaths} 次 · 结局 ${d.tbc ? '——' : d.ending || '——'}</p>
      `)
    s.appendChild(box)
    this.menu(box, [
      d.ending && !d.tbc ? ['回到最后的选择', () => this.hooks.choice()] : [],
      ['返回标题', () => this.hooks.toTitle(), d.ending && !d.tbc ? 'ghost' : '']
    ])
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
    const changed = (key) => {
      this.store.write()
      this.hooks.changed(key)
    }
    const rows = SCHEMA[this.tab][1]
    if (rows) {
      for (const [key, label, type, a, b, step] of rows) {
        const row = h('div', 'row', `<span>${label}</span>`)
        if (type === 'range') {
          const val = h('output')
          const inp = h('input')
          Object.assign(inp, { type: 'range', min: a, max: b, step, value: st[key] })
          const fmt = () => { val.textContent = b <= 1 ? Math.round(st[key] * 100) + '%' : Number(st[key]).toFixed(step < 1 ? 2 : 0) }
          inp.addEventListener('input', () => {
            st[key] = Number(inp.value)
            fmt()
            changed(key)
          })
          fmt()
          row.append(inp, val)
        } else if (type === 'toggle') {
          const btn = h('button', 'tog' + (st[key] ? ' on' : ''), st[key] ? '开' : '关')
          btn.addEventListener('click', () => {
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
      body.appendChild(h('p', 'dim', '瞄准固定为鼠标右键，开枪固定为鼠标左键。Esc 取消改键。'))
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
    ], 'hrow')
    this.back = close
  }

  // ---------- HUD ----------
  hud(on) {
    this.$('hud').hidden = !on
  }

  resetFeedback() {
    this.markT = this.dryT = this.goalT = this.roomT = 0
    this.lastGoal = this.lastRoom = null
    this.miniKey = null
    this.$('impact').className = ''
    this.$('toast').classList.remove('on')
  }

  mark(zone) {
    this.markT = zone === 'head' || zone === 'kick' ? 0.2 : 0.13
    this.$('impact').className = 'on ' + zone
  }

  dry(text) {
    this.dryT = 1.1
    this.dryLabel = text
  }

  updateHud(d) {
    const hp = this.$('hp')
    hp.style.width = d.hp + '%'
    hp.className = d.hp > 60 ? 'fine' : d.hp > 30 ? 'caution' : 'danger'
    this.$('stam').style.width = d.stamina + '%'
    this.$('stam').parentElement.style.opacity = d.stamina < 99 ? 1 : 0
    write(this.$('bands'), d.heal > 0 ? '包扎中' : d.hp < 100 && d.bands ? `[${d.healKey}] 绷带 × ${d.bands}` : '')
    // d.weapon: 手里这把的注册表条目；d.weapons: 已有的全部（多于一把时列出槽位）
    const W = d.weapon
    this.$('ammo').hidden = !W
    this.$('ammo').className = d.mag === 0 && !d.god ? 'empty' : ''
    write(this.$('weaponName'), !W ? '' : d.weapons.length > 1 ? d.weapons.map((w) => w === W ? `[${w.slot} ${w.name}]` : `${w.slot} ${w.name}`).join('　') : W.name)
    write(this.$('mag'), d.god ? '∞' : String(d.mag))
    write(this.$('reserve'), '/ ' + (d.god ? '∞' : d.reserve))
    const status = d.reload > 0 ? (W.perRound ? '装填中 · 开火打断' : d.reload > W.reload * 0.45 ? '换弹 · 退出弹匣' : '换弹 · 推入弹匣')
      : this.dryT > 0 ? this.dryLabel : W && !d.mag && !d.god ? (d.reserve ? '[' + d.reloadKey + '] 换弹' : '没有备用弹') : ''
    write(this.$('weaponState'), status)
    const bar = this.$('reloadBar')
    bar.hidden = d.reload <= 0
    if (!bar.hidden) bar.style.transform = 'scaleX(' + (1 - d.reload / W.reload) + ')'
    // 右上角常驻当前目标；换目标的头几秒高亮，并把抬头换成「新目标」
    if (this.lastGoal !== d.objective) {
      if (this.lastGoal && d.objective) this.goalT = 3.5
      this.lastGoal = d.objective
      write(this.$('objText'), d.objective)
    }
    const fresh = this.goalT > 0
    write(this.$('objHead'), fresh ? '新目标' : d.chapter || '当前目标')
    write(this.$('objMap'), d.mapKey ? `${d.mapKey} 地图` : '')
    if (this.lastRoom !== d.room) {
      this.lastRoom = d.room
      this.roomT = 3.2
      write(this.$('room'), d.room)
    }
    const obj = this.$('objective')
    obj.classList.toggle('on', !!d.objective)
    obj.classList.toggle('fresh', fresh && !!d.objective)
    this.$('room').classList.toggle('on', this.roomT > 0)
    const cr = this.$('cross')
    cr.style.opacity = d.aim > 0.4 && d.reload <= 0 ? d.aim : 0
    cr.className = d.aimKind || ''
    cr.style.setProperty('--gap', (4 + (1 - d.focus) * 7).toFixed(1) + 'px')
    const pr = this.$('prompt')
    // d.hold: 身边有正在进行的按住类装置 { v, steps, text, unit }
    const showPrompt = d.prompt && (!d.hold || d.prompt.kind === 'kick') && (d.aim < 0.65 || d.prompt.kind === 'kick')
    pr.className = showPrompt && d.prompt.kind === 'kick' ? 'melee' : ''
    pr.style.opacity = showPrompt ? 1 : 0
    if (showPrompt) {
      write(pr.firstElementChild, d.key)
      write(pr.lastElementChild, d.prompt.label)
    }
    const ho = this.$('hoist')
    ho.hidden = !d.hold
    if (d.hold) {
      const { v, steps, text, unit } = d.hold
      ho.firstElementChild.style.width = (v * 100) + '%'
      write(ho.lastElementChild, `按住 ${d.key} ${text}` + (steps > 1 ? `　·　${Math.min(steps - 1, Math.floor(v * steps))} / ${steps - 1} ${unit}` : ''))
    }
    // d.notice: 章节的提示条（广播指令）{ text, v, kind }
    const no = this.$('notice')
    no.hidden = !d.notice
    if (d.notice) {
      no.className = d.notice.kind || ''
      write(no.firstElementChild, d.notice.text)
      no.lastElementChild.style.transform = 'scaleX(' + Math.max(0, Math.min(1, d.notice.v ?? 0)) + ')'
    }
    this.$('lockTip').hidden = d.locked
    if (d.visited) this.updateMini(d)
    // d.boss: 章节给的头目血条 { name, v, marks, state }
    const bo = this.$('boss')
    bo.hidden = !d.boss
    if (d.boss) {
      const [label, bar] = bo.children
      write(label.firstElementChild, d.boss.name)
      write(label.lastElementChild, d.boss.state || '')
      bo.classList.toggle('frozen', /定住/.test(d.boss.state || ''))
      bar.firstElementChild.style.transform = 'scaleX(' + Math.max(0, Math.min(1, d.boss.v)) + ')'
      ;[...bar.querySelectorAll('u')].forEach((u, i) => {
        const m = d.boss.marks?.[i]
        u.style.display = m == null ? 'none' : ''
        if (m != null) u.style.left = (m * 100) + '%'
      })
    }
  }

  // 小地图：以菲比为中心，跟着镜头转（画面正前方永远朝上）；只画去过的房间。
  // 墙、门、道具只在去过的房间或房门状态变了才重画，平时每帧只改两处 transform。
  updateMini(d) {
    const g = this.hooks.game()
    const p = g.p
    let key = g.ch.id + '|' + d.visited.size
    for (const id in g.doors) key += g.doors[id].open ? 'o' : g.doors[id].locked ? 'l' : 'c'
    if (key !== this.miniKey) {
      this.miniKey = key
      this.$('miniWorld').innerHTML = this.miniWorld(g, d.visited)
    }
    const yaw = d.mapYaw ?? p.yaw
    this.$('miniWorld').setAttribute('transform', `rotate(${f1(yaw * DEG)}) translate(${f1(-p.x)} ${f1(-p.z)})`)
    this.$('miniMe').setAttribute('transform', `rotate(${f1((d.freeYaw || 0) * DEG)})`)
    // 目标：圈内画红圈；在圈外就把箭头贴在圈边上，指着该往哪边走
    const goal = goalPos(g)
    const ring = this.$('miniRing')
    const pin = this.$('miniPin')
    ring.style.display = pin.style.display = 'none'
    if (!goal) return
    const dx = goal.x - p.x
    const dz = goal.z - p.z
    const c = Math.cos(yaw)
    const s = Math.sin(yaw)
    let x = dx * c - dz * s
    let y = dx * s + dz * c
    const dist = Math.hypot(x, y)
    const edge = MINI_R - 1.6
    if (dist <= edge) {
      ring.style.display = ''
      ring.setAttribute('transform', `translate(${f1(x)} ${f1(y)})`)
    } else {
      x *= edge / dist
      y *= edge / dist
      pin.style.display = ''
      pin.setAttribute('transform', `translate(${f1(x)} ${f1(y)}) rotate(${f1(Math.atan2(x, -y) * DEG)})`)
    }
  }

  miniWorld(g, visited) {
    const ch = g.ch
    const seen = ch.rooms.filter((r) => !r.outside && visited.has(r.id))
    const pad = 0.4
    const touches = (b) => seen.some((r) => b.x1 >= r.x0 - pad && b.x0 <= r.x1 + pad && b.z1 >= r.z0 - pad && b.z0 <= r.z1 + pad)
    const inside = (x, z) => seen.some((r) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1)
    const rect = (b, cls) => `<rect x="${f1(b.x0)}" y="${f1(b.z0)}" width="${f1(b.x1 - b.x0)}" height="${f1(b.z1 - b.z0)}" class="${cls}"/>`
    let svg = ''
    for (const r of seen) svg += rect(r, r.inner ? 'floor inner' : 'floor')
    for (const b of g.propBoxes) if (b.h >= 0.9 && inside((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2)) svg += rect(b, 'prop')
    for (const b of g.walls.solid) if (touches(b)) svg += rect(b, 'wall')
    for (const id in g.doors) {
      const o = g.doors[id]
      if (o.open || !o.rooms.some((r) => visited.has(r))) continue
      const a = f1(o.pos - o.w / 2)
      const b = f1(o.pos + o.w / 2)
      const cls = 'door ' + (o.locked ? 'locked' : 'closed')
      svg += o.axis === 'x' ? `<line x1="${o.at}" y1="${a}" x2="${o.at}" y2="${b}" class="${cls}"/>` : `<line x1="${a}" y1="${o.at}" x2="${b}" y2="${o.at}" class="${cls}"/>`
    }
    for (const t of ch.things) {
      if (t.device === 'save' && inside(t.x, t.z)) svg += `<rect x="${f1(t.x - 0.5)}" y="${f1(t.z - 0.5)}" width="1" height="1" class="save"/>`
    }
    return svg
  }

  toast(text) {
    const c = this.$('toast')
    c.textContent = text
    c.classList.remove('on')
    void c.offsetWidth
    c.classList.add('on')
  }

  // hold: 每句至少停留的秒数（跟随语音时长）；不传则按字数估
  say(lines, who, priority = false, hold = 0) {
    if (priority) this.clearSay()
    for (const l of [].concat(lines)) this.subQ.push([l, who, hold])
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
    this.roomT -= dt
    this.goalT -= dt
    this.dryT -= dt
    this.markT -= dt
    if (this.markT <= 0) this.$('impact').className = ''
    const sub = this.$('sub')
    this.subT -= dt
    if (this.subT <= 0) {
      if (this.subQ.length) {
        const [line, who, hold] = this.subQ.shift()
        sub.textContent = line
        sub.className = 'on ' + (who || '')
        // 有语音时停留到语音说完（再多留一点给人读完）；没有则按字数估
        this.subT = hold > 0 ? hold + 0.4 : 1.4 + line.length * 0.105
      } else sub.classList.remove('on')
    }
  }
}
