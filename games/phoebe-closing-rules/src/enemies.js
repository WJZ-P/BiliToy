// 内置敌人种类：空壳（hollow）、模特（mannequin）、店长（stalker）。
// 每个种类是注册表里的一个对象，通用规则层只通过这些字段与它打交道：
//
// 规则（Node 可测）
//   spawn(def, n)            由章节摆位数据生成实例字段；n 是同种类里的序号
//   step(g, e, dt, view)     每个模拟步的行为
//   hit(g, e, hit, effect)   中弹；hit: {zone, side, power, knock, t, x, y, z}，effect(zone) 发出 hit 事件
//   hear?(g, e, noise)       听见动静；noise: {x, z, r, src: 'shot' | 'run' | 'kick' | 章节自定义}
//   prone?(e) / low?(e) / arms   射线代理：是否横躺、站姿高度系数、是否区分手臂
//   kickable?(e)             可以被踢时返回提示文字
//   kicked?(g, e, primary, nx, nz)   被踢中（含波及）
//   chasing?(e)              是否算「正在追」，驱动追逐配乐
//   deathLine                菲比倒在它手里时的结语
// 表现（浏览器；不 import three，骨骼对象由渲染层递进来）
//   rig / look               用哪套骨骼造型（hollow | mannequin | stalker）与换色
//   blood                    中弹溅血还是溅碎屑
//   pose(rig, dt, e, g)      每帧摆姿势
//   shown?(e) / lift?(e)     是否渲染、离地高度
//   threat?(e)               计入恐惧值的距离系数；返回 0 表示此刻不吓人
//
// 约定的状态名：'hidden' 不渲染不结算，'dead' 已死，'dormant' 未激活。存读档只记 dead。
import { CFG, registerKind, angDiff } from './registry.js'

// ---------- 空壳 ----------
registerKind('hollow', {
  rig: 'hollow', blood: true, arms: true, deathLine: '他不是你的同事。',

  // def: { id, x, z, yaw, stage 最早苏醒的阶段, wake: 'near' 靠近或枪声唤醒（其余由章节脚本叫醒）, dist, state, hp, groan }
  spawn: (def) => ({
    h: 1.72, r: 0.3, wake: def.wake, dist: def.dist, minStage: def.stage || 0,
    state: def.state || 'dormant', hp: def.hp ?? CFG.HOLLOW_HP, lostT: 0, stuck: 0, side: 0,
    groan: def.groan ?? 2 + Math.random() * 3
  }),

  prone: (e) => e.state === 'down' && e.t >= 0.32 && e.t < 2.25,
  low: (e) => e.state === 'kneel' ? 0.77 : e.state === 'down' || e.state === 'dormant' ? 0.57 : 1,
  kickable: (e) => e.state === 'kneel' ? '踢倒跪地空壳' : e.state === 'stagger' ? '趁硬直踢击' : null,

  kicked(g, e, primary, nx, nz) {
    e.hp -= primary ? 2 : 1
    e.kx = nx * 6
    e.kz = nz * 6
    if (e.hp <= 0) g.kill(e)
    else {
      e.state = 'down'
      e.t = 0
    }
  },

  hit(g, e, hit, effect) {
    if (e.state === 'dormant') {
      e.state = 'chase'
      g.flags['woke' + e.id] = true
    }
    e.hp -= (hit.zone === 'head' ? 3 : hit.zone === 'leg' ? 1.5 : hit.zone === 'arm' ? 1 : 2) * (hit.power ?? 1)
    if (e.hp <= 0) g.kill(e)
    else if (hit.knock) {
      // 霰弹贴脸：不分部位，直接掀倒并推开
      e.state = 'down'
      e.t = 0
      e.speed = 0
      e.kx = hit.knock[0] * 5
      e.kz = hit.knock[1] * 5
    } else if (e.state !== 'down') {
      const interrupted = hit.zone === 'arm' && (e.state === 'windup' || e.state === 'lunge')
      e.state = hit.zone === 'leg' ? 'kneel' : hit.zone === 'head' ? 'stagger' : interrupted ? 'recover' : 'flinch'
      e.t = 0
      e.speed = 0
    }
    e.hitZone = hit.zone
    e.hitAge = 0
    e.hitSide = hit.side || 1
    effect(hit.zone)
  },

  // 枪声惊动同一间屋里的空壳
  hear(g, e, n) {
    if (n.src !== 'shot') return
    if (e.state === 'dormant' && g.stage >= e.minStage && e.wake === 'near' && g.roomAt(e.x, e.z) === g.roomAt(n.x, n.z) && Math.hypot(e.x - n.x, e.z - n.z) < n.r) {
      e.state = 'rise'
      e.t = 0
      g.emit('rise', { id: e.id })
    }
  },

  step(g, e, dt) {
    const p = g.p
    const dx = p.x - e.x
    const dz = p.z - e.z
    const d = Math.hypot(dx, dz)
    e.t += dt
    if (e.hitAge != null) e.hitAge += dt
    if (e.kx || e.kz) {
      e.x += e.kx * dt
      e.z += e.kz * dt
      e.kx *= 1 - Math.min(1, dt * 6)
      e.kz *= 1 - Math.min(1, dt * 6)
      g.collide(e, e.r)
      if (Math.hypot(e.kx, e.kz) < 0.3) e.kx = e.kz = 0
    }
    switch (e.state) {
      case 'dormant':
        if (g.stage >= e.minStage && e.wake === 'near' && d < e.dist && g.canSee(e.x, e.z, p.x, p.z)) {
          e.state = 'rise'
          e.t = 0
          g.emit('rise', { id: e.id })
        }
        break
      case 'rise':
        if (e.t > 1.6) e.state = 'chase'
        break
      case 'chase': {
        if (p.dead || g.sheltered()) {
          e.speed = 0
          break
        }
        // 蹒跚：速度有起伏，近了会突然加速
        const surge = 0.75 + 0.45 * Math.sin(g.time * 2.3 + e.x)
        g.moveToward(e, p.x, p.z, (d < 5 ? 1.75 : 1.3) * surge * (0.88 + g.rank * 0.024), dt)
        e.groan -= dt
        if (e.groan <= 0) {
          e.groan = 3 + Math.random() * 4
          g.emit('groan', { x: e.x, z: e.z })
        }
        if (d < 1.9 && g.canSee(e.x, e.z, p.x, p.z)) {
          e.state = 'windup'
          e.t = 0
          e.lx = dx / (d || 1)
          e.lz = dz / (d || 1)
          g.emit('windup', { id: e.id, x: e.x, z: e.z })
        }
        break
      }
      case 'windup':
        // 扑出的最后半拍锁住方向，横移才真能躲过这只手。
        if (e.t < CFG.WINDUP - 0.3) {
          e.lx = dx / (d || 1)
          e.lz = dz / (d || 1)
          e.yaw += angDiff(Math.atan2(-dx, -dz), e.yaw) * Math.min(1, dt * 8)
        }
        e.speed = 0
        if (e.t >= CFG.WINDUP) {
          e.state = 'lunge'
          e.t = 0
          e.hitDone = false
          e.closePass = false
        }
        break
      case 'lunge':
        e.x += e.lx * 4.2 * dt
        e.z += e.lz * 4.2 * dt
        g.collide(e, e.r)
        if (d < 2) e.closePass = true
        if (!e.hitDone && d < 0.95 && g.canSee(e.x, e.z, p.x, p.z)) {
          e.hitDone = true
          g.hurt(22, e.x, e.z, e.kind)
        }
        if (e.t > 0.38) {
          if (!e.hitDone && e.closePass && !p.dead) g.emit('nearMiss', { id: e.id, x: e.x, z: e.z })
          e.state = 'recover'
          e.t = 0
        }
        break
      case 'recover':
        e.speed = 0
        if (e.t > 1) e.state = 'chase'
        break
      case 'stagger':
        e.speed = 0
        if (e.t > 1.45) e.state = 'chase'
        break
      case 'flinch':
        e.speed = 0
        if (e.t > 0.28) e.state = 'chase'
        break
      case 'kneel':
        e.speed = 0
        if (e.t > 2.3) e.state = 'chase'
        break
      case 'down':
        e.speed = 0
        if (e.t > 2.6) {
          e.state = 'rise'
          e.t = 0.6
        }
        break
    }
  },

  pose: (rig, dt, e) => rig.updateHollow(dt, e),
  threat: (e) => ['dormant', 'dead', 'hidden'].includes(e.state) ? 0 : 1
})

// ---------- 模特 ----------
// 「模特不会动」：被看着时静止；没被看着时逼近。
function huntRank(g, e) {
  const p = g.p
  const d = Math.hypot(e.x - p.x, e.z - p.z)
  let rank = 0
  for (const o of g.enemies) {
    if (o !== e && o.kind === e.kind && o.state === 'hunt' && Math.hypot(o.x - p.x, o.z - p.z) < d) rank++
  }
  return rank
}

// 把模特「重新摆好」并进入狩猎：有 to 的挪到新站位。章节脚本在该翻脸的时候调用。
export function arrangeMannequins(g) {
  for (const e of g.enemies) {
    if (e.kind !== 'mannequin' || e.state === 'dead') continue
    if (e.to) {
      e.x = e.to[0]
      e.z = e.to[1]
    }
    e.state = 'hunt'
    e.pose = (e.pose + 3) % 8
    e.yaw = Math.atan2(-(g.p.x - e.x), -(g.p.z - e.z))
  }
}

registerKind('mannequin', {
  rig: 'mannequin', deathLine: '你移开了视线。',

  // def: { x, z, yaw, to: [x, z] 翻脸后的站位, extra: 起初不在场, rooms: 只在菲比位于这些房间时逼近,
  //        pace 逼近速度, pack 同时围上来的数量上限 }
  spawn: (def, n) => ({
    id: 'm' + n, h: 1.78, r: 0.28, to: def.to, extra: !!def.extra, rooms: def.rooms || null,
    pace: def.pace ?? 2.7, pack: def.pack ?? 2,
    state: def.state || (def.extra ? 'hidden' : 'still'), cd: 0, pose: n, seen: true, creak: 0
  }),

  // 模特打得碎：身体四枪、头两枪。子弹有限，打碎哪一个要自己掂量
  hit(g, e, hit, effect) {
    e.hp = (e.hp ?? 4) - (hit.zone === 'head' ? 2 : 1) * (hit.power ?? 1)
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
    const lit = g.blackout <= 0
    let inCone = d < 0.01 || (dx * view.fx + dz * view.fz) / d > view.cos
    // 画面是从她右肩后两米的镜头拍的：站在她身侧、已经出了她的视锥却还在画面里的模特，也算被看着。
    // 只在调用方给了镜头位置（view.ex / view.ez）时才补这一项。
    if (!inCone && view.ex !== undefined) {
      const cx = e.x - view.ex
      const cz = e.z - view.ez
      inCone = (cx * view.fx + cz * view.fz) / (Math.hypot(cx, cz) || 1) > view.cos
    }
    e.seen = lit && inCone && d < 24 && g.canSee(p.x, p.z, e.x, e.z)
    e.cd -= dt
    if (e.seen || p.dead || g.blackout > 0) {
      e.speed = 0
      return
    }
    // 没被看着：头永远朝着菲比
    const face = Math.atan2(dx, dz)
    if (e.state === 'still') {
      if (Math.abs(angDiff(face, e.yaw)) > 0.2 && d < 14) {
        e.yaw = face
        if (Math.random() < 0.3) g.emit('creak', { x: e.x, z: e.z, soft: true })
      }
      return
    }
    // 模特守着自己的卖场；同时只让 pack 只围上来，剩下的留给回程。
    if (e.cd > 0 || d > 16 || huntRank(g, e) >= e.pack) return
    if (e.rooms && !e.rooms.includes(g.roomAt(p.x, p.z))) return
    const ox = e.x
    const oz = e.z
    if (d > 0.95 || !g.canSee(e.x, e.z, p.x, p.z)) {
      g.moveToward(e, p.x, p.z, e.pace, dt)
      // 安全屋进不去
      if (g.room(g.roomAt(e.x, e.z))?.safe) {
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

  pose: (rig, dt, e) => rig.updateMannequin(e),
  shown: (e) => e.state !== 'hidden' && e.state !== 'dead',
  threat: (e) => e.state === 'hunt' ? 1 : 0
})

// ---------- 店长 ----------
// 打不死：伤害攒够只会进入长硬直。要它能被打倒，章节用 { ...KINDS.stalker, hit() {} } 派生。
registerKind('stalker', {
  rig: 'stalker', deathLine: '店长不巡夜。',

  // def: { x, z, yaw, pace 步速, need 第一次硬直要攒的命中数, podium 没醒时站的台高, swing 挥中一下的伤害 }
  spawn: (def) => ({
    h: 2.25, r: 0.36, state: def.state || 'dormant', hits: 0, need: def.need ?? 3, pace: def.pace ?? 2.85, swing: def.swing ?? CFG.STALKER_SWING,
    podium: def.podium ?? 0.35, stuck: 0, side: 0, seenOnce: false
  }),

  chasing: (e) => e.state !== 'dormant' && e.state !== 'wake',

  hit(g, e, hit, effect) {
    if (e.state === 'dormant') return effect('plastic')
    // 伤害攒够就进入长硬直；硬直期间不累计，免得被连续锁死
    if (e.state !== 'stagger') e.hits += (hit.zone === 'head' ? 1.5 : 1) * (hit.power ?? 1)
    if (e.hits >= e.need && e.state !== 'stagger') {
      e.state = 'stagger'
      e.t = 0
      e.hits = 0
      e.need = Math.min(6, e.need + 1)
      g.emit('stalkerStagger', { id: e.id })
    }
    effect(hit.zone)
  },

  step(g, e, dt, view) {
    const p = g.p
    e.t += dt
    if (e.state === 'dormant') return
    const dx = p.x - e.x
    const dz = p.z - e.z
    const d = Math.hypot(dx, dz)
    if (!e.seenOnce && e.state !== 'wake' && d < 20 && (-dx * view.fx - dz * view.fz) / (d || 1) > view.cos && g.canSee(p.x, p.z, e.x, e.z)) {
      e.seenOnce = true
      g.emit('scare', { id: 'stalker' })
    }
    switch (e.state) {
      case 'wake':
        if (e.t > 3.2) {
          e.state = 'walk'
          g.emit('stalkerWake', { id: e.id })
        }
        break
      case 'walk':
        if (p.dead || g.sheltered()) {
          e.speed = 0
          break
        }
        g.moveToward(e, p.x, p.z, e.pace, dt)
        e.stepAcc = (e.stepAcc || 0) + e.speed * dt
        if (e.stepAcc > 1.05) {
          e.stepAcc = 0
          g.emit('stalkerStep', { x: e.x, z: e.z, d })
        }
        if (d < 1.35 && g.canSee(e.x, e.z, p.x, p.z)) {
          e.state = 'swing'
          e.t = 0
          e.hitDone = false
          e.swingYaw = Math.atan2(-dx, -dz)
          g.emit('stalkerSwing', { id: e.id, x: e.x, z: e.z })
        }
        break
      case 'swing':
        e.speed = 0
        if (e.t < 0.29) e.swingYaw = Math.atan2(-dx, -dz)
        e.yaw += angDiff(e.swingYaw, e.yaw) * Math.min(1, dt * 10)
        if (e.t > 0.58 && !e.hitDone) {
          e.hitDone = true
          if (d < 1.9 && Math.abs(angDiff(Math.atan2(-dx, -dz), e.swingYaw)) < 1.05 && g.canSee(e.x, e.z, p.x, p.z)) g.hurt(e.swing ?? CFG.STALKER_SWING, e.x, e.z, e.kind)
          else if (d < 2.9 && !p.dead) g.emit('nearMiss', { id: e.id, x: e.x, z: e.z })
        }
        if (e.t > 1.5) {
          e.state = 'walk'
          e.hitDone = false
        }
        break
      case 'stagger':
        e.speed = 0
        if (e.t > CFG.STALKER_STUN) e.state = 'walk'
        break
    }
  },

  // 没醒的时候站在展台上
  lift: (e) => e.state === 'dormant' ? e.podium : 0,
  pose(rig, dt, e) {
    if (e.state === 'stagger') {
      // 长硬直：0.85 秒仰到最大，保持，最后 0.85 秒回正（骨骼动画按 1.7 秒一个来回写的）
      const left = CFG.STALKER_STUN - e.t
      rig.updateStalker(dt, { ...e, t: e.t < 0.85 ? e.t : left < 0.85 ? 1.7 - Math.max(0, left) : 0.85 })
    } else rig.updateStalker(dt, e)
  },
  threat: (e) => e.state === 'dormant' ? 0 : 0.6
})
