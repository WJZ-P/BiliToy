// 预告片的各个镜头（注入页面，依赖 director.js 的 __tr）。镜头名即 raw/ 下的目录名。
// 坐标：x 向东、z 向南，yaw = 0 面朝 -z（北），yaw = π 面朝南；面朝南时 yaw 增大是往东转。
;(() => {
  const T = globalThis.__tr
  const { D, G, scene, clamp, lerp, ease, seg, kf, yawTo, key, mouse, E, kind, place, face, goto, noNotice } = T
  const S = T.shots
  const P = Math.PI
  const DARK = { hemi: 4, torch: 1.25, fill: 2 }
  const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b))
  const rig = (e) => scene.rigFor(e)
  // 开火：在这些时刻各点一下左键（边沿触发，下一帧松开）
  const fireAt = (t, times) => mouse(0, times.some((x) => t >= x && t < x + 0.05))
  const mannequins = () => kind('mannequin')
  const jit = (t, f, a) => Math.sin(t * f) * a

  // =====================================================================
  // 第一章「闭店」
  // =====================================================================

  // 员工通道：手电光里往前走，红色应急灯在尽头
  S.c1_corridor = {
    dur: 4.4,
    async setup() {
      await goto('ch1', 0)
      T.light = DARK
      place(12.5, 4.2, -P / 2)
    },
    tick(t, warm) {
      G().god = true
      if (warm) return place(12.5, 4.2, -P / 2)
      key('KeyW', true)
      D.look(-P / 2 + Math.sin(t * 0.7) * 0.06, -0.02)
    }
  }

  // 女装区：推门进去，光柱扫过展台——两具模特中间站着穿西装的那一位
  S.c1_womens = {
    dur: 4.6,
    async setup() {
      await goto('ch1', 0)
      T.light = DARK
      place(16, 9.2, P - 0.5)
    },
    tick(t, warm) {
      G().god = true
      for (const e of mannequins()) if (e.state !== 'hidden') e.state = 'still'
      if (warm) return place(16, 9.2, P - 0.95)
      key('KeyW', t < 1.3)
      D.look(kf(t, [[0, P - 0.95], [3.2, P - 0.5], [4.6, P - 0.44]]), 0.04)
    }
  }

  // 模特：看着一排 → 转开 → 转回来，近了 → 再转开 → 再转回来，贴脸
  const ROW = [[9.6, 15.2, 2], [11.3, 15.5, 5], [14.7, 15.5, 1], [16.4, 15.2, 4]]
  const EYE = [14.6, 10.8]
  const STEP1 = [14.3, 13.3]
  const STEP2 = [14.02, 11.8]
  const rowSetup = () => {
    const ms = mannequins()
    ms.forEach((e, i) => {
      if (i < 4) Object.assign(e, { x: ROW[i][0], z: ROW[i][1], pose: ROW[i][2], state: 'still', speed: 0 })
      else e.state = 'hidden'
    })
    return ms
  }
  S.c1_mannequin = {
    dur: 8.2,
    fov: 50,
    async setup() {
      await goto('ch1', 0)
      T.light = { hemi: 5, torch: 0.7, fill: 2.2 }
      rowSetup()
      place(EYE[0], EYE[1], P)
    },
    tick(t, warm) {
      const g = G()
      g.god = true
      const ms = rowSetup()
      const m = ms[2]
      place(EYE[0], EYE[1], null)
      // 视线：南（展台）→ 东（玩具区那扇门的红灯）→ 南 → 东 → 南
      const yaw = P + kf(t, [[0, 0], [2.3, 0.02], [3.3, 1.25], [4.1, 1.28], [4.95, 0], [6.3, -0.02], [6.75, 1.0], [7.05, 1.02], [7.38, 0], [9, 0]])
      D.look(yaw, kf(t, [[0, 0.02], [7.05, 0.02], [7.38, 0.1]]))
      if (!warm && t > 3.6 && t <= 6.9) Object.assign(m, { x: STEP1[0], z: STEP1[1], pose: 3 })
      if (!warm && t > 6.9) Object.assign(m, { x: STEP2[0], z: STEP2[1], pose: 7 })
      T.fear = t > 6.9 ? 0.9 : t > 3.6 ? 0.45 : 0.1
    },
    post() {
      // 规则层会让没被看着的模特自己转身：这里统一压成面朝她
      for (const e of mannequins().slice(0, 4)) rig(e).root.rotation.y = yawTo(e.x, e.z, EYE[0], EYE[1])
    }
  }

  // 贴脸（惊吓一）：自由机位从她肩头的高度怼上去，模特两只手已经伸到镜头前
  S.c1_face = {
    dur: 1,
    async setup() {
      await goto('ch1', 0)
      rowSetup()
    },
    tick(t) {
      const g = G()
      g.god = true
      const ms = rowSetup()
      const m = ms[2]
      Object.assign(m, { x: STEP2[0], z: STEP2[1], pose: 7 })
      place(EYE[0], EYE[1], yawTo(EYE[0], EYE[1], m.x, m.z), 0.3)
      const k = ease(clamp(t / 0.22))
      const sh = 0.02 * (1 - clamp(t / 0.8) * 0.5)
      const d = lerp(1.45, 1.05, k)
      T.cam = { x: m.x + 0.1 + jit(t, 71, sh), y: 1.42 + jit(t, 93, sh), z: m.z - d, tx: m.x, ty: 1.55 + jit(t, 57, sh * 0.5), tz: m.z, fov: 58, roll: 0.07 + jit(t, 41, 0.02), phoebe: false }
      T.fear = 1
      const fl = Math.sin(t * 53) * Math.sin(t * 29) > 0.45
      T.light = { hemi: 3, torch: fl ? 0.08 : 0.55, fill: fl ? 0.4 : 1.6 }
    },
    post() {
      const m = mannequins()[2]
      rig(m).root.rotation.y = yawTo(m.x, m.z, m.x + 0.1, m.z - 1)
    }
  }

  // 空壳的脸（片尾彩蛋，惊吓三）：它有脸
  S.end_face = {
    dur: 1,
    async setup() {
      await goto('ch1', 2)
      for (const e of G().enemies) if (e.id !== 'h1') e.state = 'hidden'
    },
    tick(t) {
      const g = G()
      g.god = true
      for (const e of g.enemies) if (e.id !== 'h1') e.state = 'hidden'
      const h = E('h1')
      Object.assign(h, { x: 24, z: 5.6, yaw: 0, state: 'recover', t: 0.2, speed: 0, hp: 99 })
      place(24, 3.4, P, 0.32)
      const k = ease(clamp(t / 0.18))
      const sh = 0.018
      const d = lerp(1.15, 0.82, k)
      T.cam = { x: 24 + 0.03 + jit(t, 71, sh), y: 1.5 + jit(t, 93, sh), z: 5.6 - d, tx: 24, ty: 1.56, tz: 5.6, fov: 50, roll: -0.16 + jit(t, 41, 0.025), phoebe: false }
      T.fear = 1
      const fl = Math.sin(t * 53) * Math.sin(t * 29) > 0.5
      T.light = { hemi: 2.5, torch: fl ? 0.05 : 0.5, fill: fl ? 0.3 : 1.2 }
    }
  }

  // 空壳扑过来（蒙太奇用）
  S.c1_hollow = {
    dur: 2.6,
    async setup() {
      await goto('ch1', 2)
      T.light = DARK
      place(24, 4.2, -P / 2)
      for (const e of kind('hollow')) e.state = 'hidden'
      Object.assign(E('h1'), { x: 29.2, z: 4.3, yaw: P / 2, state: 'chase', t: 0, hp: 99 })
    },
    tick(t, warm) {
      const g = G()
      g.god = true
      place(24, 4.2, -P / 2, 0.03)
      if (warm) Object.assign(E('h1'), { x: 29.2, z: 4.3, state: 'chase' })
      T.fear = 0.8
    }
  }

  // 合闸以后：店长下台，菲比举枪开火。自由机位从她右后方看过去
  S.c1_stalker = {
    dur: 3.2,
    async setup() {
      await goto('ch1', 4)
      const g = G()
      T.light = { hemi: 4, torch: 1.1, fill: 2 }
      for (const e of g.enemies) if (e.kind !== 'stalker') e.state = 'hidden'
      place(16.5, 10.3, P)
      scene.powerT = 9
    },
    tick(t, warm) {
      const g = G()
      g.god = true
      g.p.mag = 10
      for (const e of g.enemies) if (e.kind !== 'stalker') e.state = 'hidden'
      const s = E('stalker')
      mouse(2, true)
      if (warm) {
        Object.assign(s, { x: 16.6, z: 16.2, state: 'walk', hits: 0, need: 99, pace: 2.1 })
        place(16.5, 10.3, P, 0.08)
        return
      }
      s.need = 99
      place(16.5, 10.3, yawTo(16.5, 10.3, s.x, s.z), 0.1)
      fireAt(t, [0.7, 1.2, 1.65, 2.05, 2.4, 2.7])
      const k = seg(t, 0, 3.2)
      T.cam = { x: 18.3 - k * 0.3, y: 1.35, z: 8.8 + k * 0.4, tx: 16.3, ty: 1.25, tz: 13.2, fov: 50, roll: 0 }
      T.fear = 0.6 + k * 0.4
    }
  }

  // =====================================================================
  // 第二章「负一层」
  // =====================================================================

  // 货架之间：理货员推着车过来，她站着不动
  S.c2_aisle = {
    dur: 4.6,
    async setup() {
      await goto('ch2', 1)
      T.light = { hemi: 2.2, torch: 1.2, fill: 1.4 }
      Object.assign(E('s1'), { x: 22.4, z: 8.1, yaw: P / 2, state: 'patrol', wp: 0, mode: 'patrol' })
      place(14.2, 8.2, -P / 2)
    },
    tick(t, warm) {
      const g = G()
      g.god = true
      const s = E('s1')
      if (warm) Object.assign(s, { x: 22.4, z: 8.1, yaw: P / 2, state: 'patrol', wp: 0 })
      if (s.state !== 'patrol') Object.assign(s, { state: 'patrol', wp: 0 })
      place(14.2, 8.2, -P / 2 + kf(t, [[0, 0.05], [4.6, -0.03]]), 0.02)
      T.fear = 0.3 + t * 0.1
    }
  }

  // 它从面前擦过去：自由机位从货架缺口里看，她关了手电贴着货架
  S.c2_pass = {
    dur: 4.4,
    async setup() {
      await goto('ch2', 1)
      T.light = { hemi: 2.4, torch: 1.2, fill: 1.6 }
      Object.assign(E('s1'), { x: 25.3, z: 8.1, yaw: P / 2, state: 'patrol', wp: 0, mode: 'patrol' })
      place(22.2, 10.3, 0.15)
    },
    tick(t, warm) {
      const g = G()
      g.god = true
      const s = E('s1')
      if (warm) Object.assign(s, { x: 25.3, z: 8.1, yaw: P / 2, state: 'patrol', wp: 0 })
      if (s.state !== 'patrol') Object.assign(s, { state: 'patrol', wp: 0 })
      place(22.2, 10.3, 0.15, 0.05)
      g.p.lamp = false
      const k = seg(t, 0, 4.4)
      T.cam = { x: 23.5 - k * 0.2, y: 1.42, z: 12.2 - k * 0.45, tx: 22.5 - k * 0.5, ty: 1.15, tz: 8.1, fov: 48, roll: 0 }
      T.fear = 0.7
    }
  }

  // 冷库：挂在轨道上的不是货
  S.c2_cold = {
    dur: 3.6,
    async setup() {
      await goto('ch2', 5)
      T.light = { hemi: 3, torch: 1.3, fill: 1.6 }
      place(41.4, 6.2, -P / 2)
    },
    tick(t, warm) {
      const g = G()
      g.god = true
      for (const e of g.enemies) if (e.kind === 'hollow') e.state = 'hidden'
      if (warm) return place(41.4, 6.2, -P / 2 + 0.35)
      key('KeyW', t < 1.5)
      D.look(-P / 2 + kf(t, [[0, 0.35], [3.6, -0.3]]), 0.08)
      T.fear = 0.5
    }
  }

  // 理货员循声冲过来（蒙太奇用）
  S.c2_charge = {
    dur: 2.4,
    async setup() {
      await goto('ch2', 1)
      T.light = { hemi: 2.4, torch: 0.9, fill: 1.4 }
      place(14.2, 8.2, -P / 2)
    },
    tick(t, warm) {
      const g = G()
      g.god = true
      const s = E('s1')
      if (warm) Object.assign(s, { x: 25, z: 8.1, yaw: P / 2, state: 'charge', tx: 14.2, tz: 8.2, alert: 9, mode: 'patrol', lost: 0 })
      else if (s.state === 'charge') Object.assign(s, { tx: 14.2, tz: 8.2 })
      place(14.2, 8.2, -P / 2, 0.03)
      T.fear = 1
    }
  }

  // =====================================================================
  // 第三章「营业中」
  // =====================================================================
  const crowd = () => G().enemies.filter((e) => /^shopper/.test(e.kind))
  const setDir = (g, k, t, len) => { g.dir = k ? { kind: k, len, src: 'store', phase: 'on', warn: 0, t, viol: 0, cool: 9, count: 0 } : null }
  // 回廊里的「顾客」：[x, z, 身体朝向]，避开长凳（z≈19.6）、展台和花槽
  const STOPPED = [
    [17.3, 20.8, 0.4], [18.9, 22.0, 2.8], [21.6, 21.0, -1.2], [22.9, 22.3, 1.9], [15.2, 20.4, -2.2], [24.8, 20.6, 0.9],
    [17.0, 18.4, 3.1], [23.3, 18.6, -0.4], [14.0, 23.6, 1.4], [26.2, 24.4, -2.6], [12.6, 19.2, 2.2], [27.4, 21.8, -1.8],
    [19.0, 26.6, 0.2], [11.8, 25.4, -0.9], [28.6, 27.2, 2.5]
  ]
  const layCrowd = (dz = 0) => crowd().forEach((e, i) => Object.assign(e, { x: STOPPED[i][0], z: STOPPED[i][1] + dz, state: 'still', speed: 0, cd: 9, pose: (i * 3 + 1) % 6 }))
  const baseYaw = () => crowd().forEach((e, i) => { rig(e).root.rotation.y = STOPPED[i][2] })

  // 顶层：灯火通明，「顾客」站了一地
  S.c3_atrium = {
    dur: 4.6,
    async setup() {
      await goto('ch3', 3)
      layCrowd()
      place(20, 14.2, P)
    },
    tick(t, warm) {
      const g = G()
      g.god = true
      g.dir = null
      g.power = true
      layCrowd()
      if (warm) return place(20, 14.2, P - 0.2)
      key('KeyW', t < 2.2)
      D.look(P + kf(t, [[0, -0.2], [4.6, 0.12]]), 0.07)
      T.fear = 0
    },
    post: baseYaw
  }

  // 「停止走动」：她停下，「顾客」一个接一个转过来对着她
  S.c3_stop = {
    dur: 6,
    warm: 50,
    async setup() {
      await goto('ch3', 3)
      layCrowd()
      place(20, 16.0, P)
    },
    tick(t, warm) {
      const g = G()
      g.god = true
      g.power = true
      layCrowd()
      if (warm) {
        g.dir = null
        return place(20, 16.0, P)
      }
      key('KeyW', t < 0.9)
      noNotice(t < 0.8)
      setDir(g, t >= 0.8 ? 'stop' : null, Math.max(0, t - 0.8), 7.5)
      D.look(P + kf(t, [[0, 0.04], [1.2, 0], [6, -0.06]]), kf(t, [[0, 0.05], [6, 0.08]]))
      T.fear = kf(t, [[0, 0], [1.6, 0], [5, 0.55]])
    },
    post(t) {
      const p = G().p
      crowd().forEach((e, i) => {
        const r = rig(e)
        const base = STOPPED[i][2]
        // 离她近的先转。模特没有脸，只转头看不出来：整个身子一格一格拧过来，对着她
        const d = Math.hypot(e.x - p.x, e.z - p.z)
        const at = 1.7 + (d - 2) * 0.2 + (i % 3) * 0.1
        const k = seg(t, at, at + 0.3)
        r.root.rotation.y = base + angDiff(yawTo(e.x, e.z, p.x - 0.6, p.z - 2), base) * k
      })
    }
  }

  // 「闭上眼睛」：熄灯 → 黑里只有横幅 → 灯回来，它们围到了跟前（惊吓二）
  // [相对她的 x（东为正）, 往南几米, 姿势]
  const RING = [
    [0.1, 1.2, 7], [-0.85, 1.45, 6], [1.0, 1.55, 7], [-1.75, 1.0, 3], [1.9, 0.8, 6], [-2.6, 1.7, 1], [2.7, 1.5, 4], [-0.4, 3.2, 2],
    [0.9, 3.4, 6], [-1.6, 3.5, 7], [2.2, 3.3, 5], [-3.0, 3.6, 3], [3.4, 3.4, 1], [0.2, 4.6, 4], [-1.1, 5.2, 6]
  ]
  const HER = [20, 17.2]
  S.c3_eyes = {
    dur: 6.6,
    async setup() {
      await goto('ch3', 3)
      layCrowd(1.2)
      place(HER[0], HER[1], P)
    },
    tick(t, warm) {
      const g = G()
      g.god = true
      const ON = 0.9
      const BACK = 4.0
      const dark = !warm && t >= ON && t < BACK
      g.power = !dark
      g.p.lamp = !dark
      noNotice(!dark)
      setDir(g, dark ? 'eyes' : null, Math.max(0, t - ON), 4.2)
      // 黑里再压一档：只剩横幅和应急灯
      T.light = dark ? { hemi: 0.2, torch: 0, fill: 0.2 } : null
      const near = !warm && t >= ON + 0.6
      if (near) crowd().forEach((e, i) => Object.assign(e, { x: HER[0] - 0.55 + RING[i][0], z: HER[1] + RING[i][1], pose: RING[i][2], state: 'still', speed: 0, cd: 9 }))
      else layCrowd(1.2)
      // 黑着的那几秒不画它们：灯回来的那一帧才看见人已经到了跟前
      if (dark && t >= ON + 0.45) for (const e of crowd()) e.state = 'hidden'
      place(HER[0], HER[1], P + kf(t, [[0, -0.03], [6.6, 0.05]]), kf(t, [[0, 0.05], [BACK, 0.05], [BACK + 0.4, 0.13]]))
      T.fear = t >= BACK ? 1 : 0.2
      T.near = near
    },
    post() {
      if (!T.near) return baseYaw()
      const p = G().p
      for (const e of crowd()) rig(e).root.rotation.y = yawTo(e.x, e.z, p.x - 0.5, p.z - 1.2)
    }
  }

  // 店长战：红灯底下，他压低身子朝镜头撞过来；菲比举枪开火
  S.c3_boss = {
    dur: 2.6,
    async setup() {
      await goto('ch3', 7)
      const g = G()
      g.c3.fight = true
      place(47, 28.6, 0)
    },
    tick(t, warm) {
      const g = G()
      g.god = true
      g.dir = null
      g.power = true
      g.c3.fight = true
      g.p.mag = 8
      const m = g.manager
      for (const e of g.enemies) if (e.kind === 'onlooker' || e.kind === 'hollow') e.state = 'hidden'
      mouse(2, true)
      place(47, 28.6, 0, 0.06)
      if (warm || t < 0.4) {
        Object.assign(m, { boss: true, mode: 'boss', phase: 3, hp: 20, x: 47, z: 17.4, yaw: P, state: 'walk', t: 0, speed: 0, chargeCd: 99, tx: 47, tz: 28.6, pace: 0.01, holdLen: 2.4, hits: 0, need: 99, invited: true })
        return
      }
      if (m.state === 'walk' && t < 0.6) Object.assign(m, { state: 'windup', t: 0, tx: g.p.x, tz: g.p.z })
      fireAt(t, [0.55, 0.95, 1.3, 1.6])
      T.fear = 1
    }
  }
})()
