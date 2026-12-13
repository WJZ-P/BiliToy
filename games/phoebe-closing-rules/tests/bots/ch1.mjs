// 第一章的普通玩家：读守则、摸工牌、被模特追着走回通道、拿枪、对密码、合闸、被店长撵到卸货口拉链子。
// 公共动作见 human.mjs；这里只写「下一件事是什么」和本章特有的反射（盯模特、对付店长）。

// 展示柜：不知道密码的人先去翻值班记录；少数人先瞎按一次、或者手滑输错一次
const openCase = (b) => {
  const g = b.game
  if (g.flags.caseOpen) return b.use('case')
  if (!g.read.has('guard')) {
    if (b.wants('blindTry', 0.15) && !b.did.blindTry) {
      b.did.blindTry = true
      if (b.use('case')) g.tryCode('0000')
      return true
    }
    return b.use('guard')
  }
  if (!b.use('case')) return false
  if (b.wants('typo', 0.25) && !b.did.typo) {
    b.did.typo = true
    g.tryCode('2171')
  }
  g.tryCode(b.ch.tune.CODE)
  return true
}

export const ch1 = {
  id: 'ch1',

  reflex(b) {
    const g = b.game
    const p = g.p
    const s = g.stalker
    if (g.stage >= 4 && ['walk', 'swing'].includes(s.state)) {
      const d = b.dist(s)
      // 拉链子的时候他一露头就打；赶路的时候只在被贴上了才回头开枪
      const near = g.stage === 5 ? 9 : 3.5
      if (d < 9) b.mem.panic = b.clock + 1.5
      if (d < near && b.sees(s) && b.ammoTotal() > 0 && b.noticed('stalker')) return b.engage(s, d, { y: b.chance(0.4) ? 2.1 : 1.5, winding: false })
      if (d < 2.8 && b.ammoTotal() === 0 && s.state === 'walk') {
        // 没子弹：只能跑开
        b.walkTick(p.x + (p.x - s.x), p.z + (p.z - s.z), { run: true })
        return true
      }
    } else b.noticed('stalker', false)
    // 模特：没人看着才动。有的人会回头盯着走
    if (g.stage >= 1 && ['C', 'G'].includes(g.roomAt(p.x, p.z))) {
      return b.vigil(g.enemies.filter((e) => e.kind === 'mannequin' && e.state === 'hunt' && b.sees(e)))
    }
    return false
  },

  next(b) {
    const g = b.game
    switch (g.stage) {
      case 0: return b.doFirst([['rules', 0.9], ['bandA', 0.7], ['clock', 0.5], 'AB', ['corpse', 0.4], 'BC', 'CG', ['fitting', 0.6], 'badge'])
      case 1: return b.doFirst(['BF', 'pistol'])
      case 2: return b.doFirst([['guard', 0.85], 'key', ['bandF', 0.85], ['ammoF', 0.85], ['cctv', 0.4], ['ammoB', 0.6], 'CE', ['toy', 0.5], ['ammoE', 0.6], openCase])
      case 3: return b.doFirst([['bandE', 0.6], 'CH', ['elec', 0.5], ['ammoH', 0.8], 'breaker'])
      case 4: return b.doFirst([(b) => b.use('hoist')])
      case 5: return b.doFirst([
        // 两手空空的时候先去拿保底的那一盒
        (b) => b.ammoTotal() === 0 && b.todo('ammoI') ? b.use('ammoI') : undefined,
        (b) => b.hold('hoist', () => g.stage >= 6)
      ])
      default: return b.goto(47.4, 28, { run: true })
    }
  }
}
