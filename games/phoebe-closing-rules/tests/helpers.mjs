// 章节测试共用的小工具。各章的测试写在 tests/<章节 id>.mjs 里，互不干扰；用法见 docs/chapter-api.md。
import assert from 'node:assert/strict'
import { CFG, KINDS, WEAPONS } from '../src/game.js'
import { roomAt, propBox, buildWalls } from '../src/map.js'

export const dt = CFG.DT
export const idle = { mx: 0, mz: 0, sprint: false, aim: false, fire: false, reloadPressed: false, healPressed: false, interactPressed: false, interactHeld: false, weaponSlot: 0, weaponNext: 0 }
// cos > 1：永远「没看着」；cos < -1：永远「看着」
export const away = { fx: 0, fz: 1, cos: 2 }
export const watching = { fx: 0, fz: 0, cos: -2 }

// 把一局游戏包成好写脚本的样子：传送、朝向、互动、推进若干步、数事件
export function drive(game) {
  const p = game.p
  const facing = () => ({ fx: -Math.sin(p.yaw), fz: -Math.cos(p.yaw), cos: 0.6 })
  const d = {
    game, p,
    goto(x, z, face) {
      p.x = x
      p.z = z
      if (face) p.yaw = Math.atan2(-(face[0] - x), -(face[1] - z))
      p.vx = p.vz = 0
    },
    advance(n = 1, inp = idle, view = away) {
      for (let i = 0; i < n; i++) game.step(dt, { ...idle, ...inp }, view)
    },
    // 站到 from，面向物件或门，确认提示正确后按一下互动键
    use(id, from) {
      const t = game.thing(id) || game.doors[id]
      assert.ok(t, '没有这个物件或门：' + id)
      const x = t.x ?? (t.axis === 'x' ? t.at : t.pos)
      const z = t.z ?? (t.axis === 'x' ? t.pos : t.at)
      d.goto(from[0], from[1], [x, z])
      game.step(dt, idle, facing())
      assert.equal(game.prompt?.id, id, `在 ${from} 应该能互动 ${id}`)
      game.step(dt, { ...idle, interactPressed: true }, facing())
    },
    count: (type) => game.events.filter((ev) => ev.type === type).length,
    last: (type) => game.events.findLast((ev) => ev.type === type),
    clear() { game.events.length = 0 }
  }
  return d
}

// 章节数据自洽性：每一章的测试开头都该跑一遍，能挡住大部分笔误
export function checkChapter(ch) {
  const tag = (s) => `${ch.id}: ${s}`
  const ids = new Set(ch.rooms.map((r) => r.id))
  assert.equal(ids.size, ch.rooms.length, tag('房间 id 重复'))
  assert.ok(roomAt(ch.start.x, ch.start.z, ch), tag('出生点不在任何房间里'))
  for (const w of ch.walls) for (const id of w.doors || []) {
    const d = ch.doors[id]
    assert.ok(d, tag('墙上挖了不存在的门 ' + id))
    assert.ok(d.axis === w.axis && d.at === w.at, tag(`门 ${id} 不在这条墙线上`))
    assert.ok(d.pos - d.w / 2 >= w.from && d.pos + d.w / 2 <= w.to, tag(`门 ${id} 超出了墙的范围`))
  }
  for (const id in ch.doors) {
    const d = ch.doors[id]
    assert.ok(ch.walls.some((w) => (w.doors || []).includes(id)), tag(`门 ${id} 没有挂到任何墙线上`))
    for (const r of d.rooms) assert.ok(ids.has(r), tag(`门 ${id} 连着不存在的房间 ${r}`))
  }
  const boxes = [...buildWalls(ch).solid, ...ch.props.map(propBox)]
  const inside = (x, z, pad = 0) => boxes.some((b) => x > b.x0 + pad && x < b.x1 - pad && z > b.z0 + pad && z < b.z1 - pad && b.h > 1.4)
  const seen = new Set()
  for (const t of ch.things) {
    assert.ok(!seen.has(t.id), tag('物件 id 重复 ' + t.id))
    seen.add(t.id)
    assert.ok(roomAt(t.x, t.z, ch), tag(`物件 ${t.id} 不在任何房间里`))
    if (t.kind === 'note') assert.ok(ch.notes[t.id], tag(`文档 ${t.id} 没有正文`))
    if (t.kind === 'item' && t.weapon) assert.ok(WEAPONS[t.weapon], tag(`物件 ${t.id} 发的武器没注册`))
    if (t.kind === 'device') assert.ok(ch.devices?.[t.device || t.id] || t.device === 'save', tag(`装置 ${t.id} 没有处理器`))
  }
  for (const e of ch.enemies || []) {
    assert.ok(KINDS[e.kind], tag('敌人种类没注册 ' + e.kind))
    if (e.state !== 'hidden' && !e.extra) assert.ok(!inside(e.x, e.z, 0.05), tag(`敌人 ${e.id || e.kind} 嵌在墙或高柜里`))
  }
  for (const id of ch.carryItems || []) assert.ok(ch.items?.[id], tag(`要带走的物品 ${id} 没有背包说明`))
  if (ch.objectives) assert.ok(ch.objectives.every((s) => typeof s === 'string' && s), tag('目标文字有空项'))
}
