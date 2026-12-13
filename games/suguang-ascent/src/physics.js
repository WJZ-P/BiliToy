// 第一人称跑酷的规则层：角色控制器、机关与判定。不依赖渲染与 DOM。

export const PHYS = {
  G: 26, JUMP: 9.2, WALK: 6, SPRINT: 9.5,
  RADIUS: 0.35, HEIGHT: 1.75, EYE: 1.6, SLIDE_H: 0.9, SLIDE_EYE: 0.75,
  COYOTE: 0.12, BUFFER: 0.14, STEP_UP: 0.36,
  WALL_G: 4, WALL_TIME: 1.9, WALL_SPEED: 10, WALL_JUMP_OUT: 6.5, WALL_JUMP_UP: 8.8,
  FALL_LIMIT: 7, DT: 1 / 120
}

const EPS = 0.001
const hash = (n) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return s - Math.floor(s)
}

export class Sim {
  constructor(level) {
    this.level = level
    this.bodies = level.boxes.map((b) => ({
      ...b, hx: b.sx / 2, hy: b.sy / 2, hz: b.sz / 2,
      cx: b.x, cy: b.y, cz: b.z, dx: 0, dy: 0, dz: 0,
      solid: true, state: 'idle', timer: 0, delay: b.timer || 0, fall: 0
    }))
    this.hazards = level.hazards.map((h) => ({ ...h, on: true, angle: h.phase || 0 }))
    this.orbs = level.orbs.map((o) => ({ ...o, taken: false }))
    this.time = 0
    this.events = []
    this.cp = 0
    this.goal = false
    this.wind = { state: 'calm', dx: 0, dz: 0, s: 0 }
    this.p = { yaw: 0, pitch: 0 }
    this.respawn()
  }

  emit(type, data = {}) {
    this.events.push({ type, ...data })
  }

  respawn() {
    const c = this.level.checkpoints[this.cp]
    Object.assign(this.p, {
      x: c.x, y: c.y + 0.01, z: c.z, vx: 0, vy: 0, vz: 0, yaw: c.yaw, pitch: 0,
      ground: null, coyote: 0, buffer: 0, jumping: false, airT: 0,
      sliding: false, slideT: 0, slideCd: 0, h: PHYS.HEIGHT,
      wall: null, wallCd: 0, lastWall: -1, mantle: null,
      lastGroundY: c.y, stride: 0, dead: false, stun: 0, speed: 0
    })
    for (const b of this.bodies) {
      if (b.kind === 'crumble') {
        b.state = 'idle'
        b.solid = true
        b.fall = 0
      }
    }
  }

  // 新开一局或读档：恢复检查点与已收集的光屑
  reset(cp = 0, taken = []) {
    this.cp = Math.max(0, Math.min(this.level.checkpoints.length - 1, cp))
    this.goal = false
    this.events.length = 0
    this.orbs.forEach((o, i) => { o.taken = taken.includes(i) })
    this.respawn()
  }

  setCheckpoint(i) {
    this.cp = Math.max(0, Math.min(this.level.checkpoints.length - 1, i))
    this.respawn()
  }

  die(cause) {
    if (this.p.dead || this.goal) return
    this.p.dead = true
    this.emit('death', { cause })
  }

  updateBodies(dt) {
    const t = this.time
    for (const b of this.bodies) {
      if (b.move) {
        const s = Math.sin(b.move.speed * t + b.move.phase) * b.move.amp
        const nx = b.x + b.move.ax * s
        const ny = b.y + b.move.ay * s
        const nz = b.z + b.move.az * s
        b.dx = nx - b.cx
        b.dy = ny - b.cy
        b.dz = nz - b.cz
        b.cx = nx
        b.cy = ny
        b.cz = nz
      } else if (b.kind === 'crumble' && b.state !== 'idle') {
        b.timer -= dt
        if (b.state === 'shake' && b.timer <= 0) {
          b.state = 'fall'
          b.solid = false
          b.timer = 3.2
          b.fall = 0
          this.emit('crumbleFall', { id: b.id })
        } else if (b.state === 'fall') {
          b.fall += dt
          if (b.timer <= 0) {
            b.state = 'idle'
            b.solid = true
            b.fall = 0
          }
        }
      }
    }
  }

  updateHazards(dt) {
    const t = this.time
    for (const h of this.hazards) {
      if (h.type === 'laser') h.on = !h.period || ((t / h.period + h.phase) % 1) < h.duty
      else h.angle = h.phase + h.speed * t
    }
    const w = this.level.wind
    const p = this.p
    const wd = this.wind
    if (p.y > w.y0 && p.y < w.y1) {
      const cyc = 5.6
      const n = Math.floor(t / cyc)
      const ph = t - n * cyc
      const state = ph < 2.4 ? 'calm' : ph < 3.5 ? 'warn' : 'blow'
      if (state !== wd.state) {
        if (state !== 'calm') {
          const a = hash(n) * Math.PI * 2
          wd.dx = Math.cos(a)
          wd.dz = Math.sin(a)
        }
        wd.state = state
        this.emit('wind', { state })
      }
      const target = state === 'blow' ? Math.min(1, (ph - 3.5) * 3, (cyc - ph) * 3) : 0
      wd.s += (target - wd.s) * Math.min(1, dt * 8)
    } else {
      if (wd.state !== 'calm') {
        wd.state = 'calm'
        this.emit('wind', { state: 'calm' })
      }
      wd.s *= 1 - Math.min(1, dt * 4)
    }
  }

  overlaps(b, r = PHYS.RADIUS) {
    const p = this.p
    return b.solid &&
      Math.abs(p.x - b.cx) < b.hx + r && Math.abs(p.z - b.cz) < b.hz + r &&
      p.y < b.cy + b.hy - 0.03 && p.y + p.h > b.cy - b.hy + 0.01
  }

  // 脚下最近的实心顶面，用于落点阴影
  groundBelow(x, y, z) {
    let best = -Infinity
    for (const b of this.bodies) {
      if (!b.solid) continue
      const top = b.cy + b.hy
      if (top <= y + 0.2 && top > best && Math.abs(x - b.cx) < b.hx + 0.1 && Math.abs(z - b.cz) < b.hz + 0.1) best = top
    }
    return best
  }

  touchingWall(id) {
    const b = this.bodies[id]
    const p = this.p
    return b && b.solid &&
      Math.abs(p.x - b.cx) < b.hx + PHYS.RADIUS + 0.12 && Math.abs(p.z - b.cz) < b.hz + PHYS.RADIUS + 0.12 &&
      p.y + 1.0 < b.cy + b.hy && p.y + 1.0 > b.cy - b.hy
  }

  // 水平方向撞到 b：尝试台阶、攀上、蹬墙
  hitSide(b, nx, nz, inp, wx, wz) {
    const p = this.p
    const top = b.cy + b.hy
    const lift = top - p.y
    if (lift <= PHYS.STEP_UP && (p.ground || p.coyote > 0.04) && p.vy <= 0.5) {
      p.y = top + EPS
      return true
    }
    if (p.ground || p.mantle || p.stun > 0) return false
    const toward = -(wx * nx + wz * nz)
    if (lift > 0.2 && lift <= 1.45 && p.vy > -16 && toward > 0.25) {
      p.mantle = {
        t: 0, fx: p.x, fy: p.y, fz: p.z,
        tx: p.x - nx * 0.6, ty: top + EPS, tz: p.z - nz * 0.6
      }
      p.wall = null
      p.sliding = false
      this.emit('mantle')
      return false
    }
    if (!p.wall && p.airT > 0.1 && p.wallCd <= 0 && b.id !== p.lastWall && inp.mz > 0 &&
      top > p.y + 1.5 && b.cy - b.hy < p.y + 0.8) {
      const tangential = Math.abs(p.vx * nz - p.vz * nx)
      if (tangential > 4) {
        p.wall = { t: 0, nx, nz, id: b.id }
        p.vy = Math.max(p.vy, 2.6)
        p.jumping = false
        this.emit('wallrun', { nx, nz })
      }
    }
    return false
  }

  step(dt, inp) {
    this.time += dt
    this.updateBodies(dt)
    this.updateHazards(dt)
    const p = this.p
    if (p.dead || this.goal) return

    const g = p.ground
    if (g && g.solid) {
      p.x += g.dx
      p.y += g.dy
      p.z += g.dz
    }

    p.buffer = inp.jumpPressed ? PHYS.BUFFER : p.buffer - dt
    p.slideCd -= dt
    p.wallCd -= dt
    p.stun -= dt

    const fx = -Math.sin(p.yaw)
    const fz = -Math.cos(p.yaw)
    let wx = fx * inp.mz + fz * -inp.mx
    let wz = fz * inp.mz + fx * inp.mx
    const wl = Math.hypot(wx, wz)
    if (wl > 1) {
      wx /= wl
      wz /= wl
    }

    if (p.mantle) {
      const m = p.mantle
      m.t += dt / 0.26
      const a = Math.min(1, m.t * 1.5)
      const b = Math.max(0, Math.min(1, (m.t - 0.35) / 0.65))
      const ea = a * a * (3 - 2 * a)
      const eb = b * b * (3 - 2 * b)
      p.y = m.fy + (m.ty - m.fy) * ea
      p.x = m.fx + (m.tx - m.fx) * eb
      p.z = m.fz + (m.tz - m.fz) * eb
      if (m.t >= 1) {
        p.mantle = null
        p.vx = fx * 4
        p.vz = fz * 4
        p.vy = 0
        p.airT = 0
        p.coyote = PHYS.COYOTE
      }
      this.checkTriggers()
      return
    }

    const sprint = inp.sprint && inp.mz > 0
    const target = sprint ? PHYS.SPRINT : PHYS.WALK
    let sp = Math.hypot(p.vx, p.vz)

    // 滑铲
    if (inp.slidePressed && g && !p.sliding && p.slideCd <= 0 && sp > 3) {
      p.sliding = true
      p.slideT = 0
      const boost = Math.max(sp, 10.8) / sp
      p.vx *= boost
      p.vz *= boost
      this.emit('slide')
    }
    if (p.sliding) {
      p.slideT += dt
      sp = Math.hypot(p.vx, p.vz)
      const ns = Math.max(0, sp - 5 * dt)
      if (sp > 0.01) {
        p.vx *= ns / sp
        p.vz *= ns / sp
      }
      if (p.slideT > 0.9 || (!inp.slideHeld && p.slideT > 0.25) || ns < 4 || !g) {
        p.sliding = false
        p.slideCd = 0.25
        this.emit('slideEnd')
      }
    }
    p.h = p.sliding ? PHYS.SLIDE_H : PHYS.HEIGHT

    if (p.wall) {
      const w = p.wall
      w.t += dt
      const tx = -w.nz
      const tz = w.nx
      let along = p.vx * tx + p.vz * tz
      const dir = along >= 0 ? 1 : -1
      along = dir * Math.min(Math.max(Math.abs(along), Math.abs(along) + (PHYS.WALL_SPEED - Math.abs(along)) * Math.min(1, dt * 6)), 13)
      p.vx = tx * along
      p.vz = tz * along
      if (w.t > PHYS.WALL_TIME || inp.mz <= 0 || !this.touchingWall(w.id)) {
        p.lastWall = w.id
        p.wall = null
        p.wallCd = 0.2
        this.emit('wallrunEnd')
      }
    } else if (g && !p.sliding) {
      const tvx = wx * target + this.wind.dx * this.wind.s * 1.6
      const tvz = wz * target + this.wind.dz * this.wind.s * 1.6
      const ddx = tvx - p.vx
      const ddz = tvz - p.vz
      const d = Math.hypot(ddx, ddz)
      const a = (wl > 0.01 ? 75 : 55) * dt
      if (d <= a) {
        p.vx = tvx
        p.vz = tvz
      } else {
        p.vx += ddx / d * a
        p.vz += ddz / d * a
      }
    } else if (!g && p.stun <= 0) {
      const sp0 = Math.hypot(p.vx, p.vz)
      p.vx += wx * 26 * dt
      p.vz += wz * 26 * dt
      const cap = Math.max(target, sp0 > PHYS.SPRINT ? sp0 - 1.2 * dt : sp0)
      const s1 = Math.hypot(p.vx, p.vz)
      if (s1 > cap) {
        p.vx *= cap / s1
        p.vz *= cap / s1
      }
      p.vx += this.wind.dx * this.wind.s * 7.5 * dt
      p.vz += this.wind.dz * this.wind.s * 7.5 * dt
    }

    // 起跳：地面（含土狼时间）或蹬墙
    if (p.buffer > 0) {
      if (p.wall) {
        const w = p.wall
        const tx = -w.nz
        const tz = w.nx
        const along = p.vx * tx + p.vz * tz
        const s = Math.max(Math.abs(along), PHYS.SPRINT) * (along >= 0 ? 1 : -1)
        p.vx = tx * s + w.nx * PHYS.WALL_JUMP_OUT
        p.vz = tz * s + w.nz * PHYS.WALL_JUMP_OUT
        p.vy = PHYS.WALL_JUMP_UP
        p.lastWall = w.id
        p.wall = null
        p.wallCd = 0.18
        p.buffer = 0
        p.jumping = false
        this.emit('walljump')
      } else if (p.coyote > 0) {
        p.vy = PHYS.JUMP + (g && g.dy > 0 ? g.dy / dt * 0.6 : 0)
        p.ground = null
        p.coyote = 0
        p.buffer = 0
        p.jumping = true
        if (p.sliding) {
          p.sliding = false
          p.slideCd = 0.25
          p.h = PHYS.HEIGHT
        }
        this.emit('jump')
      }
    }

    p.vy -= (p.wall ? PHYS.WALL_G : PHYS.G) * dt
    if (p.jumping) {
      if (p.vy <= 0) p.jumping = false
      else if (!inp.jumpHeld && p.vy > 3) p.vy -= 34 * dt
    }
    if (p.wall && p.vy < -3) p.vy = -3
    if (p.vy < -45) p.vy = -45

    // X 轴
    p.x += p.vx * dt
    for (const b of this.bodies) {
      if (!this.overlaps(b)) continue
      const nx = p.x < b.cx ? -1 : 1
      if (this.hitSide(b, nx, 0, inp, wx, wz)) continue
      p.x = b.cx + nx * (b.hx + PHYS.RADIUS + EPS)
      if (p.vx * nx < 0) p.vx = 0
    }
    // Z 轴
    p.z += p.vz * dt
    for (const b of this.bodies) {
      if (!this.overlaps(b)) continue
      const nz = p.z < b.cz ? -1 : 1
      if (this.hitSide(b, 0, nz, inp, wx, wz)) continue
      p.z = b.cz + nz * (b.hz + PHYS.RADIUS + EPS)
      if (p.vz * nz < 0) p.vz = 0
    }
    // Y 轴
    if (!p.mantle) {
      const vy = p.vy
      p.y += vy * dt
      p.ground = null
      for (const b of this.bodies) {
        if (!b.solid) continue
        const r = PHYS.RADIUS - 0.02
        if (Math.abs(p.x - b.cx) >= b.hx + r || Math.abs(p.z - b.cz) >= b.hz + r) continue
        const top = b.cy + b.hy
        const bottom = b.cy - b.hy
        if (p.y >= top || p.y + p.h <= bottom) continue
        if (vy <= 0 && p.y - vy * dt >= top - 0.08 - Math.abs(b.dy)) {
          p.y = top
          this.land(b, -vy)
        } else if (vy > 0 && p.y + p.h - vy * dt <= bottom + 0.08 + Math.abs(b.dy)) {
          p.y = bottom - p.h - EPS
          p.vy = Math.min(0, p.vy)
        }
      }
    }

    if (p.ground) {
      p.coyote = PHYS.COYOTE
      p.airT = 0
      p.lastWall = -1
      p.lastGroundY = p.y
      p.wall = null
      sp = Math.hypot(p.vx, p.vz)
      if (!p.sliding && sp > 1.5) {
        p.stride += sp * dt
        const len = sp > 7.5 ? 2.5 : 2.0
        if (p.stride > len) {
          p.stride = 0
          this.emit('step', { kind: p.ground.kind, zone: p.ground.zone, speed: sp })
        }
      }
    } else {
      p.coyote -= dt
      p.airT += dt
    }
    p.speed = Math.hypot(p.vx, p.vz)

    if (p.y < p.lastGroundY - PHYS.FALL_LIMIT || p.y < -8) this.die('fall')
    this.checkTriggers()
  }

  land(b, impact) {
    const p = this.p
    if (b.kind === 'pad') {
      p.vy = b.power
      p.jumping = false
      p.coyote = 0
      p.airT = 0.2
      p.lastGroundY = p.y
      p.lastWall = -1
      this.emit('pad', { id: b.id, power: b.power })
      return
    }
    p.vy = 0
    p.ground = b
    if (p.airT > 0.12) this.emit('land', { impact, kind: b.kind, zone: b.zone })
    if (b.kind === 'crumble' && b.state === 'idle') {
      b.state = 'shake'
      b.timer = b.delay
      this.emit('crumble', { id: b.id })
    }
    if (b.cp !== undefined && b.cp > this.cp) {
      this.cp = b.cp
      this.emit('checkpoint', { id: b.cp, zone: b.zone })
    }
    if (b.kind === 'goal' && !this.goal) {
      this.goal = true
      this.emit('goal')
    }
  }

  checkTriggers() {
    const p = this.p
    const cy = p.y + p.h * 0.5
    for (const o of this.orbs) {
      if (o.taken) continue
      const dx = o.x - p.x
      const dy = o.y - cy
      const dz = o.z - p.z
      if (dx * dx + dy * dy + dz * dz < 2.2) {
        o.taken = true
        this.emit('orb', { x: o.x, y: o.y, z: o.z })
      }
    }
    for (const h of this.hazards) {
      if (Math.abs(h.y - p.y) > 4) continue
      if (h.type === 'laser') {
        if (!h.on || h.y < p.y + 0.03 || h.y > p.y + p.h) continue
        const across = h.axis === 'x' ? p.z - h.z : p.x - h.x
        const along = h.axis === 'x' ? p.x - h.x : p.z - h.z
        if (Math.abs(across) < PHYS.RADIUS + 0.04 && Math.abs(along) < h.half + PHYS.RADIUS) {
          this.die('laser')
          return
        }
      } else if (p.stun <= 0 && p.y < h.y + 0.22 && p.y + p.h > h.y - 0.22) {
        const dx = p.x - h.x
        const dz = p.z - h.z
        if (dx * dx + dz * dz > (h.len + 0.6) * (h.len + 0.6)) continue
        for (let k = 0; k < h.arms; k++) {
          const a = h.angle + k * Math.PI * 2 / h.arms
          const c = Math.cos(a)
          const s = Math.sin(a)
          const t = dx * c + dz * s
          const d = -dx * s + dz * c
          if (t > -0.2 && t < h.len && Math.abs(d) < PHYS.RADIUS + 0.2) {
            const dir = Math.sign(h.speed) || 1
            p.vx = -s * dir * 9 + c * 3
            p.vz = c * dir * 9 + s * 3
            p.vy = 6.5
            p.ground = null
            p.coyote = 0
            p.sliding = false
            p.wall = null
            p.stun = 0.45
            this.emit('sweeper')
            break
          }
        }
      }
    }
  }
}
