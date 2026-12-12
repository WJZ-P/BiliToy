import { districts, hub, broadcast } from './chapter.js'

// Simulation owns the run. No DOM, wall clock, Math.random or persistent storage here.
const clamp = (n, a, b) => Math.min(b, Math.max(a, n))
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const FINAL = districts.length
const STEPS = districts.map(d => d.objects.filter(o => o.kind === 'objective').length)
const GLYPHS = districts.flatMap(d => d.objects.filter(o => o.kind === 'clue').map(o => o.id))
const knownClues = new Set([...GLYPHS, ...hub.objects.filter(o => o.kind === 'clue').map(o => o.id)])
const finiteCount = n => Number.isSafeInteger(n) && n >= 0 && n <= 1e8 ? n : 0
const TYPES = {
  drifter: { r: 9,  hp: 2, speed: 42, tell: .72, range: 35,  damage: 12 },
  runner:  { r: 8,  hp: 2, speed: 89, tell: .48, range: 31,  damage: 10 },
  howler:  { r: 9,  hp: 3, speed: 36, tell: 1.4, range: 110, damage: 7  },
  brute:   { r: 13, hp: 5, speed: 34, tell: 1.24,range: 62,  damage: 22 }
}
const PERKS = [
  ['shoe', '胶底靴 · 走路快 15%'],
  ['felt', '旧毛毡 · 声响减半'],
  ['coil', '双线圈 · 容量 +4，补满'],
  ['sugar', '糖片 · 体力恢复加快'],
  ['coat', '雨衣 · 生命上限与当前生命 +25'],
  ['bandage', '急救包 · 药品 +2，每次多恢复 15']
]
const CONDITIONS = [
  ['夜雨', '雨声盖住了脚步，惊动范围缩小。'],
  ['静电', '线圈充能更快，但回声传得更远。'],
  ['巡夜', '跑得快的多了，出门多备了一盒药。']
]
function randomStream(seed) {
  let n = seed >>> 0
  return function () {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0
    return n / 4294967296
  }
}
function shuffled(list, rand) {
  const copy = [...list]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    const old = copy[i]
    copy[i] = copy[j]
    copy[j] = old
  }
  return copy
}

function freshPlayer(map) {
  return {
    x: map.spawn[0], y: map.spawn[1], r: 9, angle: 0, moving: false,
    hp: 100, maxHp: 100, stamina: 100, ammo: 8, capacity: 8, reserve: 34, meds: 2,
    noise: 0, hit: 0, invulnerable: 0, dash: 0, dodgeCooldown: 0,
    cooldown: 0, reload: 0, empty: 0, step: 0, dashX: 0, dashY: 0
  }
}

function restore(seed, save) {
  const clean = save?.version === 1 && Number.isInteger(save.seed) ? save : {}
  const completed = []
  for (const d of districts) {
    if (!Array.isArray(clean.completed) || clean.completed[completed.length] !== d.id) break
    completed.push(d.id)
  }
  const clues = [...new Set(Array.isArray(clean.clues) ? clean.clues.filter(id => knownClues.has(id)) : [])]
  // A v1 save without investigation counts still knows which rewards came home.
  // The last step is a physical pickup, never a way to bypass the return trip.
  const investigated = STEPS.map((total, i) => {
    if (i < completed.length) return total
    if (i > completed.length || !Array.isArray(clean.investigated)) return 0
    return Math.min(finiteCount(clean.investigated[i]), total - 1)
  })
  return {
    seed: (clean.seed ?? seed) >>> 0, completed, clues, investigated,
    attempts: [...districts, hub].map((_, i) => finiteCount(clean.attempts?.[i])),
    deaths: finiteCount(clean.deaths), seconds: finiteCount(clean.seconds),
    won: completed.length === FINAL && clean.won === true
  }
}

// Segment vs solid rectangle. Return the first visible fraction, including solid corners.
function clip(map, x, y, dx, dy, pad = 0) {
  let end = 1
  for (const [left, top, width, height] of map.walls) {
    const l = left - pad, t = top - pad, w = width + 2 * pad, h = height + 2 * pad
    let near = 0, far = end
    if (dx === 0) { if (x < l || x > l + w) continue }
    else {
      const a = (l - x) / dx, b = (l + w - x) / dx
      near = Math.max(near, Math.min(a, b))
      far = Math.min(far, Math.max(a, b))
      if (near > far) continue
    }
    if (dy === 0) { if (y < t || y > t + h) continue }
    else {
      const a = (t - y) / dy, b = (t + h - y) / dy
      near = Math.max(near, Math.min(a, b))
      far = Math.min(far, Math.max(a, b))
    }
    if (near <= far) end = near
  }
  return end
}
function visible(map, a, b) {
  return clip(map, a.x, a.y, b.x - a.x, b.y - a.y) > .999
}
function canWalk(map, actor, target) {
  // A clear sight line above a shelf isn't enough room for a body to pass.
  return clip(map, actor.x, actor.y, target.x - actor.x, target.y - actor.y, actor.r - .01) > .999
}
function move(map, actor, dx, dy) {
  const r = actor.r
  if (dx) {
    let x = clamp(actor.x + dx, r, map.size[0] - r)
    for (const [l, t, w, h] of map.walls) {
      if (actor.y <= t - r || actor.y >= t + h + r || x <= l - r || x >= l + w + r) continue
      x = dx > 0 ? l - r : l + w + r
    }
    actor.x = x
  }
  if (dy) {
    let y = clamp(actor.y + dy, r, map.size[1] - r)
    for (const [l, t, w, h] of map.walls) {
      if (actor.x <= l - r || actor.x >= l + w + r || y <= t - r || y >= t + h + r) continue
      y = dy > 0 ? t - r : t + h + r
    }
    actor.y = y
  }
}

// All pursuers share a coarse reverse flood. Construct it only for blocked chases,
// not per enemy or per frame. Solids and the last target cell stay cached per run.
function makeNavigation(map) {
  const cell = 25, w = Math.ceil(map.size[0] / cell), h = Math.ceil(map.size[1] / cell)
  const solid = new Uint8Array(w * h), next = new Int32Array(w * h), queue = new Int32Array(w * h)
  const at = a => Math.floor(a.y / cell) * w + Math.floor(a.x / cell)
  const center = i => ({ x: (i % w + .5) * cell, y: (Math.floor(i / w) + .5) * cell })
  for (const [x, y, a, b] of map.walls) {
    const l = Math.max(0, Math.ceil((x - 13) / cell - .5))
    const r = Math.min(w, Math.floor((x + a + 13) / cell - .5) + 1)
    const t = Math.max(0, Math.ceil((y - 13) / cell - .5))
    const bottom = Math.min(h, Math.floor((y + b + 13) / cell - .5) + 1)
    for (let j = t; j < bottom; j++) solid.fill(1, j * w + l, j * w + r)
  }
  let goal = -1
  function rebuild(dest) {
    goal = dest
    let length = 1
    queue[0] = dest
    next.fill(-1)
    next[dest] = dest
    function enqueue(i, from) {
      if (!solid[i] && next[i] === -1) {
        next[i] = from
        queue[length++] = i
      }
    }
    for (let p = 0; p < length; p++) {
      const i = queue[p]
      if (i % w > 0) enqueue(i - 1, i)
      if (i % w < w - 1) enqueue(i + 1, i)
      if (i >= w) enqueue(i - w, i)
      if (i < w * (h - 1)) enqueue(i + w, i)
    }
  }
  return function waypoint(actor, player) {
    const dest = at(player), from = at(actor)
    if (goal !== dest) rebuild(dest)
    if (next[from] === dest) return player
    if (next[from] === -1) {
      // A wall-adjacent actor can occupy the clear edge of a blocked grid cell.
      let best = Infinity, result = player
      for (const n of [from-w, from+w, from-1, from+1]) {
        if (next[n] === undefined || next[n] < 0) continue
        const pos = center(n), gap = dist(pos, actor)
        if (gap < best && canWalk(map, actor, pos)) { best = gap; result = pos }
      }
      return result
    }
    const pos = center(next[from])
    return canWalk(map, actor, pos) ? pos : center(from)
  }
}

export function createGame({ seed = 1, save } = {}) {
  const bank = restore(seed, save)
  const s = {
    ...bank, mode: 'hub', index: -1, map: hub, player: freshPlayer(hub), revisit: false,
    time: bank.seconds, elapsed: 0, objects: hub.objects.map(o => ({ ...o })),
    enemies: [], effects: [], perks: [], carried: [], cargo: '', dialog: null,
    objective: '', prompt: '', target: null, goal: null, broadcasting: false,
    fullEnding: GLYPHS.length > 0 && GLYPHS.every(id => bank.clues.includes(id))
  }
  const events = []
  let rand, wayToPlayer, nextId, goals, decision, footstep, failures = 0
  let lastFailed = -1
  function emit(type, fields) {
    if (events.length === 128) events.shift()
    events.push({ type, ...fields })
  }
  const notice = (text, ms = 2600) => emit('notice', { text, ms })
  const drainEvents = () => events.splice(0)
  function snapshot() {
    // Nothing on the street, including carried evidence, belongs in the checkpoint.
    return { version: 1, seed: bank.seed, completed: [...bank.completed], clues: [...bank.clues],
      investigated: [...bank.investigated],
      attempts: [...bank.attempts], deaths: bank.deaths, seconds: bank.seconds, won: bank.won }
  }
  function fx(type, origin, duration, r = 0, end = origin) {
    s.effects.push({ type, x: origin.x, y: origin.y, x2: end.x, y2: end.y, r, duration, life: duration })
  }
  function show(title, text, choices, callback) {
    s.dialog = { title, text: text || '', choices: choices || [] }
    decision = callback
    emit('dialog')
  }
  function choose(index) {
    if (!s.dialog || !Number.isInteger(index) || index < -1 || index >= Math.max(1, s.dialog.choices.length)) return false
    const fn = decision
    decision = null
    s.dialog = null
    if (index !== -1) {
      emit('choice')
      fn?.(index)
    }
    if (s.mode === 'field') updateGoal()
    return true
  }
  function spawn(point, type, aggressive = false) {
    const spec = TYPES[type]
    const e = {
      ...spec, id: ++nextId, type, x: point[0], y: point[1], angle: rand() * 2 * Math.PI,
      phase: aggressive ? 'chase' : 'idle', timer: 0, maxHp: spec.hp,
      hit: 0, alert: aggressive ? 30 : 0, moving: false
    }
    s.enemies.push(e)
    if (aggressive) fx('alert', e, .6, 30)
    return e
  }
  function populate() {
    const points = shuffled(s.map.enemies, rand).filter(([x, y]) => dist(s.player, { x, y }) > 175)
    const pool = ['drifter', 'drifter', 'drifter', 'runner', 'howler']
    if (s.index > 0) pool.push('brute', 'runner')
    if (s.index > 1) pool.push('brute')
    if (s.condition === 2) pool.push('runner')
    const limit = Math.min(points.length, 18 + s.index * 3)
    for (let i = 0; i < limit; i++) spawn(points[i], pool[Math.floor(rand() * pool.length)])
  }
  function start(index = s.completed.length) {
    if (s.mode === 'field' || !Number.isInteger(index) || index < 0 || index > s.completed.length || index > FINAL) return false
    const map = index === FINAL ? hub : districts[index]
    const serial = ++bank.attempts[index]
    const runSeed = (bank.seed ^ Math.imul(index + 1, 0x9e3779b9) ^ Math.imul(serial, 0x85ebca6b)) >>> 0
    rand = randomStream(runSeed)
    nextId = 0; decision = null; wayToPlayer = null; footstep = 0
    const objects = map.objects.map(o => ({ ...o, used: o.kind === 'clue' && bank.clues.includes(o.id) }))
    const p = freshPlayer(map)
    Object.assign(s, {
      mode: 'field', index, map, objects, player: p, runSeed, condition: Math.floor(rand() * CONDITIONS.length),
      elapsed: 0, enemies: [], effects: [], carried: [], perks: [], cargo: '', target: null, goal: null,
      dialog: null, prompt: '', objective: '', broadcasting: false, timer: undefined, defense: null,
      progress: bank.investigated[index] ?? 0, revisit: index < bank.completed.length, kills: 0, lost: []
    })
    goals = s.objects.filter(o => o.kind === 'objective')
    for (let i = 0; i < s.progress; i++) goals[i].used = true
    const supplies = shuffled(objects.filter(o => o.kind === 'loot'), rand)
    for (let i = 0; i < supplies.length; i++) {
      const o = supplies[i]
      if (index < FINAL && i < 3) o.cache = true
      else o.supply = (i % 3 === 0 ? 'meds' : 'charge')
    }
    if (s.condition === 2) p.meds++
    if (lastFailed === index) {
      p.meds += Math.min(2, failures)
      p.reserve += 6 * Math.min(3, failures)
    }
    if (index === FINAL) {
      p.reserve += 20
      s.defense = { wave: 0, total: 3, duration: 24, remaining: 0, range: 178, near: true, spawned: 0 }
    } else populate()
    updateGoal()
    emit('start', { index })
    const [label, description] = CONDITIONS[s.condition]
    notice(label + ' · ' + description, 3900)
    return true
  }
  function settle(mode) {
    const dead = mode === 'dead', won = mode === 'won'
    if (dead) {
      bank.deaths++
      failures = lastFailed === s.index ? failures + 1 : 1
      lastFailed = s.index
      s.lost = [...s.carried]
    } else {
      lastFailed = -1
      failures = 0
      for (const id of s.carried) if (!bank.clues.includes(id)) bank.clues.push(id)
      if (mode === 'hub' && s.index < FINAL && !s.revisit) {
        // The player actually reached the door. Neither a street snapshot nor
        // death confirms the current investigation or a newly picked-up part.
        bank.investigated[s.index] = s.progress
        if (s.cargo) bank.completed.push(s.map.id)
      }
      if (won) bank.won = true
    }
    bank.seconds = Math.floor(s.time)
    Object.assign(s, {
      mode, dialog: null, prompt: '', target: null, carried: [], cargo: '', timer: undefined,
      broadcasting: false, deaths: bank.deaths, won: bank.won, seconds: bank.seconds,
      fullEnding: GLYPHS.length > 0 && GLYPHS.every(id => bank.clues.includes(id))
    })
    if (mode === 'hub') {
      Object.assign(s, { map: hub, player: freshPlayer(hub), objects: hub.objects.map(o => ({ ...o })),
        enemies: [], effects: [], goal: null, objective: '', index: -1, revisit: false })
    }
    emit(dead ? 'death' : won ? 'finish' : 'evacuate')
  }

  function updateGoal() {
    const d = s.defense
    if (d) {
      s.goal = s.objects.find(o => o.kind === 'relay')
      if (s.broadcasting) {
        const where = d.near ? '守在中继台旁' : '回到中继台旁 · 传送暂停'
        s.objective = '广播 ' + d.wave + '/3 · ' + where + ' · ' + Math.ceil(d.remaining) + ' 秒'
      } else s.objective = d.wave ? '回到中继台，接通第 ' + (d.wave + 1) + ' 段' : '靠近中继台，开始广播'
    } else if (s.revisit) {
      // Stick to the chosen record until collected, even when another becomes closer.
      if (!s.goal || s.goal.used) {
        const notes = s.objects.filter(o => o.kind === 'clue' && !o.used)
        s.goal = notes.sort((a, b) => dist(a, s.player) - dist(b, s.player))[0]
          ?? s.objects.find(o => o.kind === 'exit')
        s.objective = notes.length ? '补查旧记录 · 还剩 ' + notes.length + ' 处'
          : '本区记录已找齐 · 回入口返店'
      }
    } else if (s.progress >= goals.length) {
      s.goal = s.objects.find(o => o.kind === 'exit')
      s.objective = '带着' + s.cargo + '，回到入口撤离'
    } else {
      s.goal = goals[s.progress]
      s.objective = (s.progress + 1) + '/' + goals.length + ' · ' + (s.goal.hint || s.goal.label)
    }
    s.target = null
    let best = 43
    for (const o of s.objects) {
      if (o.used || (o.kind === 'relay' && s.broadcasting)) continue
      if (o.kind === 'objective' && o !== s.goal) continue
      const range = dist(s.player, o)
      if (range < best && visible(s.map, s.player, o)) {
        best = range
        s.target = o
      }
    }
    const o = s.target
    if (!o) s.prompt = ''
    else if (o.kind === 'exit') s.prompt = s.revisit ? '返回洗衣店' : s.cargo ? '带回' + s.cargo : '提前撤离'
    else if (o.kind === 'relay') s.prompt = d.wave ? '继续广播' : '接通中继台'
    else if (o.cache) s.prompt = '改装 · ' + o.label
    else s.prompt = o.label
  }
  function bonus(o) {
    const p = s.player
    // Inspecting an unclaimed cache twice never rerolls it unless a choice is now owned.
    if (!o.options || o.options.some(([id]) => s.perks.includes(id))) {
      o.options = shuffled(PERKS.filter(([id]) => !s.perks.includes(id)), rand).slice(0, 3)
    }
    show(o.label, (o.text || '') + '\n这趟外出可用，撤回后拆下。', o.options.map(a => a[1]), i => {
      const [id, label] = o.options[i]
      o.used = true
      s.perks.push(id)
      if (id === 'coil') { p.capacity += 4; p.ammo = p.capacity; p.reload = 0 }
      if (id === 'coat') { p.maxHp += 25; p.hp += 25 }
      if (id === 'bandage') p.meds += 2
      emit('loot')
      notice('已装上' + label.split(' · ')[0])
    })
  }
  function complete(o) {
    o.used = true
    s.progress++
    if (s.progress === goals.length) s.cargo = s.map.reward
    emit('objective', { id: o.id })
    const text = (o.result || (!o.choices ? o.text : '')) || ''
    if (text || s.cargo) show(o.label, text + (s.cargo ? '\n已取到' + s.cargo + '。回入口才能带回洗衣店。' : ''))
  }
  function question(o, wrong = false) {
    const hint = wrong ? (o.wrong || '再听一遍，哪里不对？') + '\n\n' : ''
    show(o.label, hint + o.text, o.choices, i => {
      if (i !== o.answer) return question(o, true)
      complete(o)
    })
  }
  function startWave() {
    const d = s.defense
    d.wave++
    d.spawned = 0
    d.remaining = d.duration
    s.timer = d.remaining
    s.broadcasting = true
    emit('broadcast', { wave: d.wave })
    const lines = ['不报姓名。留在中继台附近，离开时传送暂停。', '不等回音。只看对街的窗灯。', '「' + broadcast + '」']
    notice('广播 ' + d.wave + '/3 · ' + lines[d.wave - 1], 4300)
    spawnWave()
  }
  function interact() {
    const o = s.target, p = s.player
    if (!o) return
    if (o.kind === 'exit') {
      if (s.revisit) {
        const count = s.carried.length
        settle('hub')
        if (count) notice('已带回 ' + count + ' 条旧记录。')
      } else if (s.cargo) {
        const reward = s.cargo
        settle('hub')
        notice('已带回' + reward + '。')
      } else {
        const extra = s.carried.length ? '已找到的 ' + s.carried.length + ' 条线索会留在店里。' : ''
        const resume = s.progress ? '返店后保留已核对的 ' + s.progress + ' 处，下次接着查「' + s.goal.label + '」。' : ''
        show('提前撤离', '还没取到' + s.map.reward + '。' + resume + extra,
          ['继续搜寻', '回洗衣店'], i => { if (i === 1) settle('hub') })
      }
    } else if (o.kind === 'objective') {
      if (o.choices?.length) question(o)
      else complete(o)
    } else if (o.kind === 'clue') {
      o.used = true
      s.carried.push(o.id)
      if (s.revisit) s.goal = null // Also refresh the count after an off-route pickup.
      emit('clue', { id: o.id })
      show(o.label, o.text + (s.defense ? '\n广播完成后，这条记录会存档。' : '\n线索已收好，带回洗衣店才会存档。'))
    } else if (o.kind === 'loot') {
      if (o.cache) return bonus(o)
      o.used = true
      const amount = o.supply === 'meds' ? 1 : 10 + Math.floor(rand() * 6)
      if (o.supply === 'meds') p.meds++
      else p.reserve += amount
      emit('loot', { id: o.id })
      notice((o.text || o.label) + ' · ' + (o.supply === 'meds' ? '药品 +1' : '回响 +' + amount))
    } else if (o.kind === 'relay' && !s.broadcasting) {
      startWave()
    }
  }

  function reload() {
    const p = s.player
    if (p.reload > 0 || p.ammo >= p.capacity || p.reserve <= 0) return
    p.reload = s.condition === 1 ? .82 : 1.16
    emit('reload')
  }
  function shoot() {
    const p = s.player
    if (p.cooldown > 0 || p.reload > 0 || p.dash > 0) return
    if (!p.ammo) return reload()
    p.ammo--
    p.cooldown = .23
    p.noise = Math.min(100, p.noise + (s.perks.includes('felt') ? 17 : 34))
    emit('shot', { x: p.x, y: p.y })
    const dx = Math.cos(p.angle), dy = Math.sin(p.angle)
    // Aim at the drawn figure, but check geometry on the ground plane.
    let length = 390 * clip(s.map, p.x, p.y, dx * 390, dy * 390)
    let target = null
    for (const e of s.enemies) {
      const x = e.x - p.x, y = e.y - p.y
      const along = x * dx + y * dy
      if (e.hp <= 0 || along < -3 || along > length) continue
      const across = x * dy - y * dx
      const miss = Math.min(Math.abs(across), Math.abs(across + 13 * dx))
      if (miss > e.r + 5 || !visible(s.map, p, e)) continue
      target = e
      length = Math.max(0, along)
    }
    const tip = { x: p.x + dx * length, y: p.y + dy * length }
    fx('shot', p, .105, 0, target || tip)
    if (target) {
      target.hp--
      target.hit = .115
      target.alert = 6
      fx('hit', target, .18, 13)
      emit('hit', { x: target.x, y: target.y })
      if (!target.hp) { s.kills++; emit('kill', { enemy: target.type }) }
    }
    if (p.ammo === 0 && p.reserve > 0) reload()
  }
  function updatePlayer(dt, input, pulse) {
    const p = s.player, { aimX, aimY } = input
    for (const key of ['dash', 'dodgeCooldown', 'cooldown', 'hit', 'invulnerable']) p[key] = Math.max(0, p[key] - dt)
    if (Number.isFinite(aimX) && Number.isFinite(aimY)) p.angle = Math.atan2(aimY - p.y, aimX - p.x)
    if (p.reload > 0) {
      p.reload = Math.max(0, p.reload - dt)
      if (!p.reload) {
        const n = Math.min(p.reserve, p.capacity - p.ammo)
        p.ammo += n
        p.reserve -= n
      }
    }
    if (!p.ammo && !p.reserve) {
      if (!p.empty) notice('回响耗尽 · 线圈每 2.6 秒恢复一枚')
      p.empty += dt
      if (p.empty >= 2.6) { p.ammo = 1; p.empty = 0 }
    } else p.empty = 0
    if (pulse && input.reload) reload()
    if (pulse && input.heal) {
      if (!p.meds) notice('药品用完了，找找补给。')
      else if (p.hp >= p.maxHp) notice('现在不用药。')
      else {
        p.meds--
        p.hp = Math.min(p.maxHp, p.hp + (s.perks.includes('bandage') ? 57 : 42))
        emit('heal')
        fx('noise', p, .3, 24)
      }
    }
    const mx = clamp(Number(input.mx) || 0, -1, 1), my = clamp(Number(input.my) || 0, -1, 1)
    const mag = Math.hypot(mx, my)
    if (pulse && input.dodge && p.dodgeCooldown <= 0) {
      p.dashX = mag ? mx / mag : Math.cos(p.angle)
      p.dashY = mag ? my / mag : Math.sin(p.angle)
      p.dash = .2
      p.invulnerable = Math.max(p.invulnerable, .25)
      p.dodgeCooldown = 1.65
      emit('dodge')
    }
    const sprint = input.sprint && mag > 0 && !p.dash && p.stamina > 0 && (!p.wind || p.stamina > 20)
    p.stamina = clamp(p.stamina + (sprint ? -29 : s.perks.includes('sugar') ? 32 : 19) * dt, 0, 100)
    if (!p.stamina) p.wind = true
    if (p.stamina > 20) p.wind = false
    const velocity = (sprint ? 137 : 90) * (s.perks.includes('shoe') ? 1.15 : 1)
    const before = { x: p.x, y: p.y }
    if (p.dash > 0) move(s.map, p, p.dashX * 290 * dt, p.dashY * 290 * dt)
    else if (mag) move(s.map, p, mx / mag * velocity * dt, my / mag * velocity * dt)
    p.moving = dist(p, before) > .01
    p.noise = Math.max(0, p.noise - dt * 17)
    if (p.moving) {
      const volume = p.dash ? 37 : sprint ? 26 : 4
      p.noise = Math.max(p.noise, volume * (s.perks.includes('felt') ? .5 : 1))
      footstep += dist(p, before)
      if (footstep > 37) { footstep %= 37; emit('step') }
    }
    if (input.fire) shoot()
  }

  function resolveTell(e) {
    const p = s.player
    if (e.type === 'howler') {
      for (const other of s.enemies) if (dist(e, other) < 340) other.alert = 8
      fx('noise', e, .42, e.range)
    } else fx('alert', e, .24, e.range)
    if (p.invulnerable <= 0 && dist(p, e) <= e.range && visible(s.map, p, e)) {
      p.hp = Math.max(0, p.hp - e.damage)
      p.hit = .28
      p.invulnerable = .9
      emit('hurt', { enemy: e.type, damage: e.damage })
      if (!p.hp) settle('dead')
    }
    e.phase = 'recover'
    e.timer = e.type === 'howler' ? 3.2 : e.type === 'runner' ? 1.25 : 1
  }
  function updateEnemies(dt) {
    const p = s.player
    const hearing = p.noise * (s.condition === 0 ? 2.6 : s.condition === 1 ? 4 : 3.25)
    for (const e of s.enemies) {
      if (e.hp <= 0) continue
      e.hit = Math.max(0, e.hit - dt)
      e.timer = Math.max(0, e.timer - dt)
      e.moving = false
      if (e.phase === 'tell') {
        if (!e.timer) resolveTell(e)
        if (s.mode === 'dead') return
        continue
      }
      if (e.phase === 'recover' && e.timer > 0) continue
      e.alert = Math.max(0, e.alert - dt)
      const distance = dist(e, p)
      const sees = distance < (e.type === 'runner' ? 165 : 150) && visible(s.map, e, p)
      if (sees || distance < hearing || s.broadcasting) e.alert = 5
      if (e.alert <= 0) { e.phase = 'idle'; continue }
      e.phase = 'chase'
      if (sees && distance < e.range * .82) {
        e.phase = 'tell'
        e.timer = e.tell
        e.angle = Math.atan2(p.y - e.y, p.x - e.x)
        emit('alert', { enemy: e.type, x: e.x, y: e.y })
        continue
      }
      let target = p
      if (!canWalk(s.map, e, p)) {
        wayToPlayer ||= makeNavigation(s.map)
        target = wayToPlayer(e, p)
      }
      e.angle = Math.atan2(target.y - e.y, target.x - e.x)
      const stride = Math.min(dist(e, target), e.speed * dt)
      let dx = Math.cos(e.angle) * stride, dy = Math.sin(e.angle) * stride
      // Gentle separation keeps the slow and fast tells readable in a crowd.
      for (const other of s.enemies) {
        if (e === other || other.hp <= 0) continue
        const gap = dist(e, other)
        if (gap < e.r + other.r + 2 && gap > 0) {
          const push = (e.r + other.r + 2 - gap) * 4 * dt / gap
          dx += (e.x - other.x) * push
          dy += (e.y - other.y) * push
        }
      }
      move(s.map, e, dx, dy)
      e.moving = true
    }
    s.enemies = s.enemies.filter(e => e.hp > 0)
  }
  function spawnWave() {
    const d = s.defense
    const points = shuffled(s.map.enemies, rand).filter(([x, y]) =>
      dist(s.player, { x, y }) > 148 && s.enemies.every(e => dist(e, { x, y }) > 30))
    const types = d.wave === 1 ? ['drifter', 'runner'] :
      d.wave === 2 ? ['runner', 'howler', 'drifter'] : ['brute', 'runner', 'howler']
    const count = Math.min(points.length, 8 - s.enemies.length, d.wave === 1 ? 2 : 3)
    for (let i = 0; i < count; i++) spawn(points[i], types[(d.spawned + i) % types.length], true)
    d.spawned++
  }
  function updateDefense(dt) {
    const d = s.defense
    d.near = dist(s.player, s.goal) <= d.range
    if (!d.near) return
    d.remaining = Math.max(0, d.remaining - dt)
    s.timer = d.remaining
    if (d.spawned < 3 && d.duration - d.remaining >= d.spawned * 8) spawnWave()
    if (d.remaining > 0) return
    if (d.wave >= d.total) return settle('won')
    s.broadcasting = false
    s.timer = undefined
    s.player.reserve += 12
    notice('这一段已经发出 · 回响 +12，回中继台接通下一段。', 3600)
  }
  function step(dt, input = {}) {
    if (s.mode !== 'field' || s.dialog || !Number.isFinite(dt) || dt <= 0) return s
    // Only the first substep sees discrete button edges. Never simulate a background tab's backlog.
    const span = Math.min(dt, .25), steps = Math.ceil(span * 45), delta = span / steps
    for (let n = 0; n < steps; n++) {
      s.elapsed += delta
      s.time += delta
      s.effects = s.effects.filter(effect => (effect.life -= delta) > 0)
      updatePlayer(delta, input, n === 0)
      updateGoal()
      if (n === 0 && input.interact) interact()
      if (s.mode !== 'field' || s.dialog) break
      updateEnemies(delta)
      if (s.mode !== 'field') break
      if (s.broadcasting) updateDefense(delta)
      if (s.mode !== 'field') break
    }
    if (s.mode === 'field') updateGoal()
    return s
  }

  return { state: s, start, step, choose, snapshot, drainEvents, retry: () => s.mode === 'dead' && start(s.index) }
}
