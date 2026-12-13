// 「普通玩家」机器人的公共部分：只通过规则层的输入（方向、朝向、扳机、按键）玩游戏，
// 不改坐标、血量、门或敌人；倒下就从最近一个检查点读档重来，和 main.js 的重试走同一条规则。
// 它和各章测试里「瞄得准、走位完美」的固定路线不是一回事：这里的人瞄不准、反应慢半拍、
// 读招一半靠蒙、偶尔不照规矩来、不认识最短的路。各章的打法写在 tests/bots/ch*.mjs。
import { Game, KINDS, WEAPONS } from '../../src/game.js'
import { blocked } from '../../src/map.js'
import { createNav } from '../../src/chapters/ch2/nav.js'
import { idle, dt } from '../helpers.mjs'

export const HUMAN = {
  AIM_ERR: 6 * Math.PI / 180,   // 每一枪的水平偏差上限（均匀分布，垂直方向减半）
  WHIFF: 0.3,                   // 这么多比例的射击干脆打空
  REACT: [0.4, 0.6],            // 看见、听见到开始动作的延迟
  DODGE: 0.5,                   // 敌人抬手时，读对并躲开的概率
  CAP: 40 * 60,                 // 一章最多模拟这么久
  STALL: 6 * 60                 // 这么久没有进阶段：记为卡死
}

const clone = (o) => JSON.parse(JSON.stringify(o))
const LOG = !!process.env.BOT_LOG
export const lcg = (seed) => {
  let s = seed >>> 0
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296
}
// 规则层的随机数（敌人侧移、掉落、散布）也固定下来
export function seeded(seed, fn) {
  const random = Math.random
  Math.random = lcg(seed)
  try {
    return fn()
  } finally {
    Math.random = random
  }
}

export class Bot {
  // o: { carry 上一章带来的状态, save 从这份存档开始, human 覆盖 HUMAN 里的参数 }
  constructor(ch, brain, seed, o = {}) {
    this.ch = ch
    this.brain = brain
    this.H = { ...HUMAN, ...o.human }
    this.rnd = lcg(seed * 7919 + 13)
    this.game = new Game(ch, o.save ? { save: clone(o.save) } : o.carry ? { carry: clone(o.carry) } : undefined)
    this.nav = createNav(this.game)
    this.save = o.save ? clone(o.save) : clone(this.game.snapshot())
    // 这一局摸到过的每一个检查点（零弹药排查要从它们各自重开一遍）
    this.saves = [clone(this.save)]
    this.streak = 0
    this.clock = 0      // 累计模拟时间：倒下重来不清零
    this.epoch = 0      // 每倒下一次加一，正在做的动作据此放弃
    this.mem = {}       // 这条命里的临时记忆（反应计时之类）
    this.persona = {}   // 这位玩家的习惯：整局不变
    this.did = {}       // 做过的一次性的事：倒下也不忘
    this.failed = {}
    this.count = {}
    this.dest = null
    this.stat = { deaths: 0, deathsAt: [], hurt: 0, dmg: 0, shots: 0, hits: 0, stuck: null, progress: 0, dryTime: 0, lowStreak: 9 }
    Object.assign(this.persona, {
      runner: this.chance(0.6), kicker: this.chance(0.7), healAt: this.pick(40, 65), reach: this.pick(5, 8),
      vigil: this.pick(0.3, 0.8), wander: this.pick(0.05, 0.2)
    })
    brain.init?.(this)
  }

  get p() { return this.game.p }
  pick(a, b) { return a + (b - a) * this.rnd() }
  chance(k) { return this.rnd() < k }
  react() { return this.pick(...this.H.REACT) }
  // 这位玩家会不会去做某件可做可不做的事（整局固定）
  wants(key, prob = 1) { return this.persona['w:' + key] ??= this.rnd() < prob }
  dist(e) { return Math.hypot(e.x - this.p.x, e.z - this.p.z) }
  sees(e) { return this.game.canSee(this.p.x, this.p.z, e.x, e.z) }
  over(epoch) { return this.epoch !== epoch || this.game.ended || !!this.stat.stuck }

  // cond 持续成立满一个反应时间以后才算「注意到了」
  noticed(key, cond = true) {
    const m = this.mem
    if (!cond) {
      delete m[key]
      return false
    }
    m[key] ??= this.clock + this.react()
    return this.clock >= m[key]
  }

  ammo(id) {
    const p = this.p
    return p.weapons[id] ? p.weapons[id].mag + (p.ammo[WEAPONS[id].ammo] || 0) : 0
  }

  ammoTotal() {
    return Object.keys(this.p.weapons).reduce((n, id) => n + this.ammo(id), 0)
  }

  // ---------- 一步 ----------
  tick(inp = {}) {
    const g = this.game
    const p = g.p
    if (g.ended || this.stat.stuck) return
    g.step(dt, { ...idle, ...inp }, { fx: -Math.sin(p.yaw), fz: -Math.cos(p.yaw), cos: 0.62 })
    this.clock += dt
    let saved = false
    for (const ev of g.events) {
      this.count[ev.type] = (this.count[ev.type] || 0) + 1
      if (ev.type === 'checkpoint') saved = true
      // 进了新阶段、摸到新检查点都算有进展
      if (ev.type === 'stage' || ev.type === 'checkpoint') this.stat.progress = this.clock
      if (ev.type === 'hurt') {
        this.stat.hurt++
        this.stat.dmg += ev.dmg
      } else if (ev.type === 'shot') {
        this.stat.shots++
        if (ev.hits.some((h) => h.enemy)) this.stat.hits++
      } else if (ev.type === 'death') this.stat.deathsAt.push(`${g.stage}:${ev.kind}`)
      if (LOG && ['death', 'stage', 'hurt'].includes(ev.type)) console.log(this.clock.toFixed(1).padStart(7), ev.type, ev.kind || ev.stage || '', ev.dmg || '', 'hp', Math.round(p.hp), 'at', p.x.toFixed(1), p.z.toFixed(1), 'rank', g.rank.toFixed(1), 'ammo', this.ammo('pistol'), this.ammo('shotgun'), 'bands', p.bands, 'kills', this.count.kill || 0)
      this.brain.event?.(this, ev)
    }
    g.events.length = 0
    // 弹尽：身边有醒着的敌人、两把枪都空了的时间
    if (!p.dead && Object.keys(p.weapons).length && this.ammoTotal() === 0 && this.threats().length) this.stat.dryTime += dt
    if (saved) {
      // 和 main.js 的 checkpoint() 一样：存的是这一步之后的状态，连续倒下的计数清零
      this.save = clone(g.snapshot())
      this.saves.push(clone(this.save))
      this.streak = 0
    }
    if (p.dead) this.respawn()
    if (this.clock > this.H.CAP) this.stat.stuck = `超时@${g.stage}`
    else if (this.clock - this.stat.progress > this.H.STALL) this.stat.stuck = `卡住@${g.stage}（${p.x.toFixed(1)}, ${p.z.toFixed(1)}）`
  }

  respawn() {
    const g = this.game
    this.stat.deaths++
    this.streak++
    g.reset(clone(this.save))
    g.easeRetry(this.streak)
    this.stat.lowStreak = Math.min(this.stat.lowStreak, g.rank)
    this.mem = {}
    this.dest = null
    this.epoch++
    this.brain.respawn?.(this)
  }

  // 想做 inp 这一拍；反射（照广播做、躲、打、包扎）可以把这一拍抢走，抢了返回 true
  beat(inp) {
    if (this.reflex()) return true
    this.tick(inp)
    return false
  }

  reflex() {
    if (this.busy) return false
    this.busy = true
    try {
      return !!(this.brain.reflex?.(this) || this.defend() || this.dryClick())
    } finally {
      this.busy = false
    }
  }

  // ---------- 走 ----------
  face(x, z) {
    this.p.yaw = Math.atan2(this.p.x - x, this.p.z - z)
  }

  // 朝 (x, z) 迈一步。o.look：脸朝这个方向走（侧着、倒着），不给就朝前；o.run 奔跑
  walkTick(x, z, o = {}) {
    const p = this.p
    let w = (!o.direct && this.nav.next(p.x, p.z, x, z)) || [x, z]
    if (!o.direct && (w[0] !== x || w[1] !== z)) {
      // 卡在门框里的时候，寻路会把人算到墙另一边的格子上：下一个落脚点直着走不到，就先退回上一处走得通的地方
      if (!blocked(p.x, p.z, w[0], w[1], this.game.blockers, 0.2)) this.good = [p.x, p.z]
      else if (this.good && Math.hypot(this.good[0] - p.x, this.good[1] - p.z) > 0.3) w = this.good
    }
    let dx = w[0] - p.x
    let dz = w[1] - p.z
    const d = Math.hypot(dx, dz) || 1
    dx /= d
    dz /= d
    const push = this.brain.steer?.(this, dx, dz)
    if (push) [dx, dz] = push
    if (o.look == null) {
      p.yaw = Math.atan2(-dx, -dz)
      return this.tick({ mz: 1, sprint: !!o.run, ...o.inp })
    }
    p.yaw = o.look
    const fx = -Math.sin(p.yaw)
    const fz = -Math.cos(p.yaw)
    this.tick({ mz: dx * fx + dz * fz, mx: -dx * fz + dz * fx, ...o.inp })
  }

  runs(d, o = {}) {
    if (o.run != null) return o.run
    const own = this.brain.runs?.(this, d)
    if (own != null) return own
    return (this.persona.runner || this.mem.panic > this.clock) && d > 3
  }

  // 走到 (x, z) 附近。返回 false：倒下了、太久没到、或者走不到
  goto(x, z, o = {}) {
    const p = this.p
    const epoch = this.epoch
    const tol = o.tol ?? 0.3
    const t0 = this.clock
    let still = 0
    let bumps = 0
    let [sx, sz] = [p.x, p.z]
    const dest = [x, z]
    while (Math.hypot(p.x - x, p.z - z) > tol) {
      // 反射里可能套着别的一段路（去捡掉落）：每一拍都把「这会儿要去哪」写回来
      this.dest = dest
      if (this.over(epoch)) return false
      if (o.until?.()) return true
      if (this.clock - t0 > (o.max ?? 120)) return false
      if (this.reflex()) {
        still = 0
        continue
      }
      this.walkTick(x, z, { run: this.runs(Math.hypot(p.x - x, p.z - z), o), look: o.look?.() })
      if (Math.hypot(p.x - sx, p.z - sz) > 0.35) {
        ;[sx, sz] = [p.x, p.z]
        still = 0
      } else if ((still += dt) > 2) {
        // 蹭在墙角上：随便横着挪两步再试
        if (++bumps > 5) return false
        const a = this.pick(0, Math.PI * 2)
        for (let i = 0; i < 24 && !this.over(epoch); i++) this.walkTick(p.x + Math.sin(a) * 2, p.z + Math.cos(a) * 2, { direct: true })
        still = 0
      }
    }
    return true
  }

  // 物件或门的位置；门给的是自己这一侧门前的落脚点
  spot(id) {
    const g = this.game
    const p = g.p
    const d = g.doors[id]
    if (!d) {
      const t = g.thing(id) || g.drops.find((q) => q.id === id)
      return t ? { x: t.x, z: t.z, sx: t.x, sz: t.z } : null
    }
    const x = d.axis === 'x' ? d.at : d.pos
    const z = d.axis === 'x' ? d.pos : d.at
    const sides = [-0.95, 0.95].map((k) => d.axis === 'x' ? [x + k, z] : [x, z + k])
    const near = sides.filter(([a, b]) => this.nav.next(p.x, p.z, a, b)).sort((a, b) => Math.hypot(a[0] - p.x, a[1] - p.z) - Math.hypot(b[0] - p.x, b[1] - p.z))[0] || sides[0]
    return { x, z, sx: near[0], sz: near[1], door: true }
  }

  // 走过去、面向它、等提示出来、按互动键
  use(id, o = {}) {
    const g = this.game
    const p = g.p
    const epoch = this.epoch
    const t0 = this.clock
    let fumble = 0
    while (!this.over(epoch)) {
      if (this.clock - t0 > (o.max ?? 75)) return false
      const s = this.spot(id)
      if (!s) return false
      const d = Math.hypot(s.x - p.x, s.z - p.z)
      if (g.prompt?.id !== id && (d > 1.5 || (s.door && Math.hypot(s.sx - p.x, s.sz - p.z) > 0.5 && d > 1.1))) {
        if (!this.goto(s.sx, s.sz, { tol: s.door ? 0.4 : 1.3, max: o.max ?? 75, until: () => g.prompt?.id === id && Math.hypot(s.x - p.x, s.z - p.z) < 1.5 })) {
          if (this.over(epoch)) return false
          if (++fumble > 3) return false
        }
        continue
      }
      if (this.reflex()) continue
      this.face(s.x, s.z)
      this.tick()
      const pr = g.prompt
      if (pr && (pr.id === id || (pr.kind === 'item' && pr.id !== id))) {
        // 手伸过去也要一小会儿；旁边有别的能捡的东西就顺手捡了
        for (let i = 0, n = Math.round(this.pick(0.1, 0.3) / dt); i < n; i++) this.tick()
        if (g.prompt?.id !== pr.id) continue
        this.tick({ interactPressed: true })
        if (pr.id === id) return true
        continue
      }
      // 提示没出来：再凑近一点
      if (d < 0.45 || ++fumble > 240) return false
      this.walkTick(s.x, s.z, { direct: true })
    }
    return false
  }

  // 按住类装置：站到跟前一直按着，被打断了回来接着按
  hold(id, done, o = {}) {
    const g = this.game
    const p = g.p
    const epoch = this.epoch
    const t = g.thing(id)
    const t0 = this.clock
    while (!done()) {
      if (this.over(epoch) || this.clock - t0 > (o.max ?? 240)) return false
      if (Math.hypot(t.x - p.x, t.z - p.z) > 1.5) {
        if (!this.goto(t.x, t.z, { tol: 1.3, max: 60 }) && this.over(epoch)) return false
        continue
      }
      this.dest = null
      if (this.reflex()) continue
      // 按着的时候手不用看：章节可以让他回头盯着别的
      const yaw = this.brain.watch?.(this)
      if (yaw != null) this.p.yaw = yaw
      else this.face(t.x, t.z)
      this.tick({ interactHeld: true })
    }
    return true
  }

  wait(cond, max = 60) {
    const epoch = this.epoch
    const t0 = this.clock
    while (!cond()) {
      if (this.over(epoch) || this.clock - t0 > max) return false
      this.beat()
    }
    return true
  }

  // 在当前房间里瞎转一下：不认识路的人会走错
  wander() {
    const g = this.game
    const p = g.p
    const r = g.room(g.roomAt(p.x, p.z))
    if (!r || r.outside) return
    for (let i = 0; i < 6; i++) {
      const x = this.pick(r.x0 + 1, r.x1 - 1)
      const z = this.pick(r.z0 + 1, r.z1 - 1)
      if (g.roomAt(x, z) !== r.id || !this.nav.next(p.x, p.z, x, z)) continue
      return this.goto(x, z, { tol: 0.8, max: 12 })
    }
  }

  // ---------- 目标清单 ----------
  // 这件事还要不要做。prob < 1 的是可做可不做的，由这位玩家的习惯决定
  todo(id, prob = 1) {
    const g = this.game
    if (this.failed[id] > this.clock - (prob < 1 ? 40 : 4)) return false
    if (prob < 1 && !this.wants(id, prob)) return false
    const d = g.doors[id]
    if (d) return !d.open
    const t = g.thing(id)
    if (!t || !g.thingActive(t)) return false
    if (t.kind === 'note') return !g.read.has(id)
    if (t.kind === 'item') return true
    return !this.did[id]
  }

  // 依次找第一件还没做的事去做。项：id | [id, 概率] | (bot) => 做了返回 true/false、不归它管返回 undefined
  doFirst(list) {
    for (const it of list) {
      if (typeof it === 'function') {
        const r = it(this)
        if (r !== undefined) return true
        continue
      }
      const [id, prob = 1] = Array.isArray(it) ? it : [it]
      if (!this.todo(id, prob)) continue
      const epoch = this.epoch
      const ok = this.use(id)
      if (LOG) console.log(this.clock.toFixed(1).padStart(7), 'use', id, ok, 'stage', this.game.stage, 'hp', Math.round(this.p.hp), 'at', this.p.x.toFixed(1), this.p.z.toFixed(1))
      if (epoch !== this.epoch) return true
      if (!ok) this.failed[id] = this.clock
      else {
        const t = this.game.thing(id)
        if (t?.kind === 'device') this.did[id] = true
        if (this.chance(this.persona.wander)) this.wander()
      }
      return true
    }
    return false
  }

  // ---------- 打 ----------
  // 眼前要处理的敌人，近的在前。章节可以换成自己的判断
  threats() {
    const own = this.brain.threats?.(this)
    if (own) return own
    const g = this.game
    return g.enemies
      .filter((e) => e.kind === 'hollow' && !['hidden', 'dead', 'dormant'].includes(e.state) && this.dist(e) < 9 && this.sees(e))
      .sort((a, b) => this.dist(a) - this.dist(b))
  }

  defend() {
    const p = this.p
    const list = this.threats()
    const e = list[0]
    const near = e ? this.dist(e) : 99
    if (p.hp < this.persona.healAt && p.bands > 0 && p.heal <= 0 && p.reload <= 0 && p.kick <= 0 && (near > 4 || p.hp < 28)) {
      this.tick({ healPressed: true })
      return true
    }
    if (!e) return this.loot()
    if (!this.noticed('see:' + e.id)) return false
    if (this.ammoTotal() === 0) {
      // 没子弹：贴上来了就躲开，还远就不停下来、绕着走
      this.mem.panic = this.clock + 2
      return near < 3.2 && this.kite(list, { run: near < 2.4 })
    }
    if (near > this.persona.reach) return false
    return this.engage(e, near)
  }

  // 两把枪都空了：人会下意识扣一下扳机（规则层这时候从衣袋里摸出几发）。身边贴着东西的时候顾不上
  dryClick() {
    const p = this.p
    if (!p.weapon || this.ammoTotal() > 0 || this.clock < (this.mem.dryAt || 0) || p.reload > 0 || p.kick > 0 || p.heal > 0 || this.game.holding) return false
    if (this.game.enemies.some((e) => KINDS[e.kind].chasing?.(e) && this.dist(e) < 3.2)) return false
    if (p.aim < 0.7 || p.fireCd > 0 || p.swap > 0) {
      this.tick({ aim: true })
      return true
    }
    this.game.shoot(p.x, 1.4, p.z, -Math.sin(p.yaw), 0, -Math.cos(p.yaw))
    this.mem.dryAt = this.clock + 6
    this.tick({ aim: true })
    return true
  }

  // 往四周探两米半，挑离这些东西最远、又不把自己逼进墙角的方向走一步。没有路返回 false
  kite(list, o = {}) {
    const g = this.game
    const p = g.p
    let best = null
    let score = -Infinity
    const free = (ax, az, bx, bz) => !!g.roomAt(bx, bz) && !blocked(ax, az, bx, bz, g.blockers, 0.3)
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8
      const x = p.x + Math.sin(a) * 2.5
      const z = p.z + Math.cos(a) * 2.5
      if (!free(p.x, p.z, x, z)) continue
      let s = 99
      for (const e of list) s = Math.min(s, Math.hypot(e.x - x, e.z - z))
      // 再往前还有没有路：三个方向都堵着的是死角
      for (const k of [-1, 0, 1]) if (!free(x, z, x + Math.sin(a + k) * 2.5, z + Math.cos(a + k) * 2.5)) s -= 0.8
      if (o.home) s -= 0.1 * Math.hypot(x - o.home[0], z - o.home[1])
      if (s > score) {
        score = s
        best = [x, z]
      }
    }
    if (!best) return false
    this.face(...best)
    this.tick({ mz: 1, sprint: !!o.run })
    return true
  }

  // 捡掉在地上的补给
  loot() {
    const g = this.game
    const d = g.drops.filter((q) => this.dist(q) < 7 && this.sees(q)).sort((a, b) => this.dist(a) - this.dist(b))[0]
    if (!d || this.failed[d.id] || this.looting) return false
    const epoch = this.epoch
    // 弯腰去捡的路上照样会被打断：里面那一层反射只是不再套一次「去捡」
    this.busy = false
    this.looting = true
    const ok = this.use(d.id, { max: 10 })
    this.looting = false
    this.busy = true
    if (!ok && epoch === this.epoch) this.failed[d.id] = this.clock
    return true
  }

  // 对着 e 打一拍：换枪、换弹、读招、踢、瞄、开火。o.y 指定瞄的高度
  engage(e, d, o = {}) {
    const g = this.game
    const p = g.p
    const K = KINDS[e.kind]
    const shells = this.ammo('shotgun')
    const rounds = this.ammo('pistol')
    const want = shells > 0 && (d < (o.close ?? 4) || rounds === 0) ? 'shotgun' : rounds > 0 ? 'pistol' : null
    const bearing = Math.atan2(p.x - e.x, p.z - e.z)
    if (!want) return false
    if (p.weapon !== want) {
      p.yaw = bearing
      this.tick(p.swap > 0 ? {} : { weaponSlot: WEAPONS[want].slot })
      return true
    }
    const W = WEAPONS[p.weapon]
    // 跪下、硬直的可以踢：看见提示也要反应一下
    if (g.prompt?.kind === 'kick' && p.kick <= 0 && this.persona.kicker && this.noticed('kick:' + g.prompt.id)) {
      this.tick({ interactPressed: true })
      return true
    }
    if (p.kick > 0) {
      this.tick()
      return true
    }
    // 读招：抬手的那一下，一半的时候看出来了，往旁边闪
    const winding = o.winding ?? e.state === 'windup'
    if (winding && !this.rooted && d < (o.dodgeRange ?? 3)) {
      const m = this.mem['dodge:' + e.id] ??= { will: this.chance(this.H.DODGE), at: this.clock + this.react(), side: this.chance(0.5) ? 1 : -1 }
      if (m.will && this.clock >= m.at) {
        p.yaw = bearing
        this.tick({ mx: m.side, mz: -0.4, sprint: false })
        return true
      }
    } else delete this.mem['dodge:' + e.id]
    p.yaw = bearing
    // rooted：广播叫停的时候脚下不能动
    const back = this.rooted ? 0 : d < 2.6 ? -1 : 0
    if (p.mag === 0) {
      if (p.reserve <= 0) return false
      this.tick({ reloadPressed: p.reload <= 0, mz: back })
      return true
    }
    if (p.reload > 0) {
      // 逐发装填的枪：人逼近了就不塞了，扣扳机
      this.tick(W.perRound && d < 5 ? { fire: true, aim: true } : { mz: back })
      return true
    }
    if (p.aim < 0.75 || p.fireCd > 0 || p.swap > 0 || this.clock < (this.mem.nextShot || 0)) {
      this.tick({ aim: true, mz: back })
      return true
    }
    // 开火：大多数时候瞄身子，手枪近了偶尔瞄头；每一枪都带偏差，三成干脆打飞
    const top = e.h * (K.low ? K.low(e) : 1)
    const prone = K.prone?.(e)
    const y = o.y ?? (prone ? 0.25 : p.weapon === 'pistol' && d < 6 && this.chance(0.35) ? top - 0.14 : top * 0.62)
    this.shootAt(e.x, y, e.z)
    return true
  }

  // 朝一点开一枪（枪已经举稳）：带上人的偏差
  shootAt(x, y, z) {
    const p = this.p
    const d = Math.hypot(x - p.x, z - p.z) || 1
    let yawErr = this.pick(-1, 1) * this.H.AIM_ERR
    const pitchErr = this.pick(-1, 1) * this.H.AIM_ERR * 0.5
    if (this.chance(this.H.WHIFF)) yawErr = (this.chance(0.5) ? 1 : -1) * this.pick(1.5, 2.6) * Math.max(this.H.AIM_ERR, 0.1)
    const yaw = Math.atan2(p.x - x, p.z - z) + yawErr
    const pitch = Math.atan2(y - 1.4, d) + pitchErr
    p.yaw = yaw
    this.game.shoot(p.x, 1.4, p.z, -Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch))
    this.mem.nextShot = this.clock + this.pick(0.2, 0.5)
    this.tick({ aim: true })
  }

  // 举枪对着一个不动的点，稳了就开一枪；还没稳返回 false
  snipe(x, y, z) {
    const p = this.p
    this.face(x, z)
    if (p.mag === 0 && p.reserve > 0) {
      this.tick({ reloadPressed: p.reload <= 0 })
      return false
    }
    if (p.mag === 0 || p.reload > 0 || p.aim < 0.75 || p.fireCd > 0 || p.swap > 0 || this.clock < (this.mem.nextShot || 0)) {
      this.tick({ aim: p.mag > 0 && p.reload <= 0 })
      return false
    }
    this.shootAt(x, y, z)
    return true
  }

  // 没人看着才动的那一类（模特、挂件、顾客）：有的人会回头盯着走。hunters 是正在摸过来的
  // 抢到这一拍就返回 true：脸朝最近的那个，脚下照旧朝目的地走
  vigil(hunters, o = {}) {
    if (!this.dest) return false
    const m = this.mem
    if (!hunters.length) return false
    const e = hunters.sort((a, b) => this.dist(a) - this.dist(b))[0]
    if (this.dist(e) > (o.range ?? 4.5)) return false
    // 每隔一小会儿决定一次这一段盯不盯
    if (!(m.vigilT > this.clock)) {
      m.vigilT = this.clock + this.pick(0.8, 1.8)
      m.vigilOn = this.chance(o.prob ?? this.persona.vigil)
    }
    if (!m.vigilOn) return false
    const p = this.p
    this.walkTick(this.dest[0], this.dest[1], { look: Math.atan2(p.x - e.x, p.z - e.z) })
    return true
  }

  // ---------- 跑完一章 ----------
  run() {
    const g = this.game
    while (!g.ended && !this.stat.stuck) {
      const epoch = this.epoch
      const t = this.clock
      if (!this.brain.next(this) && epoch === this.epoch) this.beat()
      // 这一轮什么都没做成（目标暂时够不着）：时间照样要走
      if (this.clock === t && epoch === this.epoch) this.tick()
    }
    const p = g.p
    return {
      ok: g.ended, stuck: this.stat.stuck, deaths: this.stat.deaths, deathsAt: this.stat.deathsAt, time: this.clock,
      hp: Math.round(p.hp), bands: p.bands, pistol: this.ammo('pistol'), shell: this.ammo('shotgun'),
      shots: this.stat.shots, hits: this.stat.hits, hurt: this.stat.hurt, dmg: this.stat.dmg, viol: this.count.violation || 0,
      dryTime: this.stat.dryTime, rank: g.rank, lowRank: this.stat.lowStreak, count: this.count, saves: this.saves,
      carry: g.ended ? clone(g.carry()) : null, ending: g.flags.ending
    }
  }
}

// ---------- 统计 ----------
export const median = (a) => {
  const s = [...a].sort((x, y) => x - y)
  return s.length ? s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2 : NaN
}
export function summarize(runs) {
  const done = runs.filter((r) => r.ok)
  const col = (k, from = done) => from.map((r) => r[k])
  const shots = runs.reduce((n, r) => n + r.shots, 0)
  return {
    n: runs.length, clear: done.length, stuck: runs.filter((r) => r.stuck).map((r) => r.stuck),
    deaths: { avg: col('deaths', runs).reduce((a, b) => a + b, 0) / runs.length, med: median(col('deaths', runs)), max: Math.max(...col('deaths', runs)), over2: runs.filter((r) => r.deaths > 2).length, zero: runs.filter((r) => r.deaths === 0).length },
    hp: { med: median(col('hp')), min: Math.min(...col('hp')) },
    pistol: { med: median(col('pistol')), min: Math.min(...col('pistol')) },
    shell: { med: median(col('shell')), min: Math.min(...col('shell')) },
    bands: { med: median(col('bands')) },
    time: { med: median(col('time')), max: Math.max(...col('time')) },
    hitRate: shots ? runs.reduce((n, r) => n + r.hits, 0) / shots : 0,
    dmg: median(col('dmg', runs)), viol: runs.reduce((n, r) => n + r.viol, 0), dry: Math.max(...col('dryTime', runs)),
    deathsAt: runs.flatMap((r) => r.deathsAt).reduce((m, k) => (m[k] = (m[k] || 0) + 1, m), {})
  }
}
export const row = (name, s) => `${name}　通关 ${s.clear}/${s.n}　死亡 均 ${s.deaths.avg.toFixed(2)} 中位 ${s.deaths.med} 最多 ${s.deaths.max}（0 次 ${s.deaths.zero} 局，>2 次 ${s.deaths.over2} 局）　通关生命 中位 ${s.hp.med} 最低 ${s.hp.min}　手枪弹 中位 ${s.pistol.med} 最少 ${s.pistol.min}　霰弹 中位 ${s.shell.med} 最少 ${s.shell.min}　用时 中位 ${(s.time.med / 60).toFixed(1)} 分 最长 ${(s.time.max / 60).toFixed(1)} 分　命中率 ${(s.hitRate * 100).toFixed(0)}%　受伤中位 ${s.dmg}　违规 ${s.viol}　弹尽最长 ${s.dry.toFixed(0)} 秒`
