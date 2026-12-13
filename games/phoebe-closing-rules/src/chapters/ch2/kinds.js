// 第二章专属的敌人种类：理货员（靠声音找人）、冷库的挂件（手电照不到时沿轨道滑过来）、挂着的替班（只是挂着）。
// 字段约定见 src/enemies.js 文件头。规则层模块：不 import three，骨骼对象由渲染层递进 pose()。
import { angDiff } from '../../registry.js'

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x))
const ease = (x) => x * x * (3 - 2 * x)
const lerp = (a, b, k) => a + (b - a) * k

// ---------- 理货员 ----------
// 没有眼睛。平时推着货架车沿固定路线补货；听见动静先走过去摸一摸（seek），动静够大就冲过去（charge）。
// 它打的是「声音在的地方」：到了地方身边有人才挥臂。所以弄出动静之后走开，它会扑个空。
// 状态：idle 还没开工 / patrol / stock 站在岗位上补货 / seek / charge / search / windup / swing / recover / stagger / flinch
export const NOISE = {
  // 每种动静在它耳朵里的分量：攒够 CHARGE 就从「去看看」变成「冲过去」。
  // 它只认最响的那一处：收音机、消防铃、发动机这些一直响的东西比枪声还大，响着的时候开枪它也不理
  weight: { shot: 2.4, run: 0.8, kick: 1, bottle: 1.5, slam: 1.5, crank: 1.3, radio: 3, bell: 3, engine: 3, gen: 3, buzzer: 3 },
  CHARGE: 2.2
}
export const STOCKER = { PATROL: 1.1, SEEK: 2.7, CHARGE: 4.3, TOUCH: 0.74, REACH: 1.8, ARC: 0.8, DMG: 28, RAM: 20, WINDUP: 0.6, HP: 22 }
const BUSY = ['windup', 'swing', 'recover', 'stagger', 'flinch']

// 让它朝某处的动静走过去；脚本（熄灯时配电箱那一声）也用这个
export function lure(e, x, z, charge) {
  e.tx = x
  e.tz = z
  e.tw = 3
  if (BUSY.includes(e.state)) return
  e.state = charge ? 'charge' : 'seek'
  e.t = 0
}

function resume(e) {
  e.state = 'patrol'
  e.t = 0
  e.alert = 0
}

function windup(g, e, x, z) {
  e.state = 'windup'
  e.t = 0
  e.speed = 0
  e.ax = x
  e.az = z
  g.emit('stockerWindup', { id: e.id, x: e.x, z: e.z })
}

// 到了动静所在的地方：身边有人就挥，没人就站着听一会儿
function arrive(g, e) {
  const p = g.p
  const d = Math.hypot(p.x - e.x, p.z - e.z)
  if (!p.dead && !g.sheltered() && d < 1.7) return windup(g, e, p.x, p.z)
  e.state = 'search'
  e.t = 0
  e.speed = 0
  e.searchT = 3.2 + e.alert * 0.8
}

export const stocker = {
  rig: 'mannequin', blood: true, deathLine: '理货员正在补货。请保持安静。',
  look: { skin: 0x8b9186, top: 0x2f3a30, sleeve: 0x3a4439, leg: 0x1b1d20, boot: 0x0c0c0d, rough: 0.82 },

  // def: { route: [[x, z]…] 巡逻点, post: [x, z, yaw] 补货的岗位（mode 为 'post' 时守在那儿）, state, hp }
  spawn: (def) => ({
    h: 2.05, r: 0.4, hp: def.hp ?? STOCKER.HP, state: def.state || 'patrol', mode: 'patrol',
    route: def.route || [[def.x, def.z]], wp: 0, post: def.post || null,
    tx: def.x, tz: def.z, tw: 0, alert: 0, deaf: 0, searchT: 3, roll: 0, stuck: 0, side: 0, lost: 0
  }),

  // 弯着腰：命中圆柱只到头顶
  low: () => 0.86,
  chasing: (e) => e.state === 'charge' || e.state === 'windup' || e.state === 'swing',
  threat: (e) => e.state === 'hidden' || e.state === 'dead' || e.state === 'idle' ? 0
    : e.state === 'patrol' || e.state === 'stock' ? 0.45 : 1,

  hear(g, e, n) {
    if (e.state === 'hidden' || e.state === 'dead' || e.state === 'idle' || e.deaf > 0) return
    // 值班室的门关得住声音
    if (g.room(g.roomAt(n.x, n.z))?.safe) return
    const d = Math.hypot(n.x - e.x, n.z - e.z)
    // 隔着一堵墙，只听得见一半远
    if (d > (g.roomAt(e.x, e.z) === g.roomAt(n.x, n.z) ? n.r : n.r * 0.5)) return
    const w = NOISE.weight[n.src] ?? 1
    e.alert = Math.min(4, e.alert + w)
    // 有更响的盖着：这一声它不理
    if (w < e.tw) return
    e.tx = n.x
    e.tz = n.z
    e.tw = w
    if (BUSY.includes(e.state)) return
    const own = n.src === 'run' || n.src === 'shot' || n.src === 'kick'
    // 已经站在响的东西跟前了：是人弄出来的就挥过去，是收音机之类就接着听
    if (e.state === 'search' && d < 1.7) {
      if (own && !g.sheltered()) return windup(g, e, n.x, n.z)
      e.t = Math.min(e.t, 1)
      return
    }
    const before = e.state
    const near = d < 4.5 && own
    if (e.alert >= NOISE.CHARGE || near) e.state = 'charge'
    else if (e.state !== 'charge') e.state = 'seek'
    if (e.state !== before) {
      e.t = 0
      g.emit('stockerHear', { id: e.id, x: e.x, z: e.z, level: e.state, src: n.src })
    }
  },

  hit(g, e, hit, effect) {
    if (e.state === 'idle') e.state = 'patrol'
    e.hp -= (hit.zone === 'head' ? 3 : hit.zone === 'leg' ? 1.5 : 2) * (hit.power ?? 1)
    e.hitZone = hit.zone
    e.hitAge = 0
    e.hitSide = hit.side || 1
    if (e.hp <= 0) g.kill(e)
    else if (hit.knock) {
      // 霰弹贴脸：推得动它，也只是推得动
      e.state = 'stagger'
      e.t = 0
      e.speed = 0
      e.kx = hit.knock[0] * 3.4
      e.kz = hit.knock[1] * 3.4
    } else if (hit.zone === 'head' && !BUSY.includes(e.state)) {
      e.back = e.state
      e.state = 'flinch'
      e.t = 0
      e.speed = 0
    }
    effect(hit.zone)
  },

  step(g, e, dt) {
    if (e.state === 'hidden') return
    e.t += dt
    if (e.state === 'dead') return
    if (e.hitAge != null) e.hitAge += dt
    e.deaf = Math.max(0, e.deaf - dt)
    e.alert = Math.max(0, e.alert - dt * 0.3)
    e.tw = Math.max(0, e.tw - dt * 0.5)
    if (e.kx || e.kz) {
      e.x += e.kx * dt
      e.z += e.kz * dt
      e.kx *= 1 - Math.min(1, dt * 6)
      e.kz *= 1 - Math.min(1, dt * 6)
      g.collide(e, e.r)
      if (Math.hypot(e.kx, e.kz) < 0.3) e.kx = e.kz = 0
    }
    const p = g.p
    const dx = p.x - e.x
    const dz = p.z - e.z
    const d = Math.hypot(dx, dz)
    const safe = p.dead || g.sheltered()
    // 碰到它或它的车：不用听也知道你在哪
    const cart = Math.hypot(p.x - (e.x - Math.sin(e.yaw) * 1.05), p.z - (e.z - Math.cos(e.yaw) * 1.05))
    const touch = !safe && (d < STOCKER.TOUCH || cart < 0.62)
    const go = (x, z, speed) => {
      const ok = g.moveToward(e, x, z, speed, dt)
      // 推着车拐弯慢：别让它在格子拐角上抖
      e.roll += e.speed * dt
      if (e.roll > 0.95) {
        e.roll = 0
        g.emit('cartRoll', { id: e.id, x: e.x, z: e.z, fast: speed > 2 })
      }
      // 路被堵死（门关着）或者蹭着不动太久，就当已经到了
      e.lost = ok && e.speed > speed * 0.25 ? 0 : e.lost + dt
      return ok && e.lost < 1.6
    }
    switch (e.state) {
      case 'idle':
        e.speed = 0
        break
      case 'patrol': {
        const post = e.mode === 'post' && e.post
        const [x, z] = post || e.route[e.wp]
        go(x, z, STOCKER.PATROL)
        if (Math.hypot(x - e.x, z - e.z) < 0.4) {
          if (post) {
            e.state = 'stock'
            e.t = 0
          } else e.wp = (e.wp + 1) % e.route.length
        }
        if (touch) windup(g, e, p.x, p.z)
        break
      }
      case 'stock':
        e.speed = 0
        e.yaw += angDiff(e.post[2], e.yaw) * Math.min(1, dt * 3)
        if (e.mode !== 'post') resume(e)
        if (touch) windup(g, e, p.x, p.z)
        break
      case 'seek':
      case 'charge': {
        const fast = e.state === 'charge'
        const ok = go(e.tx, e.tz, fast ? STOCKER.CHARGE * (0.94 + g.rank * 0.012) : STOCKER.SEEK)
        if (touch && fast) {
          // 冲着的时候撞上：连车带人直接顶过来，没有抬手的那半拍
          g.hurt(STOCKER.RAM, e.x, e.z, e.kind)
          g.emit('stockerSwing', { id: e.id, x: e.x, z: e.z })
          e.state = 'recover'
          e.t = 0
          e.speed = 0
        } else if (touch) windup(g, e, p.x, p.z)
        else if (!ok || Math.hypot(e.tx - e.x, e.tz - e.z) < (fast ? 1.35 : 0.9)) arrive(g, e)
        break
      }
      case 'search':
        e.speed = 0
        e.yaw += Math.sin(e.t * 1.9) * dt * 1.3
        // 站着听的时候两只手在身边摸：比平时碰得到的范围大
        if (!safe && d < 1.25) windup(g, e, p.x, p.z)
        else if (e.t > e.searchT) resume(e)
        break
      case 'windup':
        e.speed = 0
        e.yaw += angDiff(Math.atan2(-(e.ax - e.x), -(e.az - e.z)), e.yaw) * Math.min(1, dt * 9)
        if (e.t >= STOCKER.WINDUP) {
          e.state = 'swing'
          e.t = 0
          e.hitDone = false
        }
        break
      case 'swing':
        if (!e.hitDone && e.t > 0.1) {
          e.hitDone = true
          // 挥的是举手那一刻记下的方向：听见它抬手就往旁边走，躲得开
          const off = Math.abs(angDiff(Math.atan2(-dx, -dz), e.yaw))
          if (d < STOCKER.REACH && off < STOCKER.ARC && g.canSee(e.x, e.z, p.x, p.z)) g.hurt(STOCKER.DMG, e.x, e.z, e.kind)
          else if (d < 3 && !p.dead) g.emit('nearMiss', { id: e.id, x: e.x, z: e.z })
          g.emit('stockerSwing', { id: e.id, x: e.x, z: e.z })
        }
        if (e.t > 0.5) {
          e.state = 'recover'
          e.t = 0
        }
        break
      case 'recover':
        e.speed = 0
        if (e.t > 0.9) {
          e.state = 'search'
          e.t = 0
          e.searchT = 2.4
        }
        break
      case 'stagger':
        e.speed = 0
        if (e.t > 1.5) {
          e.state = 'search'
          e.t = 0
          e.searchT = 1.2
        }
        break
      case 'flinch':
        e.speed = 0
        if (e.t > 0.42) {
          e.state = e.back || 'search'
          e.t = 0
        }
        break
    }
  },

  // 高、驼背、两条过长的手臂搭在货架车的把手上。车和帽子由画面层挂到骨骼上（rig.cart）。
  pose(rig, dt, e) {
    rig.t += dt
    const t = rig.t
    const { armL, armR, spine, chest, head, hips, D } = rig
    const { ph, amp } = rig.locomote(dt, e.speed || 0, 0, { cycle: 1.5, duty: 0.66, crouch: 0.1 })
    let lean = 0.92
    let reach = 2.0
    let spread = 0
    let elbow = 0.18
    let headX = 0.42
    let headZ = Math.sin(t * 0.45) * 0.1
    let cartZ = -0.98
    const s = e.state
    if (s === 'stock') {
      // 一件一件往货架上码
      const k = Math.sin(t * 1.3)
      reach = 1.9 + k * 0.4
      elbow = 0.55 - k * 0.3
      headZ = 0.2
    } else if (s === 'seek') {
      headZ = 0.42
      headX = 0.6
    } else if (s === 'charge') {
      lean = 1.05
      headX = 0.75
      headZ = Math.sin(t * 11) * 0.08
    } else if (s === 'search') {
      // 松开车，侧着头听；两手在身边慢慢摸
      lean = 0.62
      reach = 1.25 + Math.sin(t * 2.1) * 0.35
      spread = 0.55 + Math.sin(t * 1.4) * 0.3
      headZ = Math.sin(t * 1.9) * 0.55
      headX = 0.5
    } else if (s === 'windup') {
      const k = ease(clamp(e.t / STOCKER.WINDUP))
      lean = lerp(0.9, 0.25, k)
      reach = lerp(1.6, 3.3, k)
      spread = 0.35 * k
      headX = 0.2
    } else if (s === 'swing' || s === 'recover') {
      const k = s === 'swing' ? ease(clamp(e.t / 0.16)) : 1 - ease(clamp(e.t / 0.9))
      lean = lerp(0.25, 1.25, k)
      reach = lerp(3.3, 1.0, k)
      elbow = 0.1
    } else if (s === 'stagger') {
      const k = Math.sin(Math.PI * clamp(e.t / 1.5))
      lean = 0.9 - k * 1.2
      reach = 1.2 - k * 1.6
      spread = k * 0.8
      headX = 0.4 - k * 0.7
    } else if (s === 'flinch') {
      headX = -0.5
      headZ = (e.hitSide || 1) * 0.5
    } else if (s === 'dead') {
      // 扑在自己的车上，车带着它往前滑出去一小段
      const k = ease(clamp(e.t / 0.7))
      lean = lerp(0.92, 1.75, k)
      reach = lerp(1.62, 2.5, k)
      headX = lerp(0.42, -0.3, k)
      hips.position.y = lerp(hips.position.y, 0.5, k)
      for (const leg of [rig.legL, rig.legR]) rig.solveLeg(leg, leg.s * D.hipW * 1.4, -0.42 - (1 - k) * 0.3, 0.3 * k, -0.9 * k)
      cartZ = -0.98 - 0.25 * k
    }
    // 身子往后坐一点：弯下来的头才落在命中圆柱的轴线上
    hips.position.z = 0.26
    spine.rotation.set(-lean * 0.5, Math.sin(ph) * 0.07 * amp, Math.cos(ph) * 0.04 * amp)
    chest.rotation.set(-lean * 0.5, 0, 0)
    head.rotation.set(headX, 0, headZ)
    armL.shoulder.rotation.set(reach, 0, -spread)
    armR.shoulder.rotation.set(reach, 0, spread)
    armL.elbow.rotation.set(elbow, 0, 0)
    armR.elbow.rotation.set(elbow, 0, 0)
    // 命中反应：头被打得一偏，身子被推得一晃
    const k = (1 - clamp((e.hitAge ?? 1) / 0.34)) ** 2
    if (k > 0) {
      if (e.hitZone === 'head') head.rotation.y += (e.hitSide || 1) * 0.8 * k
      else chest.rotation.y += (e.hitSide || 1) * 0.35 * k
      spine.rotation.x += 0.3 * k
    }
    if (rig.cart) {
      rig.cart.position.z = cartZ
      rig.cart.rotation.y = Math.sin(ph) * 0.03 * amp
      // 那只总是卡住的轮子
      rig.cart.position.x = Math.sin(ph * 2) * 0.012 * amp
    }
  }
}

// ---------- 冷库的挂件 ----------
// 挂在南北向的轨道上。被手电照着（在视野里、无遮挡、手电亮着）时不动；
// 没被照着、又已经「开始清点」（hunt）时，沿自己的轨道朝菲比滑过去，够得着就抓。
// 手电闪灭的那半秒它也会动 —— 这是和一层模特不一样的地方。
// DELAY：视线刚移开的那半拍它还不动。隔开一米半走过去来得及；背对着它站住就来不及了
export const HANGER = { PACE: 2.3, GRAB: 1.0, DMG: 14, Z0: 1.3, Z1: 12.7, GAP: 1.05, DELAY: 0.45, HP: 3 }

// 拿到钥匙卡之后：每条轨道上离菲比最近的那一个，挪到她回去的直线上
export function arrangeHangers(g, z) {
  const rails = {}
  for (const e of g.enemies) {
    if (e.kind !== 'hanger' || e.state === 'dead' || e.state === 'hidden') continue
    e.state = 'hunt'
    e.cd = 1.2
    ;(rails[e.rail] ||= []).push(e)
  }
  for (const x in rails) {
    const near = rails[x].sort((a, b) => Math.abs(a.z - z) - Math.abs(b.z - z))[0]
    near.z = clamp(z + (Number(x) % 2 ? 0.5 : -0.4), HANGER.Z0, HANGER.Z1)
    for (const e of rails[x]) e.yaw = Math.atan2(-(g.p.x - e.x), -(g.p.z - e.z))
  }
}

export const hanger = {
  rig: 'mannequin', deathLine: '冷库里挂着的不是货。',

  spawn: (def, n) => ({
    // h 是命中圆柱的高度（吊离地面，头在两米上下）；vis 是模型自己的身高，画面层按它缩放
    id: 'k' + n, h: 2.12, vis: 1.78, r: 0.28, rail: def.x, state: def.state || 'still', pace: def.pace ?? HANGER.PACE,
    cd: 0, seen: true, unseen: 0, creak: 0, sway: n * 1.7
  }),

  hit(g, e, hit, effect) {
    // 手枪打身体三枪、打头两枪；霰弹贴近了一枪就碎
    e.hp = (e.hp ?? HANGER.HP) - (hit.zone === 'head' ? 2 : 1) * (hit.power ?? 1)
    effect('plastic')
    if (e.hp <= 0) {
      e.state = 'dead'
      e.t = 9
      g.rank = Math.min(10, g.rank + 0.3)
      g.emit('shatter', { id: e.id, x: e.x, z: e.z })
    }
  },

  step(g, e, dt, view) {
    if (e.state === 'hidden' || e.state === 'dead') return
    const p = g.p
    const dx = e.x - p.x
    const dz = e.z - p.z
    const d = Math.hypot(dx, dz)
    e.cd -= dt
    e.speed = 0
    if (g.roomAt(p.x, p.z) !== g.roomAt(e.x, e.z) || p.dead) return
    let inCone = d < 0.01 || (dx * view.fx + dz * view.fz) / d > view.cos
    // 和一层的模特同一个规矩：出了她的视锥、却还在肩后镜头画面里的，也算被看着
    if (!inCone && view.ex !== undefined) {
      const cx = e.x - view.ex
      const cz = e.z - view.ez
      inCone = (cx * view.fx + cz * view.fz) / (Math.hypot(cx, cz) || 1) > view.cos
    }
    // 手电关着也算没照着
    e.seen = g.blackout <= 0 && p.lamp !== false && inCone && g.canSee(p.x, p.z, e.x, e.z)
    if (e.seen) {
      e.unseen = 0
      return
    }
    e.unseen += dt
    const face = Math.atan2(dx, dz)
    if (Math.abs(angDiff(face, e.yaw)) > 0.2) {
      e.yaw = face
      if (e.state === 'still' && Math.random() < 0.25) g.emit('creak', { x: e.x, z: e.z, soft: true })
    }
    if (e.state !== 'hunt' || e.unseen < HANGER.DELAY) return
    if (d < HANGER.GRAB && e.cd <= 0) {
      e.cd = 3
      g.hurt(HANGER.DMG, e.x, e.z, e.kind)
      g.emit('grab', { x: e.x, z: e.z })
      return
    }
    // 只能沿轨道滑；同一条轨道上的两个不会挤到一起
    const want = clamp(p.z, HANGER.Z0, HANGER.Z1)
    const move = Math.sign(want - e.z) * Math.min(Math.abs(want - e.z), e.pace * dt)
    if (Math.abs(move) < 1e-4) return
    const nz = e.z + move
    for (const o of g.enemies) {
      if (o !== e && o.kind === e.kind && o.rail === e.rail && o.state !== 'dead' && o.state !== 'hidden' && Math.abs(o.z - nz) < HANGER.GAP && Math.abs(o.z - nz) < Math.abs(o.z - e.z)) return
    }
    e.z = nz
    e.speed = e.pace
    e.creak -= Math.abs(move)
    if (e.creak <= 0) {
      e.creak = 0.9 + Math.random() * 0.6
      g.emit('railSlide', { x: e.x, z: e.z })
    }
  },

  lift: () => 0.34,
  shown: (e) => e.state !== 'hidden' && e.state !== 'dead',
  threat: (e) => e.state === 'hunt' ? 1 : 0,
  pose: (rig, dt, e) => hang(rig, dt, e.sway, e.speed > 0 ? 0.16 : 0.035)
}

// 两臂举过头顶吊在钩子上，脚尖朝下
function hang(rig, dt, phase, swing) {
  rig.t += dt
  const t = rig.t + phase
  const { armL, armR, spine, chest, head, hips, D } = rig
  rig.locomote(0, 0, 0)
  hips.rotation.set(Math.sin(t * 0.9) * swing, 0, Math.sin(t * 0.7) * swing * 0.7)
  spine.rotation.set(0.04, 0, 0)
  chest.rotation.set(0, 0, 0)
  head.rotation.set(-0.55, Math.sin(phase) * 0.3, Math.cos(phase * 1.3) * 0.25)
  armL.shoulder.rotation.set(Math.PI - 0.06, 0, 0.14)
  armR.shoulder.rotation.set(Math.PI - 0.06, 0, -0.14)
  armL.elbow.rotation.set(0.06, 0, 0)
  armR.elbow.rotation.set(0.06, 0, 0)
  for (const leg of [rig.legL, rig.legR]) rig.solveLeg(leg, leg.s * D.hipW, -(D.hipY - D.ankle) + 0.015, 0.03 * leg.s, -0.7)
}

// 挂着的替班：穿着制服、别着工牌，胸前夹着货梯钥匙卡。它什么也不做。
export const hungstaff = {
  rig: 'hollow', deathLine: '冷库里挂着的不是货。',
  spawn: () => ({ h: 2.06, vis: 1.72, r: 0.28, state: 'still', sway: 0.6 }),
  step() {},
  hit(g, e, hit, effect) {
    effect('plastic')
  },
  lift: () => 0.34,
  threat: () => 0,
  pose(rig, dt, e) {
    hang(rig, dt, e.sway, 0.03)
    rig.badgeMat.emissiveIntensity = 0.5
  }
}

export const kinds = { stocker, hanger, hungstaff }
