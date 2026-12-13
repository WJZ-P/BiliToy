// 渲染层冒烟：用假的 canvas 在 Node 里搭完整场景，把每种敌人状态与菲比的动作都推进若干帧，
// 检查骨骼矩阵与镜头没有 NaN（不创建 WebGL，不代表画面正确）。运行：node tests/smoke.mjs
import assert from 'node:assert/strict'

const ctx2d = new Proxy({}, {
  get: (t, k) => k === 'canvas' ? t.canvas : (k in t ? t[k] : () => ctx2d),
  set: (t, k, v) => { t[k] = v; return true }
})
globalThis.document = { createElement: () => { const c = { width: 0, height: 0, getContext: () => ctx2d, style: {} }; ctx2d.canvas = c; return c } }
ctx2d.createLinearGradient = ctx2d.createRadialGradient = () => ({ addColorStop() {} })

const { Game, CFG } = await import('../src/game.js')
const { Scene3D } = await import('../src/scene.js')
const { HorrorAudio } = await import('../src/audio.js')
const { DEFAULTS } = await import('../src/store.js')
const { loadChapter } = await import('../src/chapters/index.js')

const ch1 = await loadChapter('ch1')
const game = new Game(ch1)
const scene = new Scene3D(game)
const st = { ...DEFAULTS }
const p = game.p
let frames = 0

function check(tag) {
  scene.scene.updateMatrixWorld(true)
  scene.scene.traverse((o) => {
    for (const v of o.matrixWorld.elements) assert.ok(Number.isFinite(v), `${tag}: NaN in ${o.type} ${o.name || ''}`)
  })
  const c = scene.camera
  assert.ok(Number.isFinite(c.position.x + c.position.y + c.position.z + c.fov), tag + ': camera')
  assert.ok(scene.fear >= 0 && scene.fear <= 1.5, tag + ': fear range')
}

function run(n, inp, cam = { yaw: p.yaw, pitch: 0 }, view) {
  for (let f = 0; f < n; f++) {
    p.yaw = cam.yaw
    game.step(CFG.DT, { mx: 0, mz: 0, ...inp, interactPressed: false }, { fx: -Math.sin(cam.yaw), fz: -Math.cos(cam.yaw), cos: 0.62 })
    for (const ev of game.events) {
      if (ev.type === 'shot') scene.muzzle(ev.hit)
      if (ev.type === 'kick') scene.kickImpact(ev)
      if (ev.type === 'shatter') scene.shatter(ev)
    }
    game.events.length = 0
    scene.update(CFG.DT, st, cam, view)
    frames++
  }
}

// 标题机位、走、跑、后退、横移
run(20, {}, undefined, { x: 1.25, y: 1.55, z: 6.35, yaw: -1.42, pitch: -0.07 })
check('title')
run(60, { mz: 1 })
run(60, { mz: 1, sprint: true })
run(40, { mz: -1, mx: 1 })
check('locomotion')

// 自由视角与掉落物
run(30, { mz: 1 }, { yaw: p.yaw, pitch: 0.1, freeYaw: 2.4, freePitch: -0.3 })
game.drops.push({ id: 'dropT', kind: 'item', x: p.x + 1, z: p.z, y: 0.08, ammo: 4, label: '手枪弹药' })
run(5, {})
assert.ok(scene.dropPool[0].grp.visible, 'drop visible')
game.drops.length = 0
check('freelook')

// 持枪：瞄准、开枪、换弹、治疗、踢击、濒死
game.giveWeapon('pistol')
p.mag = 3
p.reserve = 8
p.bands = 1
p.hp = 20
for (const pitch of [-0.9, 0, 0.9]) {
  run(30, { aim: true }, { yaw: p.yaw, pitch })
  assert.ok(scene.laser.visible, 'laser visible while aiming')
  assert.ok(scene.aimRay().every(Number.isFinite), 'laser uses a finite firing ray')
  game.shoot(...scene.aimRay())
  run(10, { aim: true }, { yaw: p.yaw, pitch })
}
check('aim')
run(5, { reloadPressed: true })
assert.equal(scene.laser.visible, false, 'reload lowers the laser')
run(23, {})
assert.ok(scene.phoebe.magazine.position.y < -0.10, 'withdrawn magazine')
run(120, {})
run(5, { healPressed: true })
run(110, {})
p.kick = 0.65
run(45, {})
check('actions')

// 每种敌人状态
const hollow = game.enemies.find((e) => e.kind === 'hollow')
const stalker = game.enemies.find((e) => e.kind === 'stalker')
for (const state of ['dormant', 'rise', 'chase', 'windup', 'lunge', 'recover', 'stagger', 'flinch', 'kneel', 'down', 'dead']) {
  for (const t of [0, 0.2, 0.8, 2.5]) {
    hollow.state = state
    hollow.t = t
    hollow.speed = state === 'chase' ? 1.6 : 0
    scene.rigs.get(hollow.id).updateHollow(1 / 60, hollow)
  }
  check('hollow ' + state)
}
for (const state of ['dormant', 'wake', 'walk', 'swing', 'stagger']) {
  for (const t of [0, 0.3, 0.5, 1.5]) {
    stalker.state = state
    stalker.t = t
    stalker.speed = state === 'walk' ? 1.5 : 0
    scene.rigs.get(stalker.id).updateStalker(1 / 60, stalker)
  }
  check('stalker ' + state)
}
for (let i = 0; i < 8; i++) scene.rigs.get('m0').updateMannequin({ pose: i })
check('mannequin poses')

// 顿帧时不需走到下一个正 dt 才有反馈。用相同姿势单独比较部位增量，避免「所有部位都只是晃一下」。
const rig = scene.rigs.get(hollow.id)
function pose(zone, side = 1) {
  rig.updateHollow(0, { ...hollow, state: 'flinch', speed: 0, t: 0, hitZone: zone, hitAge: 0, hitSide: side })
  return [rig.head.rotation.x, rig.armL.shoulder.rotation.z, rig.armR.shoulder.rotation.z, rig.hips.rotation.z, rig.chest.rotation.x]
}
const base = pose(null)
assert.ok(pose('head')[0] - base[0] > 0.8)
assert.ok(pose('arm', -1)[1] - base[1] < -1)
assert.ok(pose('arm', 1)[2] - base[2] > 1)
assert.ok(pose('leg')[3] - base[3] < -0.2)
assert.ok(pose('body')[4] - base[4] < -0.4)
rig.updateHollow(0, { ...hollow, state: 'windup', t: 0.47 })
assert.ok(rig.badgeMat.emissiveIntensity > 0.75, 'shoulder and badge telegraph the lunge')

const m = game.enemies.find(e => e.kind === 'mannequin')
scene.shatter(m)
assert.equal(scene.shells.count, 21, 'visible shards on contact frame')
const shard = scene.shards[0]
const start = shard.pos.clone()
scene.updateShards(0)
assert.equal(start.distanceTo(shard.pos), 0, 'no shard drift during hitstop')
scene.updateShards(0.06)
assert.ok(start.distanceTo(shard.pos) > 0.015)
for (let i = 0; i < 180; i++) scene.updateShards(CFG.DT)
assert.equal(scene.shells.count, 0, 'reusable shard pool empties')
const cam = { yaw: p.yaw, pitch: 0 }
scene.update(0, { ...st, shake: false }, cam)
const beforeImpact = scene.camera.position.clone()
scene.kickImpact({ id: hollow.id, x: hollow.x, z: hollow.z, count: 2 })
scene.update(0, { ...st, shake: false }, cam)
assert.ok(beforeImpact.distanceTo(scene.camera.position) < 0.0001, 'shake-off skips impact dolly')
scene.update(0, { ...st, shake: true }, cam)
assert.ok(beforeImpact.distanceTo(scene.camera.position) > 0.12, 'kick dolly starts on contact')
run(75, {})
assert.ok(scene.impactPush < 0.001, 'camera recovers')

// 把障碍放在腕与身之间，验证即便枪模型穿墙，真正的射线仍从墙内侧出发。
const barrel = scene.phoebe.muzzle.getWorldPosition(start)
const mx = (barrel.x + p.x) / 2
const mz = (barrel.z + p.z) / 2
const blockers = game.blockers
game.blockers = [{ x0: mx - 0.015, x1: mx + 0.015, z0: mz - 0.015, z1: mz + 0.015, h: 3.2 }]
const [ox, , oz] = scene.aimRay()
assert.ok(Math.hypot(ox - p.x, oz - p.z) <= Math.hypot(mx - p.x, mz - p.z) + 0.001)
game.blockers = blockers

// 背后的墙把镜头挤近：镜头抬高、视野放宽，贴到墙上时菲比整个隐藏；离墙远时还是原来的越肩构图。
// 挤没挤、举没举枪，准星都是镜头中心线：aimRay 的子弹落点投回屏幕要在正中。
{
  const keep = { x: p.x, z: p.z, yaw: p.yaw, aim: p.aim, running: p.running }
  const foe = { ...stalker }
  const WEST = Math.PI / 2
  // 只推进渲染层（不走规则），免得敌人趁机走过来
  const look = (x, z, yaw, aim = 0, pitch = 0, n = 120) => {
    Object.assign(p, { x, z, yaw, aim, running: false })
    for (let i = 0; i < n; i++) scene.update(CFG.DT, st, { yaw, pitch })
    frames += n
    return scene.camera
  }
  const centred = (tag, yaw, pitch) => {
    const c = scene.camera
    const d = c.getWorldDirection(scene.tmp.clone())
    // 抬高只是平移，镜头朝向仍然是鼠标给的朝向
    assert.ok(Math.hypot(d.x + Math.sin(yaw) * Math.cos(pitch), d.y - Math.sin(pitch), d.z + Math.cos(yaw) * Math.cos(pitch)) < 0.03, tag + ': camera looks where the mouse points')
    const eye = game.trace(c.position.x, c.position.y, c.position.z, d.x, d.y, d.z)
    const shot = game.trace(...scene.aimRay())
    assert.equal(shot.enemy ? shot.zone : shot.kind, eye.enemy ? eye.zone : eye.kind, tag + ': bullet hits what the reticle is on')
    const v = scene.tmp.clone().set(shot.x, shot.y, shot.z).project(c)
    assert.ok(Math.abs(shot.y - eye.y) < 0.03 && (shot.enemy || Math.hypot(v.x, v.y) < 0.01), tag + ': bullet lands under the reticle')
    return eye
  }
  // 员工通道中段，背后十米才是墙
  let c = look(20, 4, -WEST)
  assert.equal(scene.squeeze, 0, 'open: nothing behind')
  assert.ok(scene.lift < 0.001 && Math.abs(scene.pivotY - 1.3) < 0.002 && Math.abs(c.position.y - 1.3) < 0.01, 'open: shoulder height')
  assert.ok(Math.abs(c.fov - st.fov) < 0.05 && Math.abs(scene.dist - 2) < 0.01, 'open: normal framing')
  assert.ok(scene.fade.value === 1 && scene.phoebe.root.visible, 'open: Phoebe solid')
  centred('open', -WEST, 0)
  look(20, 4, -WEST, 1)
  assert.ok(scene.lift < 0.001 && Math.abs(scene.pivotY - 1.44) < 0.002 && Math.abs(c.fov - (st.fov - 12)) < 0.05, 'open aim: unchanged')
  centred('open aim', -WEST, 0)
  // 玩具区东墙（墙面 x = 45.84），背贴墙朝西
  c = look(45.5, 14, WEST)
  assert.ok(scene.squeeze > 0.9 && scene.wallDist < 0.2, 'wall: boom collapsed')
  assert.ok(scene.lift > 0.44 && scene.lift <= 0.45 && c.position.y > 1.72 && c.position.y < 1.77, 'wall: camera lifts over the hat')
  assert.ok(c.fov > st.fov + 9.5 && c.fov <= st.fov + 10.001, 'wall: wider view')
  assert.ok(c.position.x < 45.84 - 0.2, 'wall: camera stays inside the room')
  assert.ok(scene.fade.value === 0 && !scene.phoebe.root.visible, 'wall: Phoebe fully hidden, not dithered')
  centred('wall', WEST, 0)
  // 离墙面 1.44 米（第二章出生点的距离）：还是越肩，只是抬高了，帽子退到画面底边
  c = look(44.4, 14, WEST)
  assert.ok(scene.squeeze > 0.3 && scene.squeeze < 0.5 && scene.lift > 0.3 && scene.lift < 0.45, 'near wall: partial lift')
  assert.ok(c.fov > st.fov + 1 && c.fov < st.fov + 6, 'near wall: view only slightly wider')
  assert.ok(scene.fade.value === 1 && scene.phoebe.root.visible, 'near wall: still third person')
  centred('near wall', WEST, 0)
  // 背贴墙举枪：只抬 0.25 米
  c = look(45.5, 14, WEST, 1)
  assert.ok(Math.abs(scene.lift - 0.25) < 0.005 && Math.abs(c.position.y - 1.69) < 0.02, 'wall aim: smaller lift')
  assert.ok(Math.abs(c.fov - (st.fov - 2)) < 0.05 && scene.fade.value === 0, 'wall aim: wider view, Phoebe hidden')
  centred('wall aim', WEST, 0)
  // 两米多的店长贴到面前、偏在准星线一侧：子弹从低处的枪口斜着上去，记到的高度也得是准星所指的高度
  Object.assign(stalker, { state: 'walk', x: 44.4, z: 13.18 })
  for (const [pitch, zone] of [[0, 'body'], [0.3, 'head']]) {
    look(45.5, 14, WEST, 1, pitch, 30)
    assert.equal(centred('wall aim, stalker ' + zone, WEST, pitch).zone, zone)
  }
  Object.assign(stalker, foe)
  Object.assign(p, keep)
  scene.update(CFG.DT, st, { yaw: p.yaw, pitch: 0 })
}

// 只核验合成事件调度与声像，实际音量和混响需戴耳机试听。
const audio = new HorrorAudio()
audio.ctx = { currentTime: 2 }
audio.listener(0, 0, 0)
function notes(fn) {
  const calls = []
  audio.tone = (hz, duration, o) => calls.push({ hz, duration, ...o })
  audio.noise = (duration, o) => calls.push({ duration, ...o })
  fn()
  for (const n of calls) {
    assert.ok(n.duration > 0 && n.vol >= 0 && Number.isFinite(n.vol))
    assert.ok(n.when === undefined || n.when >= audio.ctx.currentTime)
    assert.ok(n.pan === undefined || Math.abs(n.pan) <= 1)
  }
  return calls
}
const full = notes(() => audio.gunshot(5)).length
const low = notes(() => audio.gunshot(2)).length
assert.ok(full < low && low < notes(() => audio.gunshot(0)).length, 'low and empty tails differ')
const head = notes(() => audio.impact('hollow', 'head', -1, 1))
const leg = notes(() => audio.impact('hollow', 'leg', -1, 1))
assert.ok(head[0].freq > leg[0].freq && head[0].pan < 0)
assert.ok(notes(() => audio.nearMiss(1, -1))[0].pan > 0)
assert.ok(notes(() => audio.kick({ count: 2 })).length > notes(() => audio.kick({ count: 1 })).length)
assert.ok(notes(() => audio.shatter(1, 5)).some(n => n.when > 2.4))

// 死亡镜头与通电灯光
game.power = true
p.dead = true
run(120, {})
check('death')

// 换章：场景整组重建，上一章的模型和骨骼不留在场景里；占位章节也能照常渲染
{
  const ch2 = await loadChapter('ch2')
  const ch3 = await loadChapter('ch3')
  const spin = (n, inp = {}) => {
    for (let f = 0; f < n; f++) {
      const q = game.p
      game.step(CFG.DT, { mx: 0, mz: 0, ...inp }, { fx: -Math.sin(q.yaw), fz: -Math.cos(q.yaw), cos: 0.62 })
      for (const ev of game.events) if (ev.type === 'shot') scene.muzzle(ev.hit, ev.hits)
      game.events.length = 0
      scene.update(CFG.DT, st, { yaw: q.yaw, pitch: 0 })
      frames++
    }
  }
  const old = scene.level
  assert.equal(scene.rigs.size, ch1.enemies.length)
  game.load(ch2)
  spin(30, { mz: 1 })
  assert.ok(scene.level !== old && old.parent === null, 'old level detached')
  assert.equal(scene.rigs.size, ch2.enemies.length)
  assert.equal(Object.keys(scene.items).length, ch2.things.length)
  check('ch2')
  // 长枪：借手枪的持枪姿势，多弹丸的枪口特效
  assert.equal(scene.longGun.visible, false)
  game.giveWeapon('shotgun')
  game.equip('shotgun')
  spin(40, { aim: true })
  assert.ok(scene.longGun.visible && scene.laser.visible)
  assert.ok(game.shoot(...scene.aimRay()))
  spin(5, { aim: true })
  spin(60, { reloadPressed: true })
  check('shotgun')
  // 中途生成的敌人：骨骼按需补建
  game.spawn({ id: 'late', kind: 'hollow', x: 5, z: 4, yaw: 0, state: 'chase' })
  spin(5)
  assert.ok(scene.rigs.get('late'))
  game.load(ch3)
  spin(30)
  assert.equal(scene.powerK, 1, 'steady lights stay on')
  check('ch3')
  // 回标题：第一章重新搭起来，章节专属模型也在
  game.load(ch1)
  spin(10)
  assert.equal(scene.rigs.size, ch1.enemies.length)
  assert.ok(scene.refs.fuse && scene.refs.screen)
  scene.update(CFG.DT, st, { yaw: 0, pitch: 0 }, ch1.titleView)
  check('back to ch1')
}

// ctx.THREE 只是 three 的一部分（src/three-kit.js）。有些章节钩子要到特定事件才执行，上面搭场景时跑不到：
// 直接扫描章节源码，凡是写了 THREE.Xxx 的名字都得在清单里
{
  const { readdirSync, readFileSync } = await import('node:fs')
  const { KIT } = await import('../src/three-kit.js')
  const root = new URL('../src/chapters/', import.meta.url)
  const missing = new Set()
  for (const f of readdirSync(root, { recursive: true })) {
    if (!String(f).endsWith('.js')) continue
    for (const m of readFileSync(new URL(String(f).replaceAll('\\', '/'), root), 'utf8').matchAll(/\bTHREE\.([A-Za-z0-9_]+)/g)) if (!(m[1] in KIT)) missing.add(m[1])
  }
  assert.deepEqual([...missing], [], '章节用到了 src/three-kit.js 清单里没有的 three 成员')
}

// 地图页（只看拼出来的 SVG 文本，不渲染）：套在大房间里的小间，大房间去过就画在它上面，
// 没进去过的是问号、进去过才有名字；outside 的房间不上地图
{
  const { UI } = await import('../src/ui.js')
  const mapOf = async (id, visited) => {
    const ch = await loadChapter(id)
    const g = new Game(ch)
    let html = ''
    UI.prototype.map.call({ hooks: { game: () => g, resume() {} }, menu() {} }, { appendChild: (box) => { html = box.innerHTML } }, { visited: new Set(visited) })
    // 房间 id → [矩形的 class, 标的字, 在 SVG 里的先后]，没画就是 null
    const at = (rid) => {
      const r = ch.rooms.find((q) => q.id === rid)
      const m = new RegExp(`<rect x="${r.x0}" y="${r.z0}" width="${r.x1 - r.x0}" height="${r.z1 - r.z0}" class="([^"]*)"/><text[^>]*>([^<]*)</text>`).exec(html)
      return m && [m[1], m[2], m.index]
    }
    at.html = html
    return at
  }
  let at = await mapOf('ch2', ['R'])
  assert.equal(at('D'), null, 'ch2: inner rooms stay off the map until the storage hall is visited')
  at = await mapOf('ch2', ['S'])
  assert.deepEqual(at('S').slice(0, 2), ['seen', '仓储区'])
  assert.deepEqual(at('D').slice(0, 2), ['inner unseen', '？'], 'ch2: duty room outlined once the hall is known')
  assert.deepEqual(at('C').slice(0, 2), ['inner unseen', '？'], 'ch2: receiving room outlined once the hall is known')
  assert.ok(at('D')[2] > at('S')[2] && at('C')[2] > at('S')[2], 'ch2: inner rooms drawn on top of the hall')
  assert.equal(at('LIFT'), null, 'ch2: outside rooms never on the map')
  at = await mapOf('ch2', ['S', 'D'])
  assert.deepEqual(at('D').slice(0, 2), ['inner seen', '仓储值班室'])
  assert.deepEqual(at('C').slice(0, 2), ['inner unseen', '？'])
  at = await mapOf('ch3', ['L', 'V'])
  assert.ok(!at.html.includes('class="inner') && at('V')[0] === 'seen' && at('S')[0] === 'unseen', 'ch3: no inner rooms, plain rooms unchanged')
  at = await mapOf('ch1', ['A'])
  assert.equal(at('G'), null, 'ch1: fitting room hidden while womenswear is unknown')
  at = await mapOf('ch1', ['C'])
  assert.deepEqual(at('G').slice(0, 2), ['inner unseen', '？'])
  at = await mapOf('ch1', ['C', 'G'])
  assert.deepEqual(at('G').slice(0, 2), ['inner seen', '试衣间'])
  assert.ok(at('G')[2] > at('C')[2] && at('OUT') === null, 'ch1: fitting room on top, ramp outside stays off')
}

let meshes = 0
scene.scene.traverse((o) => { if (o.isMesh || o.isPoints || o.isSprite) meshes++ })
console.log(`ok · scene objects ${meshes} · frames ${frames} · fear ${scene.fear.toFixed(2)}`)
