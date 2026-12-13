// 规则层（通用）：菲比、武器、门锁、互动、导航、存读档与章节载入。不依赖渲染与 DOM，可在 Node 中测试。
// 章节的数据与流程脚本在 src/chapters/；敌人种类、武器、装置走 registry.js 的注册表。
// 接口说明见 docs/chapter-api.md。
import { buildWalls, doorBox, propBox, roomAt, collide, rayBoxes, blocked, setChapter } from './map.js'
import { CFG, KINDS, WEAPONS, AMMO, DEVICES, angDiff } from './registry.js'
import './enemies.js'
import './weapons.js'
import './devices.js'

export { CFG, KINDS, WEAPONS, AMMO, DEVICES }

const PRONE_ZONES = [
  [0.78, 0.22, 0.22, 'head'], [0.44, 0.21, 0.32, 'body'], [0.05, 0.2, 0.32, 'body'],
  [-0.38, 0.15, 0.28, 'leg'], [-0.68, 0.12, 0.21, 'leg']
]
const clone = (o) => JSON.parse(JSON.stringify(o))

function newPlayer(start) {
  return {
    x: start.x, z: start.z, yaw: start.yaw, pitch: 0, vx: 0, vz: 0, fwd: 0, side: 0, speed: 0,
    hp: 100, stamina: 100, tired: 0, aim: 0, bands: 0,
    fireCd: 0, reload: 0, heal: 0, hurt: 0, kick: 0, invuln: 0, swap: 0, dead: false,
    stride: 0, aimFocus: 0,
    // lamp: 手电开着没有。不进存档：读档回来总是亮的
    lamp: true,
    // weapons: 已有的枪及各自弹仓；ammo: 按弹药种类计的备弹；items: 钥匙类物品
    weapons: {}, ammo: {}, weapon: null, items: {},
    // mag / reserve 永远指「手里这把」，HUD、枪声尾音和补给判断都只关心当前武器。
    get mag() { return this.weapon ? this.weapons[this.weapon].mag : 0 },
    set mag(v) { if (this.weapon) this.weapons[this.weapon].mag = v },
    get reserve() { return this.weapon ? this.ammo[WEAPONS[this.weapon].ammo] || 0 : 0 },
    set reserve(v) { if (this.weapon) this.ammo[WEAPONS[this.weapon].ammo] = v }
  }
}

export class Game {
  // chapter: 章节对象（chapters/index.js 的 loadChapter 取得）；opts 同 load()
  constructor(chapter, opts) {
    this.events = []
    this.load(chapter, opts)
  }

  emit(type, data = {}) {
    const ev = { type, ...data }
    this.events.push(ev)
    // 章节脚本直接挂在规则事件上（拾取、击杀、进阶段……），通用层不需要认识具体物件。
    this.ch.on?.[type]?.(this, ev)
  }

  // ---------- 章节 ----------
  // opts.carry: 上一章带过来的状态（carry() 的返回值）；opts.save: 本章的存档快照
  load(chapter, opts = {}) {
    this.ch = chapter
    this.carryIn = opts.carry || null
    this.walls = buildWalls(chapter)
    this.propBoxes = chapter.props.map(propBox)
    this.roomById = Object.fromEntries(chapter.rooms.map((r) => [r.id, r]))
    this.steppers = chapter.things.filter((t) => t.kind === 'device' && this.device(t)?.step)
    this.reset(opts.save)
  }

  // 回到本章起点（沿用入章时带来的状态），或从本章的存档恢复
  reset(save) {
    const ch = this.ch
    if (save && save.chapter && save.chapter !== ch.id) throw new Error(`存档属于 ${save.chapter}，当前章节是 ${ch.id}`)
    setChapter(ch)
    this.events.length = 0
    this.time = 0
    this.stage = 0
    // 动态难度：1（最宽松）到 10（最凶），随表现浮动，影响伤害、空壳速度与掉落率
    this.rank = 5
    this.drops = []
    this.dropN = 0
    this.dryCd = 0
    this.power = !!ch.power
    this.blackout = 0
    this.holds = {}
    this.holding = null
    this.pad = null
    this.turnHeld = false
    this.ended = false
    this.flags = {}
    this.taken = new Set()
    this.read = new Set()
    // 别的章节读过的文档：{ ch1: [id…] }。本章的在 read 里。
    this.archive = {}
    this.doors = {}
    for (const id in ch.doors) this.doors[id] = { ...ch.doors[id], id, open: false, t: 0, locked: !!ch.doors[id].lock }
    this.p = newPlayer(ch.start)
    this.enemies = []
    this.spawnN = {}
    for (const def of ch.enemies || []) this.spawn(def)
    this.prompt = null
    if (!save) this.applyCarry(this.carryIn || ch.loadout)
    ch.setup?.(this)
    if (save) this.restore(save)
    this.rebuildBlockers()
  }

  // 按章节摆位数据（或脚本临时给的 def）生成一个敌人
  spawn(def) {
    const K = KINDS[def.kind]
    if (!K) throw new Error('未注册的敌人种类：' + def.kind)
    const n = this.spawnN[def.kind] = (this.spawnN[def.kind] ?? -1) + 1
    const e = { kind: def.kind, x: def.x, z: def.z, yaw: def.yaw || 0, t: 0, speed: 0, ...K.spawn(def, n) }
    e.id = def.id ?? e.id ?? def.kind + n
    this.enemies.push(e)
    return e
  }

  enemy(id) {
    return this.enemies.find((e) => e.id === id)
  }

  room(id) {
    return this.roomById[id]
  }

  roomAt(x, z) {
    return roomAt(x, z, this.ch)
  }

  // 本章结束。data 会并进 chapterEnd 事件（最后一章用 ending 给结局代号）
  finish(data = {}) {
    if (this.ended) return
    this.ended = true
    this.emit('chapterEnd', { chapter: this.ch.id, next: this.ch.next ?? null, ...data })
  }

  // 带去下一章的东西：生命、弹药、绷带、武器、已读文档、难度评级，以及本章点名保留的钥匙类物品
  carry() {
    const p = this.p
    const keep = (this.ch.carryItems || []).filter((id) => p.items[id])
    return {
      hp: p.hp, bands: p.bands, rank: this.rank, weapon: p.weapon,
      weapons: clone(p.weapons), ammo: { ...p.ammo },
      items: Object.fromEntries(keep.map((id) => [id, true])),
      read: { ...this.archive, [this.ch.id]: [...this.read] }
    }
  }

  applyCarry(c) {
    if (!c) return
    const p = this.p
    // 上一章只剩一口气也别让下一章第一下就倒
    p.hp = Math.min(100, Math.max(c.hp ?? 100, 50))
    p.bands = c.bands || 0
    this.rank = c.rank ?? 5
    for (const id in c.weapons || {}) if (WEAPONS[id]) p.weapons[id] = { mag: c.weapons[id].mag ?? WEAPONS[id].mag }
    p.ammo = { ...c.ammo }
    p.weapon = p.weapons[c.weapon] ? c.weapon : this.weaponList()[0] || null
    p.items = { ...c.items }
    this.archive = { ...c.read }
    // 重玩已经读过文档的章节时，文档不必再读一遍
    if (this.archive[this.ch.id]) {
      this.read = new Set(this.archive[this.ch.id])
      delete this.archive[this.ch.id]
    }
  }

  // 全部章节合计读过的文档数
  readCount() {
    return this.read.size + Object.values(this.archive).reduce((n, ids) => n + ids.length, 0)
  }

  // ---------- 存读档 ----------
  snapshot() {
    const p = this.p
    const holds = {}
    for (const id in this.holds) holds[id] = { notch: this.holds[id].notch, done: !!this.holds[id].done }
    return {
      chapter: this.ch.id,
      stage: this.stage, power: this.power, flags: { ...this.flags }, holds,
      rank: this.rank, dropN: this.dropN, drops: this.drops.map((d) => ({ ...d })),
      taken: [...this.taken], read: [...this.read], archive: clone(this.archive),
      open: Object.keys(this.doors).filter((k) => this.doors[k].open),
      unlocked: Object.keys(this.doors).filter((k) => !this.doors[k].locked),
      dead: this.enemies.filter((e) => e.state === 'dead').map((e) => e.id),
      p: {
        x: p.x, z: p.z, yaw: p.yaw, hp: Math.max(p.hp, 40), bands: p.bands,
        weapon: p.weapon, weapons: clone(p.weapons), ammo: { ...p.ammo }, items: { ...p.items }
      },
      ...this.ch.snapshot?.(this)
    }
  }

  restore(s) {
    this.stage = s.stage
    this.power = s.power
    this.rank = s.rank ?? 5
    this.dropN = s.dropN || 0
    this.drops = (s.drops || []).map((d) => ({ ...d }))
    this.flags = { ...s.flags }
    for (const id in s.holds || {}) {
      const steps = this.device(this.thing(id))?.hold?.steps || 1
      const h = s.holds[id]
      this.holds[id] = { notch: h.notch || 0, done: !!h.done, v: h.done ? 1 : (h.notch || 0) / steps }
    }
    this.taken = new Set(s.taken)
    this.read = new Set(s.read)
    this.archive = clone(s.archive || {})
    for (const k of s.unlocked) if (this.doors[k]) this.doors[k].locked = false
    for (const k of s.open) {
      if (!this.doors[k]) continue
      this.doors[k].open = true
      this.doors[k].t = 1
    }
    const p = this.p
    const { weapons, ammo, items, ...rest } = s.p
    Object.assign(p, rest, { weapons: {}, ammo: { ...ammo }, items: { ...items } })
    for (const id in weapons || {}) if (WEAPONS[id]) p.weapons[id] = { ...weapons[id] }
    if (!p.weapons[p.weapon]) p.weapon = this.weaponList()[0] || null
    // 重新取得鼠标控制前留半步喘息；附近的敌人仍然正常读招、追逐。
    p.invuln = 1.25
    for (const e of this.enemies) {
      if (s.dead.includes(e.id)) {
        e.state = 'dead'
        e.t = 9
      }
    }
    // 读档不是逐帧还原：敌人回到章节摆位，由章节按阶段和标记把该醒的叫醒。
    this.ch.restore?.(this, s)
  }

  rebuildBlockers() {
    this.blockers = [...this.walls.solid, ...this.propBoxes]
    this.sight = [...this.walls.solid, ...this.propBoxes.filter((b) => b.h >= 1.4)]
    this.interactionWalls = [...this.walls.solid]
    for (const id in this.doors) {
      const d = this.doors[id]
      if (!d.open) {
        const b = doorBox(d)
        this.blockers.push(b)
        this.sight.push(b)
        this.interactionWalls.push(b)
      }
    }
  }

  // ---------- 导航 ----------
  // 从 (x,z) 去 (tx,tz)：同房间或可直视时直走，否则经由开着的门（房间图 BFS）
  navTarget(x, z, tx, tz) {
    // 章节可以接管寻路（同一间屋里也要绕长货架的地图）；没给这个钩子、或它返回 undefined 时照旧走房间图
    const own = this.ch.navTarget?.(this, x, z, tx, tz)
    if (own !== undefined) return own
    const a = this.roomAt(x, z)
    const b = this.roomAt(tx, tz)
    if (!a || !b || a === b) return [tx, tz]
    const prev = { [a]: null }
    const queue = [a]
    while (queue.length) {
      const cur = queue.shift()
      if (cur === b) break
      for (const id in this.doors) {
        const d = this.doors[id]
        if (!d.open || !d.rooms.includes(cur)) continue
        const next = d.rooms[0] === cur ? d.rooms[1] : d.rooms[0]
        if (next in prev) continue
        prev[next] = { from: cur, door: d }
        queue.push(next)
      }
    }
    if (!(b in prev)) return null
    let step = prev[b]
    while (step && step.from !== a) step = prev[step.from]
    const d = step.door
    // 目标点：门洞中心再往下一间屋里探 0.9m
    const next = d.rooms[0] === a ? d.rooms[1] : d.rooms[0]
    const r = this.roomById[next]
    let px = d.axis === 'x' ? d.at : d.pos
    let pz = d.axis === 'x' ? d.pos : d.at
    const near = Math.hypot(px - x, pz - z) < 1.1
    if (near && r) {
      if (d.axis === 'x') px += (r.x0 + r.x1) / 2 > d.at ? 0.9 : -0.9
      else pz += (r.z0 + r.z1) / 2 > d.at ? 0.9 : -0.9
    }
    return [px, pz]
  }

  moveToward(e, tx, tz, speed, dt, radius = e.r) {
    const t = this.navTarget(e.x, e.z, tx, tz)
    if (!t) return false
    let dx = t[0] - e.x
    let dz = t[1] - e.z
    const d = Math.hypot(dx, dz)
    if (d < 0.05) return true
    dx /= d
    dz /= d
    // 卡住时侧移绕开货架
    if (e.side) {
      const sx = -dz * e.side
      const sz = dx * e.side
      dx = dx * 0.35 + sx
      dz = dz * 0.35 + sz
      const n = Math.hypot(dx, dz)
      dx /= n
      dz /= n
    }
    const ox = e.x
    const oz = e.z
    e.x += dx * speed * dt
    e.z += dz * speed * dt
    collide(e, radius, this.blockers)
    const moved = Math.hypot(e.x - ox, e.z - oz)
    if (moved < speed * dt * 0.35) {
      e.stuck += dt
      if (e.stuck > 0.35 && !e.side) {
        e.side = Math.random() < 0.5 ? 1 : -1
        e.sideT = 0.9
      }
    } else e.stuck = 0
    if (e.side) {
      e.sideT -= dt
      if (e.sideT <= 0) e.side = 0
    }
    e.yaw += angDiff(Math.atan2(-dx, -dz), e.yaw) * Math.min(1, dt * 7)
    e.speed = moved / dt
    return true
  }

  collide(o, r) {
    collide(o, r, this.blockers)
  }

  canSee(ax, az, bx, bz) {
    return !blocked(ax, az, bx, bz, this.sight)
  }

  // 动静：枪声、奔跑的脚步、踢击。靠听觉的敌人在自己的 hear() 里决定理不理。
  noise(x, z, r, src) {
    const n = { x, z, r, src }
    for (const e of this.enemies) KINDS[e.kind].hear?.(this, e, n)
  }

  // ---------- 目标与提示（章节提供） ----------
  // 同一句提示和同一枚地图标记，免得忘拿钥匙的人被指回锁住的门。
  objectiveTarget() {
    return this.ch.objectiveTarget?.(this) ?? null
  }

  objective() {
    return this.ch.objective?.(this) ?? this.ch.objectives?.[this.stage] ?? ''
  }

  sheltered() {
    const id = this.roomAt(this.p.x, this.p.z)
    return !!this.roomById[id]?.safe || !!this.ch.sheltered?.(this, id)
  }

  // ---------- 物品与武器 ----------
  has(id) {
    return !!this.p.items[id]
  }

  thing(id) {
    return this.ch.things.find((t) => t.id === id)
  }

  device(t) {
    return t && (this.ch.devices?.[t.device || t.id] || DEVICES[t.device])
  }

  // 已有的枪，按槽位排序
  weaponList() {
    return Object.keys(this.p.weapons).sort((a, b) => WEAPONS[a].slot - WEAPONS[b].slot)
  }

  giveWeapon(id, mag) {
    const p = this.p
    if (!WEAPONS[id]) throw new Error('未注册的武器：' + id)
    if (!p.weapons[id]) p.weapons[id] = { mag: mag ?? WEAPONS[id].mag }
    else if (mag != null) p.weapons[id].mag = mag
    if (!p.weapon) p.weapon = id
  }

  addAmmo(type, n) {
    this.p.ammo[type] = (this.p.ammo[type] || 0) + n
  }

  // 换到另一把枪：打断换弹，枪要放下再举起来的一小段时间里不能瞄也不能开
  equip(id) {
    const p = this.p
    if (!id || !p.weapons[id] || id === p.weapon || p.dead || p.kick > 0 || p.heal > 0) return false
    p.weapon = id
    p.reload = 0
    p.swap = CFG.SWAP
    p.fireCd = Math.max(p.fireCd, CFG.SWAP)
    p.aimFocus = 0
    this.emit('weapon', { id })
    return true
  }

  // ---------- 玩家 ----------
  hurt(dmg, fromX, fromZ, kind) {
    const p = this.p
    if (p.dead || p.invuln > 0 || this.ended || this.sheltered()) return
    if (this.god) return
    dmg = Math.round(dmg * (0.7 + this.rank * 0.06))
    this.rank = Math.max(1, this.rank - dmg * 0.05)
    p.hp -= dmg
    p.hurt = 0.5
    p.invuln = 0.9
    p.heal = 0
    p.reload = 0
    const dx = p.x - fromX
    const dz = p.z - fromZ
    const d = Math.hypot(dx, dz) || 1
    p.vx = dx / d * 5
    p.vz = dz / d * 5
    this.emit('hurt', { dmg, kind })
    if (p.hp <= 0) {
      p.hp = 0
      p.dead = true
      this.emit('death', { kind })
    }
  }

  // 倒下后从检查点重来：连续倒下得越多，动态难度压得越低（streak 是没摸到新检查点之前连着倒下的次数）
  easeRetry(streak) {
    this.rank = Math.max(1, this.rank - CFG.RETRY_EASE * streak)
    if (streak < 2) return
    // 同一段路连着倒下两次：检查点存下来的那点血和空口袋多半就是原因
    const p = this.p
    p.hp = Math.max(p.hp, CFG.RETRY_HP)
    p.bands = Math.max(p.bands, 1)
  }

  setStage(n) {
    if (n <= this.stage) return
    this.stage = n
    this.rank = Math.min(10, this.rank + 0.4)
    this.emit('stage', { stage: n })
    this.emit('checkpoint')
  }

  // 这件东西此刻能不能互动 / 该不该画出来
  thingActive(t) {
    return !this.taken.has(t.id) && !(t.stage && this.stage < t.stage) && !t.hidden?.(this)
  }

  // 找出面前可互动的东西，写入 this.prompt
  findPrompt() {
    const p = this.p
    const fx = -Math.sin(p.yaw)
    const fz = -Math.cos(p.yaw)
    let best = null
    let bd = 1.9
    const test = (x, z, make) => {
      const dx = x - p.x
      const dz = z - p.z
      const d = Math.hypot(dx, dz)
      if (d < bd && (d < 0.7 || (dx * fx + dz * fz) / d > 0.2)) {
        bd = d
        best = make()
      }
    }
    for (const t of [...this.ch.things, ...this.drops]) {
      if (!this.thingActive(t)) continue
      if (Math.hypot(t.x - p.x, t.z - p.z) >= bd || blocked(p.x, p.z, t.x, t.z, this.interactionWalls)) continue
      test(t.x, t.z, () => ({
        id: t.id, kind: t.kind,
        label: t.kind === 'item' ? `拾取 ${t.label}` : t.kind === 'note' ? `查看 ${t.label}` : this.device(t)?.label?.(this, t) ?? t.label
      }))
    }
    for (const id in this.doors) {
      const d = this.doors[id]
      if (d.open) continue
      test(d.axis === 'x' ? d.at : d.pos, d.axis === 'x' ? d.pos : d.at, () => ({ id, kind: 'door', label: d.label }))
    }
    // 近身踢击：对硬直或跪地的敌人
    if (p.kick <= 0 && p.reload <= 0 && p.heal <= 0) {
      let nearest = CFG.KICK_REACH
      for (const e of this.enemies) {
        if (!this.canKick(e)) continue
        const d = Math.hypot(e.x - p.x, e.z - p.z)
        if (d < nearest) {
          nearest = d
          best = { id: e.id, kind: 'kick', label: KINDS[e.kind].kickable(e) }
        }
      }
    }
    this.prompt = best
  }

  interact() {
    const pr = this.prompt
    const p = this.p
    if (!pr || p.dead) return
    if (pr.kind === 'kick') return this.kick(pr.id)
    if (pr.kind === 'door') return this.tryDoor(pr.id)
    const di = this.drops.findIndex((q) => q.id === pr.id)
    if (di >= 0) {
      const d = this.drops.splice(di, 1)[0]
      if (d.ammo) this.addAmmo(d.ammoType || 'pistol', d.ammo)
      if (d.band) p.bands += d.band
      this.emit('pickup', { id: d.id, label: d.label })
      return
    }
    const t = this.thing(pr.id)
    if (t.kind === 'note') {
      const first = !this.read.has(t.id)
      this.read.add(t.id)
      this.emit('note', { id: t.id, first })
      return
    }
    if (t.kind === 'item') {
      // 先把东西交到手里再发事件：章节挂在 pickup 上的脚本看到的是拿到之后的状态。
      this.taken.add(t.id)
      if (t.weapon) this.giveWeapon(t.weapon)
      if (t.ammo) this.addAmmo(t.ammoType || (t.weapon && WEAPONS[t.weapon].ammo) || 'pistol', t.ammo)
      if (t.band) p.bands += t.band
      if (t.item) p.items[t.item === true ? t.id : t.item] = true
      this.emit('pickup', { id: t.id, label: t.label, weapon: t.weapon })
      return
    }
    this.device(t)?.use?.(this, t)
  }

  // 密码盘：界面只管把数字递进来，判定在装置自己手里
  padThing() {
    return this.thing(this.pad) || this.ch.things.find((t) => this.device(t)?.tryCode)
  }

  tryCode(code) {
    const t = this.padThing()
    return t ? this.device(t).tryCode(this, t, code) : false
  }

  codeHint() {
    const t = this.padThing()
    return t ? this.device(t).hint(this, t) : ''
  }

  tryDoor(id) {
    const d = this.doors[id]
    if (d.locked) {
      // 锁名就是开它要带的物品 id；带不上的锁（没电、要拉链）只能由章节脚本解开
      if (!this.has(d.lock)) {
        this.emit('locked', { id, text: d.lockText || this.ch.lockText?.[d.lock] || '锁着。' })
        return
      }
      d.locked = false
      this.emit('unlock', { id, lock: d.lock })
    }
    this.openDoor(id)
  }

  openDoor(id) {
    const d = this.doors[id]
    if (d.open) return
    d.open = true
    this.rebuildBlockers()
    this.emit('door', { id, shutter: !!d.shutter })
  }

  canKick(e) {
    const p = this.p
    if (!e || !KINDS[e.kind].kickable?.(e)) return false
    const dx = e.x - p.x
    const dz = e.z - p.z
    const d = Math.hypot(dx, dz)
    return d < CFG.KICK_REACH && (d < 0.45 || -dx * Math.sin(p.yaw) - dz * Math.cos(p.yaw) > d * 0.1)
      && !blocked(p.x, p.z, e.x, e.z, this.blockers, 0.3)
  }

  kick(id) {
    const p = this.p
    const e = this.enemy(id)
    if (p.dead || p.kick > 0 || p.reload > 0 || p.heal > 0 || !this.canKick(e)) return
    p.kick = CFG.KICK_TIME
    p.kickTarget = id
    p.invuln = Math.max(p.invuln, CFG.KICK_TIME - 0.07)
    p.vx = p.vz = 0
    p.yaw = Math.atan2(-(e.x - p.x), -(e.z - p.z))
    p.kickYaw = p.yaw
    this.emit('kickStart', { id, yaw: p.yaw })
  }

  kickImpact(id) {
    const p = this.p
    const e = this.enemy(id)
    if (!e || e.state === 'dead' || Math.hypot(e.x - p.x, e.z - p.z) > CFG.KICK_REACH + 0.15) return
    let count = 0
    // 波及范围放在被踢者身后；背对菲比、隔着柜台的敌人不会凭空摔倒。
    for (const o of this.enemies) {
      const K = KINDS[o.kind]
      if (!K.kicked || o.state === 'dead' || o.state === 'dormant' || o.state === 'hidden') continue
      const dx = o.x - p.x
      const dz = o.z - p.z
      const d = Math.hypot(dx, dz)
      if (o !== e && (Math.hypot(o.x - e.x, o.z - e.z) > 1.65 || -Math.sin(p.kickYaw) * dx - Math.cos(p.kickYaw) * dz < d * 0.35)) continue
      if (blocked(p.x, p.z, o.x, o.z, this.blockers, 0.3)) continue
      count++
      K.kicked(this, o, o === e, dx / (d || 1), dz / (d || 1))
    }
    if (count) {
      this.emit('kick', { id, x: e.x, z: e.z, count })
      this.noise(p.x, p.z, 6, 'kick')
    }
  }

  // 所有的枪都打空了（弹匣和备弹都是零）还扣扳机：从衣袋里摸出最后几发，隔一阵才有下一次。
  // 空壳只有中了枪才踢得倒，没有这一条的话，带着零子弹读档的人可能哪儿也去不了。
  // 章节自己另有安排的段落（ownDry 返回 true，比如顶层店长战的抽屉）不重复给。
  lastRounds() {
    const p = this.p
    if (this.dryCd > 0 || this.ch.ownDry?.(this)) return
    const W = this.weaponList().map((id) => WEAPONS[id]).find((w) => w.drop)
    if (!W) return
    const left = Object.values(p.weapons).reduce((n, w) => n + w.mag, 0) + Object.values(p.ammo).reduce((n, a) => n + a, 0)
    if (left > 0) return
    this.dryCd = CFG.DRY_CD
    this.addAmmo(W.ammo, CFG.DRY_ROUNDS)
    this.emit('pickup', { id: 'pocket', label: `衣袋里翻出的${W.drop.label}（${CFG.DRY_ROUNDS}）` })
  }

  // 击杀：涨难度、掷补给。能被打死的种类在自己的 hit / kicked 里调用。
  kill(e) {
    e.state = 'dead'
    e.t = 0
    this.rank = Math.min(10, this.rank + 0.5)
    this.rollDrop(e)
    this.emit('kill', { id: e.id, kind: e.kind, x: e.x, z: e.z })
  }

  // 掉落率跟着需求和难度走：越缺子弹、越低难度，越容易掉；打空了必掉
  rollDrop(e) {
    const p = this.p
    // 弹药补给只跟「带掉落表的那把枪」走（按槽位取第一把）；霰弹这类稀缺弹靠章节手摆。
    const W = this.weaponList().map((id) => WEAPONS[id]).find((w) => w.drop)
    const ammo = W ? p.weapons[W.id].mag + (p.ammo[W.ammo] || 0) : 0
    const ease = (5 - this.rank) * 0.04
    const pBand = (p.hp < 50 && p.bands === 0 ? 0.5 : p.bands < 2 ? 0.12 : 0.04) + ease
    const pAmmo = Math.max(0.15, Math.min(0.75, 0.75 - ammo * 0.05)) + ease
    const r = ammo === 0 ? pBand : Math.random()
    let d = null
    if (r < pBand && ammo > 0) d = { band: 1, label: '急救绷带' }
    else if (W && r < pBand + pAmmo) d = { ammo: W.drop.n + (this.rank < 4 ? W.drop.easy : 0) + Math.floor(Math.random() * W.drop.spread), ammoType: W.ammo, label: W.drop.label }
    if (!d) return
    Object.assign(d, { id: 'drop' + this.dropN++, kind: 'item', x: e.x, z: e.z, y: 0.08 })
    this.drops.push(d)
    this.emit('drop', { id: d.id, x: d.x, z: d.z })
  }

  // 开枪：ox..dz 是镜头射线；返回（第一颗弹丸的）命中信息供渲染层放特效
  shoot(ox, oy, oz, dx, dy, dz) {
    const p = this.p
    const W = WEAPONS[p.weapon]
    if (!W || p.fireCd > 0 || p.reload > 0 || p.aim < 0.7 || p.kick > 0 || p.heal > 0 || p.dead) return null
    if (p.mag <= 0) {
      p.fireCd = 0.55
      this.emit('dry', { reserve: p.reserve })
      this.lastRounds()
      return null
    }
    if (!this.god) p.mag--
    p.fireCd = W.fireCd
    p.aimFocus = Math.max(0, p.aimFocus - W.kick)
    const hits = []
    if (W.pellets > 1 || W.spread) {
      // 以射线为轴取两根垂直向量，弹丸在这个圆盘里均匀散开
      const len = Math.hypot(dx, dy, dz) || 1
      const hl = Math.hypot(dx, dz)
      const rx = hl > 1e-4 ? dz / hl : 1
      const rz = hl > 1e-4 ? -dx / hl : 0
      const ux = -rz * dy / len
      const uy = (rz * dx - rx * dz) / len
      const uz = rx * dy / len
      for (let i = 0; i < W.pellets; i++) {
        const a = Math.random() * Math.PI * 2
        const s = Math.sqrt(Math.random()) * W.spread * len
        const c = Math.cos(a) * s
        const q = Math.sin(a) * s
        hits.push(this.trace(ox, oy, oz, dx + rx * c + ux * q, dy + uy * q, dz + rz * c + uz * q))
      }
    } else hits.push(this.trace(ox, oy, oz, dx, dy, dz))
    this.emit('shot', { hit: hits[0], hits, weapon: W.id })
    // 同一个敌人身上的弹丸合并结算：伤害相加，只起一次受击反应，部位取中得最多的那处
    const struck = new Map()
    for (const h of hits) {
      if (!h.enemy) continue
      const s = struck.get(h.enemy) || { zones: {}, n: 0, first: h }
      s.zones[h.zone] = (s.zones[h.zone] || 0) + 1
      s.n++
      struck.set(h.enemy, s)
    }
    for (const [e, s] of struck) {
      const zone = Object.keys(s.zones).sort((a, b) => s.zones[b] - s.zones[a])[0]
      const h = { ...(hits.find((q) => q.enemy === e && q.zone === zone) || s.first), power: s.n * W.dmg }
      if (W.knock && h.t < W.knock) {
        const d = Math.hypot(e.x - p.x, e.z - p.z) || 1
        h.knock = [(e.x - p.x) / d, (e.z - p.z) / d]
      }
      this.damage(e, h)
      // 近距离吃了大半发的那只被掀倒时，紧挨着它的同类也跟着倒（只算擦伤）：弹丸本身在这个距离上还没散开
      if (!W.splash || !h.knock || s.n < W.pellets / 2) continue
      for (const o of this.enemies) {
        // 只带倒「会被掀倒」的那一类（有仰倒姿势的）：模特、顾客不会倒，也就不该隔着同伴掉漆
        if (o === e || struck.has(o) || o.kind !== e.kind || !KINDS[o.kind].prone || ['dead', 'hidden', 'dormant', 'down'].includes(o.state)) continue
        const d = Math.hypot(o.x - p.x, o.z - p.z) || 1
        if (Math.hypot(o.x - e.x, o.z - e.z) > W.splash || d > W.knock + 0.5 || !this.canSee(p.x, p.z, o.x, o.z)) continue
        this.damage(o, { kind: o.kind, zone: 'body', side: 1, enemy: o, t: d, x: o.x, y: o.h * 0.6, z: o.z, power: W.dmg * 2, knock: [(o.x - p.x) / d, (o.z - p.z) / d], splash: true })
      }
    }
    this.noise(p.x, p.z, W.loud, 'shot')
    return hits[0]
  }

  // 射线检测：墙、道具与敌人（分头 / 身 / 腿），返回最近命中
  trace(ox, oy, oz, dx, dy, dz) {
    let best = Math.min(60, rayBoxes(ox, oy, oz, dx, dy, dz, this.blockers))
    if (dy < 0) best = Math.min(best, -oy / dy)
    else if (dy > 0) best = Math.min(best, (3.2 - oy) / dy)
    let hit = { kind: 'wall' }
    for (const e of this.enemies) {
      if (e.state === 'dead' || e.state === 'hidden') continue
      const K = KINDS[e.kind]
      if (K.prone?.(e)) {
        // 仰倒后头落在髋部后方，脚留在前方；补枪瞄的是横躺的身体而非直立的空气墙。
        for (const [along, y, r, zone] of PRONE_ZONES) {
          const x = ox - e.x - Math.sin(e.yaw) * along
          const z = oz - e.z - Math.cos(e.yaw) * along
          const b = x * dx + (oy - y) * dy + z * dz
          const a = dx * dx + dy * dy + dz * dz
          const disc = b * b - a * (x * x + (oy - y) ** 2 + z * z - r * r)
          if (disc < 0 || a < 1e-8) continue
          const t = (-b - Math.sqrt(disc)) / a
          if (t < 0.02 || t >= best) continue
          best = t
          hit = { kind: e.kind, zone, enemy: e }
        }
        continue
      }
      // 沿射线取离敌人轴线最近的点，按高度分头 / 身 / 腿
      const ex = e.x - ox
      const ez = e.z - oz
      const hl = Math.hypot(dx, dz) || 1e-6
      const t = (ex * dx + ez * dz) / (hl * hl)
      if (t < 0.2 || t > best) continue
      const px = ox + dx * t - e.x
      const pz = oz + dz * t - e.z
      const y = oy + dy * t
      const top = e.h * (K.low ? K.low(e) : 1)
      if (y < 0 || y > top + 0.05) continue
      const lateral = px * Math.cos(e.yaw) - pz * Math.sin(e.yaw)
      const zone = y > top - 0.3 ? 'head' : y < top * 0.45 ? 'leg'
        : K.arms && Math.abs(lateral) > e.r * 0.65 ? 'arm' : 'body'
      const rad = zone === 'head' ? 0.17 : zone === 'arm' ? e.r + 0.09 : e.r
      if (Math.hypot(px, pz) > rad) continue
      best = t
      hit = { kind: e.kind, zone, side: lateral >= 0 ? 1 : -1, enemy: e }
    }
    hit.t = best
    hit.x = ox + dx * best
    hit.y = oy + dy * best
    hit.z = oz + dz * best
    return hit
  }

  // 把一次命中交给敌人种类结算，并发出 hit 事件
  damage(e, hit) {
    const wasDown = e.state === 'down'
    const effect = (zone) => this.emit('hit', {
      id: e.id, kind: e.kind, zone, bodyZone: hit.zone, side: hit.side || 1, down: wasDown,
      x: hit.x ?? e.x, y: hit.y ?? e.h * 0.6, z: hit.z ?? e.z
    })
    const K = KINDS[e.kind]
    if (K.hit) K.hit(this, e, hit, effect)
    else effect('plastic')
  }

  // 一发手枪弹的完整后果：命中结算 + 枪声
  applyHit(e, hit) {
    if (e) this.damage(e, hit)
    this.noise(this.p.x, this.p.z, WEAPONS.pistol.loud, 'shot')
  }

  // inp: {mx,mz,sprint,aim,fire,reloadPressed,healPressed,interactPressed,interactHeld,lightPressed,weaponSlot,weaponNext}
  // view: 镜头水平朝向 {fx,fz} 与半视角余弦 cos，用于「看着它」的判定
  step(dt, inp, view) {
    this.time += dt
    const p = this.p
    // 读档重试已有降级；安全屋里辨方向、翻线索的时间不应把评级推到上限。
    if (!p.dead && !this.ended && !this.sheltered() && p.hurt <= 0) this.rank = Math.min(10, this.rank + dt * 0.004)
    this.blackout = Math.max(0, this.blackout - dt)
    this.dryCd = Math.max(0, this.dryCd - dt)
    for (const id in this.doors) {
      const d = this.doors[id]
      if (d.open && d.t < 1) d.t = Math.min(1, d.t + dt / (d.shutter ? 4 : 0.5))
    }
    if (this.ended) return
    if (!p.dead) this.stepPlayer(dt, inp)
    for (const e of this.enemies) KINDS[e.kind].step(this, e, dt, view)
    this.triggers()
    this.findPrompt()
  }

  stepPlayer(dt, inp) {
    const p = this.p
    p.fireCd = Math.max(0, p.fireCd - dt)
    p.hurt = Math.max(0, p.hurt - dt)
    p.invuln = Math.max(0, p.invuln - dt)
    p.kick = Math.max(0, p.kick - dt)
    p.swap = Math.max(0, p.swap - dt)
    if (p.kickTarget && p.kick <= CFG.KICK_TIME - CFG.KICK_CONTACT) {
      this.kickImpact(p.kickTarget)
      p.kickTarget = null
    }
    const busy = p.kick > 0
    const turn = inp.sprint && inp.mz < -0.6
    if (turn && !this.turnHeld && !busy && p.reload <= 0 && p.heal <= 0 && !this.holding && !inp.aim) {
      p.yaw = angDiff(p.yaw + Math.PI, 0)
      p.vx = p.vz = 0
      this.emit('quickTurn', { yaw: p.yaw })
    }
    this.turnHeld = turn
    // 切枪：数字键直选槽位，滚轮按槽位顺序轮换
    if (inp.weaponSlot || inp.weaponNext) {
      const list = this.weaponList()
      if (inp.weaponSlot) this.equip(list.find((id) => WEAPONS[id].slot === inp.weaponSlot))
      else if (list.length > 1) this.equip(list[(list.indexOf(p.weapon) + Math.sign(inp.weaponNext) + list.length) % list.length])
    }
    const W = WEAPONS[p.weapon]
    const wantAim = inp.aim && !!W && p.reload <= 0 && p.heal <= 0 && !busy && p.swap <= 0
    p.aim += ((wantAim ? 1 : 0) - p.aim) * Math.min(1, dt * 11)
    const focus = wantAim ? Math.hypot(inp.mx, inp.mz) < 0.1 ? 1 : 0.42 : 0
    p.aimFocus += (focus - p.aimFocus) * Math.min(1, dt * (wantAim ? 4 : 12))

    if (inp.reloadPressed && W && p.reload <= 0 && p.mag < W.mag && p.reserve > 0 && p.heal <= 0 && !busy) {
      p.reload = W.reload
      this.emit('reload', { phase: 0, weapon: W.id })
    }
    if (p.reload > 0) {
      // 逐发装填的枪：扣扳机就停手，已经塞进去的不丢
      if (W.perRound && inp.fire && p.mag > 0) {
        p.reload = 0
        this.emit('reload', { phase: 2, weapon: W.id })
      }
    }
    if (p.reload > 0) {
      const before = p.reload
      p.reload -= dt
      if (before > W.reload * 0.45 && p.reload <= W.reload * 0.45) this.emit('reload', { phase: 1, weapon: W.id })
      if (p.reload <= 0) {
        const n = Math.min(W.perRound ? 1 : W.mag - p.mag, p.reserve)
        p.mag += n
        p.reserve -= n
        if (W.perRound && p.mag < W.mag && p.reserve > 0) p.reload = W.reload
        else this.emit('reload', { phase: 2, weapon: W.id })
      }
    }
    if (inp.healPressed && p.bands > 0 && p.heal <= 0 && p.hp < 100 && p.reload <= 0 && !busy) {
      p.heal = CFG.HEAL
      this.emit('healStart')
    }
    if (p.heal > 0) {
      p.heal -= dt
      if (p.heal <= 0) {
        p.bands--
        p.hp = Math.min(100, p.hp + CFG.HEAL_HP)
        this.emit('healed')
      }
    }
    if (inp.interactPressed && !busy) this.interact()
    // 手电开关：通用层只管亮灭，拿它做规则的是章节（顶层的「请顾客闭上眼睛」）
    if (inp.lightPressed) {
      p.lamp = !p.lamp
      this.emit('lamp', { on: p.lamp })
    }

    // 按住类装置（手拉链、摇把）：进度在装置自己手里，这里只负责每步喂输入
    for (const t of this.steppers) this.device(t).step(this, t, dt, inp)

    // 移动：相对镜头朝向；瞄准、治疗、后退都会变慢
    let mx = inp.mx
    let mz = turn && !inp.aim ? 0 : inp.mz
    const ml = Math.hypot(mx, mz)
    if (ml > 1) {
      mx /= ml
      mz /= ml
    }
    const canRun = inp.sprint && mz > 0.3 && p.aim < 0.3 && p.heal <= 0 && p.reload <= 0 && p.tired <= 0 && p.kick <= 0 && !this.holding
    let speed = canRun ? CFG.RUN : CFG.WALK
    if (p.aim > 0.3 || p.heal > 0) speed = CFG.AIM
    else if (mz < -0.3) speed = CFG.BACK
    if (p.hp < 30) speed *= 0.86
    if (p.kick > 0 || this.holding) speed = 0
    if (canRun && ml > 0.1) {
      p.stamina -= 21 * dt
      p.rest = 0.9
      if (p.stamina <= 0) {
        p.stamina = 0
        p.tired = 2.2
        this.emit('tired')
      }
    } else {
      p.rest = (p.rest || 0) - dt
      if (p.rest <= 0) p.stamina = Math.min(100, p.stamina + 16 * dt)
    }
    p.tired = Math.max(0, p.tired - dt)
    p.running = canRun && ml > 0.1
    const fx = -Math.sin(p.yaw)
    const fz = -Math.cos(p.yaw)
    const tvx = (fx * mz - fz * mx) * speed
    const tvz = (fz * mz + fx * mx) * speed
    const k = Math.min(1, dt * (p.hurt > 0.3 ? 2 : 10))
    p.vx += (tvx - p.vx) * k
    p.vz += (tvz - p.vz) * k
    p.x += p.vx * dt
    p.z += p.vz * dt
    collide(p, CFG.R, this.blockers)
    p.speed = Math.hypot(p.vx, p.vz)
    p.fwd = p.vx * fx + p.vz * fz
    p.side = -p.vx * fz + p.vz * fx
    if (p.speed > 0.6) {
      p.stride += p.speed * dt
      const len = p.running ? 1.15 : 0.78
      if (p.stride > len) {
        p.stride = 0
        const room = this.roomAt(p.x, p.z)
        this.emit('step', { run: p.running, room, floor: this.roomById[room]?.floor })
        // 跑起来的脚步听得见，走路不算
        if (p.running) this.noise(p.x, p.z, 9, 'run')
      }
    }
    // 章节在玩家这一拍里的脚本：出口判定之类必须赶在敌人行动之前
    this.ch.playerStep?.(this, dt, inp)
  }

  // 位置 / 阶段触发的脚本事件：once(key, 条件, fn) 每个 key 只触发一次（记在 flags 里，随存档走）
  triggers() {
    const f = this.flags
    const once = (key, cond, fn) => {
      if (!f[key] && cond) {
        f[key] = true
        fn()
      }
    }
    this.ch.triggers?.(this, once, this.roomAt(this.p.x, this.p.z))
  }
}
