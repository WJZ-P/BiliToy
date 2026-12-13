// 第一章「深井」关卡数据：纯数据生成，不依赖渲染，Node 下可直接测试。
// 深井是一口方形竖井：路线贴着井壁逆时针盘旋上升，每条边 28m，四角各有一块 5×5 的转角平台。

export const R = 14        // 路线中心线到井心的距离
export const WALL = 22     // 井壁内表面到井心的距离
export const COL = 6       // 中央立柱半宽
export const SIDE = 28     // 单边长度
export const CORNER = 5    // 转角平台边长

export const ZONES = [
  { id: 0, name: '沉水区', en: 'THE SUMP', sides: 8 },
  { id: 1, name: '锅炉廊', en: 'THE FOUNDRY', sides: 8 },
  { id: 2, name: '霓虹街', en: 'NEON STACKS', sides: 8 },
  { id: 3, name: '风口', en: 'THE RIM', sides: 6 },
  { id: 4, name: '云上', en: 'ABOVE THE CLOUDS', sides: 4 }
]

const HEAD = [[0, 1], [-1, 0], [0, -1], [1, 0]]

export function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// u：沿边前进距离（0 在起点转角中心）；lat：横向偏移，正值朝井壁
export function sidePos(side, u, lat = 0) {
  switch (side & 3) {
    case 0: return [R + lat, -R + u]
    case 1: return [R - u, R + lat]
    case 2: return [-R - lat, R - u]
    default: return [-R + u, -R - lat]
  }
}

export function sideHeading(side) {
  return HEAD[side & 3]
}

// 各边的障碍编排：越往上间距越大、平台越小、机关越多
const PLAN = [
  // 沉水区：教学，宽平台小间距
  ['hops', { n: 4, len: 3.2, wid: 3.6, rise: 0.5, lat: 0 }],
  ['hops', { n: 4, len: 3, wid: 3.2, rise: 0.6, lat: 0.8 }],
  ['hops', { n: 3, len: 3.4, wid: 3, rise: 0.4, lat: 1 }],
  ['hops', { n: 4, len: 3.5, wid: 3.4, rise: 1.15, lat: 0 }],
  ['hops', { n: 4, len: 2.6, wid: 2.8, rise: 0.7, lat: 1.2 }],
  ['pad', { power: 19, H: 5.6 }],
  ['hops', { n: 4, len: 2.4, wid: 2.6, rise: 0.7, lat: 1.4 }],
  ['lift', { H: 8, speed: 0.8 }],
  // 锅炉廊：移动平台、碎裂板、滑铲、蹬墙
  ['hops', { n: 4, len: 2.6, wid: 2.6, rise: 0.6, lat: 0, move: 'lat', amp: 2.2, speed: 1.1 }],
  ['hops', { n: 4, len: 2.6, wid: 2.6, rise: 0.6, lat: 1.2, crumble: true, timer: 0.9 }],
  ['lasers', { gates: ['high', 'low', 'high'] }],
  ['pad', { power: 21, H: 7 }],
  ['hops', { n: 4, len: 2.4, wid: 2.6, rise: 0.6, lat: 0.8, move: 'fwd', amp: 1.4, speed: 1.2 }],
  ['wallrun', { len: 11.5 }],
  ['sweeper', { speed: 1.5, arms: 2 }],
  ['lift', { H: 10, speed: 0.85 }],
  // 霓虹街：小平台、双墙跑、闪烁射线
  ['hops', { n: 3, len: 1.9, wid: 2.2, rise: 0.6, lat: 1.5 }],
  ['wallrun2', {}],
  ['lasers', { gates: ['low', 'high', 'low', 'high', 'low'], blink: [1, 3] }],
  ['hops', { n: 4, len: 2.2, wid: 2.3, rise: 0.6, lat: 1, move: 'lat', amp: 2, speed: 1.5, crumble: 2, timer: 0.7 }],
  ['padchain', {}],
  ['sweeper', { speed: 2.2, arms: 4 }],
  ['hops', { n: 4, len: 2.2, wid: 2.3, rise: 0.75, lat: 1.2, move: 'vert', amp: 0.8, speed: 1.6 }],
  ['wallrun', { len: 15, inner: true }],
  // 风口：出井，阵风
  ['hops', { n: 4, len: 2.2, wid: 2.3, rise: 0.6, lat: 1.4 }],
  ['hops', { n: 4, len: 2.3, wid: 2.4, rise: 0.6, lat: 0, move: 'lat', amp: 2.4, speed: 1.9 }],
  ['hops', { n: 5, len: 2, wid: 2.3, rise: 0.5, lat: 1, crumble: true, timer: 0.5 }],
  ['wallrun', { len: 12.5 }],
  ['lasers', { gates: ['high', 'low', 'high', 'low'], blink: [0, 2], sweep: true }],
  ['pad', { power: 27, H: 12 }],
  // 云上：开阔、舒缓、收束
  ['hops', { n: 3, len: 3, wid: 3.4, rise: 0.8, lat: 2.2 }],
  ['hops', { n: 3, len: 3.2, wid: 3.2, rise: 0.8, lat: 0, move: 'lat', amp: 2.4, speed: 0.9 }],
  ['padchain', {}],
  ['final', {}]
]

export function buildLevel(seed = 7) {
  const rnd = mulberry32(seed)
  const boxes = []
  const hazards = []
  const orbs = []
  const checkpoints = []
  const links = []   // 相邻落点之间的跳跃，用于可达性测试
  const route = []   // 每条边依次经过的平台 id，用于机器人测试
  const zoneY = [0]
  let side = 0
  let zone = 0
  let y = 0
  let sideRoute = []

  const add = (o) => {
    o.id = boxes.length
    o.zone = zone
    boxes.push(o)
    return o
  }

  const plat = (u, lat, len, wid, top, extra = {}) => {
    const [x, z] = sidePos(side, u, lat)
    const alongZ = (side & 1) === 0
    const th = extra.th ?? 0.5
    const b = add({
      kind: 'plat', x, y: top - th / 2, z,
      sx: alongZ ? wid : len, sy: th, sz: alongZ ? len : wid,
      side, u, lat, len, wid, top, ...extra
    })
    if (b.kind !== 'panel') sideRoute.push(b.id)
    return b
  }

  const link = (a, b, extra = {}) => {
    links.push({
      side, zone, from: a.id ?? -1, to: b.id ?? -1,
      gap: (b.u - b.len / 2) - (a.u + a.len / 2),
      rise: b.top - a.top,
      dlat: Math.max(0, Math.abs((b.lat || 0) - (a.lat || 0)) - ((a.wid || CORNER) + (b.wid || CORNER)) / 2 + 0.7),
      slack: 0, ...extra
    })
  }

  const orb = (u, lat, yAbs) => {
    const [x, z] = sidePos(side, u, lat)
    orbs.push({ x, y: yAbs, z, zone })
  }

  const axisOf = (mode) => {
    if (mode === 'vert') return { ax: 0, ay: 1, az: 0 }
    const alongZ = (side & 1) === 0
    const fwd = mode === 'fwd'
    return alongZ === fwd ? { ax: 0, ay: 0, az: 1 } : { ax: 1, ay: 0, az: 0 }
  }

  const startRef = () => ({ id: sideRoute[0] ?? -1, u: 0, len: CORNER, wid: CORNER, lat: 0, top: y })

  const patterns = {
    hops(o) {
      const gap = ((o.span ?? SIDE - CORNER) - o.n * o.len) / (o.n + 1)
      let prev = startRef()
      for (let i = 0; i < o.n; i++) {
        const u = CORNER / 2 + gap * (i + 1) + o.len * i + o.len / 2
        const top = y + o.rise * (i + 1)
        let lat = o.lat ? (i % 2 ? 1 : -1) * o.lat * (0.6 + 0.4 * rnd()) : 0
        const extra = {}
        let slack = 0
        let riseSlack = 0
        const crumbles = o.crumble === true || (o.crumble && i % 2 === 1)
        const moves = o.move && !crumbles && i % 2 === (o.crumble ? 0 : 1)
        if (moves) {
          extra.kind = 'move'
          extra.move = { ...axisOf(o.move), amp: o.amp, speed: o.speed, phase: rnd() * 6.28 }
          if (o.move === 'fwd') slack = o.amp
          if (o.move === 'vert') riseSlack = o.amp
          if (o.move === 'lat') lat = 0
        }
        if (crumbles) {
          extra.kind = 'crumble'
          extra.timer = o.timer
        }
        const b = plat(u, lat, o.len, o.wid, top, extra)
        link(prev, b, { slack: Math.max(slack, prev.kind === 'move' && prev.move.az + prev.move.ax && o.move === 'fwd' ? o.amp : 0), riseSlack, timing: o.move === 'lat' })
        if (i % 2 === 0) orb(u, lat, top + 1.3)
        else if (rnd() < 0.5) orb(u - o.len / 2 - gap / 2, lat * 0.5, top + 1.5)
        prev = b
      }
      return prev
    },

    pad(o) {
      const p = plat(6, 0, 2.6, 2.8, y + 0.5, { kind: 'pad', power: o.power, th: 0.4 })
      link(startRef(), p)
      const b = plat(17.5, 0, 14, 3.4, y + 0.5 + o.H)
      link(p, b, { special: 'pad' })
      orb(8.5, 0, y + 0.5 + o.H * 0.75)
      orb(10.5, 0, y + 0.5 + o.H + 1.6)
      orb(17, 0, y + 0.5 + o.H + 1.2)
      orb(21, 0, y + 0.5 + o.H + 1.2)
      return b
    },

    padchain() {
      const p1 = plat(5.5, 0, 2.8, 3, y + 0.3, { kind: 'pad', power: 17, th: 0.4 })
      link(startRef(), p1)
      const p2 = plat(12.75, 0, 5.5, 3.2, y + 4.0, { kind: 'pad', power: 17, th: 0.4 })
      link(p1, p2, { special: 'pad' })
      const b = plat(21.5, 0, 5, 3.4, y + 8.0)
      link(p2, b, { special: 'pad' })
      orb(9, 0, y + 5.4)
      orb(16.5, 0, y + 9.4)
      orb(21.5, 0, y + 9.2)
      return b
    },

    lift(o) {
      const a = plat(5.5, 0, 3, 3, y + 0.3)
      link(startRef(), a)
      const amp = o.H / 2
      const l = plat(11, 0, 3, 3, y + 0.3 + amp, {
        kind: 'move', lift: true,
        move: { ax: 0, ay: 1, az: 0, amp, speed: o.speed, phase: -Math.PI / 2 }
      })
      link(a, l, { special: 'lift' })
      const c = plat(19, 0, 8, 3.2, y + 0.2 + o.H)
      link(l, c, { special: 'lift' })
      orb(11, 0, y + 2 + amp)
      orb(19, 0, y + 1.5 + o.H)
      return c
    },

    wallrun(o) {
      const s = o.inner ? -1 : 1
      const L = o.len
      plat(4.5 + L / 2, s * 2.0, L, 0.3, y + 5.2, { kind: 'panel', th: 6.9 })
      const eLen = Math.min(8, 23.5 - (3 + L))
      const e = plat(3 + L + eLen / 2, s * 0.6, eLen, 3.2, y + (L > 13 ? 0.1 : 0.6))
      link(startRef(), e, { special: 'wallrun' })
      for (let i = 0; i < 3; i++) orb(6.5 + (L - 3) * i / 2, s * 1.35, y + 1.9)
      return e
    },

    wallrun2() {
      plat(7.5, 2.4, 7, 0.3, y + 6.2, { kind: 'panel', th: 7.9 })
      plat(15.25, -2.4, 11.5, 0.3, y + 6.8, { kind: 'panel', th: 8.5 })
      const e = plat(22, -1.2, 4, 3.2, y + 1.2)
      link(startRef(), e, { special: 'wallrun' })
      orb(8, 1.75, y + 2)
      orb(12, 0, y + 3)
      orb(17, -1.75, y + 2.8)
      return e
    },

    lasers(o) {
      const b = plat(13.75, 0, 20.5, 2.8, y + 0.3)
      link(startRef(), b)
      const n = o.gates.length
      const alongZ = (side & 1) === 0
      o.gates.forEach((type, i) => {
        const u = 3.5 + 20.5 * (i + 1) / (n + 1)
        const [x, z] = sidePos(side, u, 0)
        const heights = type === 'low' ? [0.45] : [1.2, 1.6, 2.0]
        const blink = o.blink && o.blink.includes(i)
        for (const h of heights) {
          hazards.push({
            type: 'laser', x, y: y + 0.3 + h, z, zone, gate: type,
            axis: alongZ ? 'x' : 'z', half: 1.4,
            period: blink ? 1.6 : 0, duty: 0.55, phase: rnd()
          })
        }
        orb(u + (type === 'low' ? 0 : 1.6), 0, y + 0.3 + (type === 'low' ? 1.7 : 0.7))
      })
      if (o.sweep) {
        const [x, z] = sidePos(side, 13.75, 0)
        hazards.push({ type: 'sweeper', x, y: y + 0.85, z, zone, len: 1.3, speed: 2.6, arms: 2, phase: 0 })
      }
      return b
    },

    sweeper(o) {
      const a = plat(5.5, 0, 3, 3, y + 0.3)
      link(startRef(), a)
      const m = plat(14, 0, 8, 8, y + 0.6)
      link(a, m)
      const [x, z] = sidePos(side, 14, 0)
      hazards.push({ type: 'sweeper', x, y: y + 1.15, z, zone, len: 3.8, speed: o.speed, arms: o.arms, phase: rnd() * 6 })
      const c = plat(22, 0, 3, 3, y + 0.9)
      link(m, c)
      orb(14, 2.6, y + 1.9)
      orb(14, -2.6, y + 1.9)
      orb(14, 0, y + 2.6)
      return c
    },

    final() {
      return patterns.hops({ n: 5, len: 3, wid: 4.2, rise: 0.9, lat: 0, span: 21 })
    }
  }

  // 井底地面与起点
  add({ kind: 'floor', x: 0, y: -1, z: 0, sx: WALL * 2, sy: 2, sz: WALL * 2, top: 0 })
  const [sx0, sz0] = sidePos(0, -4, 0)
  checkpoints.push({ id: 0, x: sx0, y: 0, z: sz0, yaw: Math.PI, zone: 0, side: 0, box: 0 })

  let zoneEnd = ZONES[0].sides
  sideRoute = [0]
  PLAN.forEach(([name, opts], i) => {
    const sideStart = boxes.length
    const last = patterns[name](opts)
    for (let k = sideStart; k < boxes.length; k++) boxes[k].pattern = name
    route.push({ side, zone, pattern: name, ids: sideRoute })
    // 转角平台：属于下一条边
    const prevSide = side
    side++
    if (side === zoneEnd && zone < ZONES.length - 1) {
      zone++
      zoneEnd += ZONES[zone].sides
    }
    const isGoal = i === PLAN.length - 1
    const top = last.top + 0.3
    const size = isGoal ? 9 : CORNER
    sideRoute = []
    const c = plat(0, 0, size, size, top, { kind: isGoal ? 'goal' : 'corner', th: 0.7 })
    links.push({
      side: prevSide, zone: last.zone, from: last.id, to: c.id,
      gap: (SIDE - size / 2) - (last.u + last.len / 2), rise: 0.3,
      dlat: Math.max(0, Math.abs(last.lat || 0) - (last.wid + size) / 2 + 0.7),
      slack: last.kind === 'move' && !last.move.ay ? last.move.amp * (last.move.ax + last.move.az) * 0 : 0
    })
    route[route.length - 1].ids.push(c.id)
    y = top
    if (zone !== boxes[sideStart].zone) zoneY.push(top)
    if (side % 2 === 0 || zone !== boxes[sideStart].zone || isGoal) {
      const [hx, hz] = sideHeading(side)
      c.cp = checkpoints.length
      checkpoints.push({ id: c.cp, x: c.x, y: top, z: c.z, yaw: Math.atan2(-hx, -hz), zone, side, box: c.id })
    }
  })

  const height = y
  const zones = ZONES.map((z, i) => ({ ...z, y0: zoneY[i], y1: i + 1 < zoneY.length ? zoneY[i + 1] : height + 30 }))
  const rimY = zones[3].y0 + 3
  // 井壁与中央立柱（到井口为止），同样参与碰撞，可蹬墙
  const wallH = rimY + 6
  const wt = 2
  for (const [x, z, sx, sz] of [
    [WALL + wt / 2, 0, wt, WALL * 2 + wt * 2], [-WALL - wt / 2, 0, wt, WALL * 2 + wt * 2],
    [0, WALL + wt / 2, WALL * 2, wt], [0, -WALL - wt / 2, WALL * 2, wt]
  ]) {
    boxes.push({ id: boxes.length, kind: 'wall', zone: 0, x, y: wallH / 2 - 6, z, sx, sy: wallH, sz, top: rimY })
  }
  boxes.push({ id: boxes.length, kind: 'column', zone: 0, x: 0, y: (rimY - 8) / 2 - 3, z: 0, sx: COL * 2, sy: rimY - 8 + 6, sz: COL * 2, top: rimY - 8 })

  return {
    boxes, hazards, orbs, checkpoints, links, route, zones, height, rimY,
    cloudY: zones[4].y0 - 4,
    wind: { y0: zones[3].y0 + 1, y1: zones[4].y0 - 6 },
    goal: boxes.find((b) => b.kind === 'goal')
  }
}

export function zoneAt(level, y) {
  const zs = level.zones
  for (let i = zs.length - 1; i >= 0; i--) if (y >= zs[i].y0 - 0.5) return i
  return 0
}
