// 渲染层冒烟：用假的 canvas 在 Node 里搭完整场景并推进若干帧（不创建 WebGL）。运行：node tests/smoke.mjs
import assert from 'node:assert/strict'

const ctx2d = new Proxy({}, {
  get: (t, k) => k === 'canvas' ? t.canvas : (k in t ? t[k] : () => ctx2d),
  set: (t, k, v) => { t[k] = v; return true }
})
globalThis.document = { createElement: () => { const c = { width: 0, height: 0, getContext: () => ctx2d, style: {} }; ctx2d.canvas = c; return c } }
ctx2d.createLinearGradient = ctx2d.createRadialGradient = () => ({ addColorStop() {} })

const { buildLevel } = await import('../src/level.js')
const { Sim, PHYS } = await import('../src/physics.js')
const { World } = await import('../src/world.js')
const { DEFAULTS } = await import('../src/store.js')

const level = buildLevel()
const sim = new Sim(level)
const world = new World(sim)
let thunder = 0
world.onThunder = () => thunder++
const st = { ...DEFAULTS }
const inp = { mx: 0, mz: 1, sprint: true, jumpPressed: false, jumpHeld: true, slidePressed: false, slideHeld: false }

for (let cp = 0; cp < level.checkpoints.length; cp++) {
  sim.reset(cp)
  world.resetCheckpoints(cp)
  for (let f = 0; f < 90; f++) {
    for (let k = 0; k < 2; k++) sim.step(PHYS.DT, { ...inp, jumpPressed: f % 40 === 5 && k === 0, slidePressed: f % 40 === 25 && k === 0, mx: Math.sin(f * 0.1) })
    for (const e of sim.events) {
      if (e.type === 'orb') world.burst(e.x, e.y, e.z, 8, '#ffe08a')
      if (e.type === 'land') world.landDip(e.impact)
      if (e.type === 'checkpoint') world.activateCheckpoint(e.id)
      if (e.type === 'death') sim.respawn()
    }
    sim.events.length = 0
    world.update(1 / 60, st, f > 80 ? { x: 0, y: sim.p.y + 3, z: 9, yaw: 0, pitch: 0.4, fov: 70 } : null)
    const c = world.camera.position
    assert.ok(Number.isFinite(c.x + c.y + c.z + world.camera.fov), 'camera finite at cp ' + cp)
    assert.ok(Number.isFinite(world.scene.fog.density) && world.scene.fog.density > 0)
  }
}
let meshes = 0
world.scene.traverse((o) => { if (o.isMesh || o.isPoints) meshes++ })
console.log(`ok · scene objects ${meshes} · zf ${world.zf.toFixed(2)} · thunder ${thunder}`)
