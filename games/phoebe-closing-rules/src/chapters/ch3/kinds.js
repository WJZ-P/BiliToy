// 第三章专属的敌人种类（规则 + 摆姿势；不 import three，骨骼由渲染层递进来）：
//   clerk / shopperA·B·C  办公区的同事与回廊里的顾客：都是模特，被看着不动；多了「熄灯」时的两种走法
//   manager               店长：工牌还在机器里时打不死（违反广播指令才下台追人）；拔掉以后有血、有阶段、要听广播
//   zhou                  老周：坐在话筒前，不是敌人，只是借一副骨骼
import { KINDS, angDiff } from '../../registry.js'
import '../../enemies.js'
import { directive } from './directive.js'

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x))
const ease = (x) => x * x * (3 - 2 * x)
const lit = (g) => g.p.lamp !== false && g.blackout <= 0

// ---------- 同事与顾客 ----------
const isCrowd = (e) => !!KINDS[e.kind].crowd
// 被叫醒到迈出第一步的间隔；叫停时它们停在多远
const WAKE_DELAY = 2.2
const STOP_GAP = 2.1

function crowdRank(g, e, d) {
  const p = g.p
  let n = 0
  for (const o of g.enemies) if (o !== e && o.state === 'hunt' && isCrowd(o) && Math.hypot(o.x - p.x, o.z - p.z) < d) n++
  return n
}

// 「请继续购物」：把一批模特叫醒。坐着的同事先挪到各自的站位。
export function wakeCrowd(g, rooms) {
  let n = 0
  for (const e of g.enemies) {
    if (!isCrowd(e) || e.state === 'dead' || e.state === 'hunt' || !e.rooms?.some((r) => rooms.includes(r))) continue
    if (e.state === 'seat' && e.to) {
      e.x = e.to[0]
      e.z = e.to[1]
    }
    e.state = 'hunt'
    e.pose = (e.pose + 3) % 8
    e.yaw = Math.atan2(e.x - g.p.x, e.z - g.p.z)
    // 「请继续购物」念完的那一刻谁也不该已经贴到背后：一个一个错开起步，先听见关节响，再发现人近了
    e.cd = WAKE_DELAY + (n++ % 3) * 0.5
  }
}

// 「停止走动」念完：贴在身边的那几位缓一拍再伸手，留给她迈出第一步的时间
export function crowdRelease(g, secs = 0.9) {
  const p = g.p
  for (const e of g.enemies) {
    if (isCrowd(e) && e.state === 'hunt' && Math.hypot(e.x - p.x, e.z - p.z) < 3.2) e.cd = Math.max(e.cd, secs)
  }
}

// 违反指令的代价之一：视线里外的模特一齐近一步（看着也没用——是你先动的）
export function crowdSurge(g, step) {
  const p = g.p
  let moved = 0
  for (const e of g.enemies) {
    if (!isCrowd(e) || e.state !== 'hunt') continue
    const dx = e.x - p.x
    const dz = e.z - p.z
    const d = Math.hypot(dx, dz)
    if (d > 15 || d < 1.4 || !g.canSee(e.x, e.z, p.x, p.z)) continue
    const s = Math.min(step, d - 1.3)
    e.x -= dx / d * s
    e.z -= dz / d * s
    g.collide(e, e.r)
    e.pose = (e.pose + 1 + moved) % 8
    e.yaw = Math.atan2(dx, dz)
    moved++
  }
  return moved
}

// 教学时全办公室的头一齐扭过来：坐着的身子不动，只有脖子转过了人转不到的角度
export function clerksStare(g) {
  for (const e of g.enemies) {
    if (e.kind !== 'clerk' || e.state !== 'seat') continue
    e.look = clamp(angDiff(Math.atan2(e.x - g.p.x, e.z - g.p.z), e.yaw), -2.7, 2.7)
  }
}

const crowdKind = (look, extra) => ({
  rig: 'mannequin', look, crowd: true, deathLine: '请继续购物。',

  // def: { x, z, yaw, state: 'still' | 'seat', to: 站起来以后的位置, rooms, pace, pack, pose }
  spawn: (def, n) => ({
    h: def.h ?? 1.74 + (n % 3) * 0.04, r: 0.28, to: def.to, rooms: def.rooms || null, pace: def.pace ?? 2.4, pack: def.pack ?? 3,
    state: def.state || 'still', cd: 0, pose: def.pose ?? n % 8, seen: true, creak: 0, look: 0
  }),

  hit: KINDS.mannequin.hit,

  step(g, e, dt, view) {
    if (e.state === 'hidden' || e.state === 'dead') return
    const p = g.p
    const dx = e.x - p.x
    const dz = e.z - p.z
    const d = Math.hypot(dx, dz)
    const dark = !g.power
    const lamp = lit(g)
    const inCone = d < 0.01 || (dx * view.fx + dz * view.fz) / d > view.cos
    // 熄了灯又关着手电：谁也看不见谁
    e.seen = (!dark || lamp) && inCone && d < 24 && g.canSee(p.x, p.z, e.x, e.z)
    e.cd -= dt
    const face = Math.atan2(dx, dz)
    if (e.state === 'seat') return
    if (e.state === 'still') {
      if (!e.seen && !p.dead && Math.abs(angDiff(face, e.yaw)) > 0.2 && d < 12) {
        e.yaw = face
        if (Math.random() < 0.3) g.emit('creak', { x: e.x, z: e.z, soft: true })
      }
      return
    }
    e.speed = 0
    if (p.dead) return
    // 灯亮着：被看着就不动。熄灯以后「看着」不作数——
    // 关了手电，它们摸着黑慢慢凑过来；手电亮着，它们朝亮处快步走，而且不必再装。
    // 步子跟着动态难度走（和空壳同一条式子）：连着倒下几次以后，它们凑过来得慢一些
    let pace = e.pace * (0.88 + g.rank * 0.024)
    if (dark) pace *= lamp ? 1.45 : 0.4
    else if (e.seen) return
    // 广播叫停的时候它们也收着：只敢在没人看的时候挪半步
    else if (directive(g, 'stop')) {
      // 她照做的时候动不了：这几秒它们只围上来、不伸手，停在两米开外等广播放行
      if (d < STOP_GAP) return
      pace *= 0.5
    }
    if (e.cd > 0 || d > 17 || crowdRank(g, e, d) >= (dark && lamp ? e.pack + 3 : e.pack)) return
    if (e.rooms && !e.rooms.includes(g.roomAt(p.x, p.z))) return
    const ox = e.x
    const oz = e.z
    if (d > 0.95 || !g.canSee(e.x, e.z, p.x, p.z)) {
      g.moveToward(e, p.x, p.z, pace, dt)
      // 它们守着自己的卖场，别的屋子不进
      if (e.rooms && !e.rooms.includes(g.roomAt(e.x, e.z))) {
        e.x = ox
        e.z = oz
      }
      e.yaw = face
      e.creak -= Math.hypot(e.x - ox, e.z - oz)
      if (e.creak <= 0) {
        e.creak = 1.2 + Math.random()
        e.pose = (e.pose + 1 + Math.floor(Math.random() * 3)) % 8
        g.emit('creak', { x: e.x, z: e.z })
      }
    } else {
      e.cd = 3.2
      e.pose = 7
      g.hurt(16, e.x, e.z, e.kind)
      g.emit('grab', { x: e.x, z: e.z })
    }
  },

  pose(rig, dt, e) {
    if (e.state !== 'seat') {
      if (rig.sat) {
        // 站起来：腿和髋回到直立，再摆陈列姿势
        rig.sat = false
        rig.locomote(0, 0, 0)
        rig.hips.rotation.set(0, 0, 0)
        rig.spine.rotation.set(0, 0, 0)
        rig.armL.shoulder.rotation.y = rig.armR.shoulder.rotation.y = 0
        rig.poseId = -1
      }
      return rig.updateMannequin(e)
    }
    rig.sat = true
    sit(rig, 0.47)
    rig.spine.rotation.set(-0.06, 0, 0)
    for (const a of [rig.armL, rig.armR]) {
      a.shoulder.rotation.set(0.62, 0, a.s * -0.05)
      a.elbow.rotation.set(1.0, 0, 0)
    }
    rig.head.rotation.set(0.1, e.look || 0, 0)
  },

  shown: (e) => e.state !== 'hidden' && e.state !== 'dead',
  threat: (e) => e.state === 'hunt' ? 1 : 0,
  ...extra
})

// 坐姿：髋落到椅面高度，小腿垂直落地
function sit(rig, seat) {
  const D = rig.D
  rig.hips.position.set(0, seat, 0)
  rig.hips.rotation.set(0, 0, 0)
  for (const leg of [rig.legL, rig.legR]) rig.solveLeg(leg, leg.s * D.hipW, -(seat - D.ankle), -0.4, 0)
}

// ---------- 围观的顾客 ----------
// 店长战每换一个阶段，趁「闭上眼睛」的那几秒站进前厅的模特：不追人，只是看着。
// 背对着它退到跟前才伸手；打得碎（要花子弹），店长冲撞时撞上也会碎。
export const WATCH = {
  // 第二阶段贴墙站一圈；第三阶段各往厅心迈一步，墙边再添几位 —— 能周旋的地方一阶段比一阶段小。
  // 三只铃的站位、广播室的门口都让开了两米以上
  RING: [[41.3, 21.2], [41.3, 26.6], [52.7, 19.2], [52.7, 27.2], [44.6, 16.3], [50.6, 29.7]],
  MORE: [[41.4, 23.9], [43.6, 29.6], [47.8, 16.3], [52.6, 25.2]],
  CENTER: [47, 23], STEP: 1.7,
  // 伸手一下的伤害、够得着的距离；灯亮回来时离她这么近的位置先空着，不在脸上变出人来
  // HOLD：背对着它在跟前待满这么久才挨这一下（先听见关节响）—— 擦身跑过去不算
  GRAB: 12, REACH: 0.9, HOLD: 0.6, CLEAR: 2.2
}

// 灯亮回来的那一刻摆位。phase 是店长当前的阶段；同一个阶段只摆一次，漏掉的（上一阶段的熄灯被打断）这次补上
export function stageOnlookers(g, phase) {
  const c = g.c3
  if (!c.fight || phase < 2 || (c.watch || 1) >= phase) return 0
  c.watch = phase
  const p = g.p
  const m = g.manager
  const free = (x, z) => Math.hypot(x - p.x, z - p.z) > WATCH.CLEAR && Math.hypot(x - m.x, z - m.z) > 1.2
  const ring = WATCH.RING.map((_, i) => g.enemy('w' + (i + 1)))
  const more = WATCH.MORE.map((_, i) => g.enemy('w' + (WATCH.RING.length + i + 1)))
  let n = 0
  const put = (e, x, z) => {
    if (!free(x, z)) return
    Object.assign(e, { x, z, state: 'still', cd: 1.2, yaw: Math.atan2(x - p.x, z - p.z) })
    n++
  }
  ring.forEach((e, i) => {
    const [x, z] = WATCH.RING[i]
    if (e.state === 'dead') return
    if (e.state === 'hidden') return put(e, x, z)
    if (phase < 3) return
    const d = Math.hypot(WATCH.CENTER[0] - x, WATCH.CENTER[1] - z) || 1
    put(e, x + (WATCH.CENTER[0] - x) / d * WATCH.STEP, z + (WATCH.CENTER[1] - z) / d * WATCH.STEP)
  })
  if (phase >= 3) more.forEach((e, i) => e.state === 'hidden' && put(e, ...WATCH.MORE[i]))
  if (n) g.emit('onlookers', { phase, n })
  return n
}

const onlookerKind = {
  rig: 'mannequin', look: { skin: 0xe9e5dc, top: 0x8d8a84, sleeve: 0x8d8a84, leg: 0x2a2b30, boot: 0x0c0c0e, rough: 0.5 },
  deathLine: '请继续购物。',

  spawn: (def, n) => ({ h: 1.74 + (n % 3) * 0.04, r: 0.28, state: def.state || 'hidden', cd: 0, pose: def.pose ?? n % 7, seen: true, creak: 0 }),

  hit: KINDS.mannequin.hit,

  step(g, e, dt, view) {
    if (e.state !== 'still') return
    const p = g.p
    const dx = e.x - p.x
    const dz = e.z - p.z
    const d = Math.hypot(dx, dz)
    const inCone = d < 0.01 || (dx * view.fx + dz * view.fz) / d > view.cos
    e.seen = (g.power || lit(g)) && inCone && g.canSee(p.x, p.z, e.x, e.z)
    e.cd -= dt
    if (e.seen || p.dead) {
      e.near = 0
      return
    }
    // 没人看着的时候，脸一直跟着她
    const face = Math.atan2(dx, dz)
    if (Math.abs(angDiff(face, e.yaw)) > 0.2) {
      e.yaw = face
      if (Math.random() < 0.2) g.emit('creak', { x: e.x, z: e.z, soft: true })
    }
    // 只在店长战里伸手：背对着它退到跟前的那一下
    if (!g.c3?.fight || e.cd > 0 || d > WATCH.REACH) {
      e.near = 0
      return
    }
    if (!e.near) g.emit('creak', { x: e.x, z: e.z })
    if ((e.near = (e.near || 0) + dt) < WATCH.HOLD) return
    e.near = 0
    e.cd = 3.2
    e.pose = 7
    g.hurt(WATCH.GRAB, e.x, e.z, e.kind)
    g.emit('grab', { x: e.x, z: e.z })
  },

  pose: (rig, dt, e) => rig.updateMannequin(e),
  shown: (e) => e.state !== 'hidden' && e.state !== 'dead',
  threat: () => 0
}

// ---------- 店长 ----------
export const BOSS = {
  HP: 90, P2: 60, P3: 27,
  // 第一阶段只会走和挥手；第二阶段起会冲撞
  PACE: [0, 2.55, 2.85, 3.15],
  // 广播能定住他多久：前两个阶段整条指令，最后阶段他中途挣开
  HOLD: [0, 99, 99, 2.4],
  CHARGE_CD: [0, 99, 7, 4.6], CHARGE_SPEED: 9, WINDUP: 0.95,
  // 一场要挨好几下的架：比楼下那一巴掌（40）轻
  SWING: 28, RAM: 26,
  // 工牌拔掉以后他先站到广播室门外（进不来，只是朝里看），她走近门口才让到前厅中间
  DOOR: [50.5, 18.1], WAIT: [47, 22],
  // 周叔开口到念完的那两秒：他已经听见了，脚步慢下来，也不再抬手。KICK：撞晕、硬直时踢一脚的伤害
  CALLED: 0.3, KICK: 4
}

// 回廊里追违规的那一位：一次违规只算一笔账 —— 挥中一下就回台上；躲到他看不见的地方 LOSE 秒，他也不找了。
// SWING 比楼下那一巴掌（40）轻：评级居中时一下 34，评级从低到高大约 30～44
export const HUNT_RULE = { SWING: 34, LOSE: 2.5 }

// 违反指令：店长走下展台追 secs 秒，再回去站好。已经在追就再快一阵。
export function startHunt(g, secs) {
  const e = g.manager
  if (!e || e.boss || e.state === 'dead') return
  if (e.state === 'dormant') {
    e.state = 'wake'
    e.t = 0
  } else if (e.state === 'return') {
    e.state = 'walk'
    e.t = 0
  } else e.surge = 4
  e.mode = 'hunt'
  e.huntT = secs
  e.blind = 0
  e.found = false
}

export function endHunt(g) {
  const e = g.manager
  if (!e || e.boss || e.mode !== 'hunt') return
  e.huntT = 0
  if (e.state === 'wake') {
    e.state = 'dormant'
    e.mode = 'post'
  }
}

// 工牌机关了：从卷帘进前厅，站到中间等她出来。phase：读档接着打的时候从第几阶段起（血量是那个阶段开头的）
export function armBoss(g, phase = 1) {
  const e = g.manager
  Object.assign(e, {
    boss: true, mode: 'boss', state: 'wait', t: 0, x: 41.4, z: 23, yaw: -Math.PI / 2, speed: 0,
    hp: [0, BOSS.HP, BOSS.P2, BOSS.P3][phase], phase, hits: 0, need: 4, pace: BOSS.PACE[phase], holdLen: BOSS.HOLD[phase], chargeCd: 3, surge: 0, invited: false, stare: 0,
    tx: 41.4, tz: 23, hitDone: false, seenOnce: true
  })
}

// 给店长记伤害，处理换阶段与跪下
export function bossDamage(g, e, dmg) {
  if (!e.boss || e.state === 'kneel' || e.state === 'dead') return
  e.hp -= dmg
  const floor = e.phase === 1 ? BOSS.P2 : e.phase === 2 ? BOSS.P3 : 0
  if (e.hp > floor) return
  e.hp = floor
  e.t = 0
  e.hits = 0
  e.speed = 0
  if (e.phase >= 3) {
    e.state = 'kneel'
    g.emit('managerKneel', { id: e.id, x: e.x, z: e.z })
    return
  }
  // 一轮打穿不了两个阶段：多出来的伤害不算，他踉跄着从广播里挣出来
  e.phase++
  e.pace = BOSS.PACE[e.phase]
  e.holdLen = BOSS.HOLD[e.phase]
  e.chargeCd = 3
  e.need = 4
  e.state = 'stagger'
  g.emit('managerPhase', { id: e.id, phase: e.phase })
}

function footsteps(g, e, dt, d) {
  e.stepAcc = (e.stepAcc || 0) + e.speed * dt
  if (e.stepAcc > 1.05) {
    e.stepAcc = 0
    g.emit('stalkerStep', { x: e.x, z: e.z, d })
  }
}

function bossStep(g, e, dt, dx, dz, d) {
  const p = g.p
  e.t += dt
  e.chargeCd = Math.max(0, e.chargeCd - dt)
  if (e.state === 'kneel') {
    e.speed = 0
    return
  }
  if (e.state === 'wait') {
    // 先站在广播室门外朝里看；她走到门边，他才让到前厅中间去等
    // 「看见」要算数：隔着门对上一眼（stare 攒够一秒多），或者人已经走到门边了
    if (!e.invited) {
      const inS = g.roomAt(p.x, p.z) === 'S'
      const near = Math.hypot(p.x - BOSS.DOOR[0], p.z - 15)
      if (inS && near < 8 && Math.hypot(e.x - BOSS.DOOR[0], e.z - BOSS.DOOR[1]) < 0.6 && g.canSee(p.x, p.z, e.x, e.z)) e.stare += dt
      if (!inS || near < 3 || e.stare > 1.3) e.invited = true
    }
    const [wx, wz] = e.invited ? BOSS.WAIT : BOSS.DOOR
    if (Math.hypot(e.x - wx, e.z - wz) > 0.5) {
      // 让开的那几步走得快些：她跑到门口时他已经退远了
      g.moveToward(e, wx, wz, e.invited ? 3.6 : e.pace, dt)
      footsteps(g, e, dt, d)
    } else {
      e.speed = 0
      e.yaw += angDiff(Math.atan2(-dx, -dz), e.yaw) * Math.min(1, dt * 3)
    }
    return
  }
  // 没了工牌，他只是个没走的顾客：广播叫停，他也得停
  const dir = directive(g, 'stop')
  const called = !!g.dir && g.dir.phase === 'warn' && g.dir.src === 'zhou'
  const held = !!dir && dir.t < e.holdLen
  e.shake = dir && e.holdLen < 90 ? clamp((dir.t - (e.holdLen - 0.9)) / 0.9) : 0
  if (held && e.state !== 'frozen' && e.state !== 'stagger') {
    e.state = 'frozen'
    e.t = 0
    e.speed = 0
    g.emit('managerFrozen', { id: e.id, x: e.x, z: e.z })
  }
  if (e.state === 'frozen') {
    e.speed = 0
    if (!held) {
      e.state = 'walk'
      e.t = 0
      e.hitDone = false
      g.emit('managerFree', { id: e.id, x: e.x, z: e.z, early: !!dir })
    }
    return
  }
  // 熄灯时他也闭着眼：朝最后见到光、听到动静的地方摸过去。手电亮着，等于替他指路
  const dark = !g.power
  if (!dark || lit(g)) {
    e.tx = p.x
    e.tz = p.z
  }
  const sees = g.canSee(e.x, e.z, p.x, p.z)
  switch (e.state) {
    case 'stagger':
      e.speed = 0
      if (e.t > 2.4) e.state = 'walk'
      break
    case 'crash':
      e.speed = 0
      if (e.t > 2.8) e.state = 'walk'
      break
    case 'recover':
      e.speed = 0
      if (e.t > 0.8) e.state = 'walk'
      break
    case 'walk':
      if (p.dead) {
        e.speed = 0
        break
      }
      if (dark && Math.hypot(e.tx - e.x, e.tz - e.z) < 0.7) {
        // 摸到了地方，人不在：原地慢慢转着听
        e.speed = 0
        e.yaw += dt * 0.9
      } else if (called && d < 1.6) {
        // 已经到跟前了：站住听那一句，不往她身上挤
        e.speed = 0
        e.yaw += angDiff(Math.atan2(-dx, -dz), e.yaw) * Math.min(1, dt * 6)
      } else {
        g.moveToward(e, e.tx, e.tz, e.pace * (dark ? 0.8 : 1) * (called ? BOSS.CALLED : 1), dt)
        footsteps(g, e, dt, d)
      }
      // 铃已经响了：这一拍他不出新招（已经抡出去的那一下照旧）
      if (called) break
      if (d < 1.35 && sees) {
        e.state = 'swing'
        e.t = 0
        e.hitDone = false
        e.swingYaw = Math.atan2(-dx, -dz)
        g.emit('stalkerSwing', { id: e.id, x: e.x, z: e.z })
      } else if (e.phase >= 2 && (!dark || lit(g)) && e.chargeCd <= 0 && d > 4.2 && d < 12 && sees) {
        e.state = 'windup'
        e.t = 0
        g.emit('managerWindup', { id: e.id, x: e.x, z: e.z })
      }
      break
    case 'swing':
      e.speed = 0
      if (e.t < 0.29) e.swingYaw = Math.atan2(-dx, -dz)
      e.yaw += angDiff(e.swingYaw, e.yaw) * Math.min(1, dt * 10)
      if (e.t > 0.58 && !e.hitDone) {
        e.hitDone = true
        if (d < 1.9 && Math.abs(angDiff(Math.atan2(-dx, -dz), e.swingYaw)) < 1.05 && sees) g.hurt(BOSS.SWING, e.x, e.z, e.kind)
        else if (d < 2.9 && !p.dead) g.emit('nearMiss', { id: e.id, x: e.x, z: e.z })
      }
      if (e.t > 1.4) {
        e.state = 'walk'
        e.hitDone = false
      }
      break
    case 'windup':
      // 压低身子的那一秒就是读招：最后四分之一秒方向已经锁死，横着走开就撞不到
      e.speed = 0
      if (e.t < BOSS.WINDUP - 0.25) {
        const tx = e.tx - e.x
        const tz = e.tz - e.z
        const n = Math.hypot(tx, tz) || 1
        e.lx = tx / n
        e.lz = tz / n
        e.yaw += angDiff(Math.atan2(-e.lx, -e.lz), e.yaw) * Math.min(1, dt * 9)
      }
      if (e.t >= BOSS.WINDUP) {
        e.state = 'charge'
        e.t = 0
        e.hitDone = false
        g.emit('managerCharge', { id: e.id, x: e.x, z: e.z })
      }
      break
    case 'charge': {
      const ox = e.x
      const oz = e.z
      const want = BOSS.CHARGE_SPEED * dt
      e.x += e.lx * want
      e.z += e.lz * want
      g.collide(e, e.r)
      const moved = Math.hypot(e.x - ox, e.z - oz)
      e.speed = moved / dt
      // 围观的挡在冲撞的路上：撞碎，他不减速
      for (const o of g.enemies) {
        if (o.kind !== 'onlooker' || o.state !== 'still' || Math.hypot(o.x - e.x, o.z - e.z) > 0.95) continue
        o.state = 'dead'
        o.t = 9
        g.emit('shatter', { id: o.id, x: o.x, z: o.z })
      }
      if (!e.hitDone && d < 1.15) {
        e.hitDone = true
        g.hurt(BOSS.RAM, e.x, e.z, e.kind)
      }
      const done = () => {
        e.t = 0
        e.speed = 0
        e.chargeCd = BOSS.CHARGE_CD[e.phase]
      }
      if (moved < want * 0.45) {
        // 一头撞在柱子或墙上：这是白给的破绽
        e.state = 'crash'
        done()
        g.emit('managerCrash', { id: e.id, x: e.x, z: e.z })
      } else if (e.t > 1.15) {
        e.state = 'recover'
        done()
        if (!e.hitDone && d < 2.6 && !p.dead) g.emit('nearMiss', { id: e.id, x: e.x, z: e.z })
      }
      break
    }
  }
}

const managerKind = {
  ...KINDS.stalker,
  // def: { x, z, yaw, podium }。post 是他站岗的展台
  spawn: (def) => ({ ...KINDS.stalker.spawn({ swing: HUNT_RULE.SWING, ...def }), post: [def.x, def.z], mode: 'post', huntT: 0, surge: 0, blind: 0, hp: BOSS.HP, phase: 1 }),

  chasing: (e) => !['dormant', 'wake', 'return', 'wait', 'kneel', 'dead'].includes(e.state),
  kickable: (e) => !e.boss ? null : e.state === 'kneel' ? '踢倒店长' : ['frozen', 'crash', 'stagger'].includes(e.state) ? '趁他不动踢击' : null,

  kicked(g, e) {
    if (!e.boss) return
    // 撞晕、硬直时的一脚：子弹打光了也还有办法磨他
    if (e.state !== 'kneel') return bossDamage(g, e, BOSS.KICK)
    e.state = 'dead'
    e.t = 0
    g.emit('shatter', { id: e.id, x: e.x, z: e.z })
    g.emit('managerDown', { id: e.id, x: e.x, z: e.z })
  },

  hit(g, e, hit, effect) {
    // 工牌还在机器里：和楼下一样，只能打停
    if (!e.boss) return KINDS.stalker.hit(g, e, hit, effect)
    if (e.state === 'kneel' || e.state === 'dead') return effect('plastic')
    const base = (hit.zone === 'head' ? 1.5 : 1) * (hit.power ?? 1)
    // 定住、撞晕、硬直的时候才吃得满伤害；走着的时候子弹只是刮掉一层漆
    const open = e.state === 'frozen' ? 2 : e.state === 'crash' || e.state === 'stagger' ? 1.5 : 0.5
    if (e.state === 'walk' || e.state === 'swing' || e.state === 'windup') {
      e.hits += base
      if (e.hits >= e.need) {
        e.state = 'stagger'
        e.t = 0
        e.hits = 0
        e.speed = 0
        // 越打越不容易打停：硬直是救急用的，输出还得靠铃
        e.need = Math.min(9, e.need + 1.5)
        g.emit('stalkerStagger', { id: e.id })
      }
    }
    effect(hit.zone)
    bossDamage(g, e, base * open)
  },

  // 熄灯时靠耳朵：枪声、跑步声会把他引过去
  hear(g, e, n) {
    if (e.boss && !g.power && e.state !== 'kneel' && e.state !== 'dead') {
      e.tx = n.x
      e.tz = n.z
    }
  },

  step(g, e, dt, view) {
    if (e.state === 'dead') {
      e.t += dt
      return
    }
    const p = g.p
    const dx = p.x - e.x
    const dz = p.z - e.z
    const d = Math.hypot(dx, dz)
    if (e.boss) return bossStep(g, e, dt, dx, dz, d)
    if (e.state === 'dormant') {
      // 站在台上：没被看着的时候，脸一直朝着她
      const inCone = d > 0.01 && (-dx * view.fx - dz * view.fz) / d > view.cos
      if (!(inCone && g.canSee(p.x, p.z, e.x, e.z)) && d < 26) e.yaw = Math.atan2(-dx, -dz)
      return
    }
    if (e.state === 'return') {
      // 追够了：走回展台站好
      e.t += dt
      const [px, pz] = e.post
      g.moveToward(e, px, pz, 2.6, dt)
      footsteps(g, e, dt, d)
      if (Math.hypot(e.x - px, e.z - pz) < 2.3 || e.t > 40) {
        Object.assign(e, { x: px, z: pz, state: 'dormant', mode: 'post', speed: 0, hits: 0 })
        g.emit('managerBack', { id: e.id })
      }
      return
    }
    e.surge = Math.max(0, (e.surge || 0) - dt)
    e.pace = 2.85 + (e.surge > 0 ? 1.1 : 0)
    // 追人的钟一直在走（挥手、硬直都算），但只在迈步的时候才掉头回去
    if (e.mode === 'hunt' && e.state !== 'wake') e.huntT -= dt
    // 先得找到过她（下台以后对上过一眼），之后隔着售货亭、柱子看不见，攒够 LOSE 秒才算跟丢：
    // 不然在他本来就看不见的拐角违规，他走两步就回去了
    if (e.mode === 'hunt' && e.state !== 'wake') {
      const sees = g.canSee(e.x, e.z, p.x, p.z)
      if (sees) e.found = true
      e.blind = sees || !e.found ? 0 : (e.blind || 0) + dt
    }
    if (e.mode === 'hunt' && e.state === 'walk') {
      if (e.huntT <= 0 || e.blind >= HUNT_RULE.LOSE || g.sheltered()) {
        e.state = 'return'
        e.t = 0
        return
      }
    }
    const hp = p.hp
    KINDS.stalker.step(g, e, dt, view)
    // 挥中了：这一笔账算完了，收回手就往回走，不在她身边接着抡
    if (e.mode === 'hunt' && p.hp < hp) e.huntT = 0
  },

  pose(rig, dt, e) {
    const s = e.state
    const base = (state, t) => rig.updateStalker(dt, { ...e, state, t })
    if (!e.boss) {
      if (s === 'return') return base('walk', e.t)
      return KINDS.stalker.pose(rig, dt, e)
    }
    if (s === 'frozen') {
      // 不推进步态：他就定在迈到一半的那一步上。快挣开时浑身发抖
      const k = e.shake || 0
      rig.head.rotation.z = 0.32 + Math.sin(e.t * 47) * 0.07 * k
      rig.spine.rotation.z = Math.sin(e.t * 53) * 0.04 * k
      rig.badgeMat.emissiveIntensity = 0.06 + k * 0.6
      return
    }
    if (s === 'windup' || s === 'charge' || s === 'kneel') {
      const kneel = s === 'kneel'
      const k = s === 'charge' ? 1 : ease(clamp(e.t / (kneel ? 0.7 : 0.6)))
      rig.t += dt
      rig.locomote(dt, s === 'charge' ? e.speed : 0, 0, { cycle: 1.9, duty: 0.62, crouch: (kneel ? 0.4 : 0.13) * k })
      rig.hips.rotation.y *= 0.3
      rig.spine.rotation.set(-(0.06 + (kneel ? 0.5 : 0.62) * k), 0, 0)
      rig.head.rotation.set((kneel ? 0.7 : 0.45) * k - 0.1, 0, 0.32 * (1 - k))
      for (const a of [rig.armL, rig.armR]) {
        a.shoulder.rotation.set(kneel ? 0.25 * k : -1.0 * k, 0, a.s * -0.06)
        a.elbow.rotation.set(0.05 + (kneel ? 0.2 : 0.5) * k, 0, 0)
      }
      if (kneel) {
        // 一条腿跪到地上
        const D = rig.D
        rig.solveLeg(rig.legR, D.hipW, -(rig.hips.position.y - D.ankle) + 0.02, 0.34 * k, -1.1 * k)
      }
      rig.badgeMat.emissiveIntensity = kneel ? 0.5 + 0.45 * Math.sin(rig.t * 5) : s === 'charge' ? 0.95 : 0.1 + 0.85 * clamp(e.t / BOSS.WINDUP)
      return
    }
    if (s === 'crash' || s === 'stagger') {
      // 仰过去、停住、最后回正（骨骼动画按 1.7 秒一个来回写的）
      const left = (s === 'crash' ? 2.8 : 2.4) - e.t
      return base('stagger', e.t < 0.85 ? e.t : left < 0.85 ? 1.7 - Math.max(0, left) : 0.85)
    }
    if (s === 'swing') return base('swing', e.t)
    base('walk', e.t)
  },

  shown: (e) => e.state !== 'dead',
  threat: (e) => ['dormant', 'kneel', 'dead'].includes(e.state) ? 0 : 0.6
}

// ---------- 老周 ----------
const zhouKind = {
  rig: 'hollow', look: { skin: 0xc8a586, top: 0x27344e, sleeve: 0x27344e, leg: 0x1c2233, boot: 0x0e0e10, rough: 0.85 },

  spawn: () => ({ h: 1.7, r: 0.3, state: 'sit', look: 0, stuck: 0, side: 0 }),

  // 子弹不该落在他身上：不结算，只让菲比自己缩一下手
  hit(g) {
    if (g.flags.shotZhou) return
    g.flags.shotZhou = true
    g.emit('say', { text: '……不。' })
  },

  step(g, e, dt) {
    e.t += dt
    const p = g.p
    if (e.state === 'stand') {
      e.speed = 0
      if (e.t > 1.7) {
        e.state = 'leave'
        e.t = 0
      }
      return
    }
    if (e.state === 'leave') {
      // 结局 B：他自己走出去。先出广播室的门，再朝卷帘去
      const out = g.roomAt(e.x, e.z) !== 'S'
      g.moveToward(e, out ? 41 : 50.5, out ? 23 : 16.4, 1.15, dt)
      return
    }
    if (e.state === 'rest') return
    // 坐着：她走近了，头慢慢转过来
    const d = Math.hypot(p.x - e.x, p.z - e.z)
    const want = d < 7 ? clamp(angDiff(Math.atan2(e.x - p.x, e.z - p.z), e.yaw), -1.25, 1.25) : 0
    e.look += (want - e.look) * Math.min(1, dt * 1.6)
  },

  pose(rig, dt, e) {
    const s = e.state
    rig.badgeMat.emissiveIntensity = 0.05
    if (s === 'stand' || s === 'leave') {
      const k = s === 'stand' ? ease(clamp(e.t / 1.6)) : 1
      rig.t += dt
      rig.locomote(dt, s === 'leave' ? e.speed || 0 : 0, 0, { cycle: 1.05, duty: 0.66, crouch: (1 - k) * 0.38 })
      rig.spine.rotation.set(-0.14, 0, 0)
      rig.chest.rotation.set(-0.05, 0, 0)
      rig.head.rotation.set(0.12, 0, 0)
      for (const a of [rig.armL, rig.armR]) {
        a.shoulder.rotation.set(0.04, 0, a.s * -0.07)
        a.elbow.rotation.set(0.12, 0, 0)
      }
      return
    }
    // 结局 A：下班了，头慢慢垂下去，搭在话筒边的手滑下来
    const rest = s === 'rest' ? ease(clamp(e.t / 2.6)) : 0
    sit(rig, 0.5)
    rig.spine.rotation.set(-0.1 - 0.22 * rest, 0, 0)
    rig.chest.rotation.set(-0.05, 0, 0)
    rig.head.rotation.set(0.14 + 0.6 * rest, (e.look || 0) * (1 - rest), 0)
    // 右手还是他自己的，搭在话筒旁；左手已经是模特的了，直直地垂着
    rig.armR.shoulder.rotation.set(0.95 - 0.7 * rest, 0, -0.1)
    rig.armR.elbow.rotation.set(0.75 - 0.5 * rest, 0, 0)
    rig.armL.shoulder.rotation.set(0.03, 0, 0.07)
    rig.armL.elbow.rotation.set(0.02, 0, 0)
  },

  threat: () => 0
}

const suit = (top, leg = 0x1b1d24) => ({ skin: 0xe9e5dc, top, sleeve: top, leg, boot: 0x0c0c0e, rough: 0.5 })

export const kinds = {
  clerk: crowdKind(suit(0x2b3140)),
  shopperA: crowdKind(suit(0x7a2430, 0x23252b)),
  shopperB: crowdKind(suit(0x2c4a63, 0x1b1d24)),
  shopperC: crowdKind(suit(0xb7ab92, 0x3a3128)),
  onlooker: onlookerKind,
  manager: managerKind,
  zhou: zhouKind
}

export { isCrowd }
