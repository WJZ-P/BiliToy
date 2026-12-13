// 第三章的普通玩家：广播叫停就停、叫闭眼就关手电，但反应慢半拍，隔三岔五慢得被抓到；
// 被店长追的时候只知道跑；店长战里会按铃、会站定，读冲撞一半靠蒙，子弹打空了才想起来踢。
// 公共动作见 human.mjs。
import { KINDS } from '../../src/game.js'

const crowd = (b) => b.game.enemies.filter((e) => KINDS[e.kind].crowd && e.state === 'hunt' && b.sees(e))
const onlookers = (g) => g.enemies.filter((e) => e.kind === 'onlooker' && !['hidden', 'dead'].includes(e.state))
// 被抓过几次的人会学乖：越来越记得回头看
const wary = (b) => Math.min(0.97, b.persona.vigil + 0.2 * (b.count.grab || 0))
const STAND = { bellW: [41.3, 18.2], bellE: [52.7, 23], bellS: [47, 29.7] }

// 这一小段时间盯不盯着凑过来的顾客：盯的话返回该朝哪边看
function watchYaw(b, range = 6) {
  const m = b.mem
  const near = crowd(b).filter((e) => b.dist(e) < range).sort((a, c) => b.dist(a) - b.dist(c))[0]
  if (!near) return null
  if (!(m.watchT > b.clock)) {
    m.watchT = b.clock + b.pick(0.8, 1.8)
    m.watchOn = b.chance(wary(b))
  }
  return m.watchOn ? Math.atan2(b.p.x - near.x, b.p.z - near.z) : null
}

// 往四周探三米，挑一个离 from 最远、不扎进人堆的方向走一步。bounds: [x0, x1, z0, z1]
function away(b, from, bounds, run) {
  const g = b.game
  const p = g.p
  const cx = (bounds[0] + bounds[1]) / 2
  const cz = (bounds[2] + bounds[3]) / 2
  let best = null
  let score = -Infinity
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8
    const x = p.x + Math.sin(a) * 3
    const z = p.z + Math.cos(a) * 3
    if (x < bounds[0] || x > bounds[1] || z < bounds[2] || z > bounds[3] || !g.canSee(p.x, p.z, x, z)) continue
    let s = Math.hypot(x - from.x, z - from.z) - 0.25 * Math.hypot(x - cx, z - cz)
    // 他看不见的地方更好：售货亭、柱子后面
    if (!g.canSee(from.x, from.z, x, z)) s += 2.5
    for (const e of g.enemies) {
      // 顾客要绕开一大圈；围观的只要不停在它够得着的地方就行（擦身跑过去它来不及伸手）
      if (['dead', 'hidden', 'seat'].includes(e.state)) continue
      if (KINDS[e.kind].crowd && Math.hypot(e.x - x, e.z - z) < 1.8) s -= 4
      if (e.kind === 'onlooker' && Math.hypot(e.x - x, e.z - z) < 1.1) s -= 3
    }
    if (s > score) {
      score = s
      best = [x, z]
    }
  }
  if (best) b.face(...best)
  b.tick({ mz: 1, sprint: run })
}

// 档案柜：没看在岗表的人先瞎试两次，等提示告诉他去哪儿找
const openCabinet = (b) => {
  const g = b.game
  if (g.flags.cabinetOpen) return undefined
  if (!g.read.has('roster') && (g.flags.cabinetMisses || 0) >= 2) return b.use('roster')
  if (!b.use('cabinet')) return false
  if (!g.read.has('roster')) return g.tryCode((g.flags.cabinetMisses || 0) ? '0001' : '2117')
  g.tryCode(b.ch.tune.CODE)
  return true
}

function fight(b) {
  const g = b.game
  const p = g.p
  const m = g.manager
  const c = g.c3
  const d = b.dist(m)
  const sees = b.sees(m)
  const mem = b.mem
  const ARENA = [40.8, 53.2, 15.8, 30.2]
  if (m.state === 'kneel') {
    if (d > 1.6) b.walkTick(m.x, m.z, { direct: true })
    else {
      b.face(m.x, m.z)
      b.tick()
      if (g.prompt?.kind === 'kick') b.tick({ interactPressed: true })
    }
    return true
  }
  if (b.reflex()) return true
  const open = ['frozen', 'crash', 'stagger'].includes(m.state)
  if (!open) b.noticed('open', false)
  if (b.ammoTotal() === 0) {
    // 两把枪都空了：抽屉里弹出来的那一盒；还没弹就先扣一下空枪；他定住的时候上去踢
    if (b.todo('ammoV2')) return b.use('ammoV2', { max: 12 })
    if (m.state === 'frozen' && sees) {
      if (d > 1.7) b.walkTick(m.x, m.z, { direct: true, run: true })
      else {
        b.face(m.x, m.z)
        b.tick(g.prompt?.kind === 'kick' && p.kick <= 0 ? { interactPressed: true } : {})
      }
      return true
    }
    if (c.dryCd <= 0 && p.fireCd <= 0 && !g.dir) {
      b.face(m.x, m.z)
      b.tick({ aim: true })
      if (p.aim >= 0.7) g.shoot(p.x, 1.4, p.z, -Math.sin(p.yaw), 0, -Math.cos(p.yaw))
      return true
    }
  } else if (open && sees && d < 13 && b.noticed('open')) {
    // 撞晕、硬直的时候贴着脸就先拉开一点；定住的时候站着打
    return b.engage(m, d, { y: b.chance(0.4) ? 2.1 : 1.45, winding: false, close: 5 })
  }
  if (g.dir?.kind === 'eyes') {
    away(b, m, ARENA, false)
    return true
  }
  if (g.dir?.kind === 'stop' && g.dir.phase === 'warn') {
    // 铃按响了：趁周叔那一句还没念完，凑到打得准的地方（三四米、中间没柱子），站稳举枪。
    // 霰弹打光了的人会凑到脸上去：提示写着「趁他不动踢击」，一脚顶两发手枪弹
    const melee = b.ammo('shotgun') === 0 && b.persona.kicker
    const [lo, hi] = melee ? [1.2, 1.9] : [2.4, 4.2]
    if (!sees || d > hi) b.walkTick(m.x, m.z, { run: d > 5 })
    else {
      b.face(m.x, m.z)
      b.tick({ aim: !melee, mz: d < lo ? -1 : 0 })
    }
    return true
  }
  if (m.state === 'windup' || m.state === 'charge') {
    const k = mem.dodgeBoss ??= { will: b.chance(b.H.DODGE), at: b.clock + b.react(), side: b.chance(0.5) ? 1 : -1 }
    if (k.will && b.clock >= k.at) {
      p.yaw = Math.atan2(p.x - m.x, p.z - m.z) + k.side * Math.PI / 2
      b.tick({ mz: 1, sprint: true })
      return true
    }
  } else delete mem.dodgeBoss
  if (g.dir) {
    away(b, m, ARENA, d < 5)
    return true
  }
  if (c.bellCd <= 0 && b.noticed('bell')) {
    const ready = Object.keys(STAND).filter((k) => !(c.bells[k] > 0))
    const far = (k) => Math.hypot(STAND[k][0] - m.x, STAND[k][1] - m.z)
    // 挑离自己近、离他远的那只；都被他堵着就去离他最远的
    // 挑定了就跑到底：他追在身后的时候每一步都改主意，只会在两只铃之间来回跑
    if (!(mem.bellPick && mem.bellPick.until > b.clock && ready.includes(mem.bellPick.id))) {
      const pick = ready.filter((k) => far(k) > 4).sort((x, y) => Math.hypot(STAND[x][0] - p.x, STAND[x][1] - p.z) - Math.hypot(STAND[y][0] - p.x, STAND[y][1] - p.z))[0] ||
        ready.sort((x, y) => far(y) - far(x))[0]
      mem.bellPick = pick ? { id: pick, until: b.clock + 4 } : null
    }
    const id = mem.bellPick?.id
    if (id) {
      const [x, z] = STAND[id]
      // 提示一出来就按，不必站到正跟前
      if (g.prompt?.id === id) b.tick({ interactPressed: true })
      else if (Math.hypot(x - p.x, z - p.z) > 0.35) b.walkTick(x, z, { run: d < 7 })
      else {
        const t = g.thing(id)
        b.face(t.x, t.z)
        b.tick()
        if (g.prompt?.id === id) b.tick({ interactPressed: true })
      }
      return true
    }
  }
  if (c.bellCd > 0) b.noticed('bell', false)
  // 等铃复位的空当：手痒的人忍不住朝走着的他开几枪（只刮得掉一层漆）
  if (!(mem.itchT > b.clock)) {
    mem.itchT = b.clock + b.pick(2, 4)
    mem.itch = b.chance(b.persona.itchy)
  }
  if (mem.itch && m.state === 'walk' && sees && d > 4 && d < 9 && b.ammo('pistol') > 6) return b.engage(m, d, { winding: false, close: 0 })
  away(b, m, ARENA, d < 5)
  return true
}

export const ch3 = {
  id: 'ch3',

  init(b) {
    Object.assign(b.persona, { sloppy: b.pick(0.08, 0.3), itchy: b.pick(0, 0.5), smasher: b.chance(0.4), ending: b.chance(0.5) ? 'A' : 'B' })
  },

  watch: (b) => watchYaw(b),

  reflex(b) {
    const g = b.game
    const p = g.p
    const d = g.dir
    const c = g.c3
    const m = b.mem
    const mgr = g.manager
    // 每条指令决定一次：这回是提前照做，还是慢到被抓
    if (d && m.dir !== d) {
      m.dir = d
      const late = b.chance(b.persona.sloppy)
      m.late = d.kind === 'eyes' ? late ? b.pick(0.9, 2) : -b.pick(0, 0.6) : late ? b.pick(0.5, 1.2) : -b.pick(0.05, 0.5)
    }
    const tOn = d ? d.phase === 'on' ? d.t : d.t - d.warn : 0
    // 手电：念到「闭上眼睛」关，念「可以睁开了」再开
    const off = !!d && d.kind === 'eyes' && tOn >= m.late
    if (off && p.lamp !== false) {
      b.tick({ lightPressed: true })
      return true
    }
    if (!off && p.lamp === false) {
      if (b.noticed('lampOn')) {
        b.tick({ lightPressed: true })
        return true
      }
    } else b.noticed('lampOn', false)
    // 「停止走动」：站住。可以转身、开枪
    // 店长战的最后阶段他会中途挣开：那时候再站着就是等挨打，看见他动了就跑
    const loose = c.fight && d && d.kind === 'stop' && d.phase === 'on' && !['frozen', 'stagger', 'crash', 'kneel'].includes(mgr.state) && b.noticed('loose')
    if (!loose && !(c.fight && d && d.phase === 'on')) b.noticed('loose', false)
    if (d && d.kind === 'stop' && tOn >= m.late && !loose) {
      const e = c.fight ? (['frozen', 'crash', 'stagger'].includes(mgr.state) && b.sees(mgr) ? mgr : null) : b.threats()[0]
      b.rooted = true
      try {
        if (e && b.ammoTotal() > 0 && b.noticed('root:' + e.id) && b.engage(e, b.dist(e), e === mgr ? { y: b.chance(0.4) ? 2.1 : 1.45, winding: false, close: 5 } : { winding: false })) return true
      } finally {
        b.rooted = false
      }
      const yaw = c.fight ? Math.atan2(p.x - mgr.x, p.z - mgr.z) : watchYaw(b)
      if (yaw != null) p.yaw = yaw
      b.tick()
      return true
    }
    if (c.fight) return false
    // 没停下的顾客由店长接待：跑，往他看不见的地方跑
    if (!mgr.boss && mgr.mode === 'hunt' && !['dormant', 'return'].includes(mgr.state)) {
      if (b.noticed('hunt')) {
        away(b, mgr, [1, 39, 14, 32], b.dist(mgr) < 8)
        return true
      }
    } else b.noticed('hunt', false)
    const hunters = crowd(b)
    if ((b.persona.smasher || (b.count.grab || 0) >= 3) && b.ammoTotal() > 8) {
      const e = hunters.filter((q) => b.dist(q) < 2.2).sort((x, y) => b.dist(x) - b.dist(y))[0]
      if (e && b.noticed('crowd:' + e.id)) return b.engage(e, b.dist(e), { winding: false })
    }
    return b.vigil(hunters, { range: 4 })
  },

  next(b) {
    const g = b.game
    const c = g.c3
    switch (g.stage) {
      case 0: return b.doFirst([['notice', 0.8], 'LO', ['ammoO', 0.85], ['roster', 0.7], 'OR'])
      case 1: return b.doFirst(['OP', ['form', 0.6], ['phone', 0.6], ['line', 0.3], ['bandP', 0.85], ['shellP', 0.85], openCabinet, 'pass'])
      case 2: return b.doFirst(['OR', (b) => b.goto(20, 14.8)])
      case 3: return b.doFirst([['ledger', 0.6], (b) => b.hold('reg', () => g.stage >= 4)])
      case 4: return b.doFirst([['shellR', 0.7], ['ammoR', 0.75], ['bandR', 0.6], (b) => b.goto(41.8, 23, { tol: 0.5 })])
      case 5: return b.doFirst([['ammoV', 0.95], ['shellV', 0.95], ['bandV', 0.7], ['clockV', 0.7], 'VS', (b) => c.talking ? (b.beat(), true) : b.use('zhou')])
      case 6: return b.doFirst([['script', 0.6], ['tally', 0.5], ['bandS', 0.9], ['ammoS', 0.9], (b) => b.hold('punch', () => g.stage >= 7)])
      case 7: return c.fight ? fight(b) : b.goto(50.5, 17.6, { tol: 0.5, until: () => c.fight })
      default:
        if (c.end) {
          b.tick()
          return true
        }
        return b.hold(b.persona.ending === 'A' ? 'cut' : 'mic', () => !!c.end)
    }
  }
}

export { onlookers }
