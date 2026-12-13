// 规则层短验收：第一章的完整通关脚本、敌人与「看着它」规则，以及多章节框架（切章继承、章节存档、武器槽）。
// 运行：node tests/core.mjs。后续章节的测试各写各的 tests/<章节 id>.mjs。
import assert from 'node:assert/strict'
import { Game, CFG, KINDS, WEAPONS } from '../src/game.js'
import { roomAt, propBox, buildWalls } from '../src/map.js'
import { loadChapter, CHAPTERS } from '../src/chapters/index.js'
import { drive, checkChapter } from './helpers.mjs'
import { migrateSave } from '../src/store.js'

// 章节是懒加载的：测试里和浏览器里走同一个入口
const ch1 = await loadChapter('ch1')
const { things: THINGS, doors: DOORS, props: PROPS } = ch1

const dt = CFG.DT
const idle = { mx: 0, mz: 0, sprint: false, aim: false, firePressed: false, reloadPressed: false, healPressed: false, interactPressed: false, interactHeld: false }
const away = { fx: 0, fz: 1, cos: 2 }   // cos>1：永远「没看着」
const g = new Game(ch1)
const p = g.p
const types = () => g.events.map((e) => e.type)

// 所有互动物都落在房间里且不嵌进道具
const boxes = [...buildWalls(ch1).solid, ...PROPS.map(propBox)]
for (const t of THINGS) assert.ok(roomAt(t.x, t.z), 'thing in room ' + t.id)

const goto = (x, z, face) => { p.x = x; p.z = z; if (face) p.yaw = Math.atan2(-(face[0] - x), -(face[1] - z)); p.vx = p.vz = 0 }
const use = (id, from) => {
  const t = THINGS.find((q) => q.id === id) || { x: DOORS[id].axis === 'x' ? DOORS[id].at : DOORS[id].pos, z: DOORS[id].axis === 'x' ? DOORS[id].pos : DOORS[id].at }
  goto(from[0], from[1], [t.x, t.z])
  g.events.length = 0
  g.step(dt, idle, { fx: -Math.sin(p.yaw), fz: -Math.cos(p.yaw), cos: 0.6 })
  assert.ok(g.prompt && g.prompt.id === id, `prompt ${id}, got ${g.prompt && g.prompt.id}`)
  g.step(dt, { ...idle, interactPressed: true }, { fx: -Math.sin(p.yaw), fz: -Math.cos(p.yaw), cos: 0.6 })
}

// 开局：站得住，保安室锁着
for (let i = 0; i < 30; i++) g.step(dt, idle, away)
assert.equal(roomAt(p.x, p.z), 'A')
use('rules', [5, 5.2]); assert.ok(types().includes('note'))
use('AB', [9.2, 4]); assert.ok(g.doors.AB.open)
use('BF', [33.2, 4]); assert.ok(!g.doors.BF.open && types().includes('locked'))
use('BC', [16, 7.2]); assert.ok(g.doors.BC.open)
use('CG', [7.8, 21]); assert.ok(g.doors.CG.open)

// 模特规则：拿工牌前只转头；之后没被看着就逼近，被看着就不动
const m0 = g.enemies.find((e) => e.id === 'm2')
const before = [m0.x, m0.z]
goto(6, 14)
for (let i = 0; i < 120; i++) g.step(dt, idle, away)
assert.deepEqual([m0.x, m0.z], before, 'mannequin still before badge')
use('badge', [1.6, 19.6]); assert.equal(g.stage, 1); assert.ok(g.has('badge') && g.blackout > 0)
assert.equal(g.enemies.filter((e) => e.kind === 'mannequin' && e.state === 'hunt').length, 8)
goto(20, 16); p.yaw = Math.PI / 2
const hunters = g.enemies.filter((e) => e.kind === 'mannequin')
g.blackout = 0
g.step(dt, idle, { fx: 0, fz: 0, cos: -2 })   // 视野内且无遮挡的都算「看着」
const watched = hunters.filter((e) => e.seen)
assert.ok(watched.length >= 2, 'some mannequins in sight: ' + watched.length)
const pos0 = watched.map((e) => [e.x, e.z])
for (let i = 0; i < 200; i++) g.step(dt, idle, { fx: 0, fz: 0, cos: -2 })
assert.deepEqual(watched.map((e) => [e.x, e.z]), pos0, 'watched mannequins frozen')
let grabbed = false
for (let i = 0; i < 900 && !grabbed; i++) { g.events.length = 0; g.step(dt, idle, away); grabbed = types().includes('grab') }
assert.ok(grabbed && p.hp < 100, 'unwatched mannequin reaches and grabs')

// 保安室：枪、钥匙；尸体起身
p.hp = 100
use('BF', [33.2, 4]); assert.ok(g.doors.BF.open)
use('pistol', [41.2, 2.3]); assert.equal(g.stage, 2); assert.equal(p.mag, WEAPONS.pistol.mag); assert.equal(p.weapon, 'pistol')
use('key', [43, 2.3]); assert.ok(g.has('key'))
const h1 = g.enemies.find((e) => e.id === 'h1')
assert.equal(h1.state, 'dormant', 'desk is a guaranteed reading break')
use('guard', [42.1, 2.35])
assert.equal(g.objectiveTarget(), 'case')
goto(33, 4)
g.step(dt, idle, away)
assert.equal(h1.state, 'rise')
// 空壳会找上门并造成伤害
goto(22, 4)
let hurt = false
for (let i = 0; i < 60 * 60 && !hurt; i++) { g.events.length = 0; g.step(dt, idle, { fx: 0, fz: 0, cos: -2 }); hurt = types().includes('hurt') }
assert.ok(hurt, 'hollow crosses rooms and attacks')
// 射击：打腿跪地 → 踢击 → 再补枪击杀
p.hp = 100; p.invuln = 0
const aimAt = (e, y) => { const dx = e.x - p.x, dz = e.z - p.z, d = Math.hypot(dx, dz); p.yaw = Math.atan2(-dx, -dz); return [p.x, 1.4, p.z, dx / d, (y - 1.4) / d, dz / d] }
h1.x = 20; h1.z = 4; goto(18, 4); h1.state = 'chase'
p.aim = 1; p.fireCd = 0
let hit = g.shoot(...aimAt(h1, 0.3)); assert.equal(hit.zone, 'leg'); assert.equal(h1.state, 'kneel')
g.step(dt, { ...idle, aim: true }, away); assert.equal(g.prompt.kind, 'kick')
g.step(dt, { ...idle, interactPressed: true }, away)
assert.equal(h1.state, 'kneel', 'kick is only winding up')
for (let i = 0; i < 14; i++) g.step(dt, idle, away)
assert.equal(h1.state, 'down')
let shots = 0
while (h1.state !== 'dead' && shots < 8) { p.fireCd = 0; p.kick = 0; p.aim = 1; g.shoot(...aimAt(h1, 0.5)); shots++ }
assert.equal(h1.state, 'dead'); assert.ok(shots <= 3, 'shots ' + shots)
p.mag = 0; p.fireCd = 0; g.events.length = 0; g.shoot(...aimAt(h1, 1)); assert.ok(types().includes('dry'))
g.step(dt, { ...idle, reloadPressed: true }, away)
for (let i = 0; i < 120; i++) g.step(dt, idle, away)
assert.ok(p.mag > 0, 'reloaded')

// 玩具区密码与保险丝
for (const e of g.enemies) if (e.kind !== 'stalker') { e.state = e.kind === 'hollow' && e.id.startsWith('s') ? 'hidden' : e.kind === 'hollow' ? 'dead' : 'still' }
p.hp = 100
use('CE', [25.2, 16]); assert.ok(g.doors.CE.open)
use('case', [38, 18.4]); assert.ok(types().includes('keypad'))
assert.equal(g.tryCode('0000'), false); assert.equal(g.tryCode('2117'), true)
use('case', [38, 18.4]); assert.equal(g.stage, 3); assert.ok(g.has('fuse'))
use('CH', [15, 23.2]); assert.ok(g.doors.CH.open)
const snap = JSON.parse(JSON.stringify(g.snapshot()))
use('breaker', [15, 30.6]); assert.equal(g.stage, 4); assert.ok(g.power && g.doors.EI.open)
assert.equal(g.objectiveTarget(), 'EI', '隔着配电间实墙时先标玩具区的卷帘')
// 店长醒来并穿过房间追上
const st = g.stalker
for (let i = 0; i < 60 * 5; i++) g.step(dt, idle, away)
assert.equal(st.state, 'walk')
goto(30, 28); p.hp = 100
assert.equal(g.objectiveTarget(), 'hoist')
assert.ok(g.objective().includes('手拉链'))
let caught = false
for (let i = 0; i < 60 * 40 && !caught; i++) { g.events.length = 0; p.invuln = 0; g.step(dt, idle, away); caught = types().includes('hurt') }
assert.ok(caught, 'stalker navigates C→E→I and hits')
// 拉卷帘并逃出
p.hp = 100; st.x = 13; st.z = 15.5
use('hoist', [44.6, 30.2]); assert.equal(g.stage, 5)
for (let i = 0; i < 60 * (ch1.tune.HOIST_TIME + 1) && g.stage < 6; i++) { p.invuln = 1; g.step(dt, { ...idle, interactHeld: true }, away) }
assert.equal(g.stage, 6); assert.ok(g.doors.exit.open)
p.hp = 100; goto(45, 28); p.yaw = -Math.PI / 2
for (let i = 0; i < 240 && !g.ended; i++) { p.hp = 100; p.invuln = 1; g.step(dt, { ...idle, mz: 1 }, away) }
assert.ok(g.ended, 'escaped')

// 读档
const g2 = new Game(ch1); g2.reset(snap)
assert.equal(snap.chapter, 'ch1')
assert.equal(g2.stage, 3); assert.ok(g2.has('fuse') && g2.p.weapons.pistol && g2.doors.CH.open && g2.flags.caseOpen)
// 模特能被打碎：身体四枪，碎了以后不再移动、不再挡子弹
{
  const { Game: G2 } = await import('../src/game.js')
  const g2 = new G2(ch1)
  const m = g2.enemies.find((e) => e.kind === 'mannequin' && e.state !== 'hidden')
  for (let i = 0; i < 3; i++) g2.applyHit(m, { zone: 'body', enemy: m })
  assert.notEqual(m.state, 'dead', 'mannequin survives three body shots')
  g2.applyHit(m, { zone: 'body', enemy: m })
  assert.equal(m.state, 'dead', 'fourth body shot shatters it')
  assert.ok(g2.events.some((e) => e.type === 'shatter'), 'shatter event emitted')
  const x = m.x
  KINDS.mannequin.step(g2, m, 1, { fx: 0, fz: 1, cos: 0.62 })
  assert.equal(m.x, x, 'shattered mannequin does not move')
}
// 分支验收不借用上面那局的随机掉落或敌人位置。
const trial = () => {
  const game = new Game(ch1)
  for (const e of game.enemies) if (e.kind !== 'stalker') e.state = 'hidden'
  game.giveWeapon('pistol')
  Object.assign(game.p, { x: 18, z: 4, yaw: -Math.PI / 2, aim: 1, mag: 8, reserve: 5 })
  const advance = (n, inp = idle) => {
    for (let i = 0; i < n; i++) game.step(dt, inp, away)
  }
  const hollow = (id, x, z, state = 'chase') => {
    const e = game.enemies.find((q) => q.id === id)
    return Object.assign(e, { x, z, state, t: 0, hp: 6, yaw: 0 })
  }
  const count = (type) => game.events.filter((ev) => ev.type === type).length
  return { game, player: game.p, advance, hollow, count }
}

{
  const { game, player, advance, hollow, count } = trial()
  const e = hollow('h1', 20, 4, 'stagger')
  const near = hollow('h2', 21, 4.2)
  const behind = hollow('h3', 17.5, 4)
  game.findPrompt()
  assert.equal(game.prompt.id, 'h1')
  game.interact()
  const hp = player.hp
  game.hurt(20, e.x, e.z, 'hollow')
  assert.equal(player.hp, hp)
  assert.equal(count('kickStart'), 1)
  advance(11)
  assert.equal(e.hp, 6)
  advance(3)
  assert.equal(count('kick'), 1)
  assert.equal(game.events.find((ev) => ev.type === 'kick').count, 2)
  assert.equal(e.state, 'down')
  assert.equal(near.state, 'down')
  assert.notEqual(behind.state, 'down')
  advance(30)
  assert.equal(count('kick'), 1)
  assert.equal(player.kick, 0)
  assert.ok(player.invuln <= 0, 'kick immunity expires')
  // 踢击不穿门、也不隔着柜子贴身搏斗。
  Object.assign(player, { x: 33.2, z: 4 })
  Object.assign(e, { x: 34.65, z: 4, state: 'kneel' })
  assert.equal(game.canKick(e), false)
}

{
  const { game, hollow, advance } = trial()
  const e = hollow('h2', 20, 4)
  const shot = (x, y) => game.trace(x, y, 6, 0, 0, -1)
  const head = shot(20, 1.63)
  const leg = shot(20, 0.45)
  const body = shot(20, 1.1)
  const arm = shot(20.3, 1.12)
  assert.deepEqual([head.zone, leg.zone, body.zone, arm.zone], ['head', 'leg', 'body', 'arm'])
  assert.equal(arm.side, 1)
  game.applyHit(e, body)
  assert.equal(e.state, 'flinch')
  assert.equal(game.canKick(e), false)
  advance(19)
  assert.equal(e.state, 'chase')
  e.state = 'windup'
  game.applyHit(e, arm)
  assert.equal(e.state, 'recover')
  e.hp = 9
  game.applyHit(e, head)
  assert.equal(e.state, 'stagger')
  assert.ok(game.canKick(e))
  advance(65)
  assert.equal(e.state, 'stagger')
  game.applyHit(e, leg)
  assert.equal(e.state, 'kneel')
  advance(100)
  assert.equal(e.state, 'kneel')
  Object.assign(e, { x: 20, z: 4, yaw: 0, state: 'down', t: 0.9, hp: 6 })
  assert.equal(shot(20, 1.2).kind, 'wall', 'nothing floating over a toppled hollow')
  const prone = game.trace(20, 1.4, 4.78, 0, -1, 0)
  assert.equal(prone.zone, 'head')
  game.applyHit(e, prone)
  assert.equal(e.state, 'down')
  assert.equal(game.events.at(-1).down, true)
}

{
  const { game, player, advance, count } = trial()
  const yaw = player.yaw
  advance(30, { ...idle, sprint: true, mz: -1 })
  assert.equal(count('quickTurn'), 1)
  assert.ok(Math.abs(Math.cos(player.yaw - yaw) + 1) < 1e-6)
  advance(1)
  advance(1, { ...idle, sprint: true, mz: -1, aim: true })
  assert.equal(count('quickTurn'), 1, 'aiming backstep is not a quick turn')
  advance(90, { ...idle, aim: true })
  assert.ok(player.aimFocus > 0.95)
  game.shoot(18, 1.4, 4, 0, 0, 1)
  assert.ok(player.aimFocus < 0.5)
  assert.equal(player.mag, 7)
  advance(90, { ...idle, aim: true, mx: 0.5 })
  assert.ok(player.aimFocus < 0.5)
  player.mag = 0
  game.shoot(18, 1.4, 4, 0, 0, 1)
  game.shoot(18, 1.4, 4, 0, 0, 1)
  assert.equal(count('dry'), 1)
  assert.equal(player.reserve, 5)
  advance(1, { ...idle, reloadPressed: true })
  advance(70)
  assert.equal(player.mag, 0, 'insert sound alone does not grant rounds')
  game.hurt(3, 18, 3, 'hollow')
  assert.equal(player.reload, 0)
  assert.equal(player.mag + player.reserve, 5)
  advance(1, { ...idle, reloadPressed: true })
  advance(110)
  assert.equal(player.mag, 5)
  assert.equal(player.reserve, 0)
  assert.deepEqual(game.events.filter((ev) => ev.type === 'reload').map((ev) => ev.phase), [0, 1, 0, 1, 2])
}

{
  const { game, player, advance, hollow, count } = trial()
  const e = hollow('h1', 19.4, 4)
  advance(1)
  assert.equal(count('windup'), 1)
  assert.equal(player.hp, 100)
  advance(28)
  assert.equal(e.state, 'windup')
  player.z = 5.3
  advance(43)
  assert.equal(count('nearMiss'), 1, 'hollow committed to the original lane')
  assert.equal(count('hurt'), 0)
  e.state = 'dead'
  Object.assign(game.stalker, { x: 19.1, z: 5.3, state: 'walk' })
  advance(21)
  assert.equal(count('stalkerSwing'), 1)
  player.x = 20
  advance(20)
  assert.equal(count('hurt'), 0)
  assert.equal(count('nearMiss'), 2, 'manager cannot strike behind its back')
  // 走回打卡机的玩家应该能喘口气，而不是隔墙挨打或涨难度。
  Object.assign(player, { x: 9, z: 4 })
  const rank = game.rank
  game.hurt(40, 10, 4, 'stalker')
  advance(90)
  assert.equal(player.hp, 100)
  assert.equal(game.rank, rank)
}

{
  const game = new Game(ch1)
  game.stage = 2
  game.giveWeapon('pistol')
  game.p.items.key = true
  assert.equal(game.objectiveTarget(), 'guard')
  game.read.add('guard')
  assert.equal(game.objectiveTarget(), 'case')
  assert.ok(game.codeHint().includes('四格'))
  assert.equal(game.tryCode('0000'), false)
  assert.ok(game.codeHint().includes('值班记录'))
  assert.equal(game.tryCode('2116'), false)
  assert.ok(game.codeHint().includes('四位数'))
  game.triggers()
  assert.equal(game.enemies.find((e) => e.id === 'h3').state, 'rise')
  game.tryCode('0917')
  assert.ok(game.codeHint().includes('二十四小时制'))
  assert.equal(game.tryCode('2117'), true)
  assert.ok(game.objective().includes('取走'))
  const restored = new Game(ch1)
  restored.reset(JSON.parse(JSON.stringify(game.snapshot())))
  assert.equal(restored.flags.caseMisses, 3)
  assert.equal(restored.flags.caseOpen, true)
  assert.equal(restored.enemies.find((e) => e.id === 'h3').state, 'chase')
  restored.stage = 3
  delete restored.p.items.key
  assert.equal(restored.objectiveTarget(), 'key', 'sequence break still guides the player back')
  restored.stage = 5
  Object.assign(restored.p, { x: 44.6, z: 30.2 })
  for (let i = 0; i < 203; i++) restored.stepPlayer(dt, { ...idle, interactHeld: true })
  assert.equal(restored.holds.hoist.notch, 1)
  for (let i = 0; i < 180; i++) restored.stepPlayer(dt, idle)
  assert.equal(restored.holds.hoist.v, 1 / 3)
  restored.triggers()
  assert.equal(restored.enemies.find((e) => e.id === 's0').state, 'chase')
  assert.equal(restored.enemies.find((e) => e.id === 's1').state, 'rise')
  game.reset(restored.snapshot())
  assert.equal(game.holds.hoist.v, 1 / 3)
  assert.deepEqual(game.events, [])
}

{
  const { game, player, hollow } = trial()
  player.mag = player.reserve = 0
  game.rank = 9.9
  const e = hollow('h2', 20, 4)
  game.kill(e)
  assert.equal(game.rank, 10)
  assert.ok(game.drops[0].ammo >= 3, '空仓且没备用弹时击杀保底供弹')
  game.prompt = { id: game.drops[0].id, kind: 'item' }
  game.interact()
  assert.ok(player.reserve >= 3)
  assert.equal(game.drops.length, 0)
  const statue = game.enemies.find((e) => e.id === 'm2')
  statue.state = 'still'
  game.applyHit(statue, { zone: 'head' })
  const impact = game.events.findLast((ev) => ev.type === 'hit')
  assert.equal(impact.zone, 'plastic')
  assert.equal(impact.bodyZone, 'head')
  Object.assign(player, { x: 10.55, z: 6.4, yaw: Math.PI / 2 })
  game.findPrompt()
  assert.notEqual(game.prompt?.id, 'clock', '禁止隔墙打卡')
}
// 最后再实际走一遍：只交给规则层方向、扳机和按键，不改坐标、血量、门或敌人。
// 固定同一组敌人侧移/掉落随机数，防止不同机器偶尔走出另一场战斗。
{
  const random = Math.random
  let seed = 1507
  Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  try {
    const game = new Game(ch1)
    const p = game.p
    const count = {}
    const tick = (inp = {}) => {
      game.step(dt, { ...idle, ...inp }, { fx: -Math.sin(p.yaw), fz: -Math.cos(p.yaw), cos: 0.62 })
      for (const ev of game.events) count[ev.type] = (count[ev.type] || 0) + 1
      game.events.length = 0
      assert.ok(!p.dead, '在阶段 ' + game.stage + ' 倒下')
    }
    const walk = (...points) => {
      for (const [x, z] of points) {
        let frames = 0
        while (!game.ended && Math.hypot(p.x - x, p.z - z) > 0.22) {
          const d = Math.hypot(p.x - x, p.z - z)
          p.yaw = Math.atan2(p.x - x, p.z - z)
          tick({ mz: Math.min(1, d * 2), sprint: d > 1.7, healPressed: p.hp < 70 && p.bands > 0 })
          assert.ok(++frames < 900, '路线阻塞：' + [x, z])
        }
      }
    }
    const inspect = (id) => {
      const t = THINGS.find((t) => t.id === id) || DOORS[id]
      const x = t.x ?? (t.axis === 'x' ? t.at : t.pos)
      const z = t.z ?? (t.axis === 'z' ? t.at : t.pos)
      p.yaw = Math.atan2(p.x - x, p.z - z)
      tick()
      assert.equal(game.prompt?.id, id)
      tick({ interactPressed: true })
    }
    // 路点设在通道而非墙体内；串中的名字就是玩家实际按互动键的地方。
    const itinerary = [
      [4.9, 5.2], 'rules', [6.9, 5.2], [6.9, 2.5], [3, 2.1], 'bandA', [6.7, 2.4], [8.9, 5.8], 'clock',
      [9.1, 4], 'AB', [15.7, 4], [16, 7.3], 'BC', [16, 10], [13, 11.5], [8, 13], [6.5, 16.5], [8, 18],
      [7.85, 21], 'CG', [6.4, 21], [5.7, 22.1], 'fitting', [2, 21.1], [1.2, 20], 'badge',
      [1.5, 21.3], [5.8, 21], [8.55, 21], [8.4, 16.3], [13, 12.8], [16, 10], [16, 7.4],
      [17, 4], [33.2, 4], 'BF', [36, 4], [41.2, 2.3], 'pistol', [42.1, 2.35], 'guard', [43, 2.35], 'key',
      [44.1, 4.8], 'bandF', [41, 4], [34, 4], [18, 4], [16, 7.4], [16, 10], [18, 14.6], [23.6, 15.7],
      [25.3, 16], 'CE', [30, 16], [34.5, 14.8], 'toy', [38, 16], [38, 18.4], 'case', '报时', 'case',
      [37, 16], [27, 16], [25, 16], [23, 18.8], [16, 19.7], [15, 23.2], 'CH', [15, 25.2],
      [15, 30.6], 'breaker', [15, 25], [15, 23.4], [16, 20.4], [23, 18.8], [24, 16], [27, 16],
      [35.8, 16], [36, 23.6], [36, 25.4], [38, 27.7], [42, 28], [44.6, 30.2], 'hoist'
    ]
    for (const next of itinerary) {
      if (Array.isArray(next)) walk(next)
      else if (next === '报时') assert.ok(game.tryCode('2117'))
      else inspect(next)
    }
    for (let i = 0; i < 1100 && game.stage === 5; i++) {
      const s = game.stalker
      const d = Math.hypot(s.x - p.x, s.z - p.z)
      if (d < 6.5 && s.state !== 'stagger') {
        p.yaw = Math.atan2(p.x - s.x, p.z - s.z)
        tick({ aim: true, reloadPressed: p.mag === 0 })
        game.shoot(p.x, 1.4, p.z, (s.x - p.x) / d, (2.13 - 1.4) / d, (s.z - p.z) / d)
      } else {
        p.yaw = Math.atan2(p.x - 45.3, p.z - 30.6)
        tick({ interactHeld: true, healPressed: p.hp < 50 })
      }
    }
    assert.equal(game.stage, 6)
    walk([44.8, 28.1], [47, 28.1])
    assert.ok(game.ended && count.chapterEnd === 1)
    assert.ok(count.hurt > 0 && count.healed > 0 && count.stalkerStagger > 0)
    assert.equal(count.holdCatch, 2)
    console.log(`固定路线 · ${game.time.toFixed(1)} 秒模拟时间 · 受伤 ${count.hurt} 次 · 包扎 ${count.healed} 次 · 店长硬直 ${count.stalkerStagger} 次`)
  } finally {
    Math.random = random
  }
}
// ---------- 多章节框架 ----------
// 章节目录、懒加载与数据自洽
const ch2 = await loadChapter('ch2')
const ch3 = await loadChapter('ch3')
{
  assert.deepEqual(CHAPTERS.map((c) => c.id), ['ch1', 'ch2', 'ch3'])
  assert.equal(await loadChapter('ch9'), null, '不存在的章节返回 null，由调用方停在「未完待续」')
  assert.equal(await loadChapter('ch1'), ch1, '章节只载入一次')
  for (const ch of [ch1, ch2, ch3]) checkChapter(ch)
  assert.equal(ch1.next, 'ch2')
  assert.equal(ch3.next, null)
}

// 切章继承：生命、弹药、绷带、武器、已读文档、rank；钥匙类物品只带章节点名的
{
  const a = drive(new Game(ch1))
  a.game.giveWeapon('pistol')
  Object.assign(a.p, { mag: 5, reserve: 11, bands: 2, hp: 37 })
  Object.assign(a.p.items, { badge: true, key: true })
  a.game.rank = 6.5
  a.game.read.add('rules').add('guard')
  a.game.stage = 6
  a.goto(46.7, 28)
  a.game.stepPlayer(dt, idle)
  assert.ok(a.game.ended)
  assert.deepEqual(a.last('chapterEnd'), { type: 'chapterEnd', chapter: 'ch1', next: 'ch2' })
  a.game.finish()
  assert.equal(a.count('chapterEnd'), 1, '章节只结束一次')
  const carry = JSON.parse(JSON.stringify(a.game.carry()))

  const b = drive(new Game(ch2, { carry }))
  assert.equal(b.game.ch.id, 'ch2')
  assert.equal(b.game.stage, 0)
  assert.deepEqual([b.p.x, b.p.z], [ch2.start.x, ch2.start.z])
  assert.equal(b.p.hp, 50, '只剩一口气过来的，下一章至少有半管')
  assert.deepEqual([b.p.weapon, b.p.mag, b.p.reserve, b.p.bands, b.game.rank], ['pistol', 5, 11, 2, 6.5])
  assert.deepEqual(b.p.items, { badge: true }, '钥匙留在一层，工牌带走')
  assert.deepEqual(b.game.archive, { ch1: ['rules', 'guard'] })
  assert.equal(b.game.readCount(), 2)
  assert.equal(b.game.objectiveTarget(), 'rules2')

  // 带章节号的存读档
  b.use('rules2', [8.9, 4.7])
  assert.ok(b.count('note') === 1 && b.game.read.has('rules2'))
  b.p.mag = 2
  const snap = JSON.parse(JSON.stringify(b.game.snapshot()))
  assert.equal(snap.chapter, 'ch2')
  const c = new Game(ch2, { save: snap })
  assert.deepEqual([c.p.weapon, c.p.mag, c.p.reserve, c.p.bands], ['pistol', 2, 11, 2])
  assert.deepEqual(c.p.items, { badge: true })
  assert.ok(c.read.has('rules2'))
  assert.equal(c.readCount(), 3)
  assert.throws(() => new Game(ch1, { save: snap }), /ch2/, '别的章节的存档不能硬读')
  // 回到章节起点：仍是入章时带来的那身装备
  b.p.hp = 3
  b.game.reset()
  assert.deepEqual([b.game.p.hp, b.game.p.mag, b.game.p.reserve, b.game.read.size], [50, 5, 11, 0])

  // 第二章走到头接第三章（完整流程在 tests/ch2.mjs）；第三章给出结局代号、没有下一章
  const b2 = drive(new Game(ch2, { carry }))
  b2.game.stage = 8
  b2.goto(ch2.tune.LIFT_X + 0.2, 32)
  b2.game.stepPlayer(dt, idle)
  assert.deepEqual(b2.last('chapterEnd'), { type: 'chapterEnd', chapter: 'ch2', next: 'ch3' })
  const d = drive(new Game(ch3, { carry: b2.game.carry() }))
  assert.deepEqual(d.game.archive, { ch1: ['rules', 'guard'], ch2: [] })
  assert.ok(d.game.power, '顶层一开始就亮着灯')
  // 完整流程在 tests/ch3.mjs；这里只从最后一个阶段拉下电闸，看章节怎么收尾
  ch3.debug(d.game, 8)
  d.goto(45, 7.2, [45, 6])
  d.advance(Math.round(14 / dt), { interactHeld: true })
  assert.deepEqual(d.last('chapterEnd'), { type: 'chapterEnd', chapter: 'ch3', next: null, ending: 'A' })
  d.advance(30)
  assert.equal(d.count('chapterEnd'), 1)

  // 不经前一章直接进来（章节选择没有继承记录、调试跳转）：用章节自己的默认装备
  const direct = new Game(ch2)
  assert.deepEqual([direct.p.weapon, direct.p.mag, direct.p.reserve, direct.p.bands], ['pistol', 8, 16, 1])
  // 重玩读过文档的章节，文档不用再读一遍
  const again = new Game(ch1, { carry })
  assert.ok(again.read.has('guard') && !again.archive.ch1)
}

// 单章旧版存档（没有章节号，枪和钥匙直接挂在玩家身上）：换成现在的格式后「继续」照常可用
{
  const old = {
    stage: 3, power: false, flags: { sawCase: true, codeMisses: 1, caseOpen: true }, hoist: 0, hoistNotch: 0, rank: 4.2, dropN: 1, drops: [],
    taken: ['badge', 'pistol', 'key'], read: ['rules'], open: ['AB'], unlocked: ['AB', 'BF'], dead: ['h1'],
    p: { x: 30, z: 4, yaw: 0, hp: 70, bands: 1, pistol: true, mag: 5, reserve: 9, badge: true, key: true, fuse: false }
  }
  const save = migrateSave(JSON.parse(JSON.stringify(old)))
  assert.equal(save.chapter, 'ch1')
  assert.equal(migrateSave(save), save, '已经是新格式的不再动')
  assert.equal(migrateSave(undefined), null)
  const g = new Game(ch1, { save })
  assert.deepEqual([g.stage, g.p.weapon, g.p.mag, g.p.reserve, g.p.bands, g.p.hp, g.rank], [3, 'pistol', 5, 9, 1, 70, 4.2])
  assert.deepEqual(g.p.items, { badge: true, key: true })
  assert.deepEqual([g.flags.caseSeen, g.flags.caseMisses, g.flags.caseOpen], [true, 1, true])
  assert.equal(g.enemy('h1').state, 'dead')
  for (let i = 0; i < 60; i++) g.step(dt, idle, away)
  assert.ok(!g.p.dead)
}

// 调试跳转：每个阶段都能直接摆出来并继续跑
for (let stage = 1; stage <= 6; stage++) {
  const t = drive(new Game(ch1))
  ch1.debug(t.game, stage)
  assert.equal(t.game.stage, stage)
  assert.equal(!!t.p.weapons.pistol, stage >= 2)
  assert.equal(t.game.stalker.state !== 'dormant', stage >= 4)
  assert.ok(t.game.roomAt(t.p.x, t.p.z), '阶段 ' + stage + ' 的落点在房间里')
  t.advance(30)
  assert.ok(!t.p.dead)
}

// 武器槽：数字键与滚轮切枪、各自的弹仓与备弹、霰弹的弹丸与逐发装填
{
  const random = Math.random
  let seed = 77
  Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  try {
    const { game, player, advance, hollow, count } = trial()
    advance(1, { ...idle, weaponSlot: 2 })
    advance(1, { ...idle, weaponNext: 1 })
    assert.equal(player.weapon, 'pistol')
    assert.equal(count('weapon'), 0, '只有一把枪时切枪键什么都不做')
    game.giveWeapon('shotgun')
    game.addAmmo('shell', 3)
    assert.equal(player.weapon, 'pistol', '捡到第二把不自动换')
    assert.deepEqual(game.weaponList(), ['pistol', 'shotgun'])
    advance(1, { ...idle, aim: true, weaponSlot: 2 })
    assert.equal(player.weapon, 'shotgun')
    assert.equal(count('weapon'), 1)
    assert.deepEqual([player.mag, player.reserve], [WEAPONS.shotgun.mag, 3], '弹仓和备弹跟着手里这把走')
    assert.deepEqual([player.weapons.pistol.mag, player.ammo.pistol], [8, 5], '另一把原样留着')
    assert.ok(player.aim < 0.7, '换枪时枪口放下')
    assert.equal(game.shoot(18, 1.2, 4, 0, 0, 1), null, '刚换上来的那一下开不了')
    advance(1, { ...idle, aim: true, weaponSlot: 2 })
    assert.equal(count('weapon'), 1, '已经在手里就不重复换')
    advance(40, { ...idle, aim: true })
    assert.ok(player.aim > 0.9)

    // 贴脸：八颗弹丸合并成一次结算，掀倒并推开
    const e = hollow('h1', 18, 6.2)
    e.hp = 20
    game.events.length = 0
    game.shoot(18, 1.2, 4, 0, 0, 1)
    const shot = game.events.find((ev) => ev.type === 'shot')
    assert.equal(shot.weapon, 'shotgun')
    assert.equal(shot.hits.length, WEAPONS.shotgun.pellets)
    assert.ok(shot.hits.every((h) => h.enemy === e))
    assert.equal(count('hit'), 1)
    assert.ok(Math.abs(e.hp - (20 - 2 * WEAPONS.shotgun.pellets * WEAPONS.shotgun.dmg)) < 1e-9)
    assert.equal(e.state, 'down')
    assert.ok(e.kz > 0 && player.mag === WEAPONS.shotgun.mag - 1)
    // 远了：弹丸散开，只是擦伤，掀不倒
    Object.assign(e, { x: 30, z: 4, state: 'chase', hp: 20, kx: 0, kz: 0 })
    player.fireCd = 0
    game.events.length = 0
    game.shoot(18, 1.2, 4, 1, 0, 0)
    const far = game.events.find((ev) => ev.type === 'shot').hits.filter((h) => h.enemy === e).length
    assert.ok(far < WEAPONS.shotgun.pellets, '十二米外命中 ' + far + ' 颗')
    assert.notEqual(e.state, 'down')
    e.state = 'hidden'

    // 滚轮换回手枪：按槽位顺序循环
    advance(1, { ...idle, weaponNext: 1 })
    assert.equal(player.weapon, 'pistol')
    assert.deepEqual([player.mag, player.reserve], [8, 5])
    advance(1, { ...idle, weaponNext: -1 })
    assert.equal(player.weapon, 'shotgun')

    // 逐发装填：一发一发进，开火打断，已经塞进去的不丢
    advance(30)
    player.mag = 1
    game.events.length = 0
    advance(1, { ...idle, reloadPressed: true })
    const one = Math.ceil(WEAPONS.shotgun.reload / dt)
    advance(one)
    assert.deepEqual([player.mag, player.reserve], [2, 2])
    assert.ok(player.reload > 0, '没塞满就接着塞')
    advance(one + 1)
    assert.deepEqual([player.mag, player.reserve], [3, 1])
    advance(1, { ...idle, fire: true })
    assert.equal(player.reload, 0)
    advance(one * 3)
    assert.deepEqual([player.mag, player.reserve], [3, 1])
    // 换弹途中换枪：换弹作废
    advance(1, { ...idle, reloadPressed: true })
    advance(5, { ...idle, weaponSlot: 1 })
    assert.equal(player.weapon, 'pistol')
    assert.equal(player.reload, 0)
    assert.equal(player.weapons.shotgun.mag, 3)

    // 两把枪都进存档，也都带去下一章
    const snap = JSON.parse(JSON.stringify(game.snapshot()))
    const again = new Game(ch1, { save: snap })
    assert.equal(again.p.weapon, 'pistol')
    assert.deepEqual(again.p.weapons, { pistol: { mag: 8 }, shotgun: { mag: 3 } })
    assert.deepEqual(again.p.ammo, { pistol: 5, shell: 1 })
    const next = new Game(ch2, { carry: game.carry() })
    assert.deepEqual(next.weaponList(), ['pistol', 'shotgun'])
    assert.equal(next.p.ammo.shell, 1)
    // 霰弹不随机掉：手枪打空时的保底仍然只给手枪弹
    next.p.weapon = 'shotgun'
    next.p.weapons.pistol.mag = next.p.ammo.pistol = 0
    next.rollDrop({ x: 1, z: 1 })
    assert.equal(next.drops[0].ammoType, 'pistol')
  } finally {
    Math.random = random
  }
}
// ---------- 收尾平衡：空枪保底、连带掀倒只带同类里会倒的、连着倒下以后的放水 ----------
{
  const sec = (s) => Math.round(s / dt)
  // 两把枪的弹匣和备弹都是零还扣扳机：衣袋里摸出 DRY_ROUNDS 发手枪弹；DRY_CD 秒以内不再给
  const a = drive(new Game(ch1))
  const q = a.p
  a.game.giveWeapon('pistol')
  const click = () => {
    q.aim = 1
    q.fireCd = 0
    return a.game.shoot(q.x, 1.4, q.z, 0, 0, -1)
  }
  q.weapons.pistol.mag = q.ammo.pistol = 0
  a.clear()
  assert.equal(click(), null)
  assert.equal(q.ammo.pistol, CFG.DRY_ROUNDS, '空枪保底：备弹里多了几发')
  assert.deepEqual([a.count('dry'), a.last('pickup').id], [1, 'pocket'])
  assert.ok(a.last('pickup').label.includes(String(CFG.DRY_ROUNDS)), '提示里写着给了几发')
  q.ammo.pistol = 0
  click()
  assert.equal(q.ammo.pistol, 0, '刚给过：这一下只有空响')
  a.advance(sec(CFG.DRY_CD + 0.1), idle, away)
  click()
  assert.equal(q.ammo.pistol, CFG.DRY_ROUNDS, '隔了 DRY_CD 秒再打空，又有')
  // 另一把枪里还有子弹：不算弹尽
  a.game.giveWeapon('shotgun')
  q.weapons.shotgun.mag = 0
  q.ammo.pistol = 0
  q.ammo.shell = 1
  a.game.dryCd = 0
  click()
  assert.equal(q.ammo.pistol, 0, '霰弹还有一发：不给')
  // 章节自己另有安排的段落不重复给
  q.ammo.shell = 0
  a.game.ch = { ...ch1, ownDry: () => true }
  click()
  assert.equal(q.ammo.pistol, 0)
  a.game.ch = ch1

  // 霰弹贴脸掀倒一只空壳，紧挨着的另一只空壳跟着倒（只算两颗弹丸）；模特不会倒，也不该隔着同伴掉漆
  const b = drive(new Game(ch1))
  const g2 = b.game
  const pl = b.p
  g2.giveWeapon('shotgun')
  pl.weapon = 'shotgun'
  pl.weapons.shotgun.mag = 4
  // 找一个前方三米都空着的朝向
  const dir = [[0, -1], [0, 1], [1, 0], [-1, 0]].find(([x, z]) => roomAt(pl.x + x * 3, pl.z + z * 3) && g2.canSee(pl.x, pl.z, pl.x + x * 3, pl.z + z * 3))
  assert.ok(dir, '出生点前后左右总有一边是空的')
  const [fx, fz] = dir
  const place = (e, along, side, extra) => Object.assign(e, { x: pl.x + fx * along - fz * side, z: pl.z + fz * along + fx * side, ...extra })
  const fire = () => {
    pl.aim = 1
    pl.fireCd = 0
    const random = Math.random
    Math.random = () => 0.5
    try {
      g2.shoot(pl.x, 1.4, pl.z, fx, -0.2, fz)
    } finally {
      Math.random = random
    }
  }
  for (const e of g2.enemies) e.state = e.kind === 'stalker' ? 'dormant' : 'hidden'
  const [h1, h2] = g2.enemies.filter((e) => e.kind === 'hollow')
  place(h1, 2, 0, { state: 'chase', hp: CFG.HOLLOW_HP })
  place(h2, 2.2, 0.9, { state: 'chase', hp: CFG.HOLLOW_HP })
  fire()
  assert.ok(h1.state === 'dead' || h1.state === 'down', '正面那只吃满一发')
  assert.equal(h2.state, 'down', '紧挨着的同类跟着倒')
  assert.ok(Math.abs(h2.hp - (CFG.HOLLOW_HP - 2 * WEAPONS.shotgun.dmg * 2)) < 1e-9, '连带的那只只算两颗弹丸打在身上')
  h1.state = h2.state = 'hidden'
  const [m1, m2] = g2.enemies.filter((e) => e.kind === 'mannequin')
  place(m1, 2, 0, { state: 'hunt', hp: 4 })
  place(m2, 2.2, 0.9, { state: 'hunt', hp: 4 })
  fire()
  assert.ok(m1.hp < 4, '正面的模特中弹')
  assert.equal(m2.hp, 4, '旁边的模特没被连带')

  // 连着倒下以后重试：评级按次数往下压；第二次起生命和绷带有保底
  const r = new Game(ch1)
  Object.assign(r.p, { hp: 40, bands: 0 })
  r.rank = 6
  r.easeRetry(1)
  assert.deepEqual([r.rank, r.p.hp, r.p.bands], [6 - CFG.RETRY_EASE, 40, 0])
  r.rank = 6
  r.easeRetry(2)
  assert.deepEqual([r.rank, r.p.hp, r.p.bands], [6 - CFG.RETRY_EASE * 2, CFG.RETRY_HP, 1])
  r.rank = 6
  r.easeRetry(3)
  assert.equal(r.rank, 1, '压到底是 1')
  // 评级 1 和评级 5 挨同一下：伤害差四分之一
  const hit = (rank) => {
    const x = new Game(ch1)
    // 出生点在安全屋里不掉血：挪到店长站的卖场里去挨
    const s = x.enemies.find((e) => e.kind === 'stalker')
    Object.assign(x.p, { x: s.x, z: s.z })
    assert.ok(!x.sheltered())
    x.rank = rank
    x.hurt(40, 0, 0, 'stalker')
    return 100 - x.p.hp
  }
  assert.deepEqual([hit(5), hit(1)], [40, 30])
  assert.equal(KINDS.stalker.spawn({}).swing, CFG.STALKER_SWING)
  assert.equal(KINDS.stalker.spawn({ swing: 34 }).swing, 34, '章节可以给自己的店长另定一下的伤害')
}
console.log('ok · 全章连续实走、存读档、观察规则、部位命中、起脚与击倒、读招闪身、资源与密码分支 · 切章继承、章节存档、武器槽 · 空枪保底、连带掀倒、重试放水')
