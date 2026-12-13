// 第二章的普通玩家：大体上知道不能跑，但偶尔着急；会用收音机引开理货员，也会挤着它过去挨一下；
// 冷库里有人盯着挂件走、有人照着表数了一遍、有人直接开枪打碎；发电机摇到一半理货员来了不一定躲；
// 货梯厅里只有一半的人想得起来打消防铃，少数人会走进中途开门的那一趟。
// 公共动作见 human.mjs。

const AGGRO = ['seek', 'charge', 'search', 'windup', 'swing']
const stockers = (g) => g.enemies.filter((e) => e.kind === 'stocker' && !['hidden', 'dead', 'idle'].includes(e.state))

// 储物箱：没看名单和值班记录的人、看了也数错日子的人，先开错一两格
const openBox = (b) => {
  const g = b.game
  const knows = g.read.has('roster') && g.read.has('dutylog')
  if ((!knows || b.wants('wrongBox', 0.3)) && (g.flags.boxMiss || 0) < (knows ? 1 : 2)) {
    const left = [1, 2, 3, 4, 6, 7].filter((n) => !g.flags['box' + n])
    return b.use('box' + left[Math.floor(b.rnd() * left.length)])
  }
  return b.use('box' + b.ch.tune.KEYBOX)
}

// 理货员堵在收货间门口：多数人去拧收音机；收音机用过了、或者想不起来的，朝远处的墙开一枪再绕开
const lure = (b) => {
  const g = b.game
  const p = g.p
  const s1 = g.enemy('s1')
  const [px, pz] = b.ch.tune.POST
  // 还堵在门口（补货、被蹭到以后抬手、回神都算）；已经被引走、正往别处去的不算
  const away = () => Math.hypot(s1.x - px, s1.z - pz) > 2.5
  if (g.roomAt(p.x, p.z) === 'C' || Math.hypot(s1.x - px, s1.z - pz) > 1.2 || ['seek', 'charge'].includes(s1.state)) return undefined
  // 拧开以后等它动身，再绕着它过去
  const radio = () => b.use('radio1') && (b.wait(away, 6), true)
  if (!g.flags.radio1 && b.wants('radio', 0.8)) return radio()
  if (!b.did.barge) {
    // 想不起来收音机的人先硬挤一次
    b.did.barge = true
    return undefined
  }
  if (!g.flags.radio1) return radio()
  // 收音机用过了它又回来了：提示条上还写着消防铃。走到东头的铃底下把它打响
  const [x, z, y] = b.ch.tune.BELLS[0]
  if (g.b1.bells[0] > 0) return undefined
  if (Math.hypot(x - 1.6 - p.x, z - p.z) > 1) return b.goto(x - 1.6, z, { tol: 0.8, max: 40 })
  if (p.weapon !== 'pistol' && b.ammo('pistol') > 0) {
    b.tick({ weaponSlot: 1 })
    return true
  }
  if (b.ammoTotal() === 0) return undefined
  if (b.snipe(x, y, z)) b.wait(away, 6)
  return true
}

// 货梯厅守点：找个角落站着。记得消防铃的人站到铃底下，理货员进来就打响它
const holdOut = (b) => {
  const g = b.game
  const p = g.p
  const T = b.ch.tune
  const s3 = g.enemy('s3')
  const bell = b.wants('bell', 0.5)
  if (g.b1.fake > 0 && b.wants('fakeLift', 0.15) && !g.flags.fakeTaken) return b.goto(T.LIFT_X + 0.6, 32, { max: 8 })
  const home = bell ? [53.4, 27.4] : b.persona.home ??= [[55.6, 36.2], [46, 37.4], [55.8, 27.2]][Math.floor(b.rnd() * 3)]
  const live = b.threats()
  // 两把枪都空了：别站着，绕着厅里的箱子和柱子走
  if (b.ammoTotal() === 0) {
    const all = [...g.enemies.filter((e) => e.kind === 'hollow' && !['hidden', 'dead', 'dormant'].includes(e.state)), ...stockers(g)]
    if (all.some((e) => b.dist(e) < 6) && b.kite(all, { home: [51, 32] })) return true
  }
  if (Math.hypot(home[0] - p.x, home[1] - p.z) > 1.5 && !live.length) return b.goto(home[0], home[1], { tol: 1, max: 15, until: () => g.stage !== 7 })
  if (bell && !['hidden', 'dead'].includes(s3.state) && g.b1.bells[1] < 2 && b.ammo('pistol') > 0 && b.noticed('bell')) {
    if (p.weapon !== 'pistol') {
      b.tick({ weaponSlot: 1 })
      return true
    }
    const [x, z, y] = T.BELLS[1]
    b.snipe(x, y, z)
    return true
  }
  b.beat()
  return true
}

export const ch2 = {
  id: 'ch2',

  init(b) {
    Object.assign(b.persona, { hasty: b.pick(0.02, 0.15), fighter: b.chance(0.5), smasher: b.chance(0.35), cautious: b.chance(0.6), vigilK: Math.min(0.95, b.persona.vigil + 0.25) })
  },

  // 这一层大体上只走不跑；隔一阵有一小段忍不住
  runs(b, d) {
    const m = b.mem
    if (m.panic > b.clock) return true
    if (!(m.runT > b.clock)) {
      m.runT = b.clock + b.pick(4, 9)
      m.runFor = b.chance(b.persona.hasty) ? b.clock + b.pick(1, 2.5) : 0
    }
    return b.clock < m.runFor && d > 3
  },

  // 理货员和它的车：隔开一点走
  steer(b, dx, dz) {
    const p = b.p
    let moved = false
    for (const s of stockers(b.game)) {
      const d = b.dist(s)
      if (d > 2.2 || d < 0.01) continue
      const k = (2.2 - d) / d * 1.5
      dx += (p.x - s.x) / d * k
      dz += (p.z - s.z) / d * k
      moved = true
    }
    if (!moved) return null
    const n = Math.hypot(dx, dz) || 1
    return [dx / n, dz / n]
  },

  reflex(b) {
    const g = b.game
    const p = g.p
    const room = g.roomAt(p.x, p.z)
    // 理货员冲过来、站在身边听的时候：能打的开枪，不想打的悄悄走开
    const s = stockers(g).filter((e) => AGGRO.includes(e.state) && b.sees(e)).sort((a, c) => b.dist(a) - b.dist(c))[0]
    if (s) {
      const d = b.dist(s)
      // 手里有霰弹才跟它硬碰（贴近了一枪一枪把它掀住）；只剩手枪的时候打它不划算，悄悄走开
      const fights = (b.persona.fighter || g.stage === 7) && b.ammo('shotgun') > 0
      if (d < 5 && fights && b.noticed('stk:' + s.id)) return b.engage(s, d, { winding: s.state === 'windup', close: 5 })
      if (d < 3.6 && (b.persona.cautious || g.stage === 7 || s.state === 'windup') && b.noticed('stk:' + s.id) && b.kite([s])) return true
    }
    if (room === 'K') {
      const hs = g.enemies.filter((e) => (e.kind === 'hanger' || e.kind === 'mannequin') && e.state === 'hunt')
      // 挡在路上的：有人直接打碎
      if (b.persona.smasher && b.dest && b.ammoTotal() > 3) {
        const gate = hs.filter((e) => b.dist(e) < 3.4 && Math.abs(e.z - p.z) < 1.3 && (e.x - p.x) * (b.dest[0] - p.x) > 0).sort((a, c) => b.dist(a) - b.dist(c))[0]
        if (gate && b.noticed('gate:' + gate.id)) return b.engage(gate, b.dist(gate), { winding: false })
      }
      return b.vigil(hs, { range: 3.4, prob: b.persona.vigilK })
    }
    return false
  },

  next(b) {
    const g = b.game
    const p = g.p
    switch (g.stage) {
      case 0: return b.doFirst(['rules2', 'RS'])
      case 1: return b.doFirst(['RS', 'SD', 'signin'])
      case 2: return b.doFirst([['shellsD', 0.85], ['dutylog', 0.85], ['ammoD', 0.9], ['bandD', 0.8], ['roster', 0.9], ['mybox', 0.4], openBox])
      // 每一小段都短：它要是回到门口了，得回头重新想办法
      case 3: return b.doFirst([lure, (b) => g.doors.SC.open ? undefined : b.use('SC', { max: 12 }), (b) => g.flags.cabOpen ? undefined : b.use('cabinet', { max: 12 }), 'shotgun'])
      case 4: return b.doFirst([['ammoC', 0.75], 'SK', ['tally', 0.7], ['count', 0.35], ['shellsK', 0.75], ['ammoK', 0.6], ['bandK', 0.6], 'liftcard'])
      case 5: return b.doFirst([
        (b) => g.roomAt(p.x, p.z) === 'K' ? b.goto(38.6, 7, { tol: 0.6 }) : undefined,
        'SP', ['ammoP', 0.7],
        (b) => !g.flags.genSeen && !g.has('crank') ? b.use('gen') : undefined,
        ['carnote', 0.5], ['tape', 0.5], ['ignition', 0.2],
        (b) => !g.flags.trunk ? b.use('trunk') : undefined,
        ['bandP', 0.5],
        (b) => b.hold('gen', () => g.power)
      ])
      case 6: return b.doFirst([['shellsL', 0.9], ['ammoL', 0.9], ['bandL', 0.9], ['liftnote', 0.7], ['radio2', 0.2], (b) => b.use('liftpanel')])
      case 7: return holdOut(b)
      default: return b.goto(b.ch.tune.LIFT_X + 0.9, 32, { tol: 0.3 })
    }
  }
}
