// 规则层短验收：关卡可达性、基础物理、静态跳台机器人。运行：node tests/core.mjs
import assert from 'node:assert/strict'
import { buildLevel, ZONES } from '../src/level.js'
import { Sim, PHYS } from '../src/physics.js'

const level = buildLevel()
const dt = PHYS.DT
const idle = { mx: 0, mz: 0, sprint: false, jumpPressed: false, jumpHeld: false, slidePressed: false, slideHeld: false }

// 1. 结构
assert.equal(level.zones.length, ZONES.length)
assert.equal(level.route.length, 34)
assert.ok(level.goal && level.height > 100, 'height ' + level.height)
for (let i = 1; i < level.checkpoints.length; i++) assert.ok(level.checkpoints[i].y > level.checkpoints[i - 1].y)

// 2. 普通跳跃都在冲刺跳的包络内（留 15% 余量）
const reach = (rise) => PHYS.SPRINT * (PHYS.JUMP + Math.sqrt(PHYS.JUMP ** 2 - 2 * PHYS.G * rise)) / PHYS.G
for (const l of level.links) {
  if (l.special) continue
  const rise = l.rise + (l.riseSlack || 0)
  assert.ok(rise <= 1.63, `rise ${rise} side ${l.side}`)
  const need = Math.hypot(l.gap + l.slack, l.timing ? 0 : l.dlat)
  assert.ok(need <= reach(Math.max(0, Math.min(rise, 1.6))) * 0.85, `side ${l.side} gap ${need.toFixed(2)} rise ${rise.toFixed(2)}`)
  assert.ok(l.gap > 0.4, `side ${l.side} gap too small ${l.gap}`)
}

// 3. 基础物理
{
  const sim = new Sim(level)
  for (let i = 0; i < 60; i++) sim.step(dt, idle)
  assert.ok(sim.p.ground && Math.abs(sim.p.y) < 0.01, 'stands on floor')
  let apex = 0
  sim.step(dt, { ...idle, jumpPressed: true, jumpHeld: true })
  for (let i = 0; i < 200; i++) {
    sim.step(dt, { ...idle, jumpHeld: true })
    apex = Math.max(apex, sim.p.y)
  }
  assert.ok(apex > 1.5 && apex < 1.75, 'apex ' + apex)
  assert.ok(sim.p.ground, 'landed')
  assert.ok(sim.events.some((e) => e.type === 'land'))
}

// 4. 机器人跑通所有静态跳台边
const sim = new Sim(level)
let ran = 0
for (const seg of level.route) {
  const bodies = seg.ids.map((id) => sim.bodies[id])
  if (seg.pattern !== 'hops' && seg.pattern !== 'final') continue
  if (bodies.some((b) => b.move || b.kind === 'crumble') || seg.zone === 3) continue
  const p = sim.p
  const s = bodies[0]
  sim.goal = false
  Object.assign(p, { x: s.kind === 'floor' ? 14 : s.cx, y: s.cy + s.hy + 0.01, z: s.kind === 'floor' ? -14 : s.cz, vx: 0, vy: 0, vz: 0, dead: false, ground: null, lastGroundY: s.cy + s.hy, mantle: null, wall: null })
  let ti = 1
  let t = 0
  let wasGround = false
  while (ti < bodies.length) {
    const b = bodies[ti]
    const dx = b.cx - p.x
    const dz = b.cz - p.z
    p.yaw = Math.atan2(-dx, -dz)
    const g = p.ground
    const over = Math.abs(dx) < b.hx - 0.2 && Math.abs(dz) < b.hz - 0.2
    const d = Math.hypot(dx, dz) || 1
    let jump = false
    if (g && g !== b) {
      const ax = p.x + dx / d * 0.4
      const az = p.z + dz / d * 0.4
      jump = Math.abs(ax - g.cx) > g.hx || Math.abs(az - g.cz) > g.hz
      const edge = Math.hypot(Math.max(0, Math.abs(dx) - b.hx), Math.max(0, Math.abs(dz) - b.hz))
      if (edge < 1 && b.cy + b.hy > p.y + 0.3) jump = true
    }
    const far = d > 7.5
    sim.step(dt, { ...idle, mz: over ? 0 : 1, sprint: far, jumpPressed: jump && wasGround, jumpHeld: true })
    wasGround = !!p.ground
    if (p.ground === b) ti++
    t += dt
    assert.ok(!p.dead, `bot died on side ${seg.side} target ${ti}`)
    assert.ok(t < 60, `bot stuck on side ${seg.side} target ${ti}`)
  }
  ran++
}
assert.ok(ran >= 8, 'bot sides ' + ran)
assert.ok(sim.goal, 'bot reached goal platform')

// 5. 掉落判定与重生
{
  const s2 = new Sim(level)
  s2.setCheckpoint(3)
  const c = level.checkpoints[3]
  s2.p.x += 4.5
  s2.p.z += 4.5
  let died = false
  for (let i = 0; i < 400 && !died; i++) {
    s2.step(dt, idle)
    died = s2.events.some((e) => e.type === 'death')
  }
  assert.ok(died, 'fall triggers death')
  s2.respawn()
  assert.ok(Math.abs(s2.p.y - c.y) < 0.1 && !s2.p.dead)
}

console.log(`ok · height ${level.height.toFixed(1)}m · boxes ${level.boxes.length} · hazards ${level.hazards.length} · orbs ${level.orbs.length} · checkpoints ${level.checkpoints.length} · bot sides ${ran}`)
console.log('zones', level.zones.map((z) => `${z.name}@${z.y0.toFixed(1)}`).join(' '))
