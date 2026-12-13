// 第三章「营业中」的规则测试。运行：node tests/ch3.mjs
// 前半是每条规则的单元断言（可以直接摆位置）；最后两段是照着真实输入走通两个结局的脚本，
// 只交给规则层方向、扳机和按键，不改坐标、血量、门或敌人。
import assert from 'node:assert/strict'
import { Game, CFG, KINDS, WEAPONS } from '../src/game.js'
import { loadChapter } from '../src/chapters/index.js'
import { announce, directive, endDirective, directiveHud, LEAD } from '../src/chapters/ch3/directive.js'
import { drive, checkChapter, idle, away, watching, dt } from './helpers.mjs'

const ch = await loadChapter('ch3')
const { CODE, PATTERN, HUNT, STOP_LEN, BELL_CD, BELL_GAP, DRY_CD, BOSS } = ch.tune
const sec = (s) => Math.round(s / dt)
const fresh = (stage = 0) => {
  const g = new Game(ch)
  if (stage) ch.debug(g, stage)
  g.events.length = 0
  return drive(g)
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const types = (t) => t.game.events.map((ev) => ev.type)
const voices = (t) => t.game.events.filter((ev) => ev.type === 'voice' || ev.type === 'paNow').map((ev) => ev.id)
// 一条指令从预告走到生效
const land = (t, inp = idle, view = away) => {
  while (t.game.dir && t.game.dir.phase === 'warn') t.advance(1, inp, view)
}

// ---------- 数据与开局 ----------
{
  checkChapter(ch)
  assert.equal(ch.next, null)
  assert.ok(!ch.placeholder, '第三章不再是占位')
  assert.equal(Object.keys(ch.notes).length, 7, '七份文档')
  for (const id in ch.notes) assert.ok(ch.things.some((t) => t.id === id && t.kind === 'note'), '文档摆在场景里：' + id)
  const t = fresh()
  const { game: g, p } = t
  assert.ok(g.power && ch.steadyLight, '顶层一开始就亮着灯')
  assert.ok(g.has('badge') && p.weapons.shotgun && p.weapons.pistol, '直接开第三章：工牌和两把枪都在')
  assert.equal(p.lamp, true)
  // 带着第二章的记录进来：工牌照样在，装备沿用
  const c = new Game(ch, { carry: { hp: 61, bands: 0, weapon: 'pistol', weapons: { pistol: { mag: 3 } }, ammo: { pistol: 5 }, items: {}, read: { ch1: ['rules'] } } })
  assert.ok(c.has('badge'), '上一章没带工牌也不会被关在货梯厅')
  assert.deepEqual([c.p.hp, c.p.mag, c.p.reserve, c.archive.ch1.length], [61, 3, 5, 1])
  // 开场广播
  t.advance(sec(2))
  assert.equal(t.last('pa').id, 'open')
  assert.ok(ch.pa.open[3] && ch.pa.time[3], '广播都挂了录音 id')
  assert.equal(ch.pa.time[3], 'pa_time', '闭店报时和一层是同一段录音')
}

// ---------- 手电开关（通用层新增） ----------
{
  const t = fresh()
  t.advance(1, { lightPressed: true })
  assert.equal(t.p.lamp, false)
  assert.deepEqual(t.last('lamp'), { type: 'lamp', on: false })
  t.advance(1, { lightPressed: true })
  assert.equal(t.p.lamp, true)
  // 读档回来手电总是开着的
  t.p.lamp = false
  const again = new Game(ch, { save: JSON.parse(JSON.stringify(t.game.snapshot())) })
  assert.equal(again.p.lamp, true)
}

// ---------- 广播指令：预告、生效、违反、结束 ----------
{
  const t = fresh()
  const { game: g, p } = t
  t.advance(sec(3))
  t.clear()
  assert.ok(announce(g, 'stop', 3))
  assert.ok(!announce(g, 'eyes', 3), '同时只有一条指令')
  assert.deepEqual(t.last('directive'), { type: 'directive', kind: 'stop', phase: 'warn', src: 'store', len: 3 })
  assert.equal(directiveHud(g).kind, 'warn')
  assert.ok(!directiveHud(g).text.includes('停'), '叮咚响着的时候还不知道念哪一条')
  // 预告期间随便走
  t.advance(sec(LEAD + 0.2), { mz: 1 })
  assert.ok(directiveHud(g).text.includes('停下'))
  assert.equal(directive(g), null)
  assert.equal(t.count('violation'), 0)
  land(t, { mz: 1 })
  assert.equal(directive(g, 'stop'), g.dir)
  assert.equal(t.last('directive').phase, 'on')
  // 生效后还在走：过了宽限就算违反；每 1.6 秒最多记一次
  t.advance(sec(0.2), { mz: 1 })
  assert.equal(t.count('violation'), 0, '松手的那一小步不算')
  t.advance(sec(0.3), { mz: 1 })
  assert.equal(t.count('violation'), 1)
  assert.equal(directiveHud(g).kind, 'bad')
  t.advance(sec(1), { mz: 1 })
  assert.equal(t.count('violation'), 1)
  // 站着转视角、举枪、开枪都不算走
  t.advance(sec(0.6), { aim: true })
  p.yaw += 2
  g.shoot(p.x, 1.4, p.z, 1, 0, 0)
  t.advance(sec(0.5), { aim: true, fire: true })
  assert.equal(t.count('violation'), 1)
  assert.equal(directiveHud(g).kind, 'stop')
  t.advance(sec(1))
  assert.equal(g.dir, null)
  assert.deepEqual(t.last('directive'), { type: 'directive', kind: 'stop', phase: 'end', src: 'store', clean: false, was: 'on' })

  // 「闭上眼睛」：生效时整层熄灯；手电亮着就是违反；结束时灯回来
  t.clear()
  announce(g, 'eyes', 3)
  assert.ok(directiveHud(g) && g.power)
  t.advance(sec(LEAD + 0.2))
  assert.ok(directiveHud(g).text.includes('{light}'), '预告里带着键位占位符')
  land(t)
  assert.equal(g.power, false)
  t.advance(sec(0.5))
  assert.equal(t.count('violation'), 0, '给了关手电的反应时间')
  t.advance(sec(0.3))
  assert.equal(t.count('violation'), 1)
  assert.equal(t.last('violation').kind, 'eyes')
  t.advance(1, { lightPressed: true })
  t.advance(sec(1.9), { mz: 1, sprint: true })
  assert.equal(t.count('violation'), 1, '关了手电以后在黑里走动不算违反')
  assert.equal(directiveHud(g).kind, 'eyes')
  t.advance(sec(0.5))
  assert.ok(g.power && !g.dir)
  // 脚本收走一条正在生效的「闭上眼睛」：灯也得还回来
  announce(g, 'eyes', 9)
  land(t)
  assert.equal(g.power, false)
  endDirective(g, 'cut')
  assert.ok(g.power && t.last('directive').phase === 'cut')
  // 老周念的那种：不敲叮咚，预告短得多
  announce(g, 'stop', 2, 'zhou')
  assert.ok(g.dir.warn < 2.5 && directiveHud(g).text.includes('停下'))
  endDirective(g, 'cut')
}

// ---------- 办公区：第一次「停止走动」是安全的教学 ----------
{
  const t = fresh()
  const { game: g } = t
  t.goto(13, 4.5)
  t.advance(2)
  assert.equal(t.count('scare'), 1)
  assert.equal(g.dir, null)
  t.goto(15.6, 4.5)
  t.advance(2)
  assert.deepEqual([g.dir.kind, g.dir.phase, g.dir.src], ['stop', 'warn', 'store'])
  const clerks = g.enemies.filter((e) => e.kind === 'clerk')
  assert.equal(clerks.length, 5)
  assert.ok(clerks.every((e) => e.state === 'seat'))
  land(t)
  t.clear()
  t.advance(sec(1), { mz: 1 }, watching)
  assert.equal(t.count('violation'), 1)
  assert.equal(t.last('scare').id, 'stare')
  assert.ok(clerks.some((e) => Math.abs(e.look) > 0.5), '所有的头一齐转了过来')
  assert.ok(clerks.every((e) => e.state === 'seat'), '教学里没有东西站起来')
  assert.equal(g.manager.state, 'dormant', '教学里店长不来')
  assert.ok(g.dir, '教学里的指令不会被违反打断')
  t.advance(sec(6))
  assert.equal(g.dir, null)
  assert.equal(t.p.hp, 100, '教学不掉血')
  // 坐着的同事不动也不伤人
  const before = clerks.map((e) => [e.x, e.z])
  t.advance(sec(3), idle, away)
  assert.deepEqual(clerks.map((e) => [e.x, e.z]), before)
}

// ---------- 闸机、人事部、档案柜 ----------
{
  const t = fresh()
  const { game: g } = t
  t.advance(sec(2))
  t.use('OR', [20, 12.2])
  assert.equal(t.last('locked').id, 'OR')
  assert.equal(g.stage, 1, '闸机不认工牌：这才知道要播音证')
  assert.equal(g.objectiveTarget(), 'OP')
  t.use('OP', [29.1, 6.5])
  assert.ok(g.doors.OP.open, '人事部的门认工牌')
  t.goto(31.5, 6.5)
  t.advance(2)
  assert.equal(g.objectiveTarget(), 'cabinet')
  assert.ok(t.last('say').text.includes('留言灯'), '进门先把人往电话那边引一句')
  // 电话：两段留言
  t.clear()
  t.use('phone', [37, 4.4])
  assert.ok(g.flags.tape && t.count('tape') === 1)
  assert.deepEqual(voices(t), ['ch3_hr_tape1', 'ch3_hr_tape2'])
  t.use('phone', [37, 4.4])
  assert.equal(t.count('tape'), 1, '留言没放完不会重叠')
  t.advance(sec(10))
  assert.ok(t.game.events.some((ev) => ev.type === 'say' && ev.text.includes('人事部没有人')))
  for (const id of ['form', 'line']) {
    const n = g.thing(id)
    t.use(id, [n.x - 1, n.z + (id === 'form' ? 1.1 : 0)])
  }
  assert.ok(g.read.has('form') && g.read.has('line'))
  // 档案柜：按工号归档，下一位的工号是她自己的
  assert.ok(!g.thingActive(g.thing('pass')), '柜子没开，证拿不到')
  t.use('cabinet', [33.2, 10.7])
  assert.equal(t.last('keypad').digits, 4)
  assert.ok(g.codeHint().includes('工号'))
  assert.ok(!g.tryCode('2117'))
  assert.ok(!g.tryCode('0926'))
  assert.ok(g.codeHint().includes('在岗表'), '输错两次以后提示指到在岗表')
  assert.ok(ch.notes.roster.body.join('').includes(CODE) && ch.items.badge.desc.includes(CODE), '密码写在在岗表和工牌上')
  assert.ok(g.tryCode(CODE))
  assert.ok(g.flags.cabinetOpen && !g.thingActive(g.thing('cabinet')) && g.thingActive(g.thing('pass')))
  assert.equal(g.objectiveTarget(), 'pass')
  t.use('pass', [33.2, 10.7])
  assert.ok(g.has('pass'))
  assert.equal(g.stage, 2)

  // 拿到证以后的「闭上眼睛」教学：照做的话，墙角那位只是换了个地方坐
  const hP = g.enemy('hP')
  const was = [hP.x, hP.z]
  t.advance(sec(1.6))
  assert.deepEqual([g.dir.kind, g.dir.phase], ['eyes', 'warn'])
  t.advance(1, { lightPressed: true })
  land(t)
  t.advance(sec(6.1))
  assert.ok(g.power && !g.dir && g.flags.eyesTutDone && g.flags.hpMoved)
  assert.equal(t.count('violation'), 0)
  assert.ok(hP.state === 'dormant' && hP.wake === 'near' && dist(hP, { x: was[0], z: was[1] }) > 5, '它挪到了门边')
  assert.equal(t.last('scare').id, 'corner')
  // 办公区的同事趁这几秒站起来了
  const clerks = g.enemies.filter((e) => e.kind === 'clerk')
  assert.ok(clerks.every((e) => e.state === 'hunt' && e.x === e.to[0] && e.z === e.to[1]))
  // 读档：同事还站着，门边那位还坐在门边
  const again = new Game(ch, { save: JSON.parse(JSON.stringify(g.snapshot())) })
  assert.ok(again.enemies.filter((e) => e.kind === 'clerk').every((e) => e.state === 'hunt'))
  assert.deepEqual([again.enemy('hP').x, again.enemy('hP').z], [hP.x, hP.z])
  // 走近了它才起来
  t.advance(1, { lightPressed: true })
  t.goto(31.4, 6.8, [31.3, 8.9])
  t.advance(3)
  assert.equal(hP.state, 'rise')
}
// 不照做：手电亮着，墙角那位当场站起来
{
  const t = fresh(1)
  const { game: g } = t
  g.flags.cabinetOpen = true
  t.use('pass', [33.2, 10.7])
  t.advance(sec(1.6))
  land(t)
  t.advance(sec(1))
  assert.equal(t.count('violation'), 1)
  assert.ok(g.flags.hpUp && g.enemy('hP').state === 'rise')
  t.advance(sec(6))
  assert.ok(g.flags.eyesTutDone && !g.flags.hpMoved)
  assert.notEqual(g.enemy('hP').state, 'dormant', '它已经站起来了，不会再被挪到门边')
  const again = new Game(ch, { save: JSON.parse(JSON.stringify(g.snapshot())) })
  // 读回来时它从墙角重新站起来（有一段起身的时间），不会一睁眼就已经在背后追
  assert.equal(again.enemy('hP').state, 'rise')
  assert.equal(again.enemy('hP').t, 0)
}

// ---------- 模特群：看着不动；熄灯时的两种走法；叫停时收着走 ----------
{
  const t = fresh(2)
  const { game: g, p } = t
  const k = g.enemy('k4')
  const others = g.enemies.filter((e) => e !== k && KINDS[e.kind].crowd)
  for (const e of others) e.state = 'still'
  const run = (n, view) => {
    Object.assign(k, { x: 17, z: 9.8, cd: 0 })
    t.goto(25, 9.8)
    const d0 = dist(k, p)
    t.advance(n, idle, view)
    return d0 - dist(k, p)
  }
  assert.equal(run(60, watching), 0, '灯亮着，被看着就不动')
  const normal = run(60, away)
  assert.ok(normal > 2 && normal < 2.6, '没被看着：照 pace 逼近 ' + normal)
  // 叫停的时候没被看着也只挪半步
  announce(g, 'stop', 30)
  g.dir.t = 99
  t.advance(1)
  const held = run(60, away)
  assert.ok(Math.abs(held - normal / 2) < 0.15, '叫停时速度减半 ' + held)
  assert.equal(run(60, watching), 0)
  // 叫停时不贴身、也不伸手：她照做的这几秒动不了，它们只围到两米开外
  Object.assign(k, { x: 21.5, z: 9.8, cd: 0 })
  t.goto(25, 9.8)
  t.clear()
  t.advance(sec(4), idle, away)
  assert.ok(dist(k, p) > 2 && dist(k, p) < 2.15, '停在两米线上 ' + dist(k, p))
  Object.assign(k, { x: 24.2, z: 9.8, cd: 0 })
  t.advance(sec(3), idle, away)
  assert.equal(t.count('grab'), 0, '已经贴在身边的也不伸手')
  assert.equal(p.hp, 100)
  endDirective(g, 'cut')
  // 「请继续购物」念完：围在身边的缓一拍再伸手，够她迈出第一步
  Object.assign(k, { x: 22.9, z: 9.8, cd: 0 })
  t.goto(25, 9.8)
  announce(g, 'stop', 1)
  g.dir.t = 99
  t.advance(1)
  t.clear()
  t.advance(sec(1.05), idle, away)
  assert.ok(!g.dir && t.last('directive').phase === 'end')
  assert.ok(k.cd > 0.7, '放行以后缓一拍 ' + k.cd)
  t.advance(sec(0.7), idle, away)
  assert.equal(t.count('grab'), 0)
  t.advance(sec(1.5), idle, away)
  assert.equal(t.count('grab'), 1, '站着不走，它还是会抓上来')
  p.hp = 100
  p.invuln = 0
  // 熄灯：关着手电，被「看着」也照样慢慢摸过来
  announce(g, 'eyes', 30)
  g.dir.t = 99
  t.advance(1)
  p.lamp = false
  const creep = run(60, watching)
  assert.ok(creep > 0.7 && creep < normal * 0.5, '摸黑慢走 ' + creep)
  // 熄灯还亮着手电：比平时还快，而且不再装
  p.lamp = true
  const rush = run(60, watching)
  assert.ok(rush > normal * 1.3, '朝着亮处快步走 ' + rush)
  endDirective(g, 'cut')
  assert.ok(g.power)
  // 走到跟前会抓人；不出自己的卖场
  p.lamp = true
  Object.assign(k, { x: 24, z: 9.8, cd: 0 })
  t.goto(25, 9.8)
  t.clear()
  t.advance(30, idle, away)
  assert.equal(t.count('grab'), 1)
  assert.ok(p.hp < 100)
  Object.assign(k, { x: 12, z: 4.5, cd: 0 })
  t.goto(8, 4.5)
  t.advance(sec(3), idle, away)
  assert.equal(g.roomAt(k.x, k.z), 'O', '同事不追进货梯厅')
  // 打得碎
  k.hp = 1
  g.damage(k, { zone: 'body', power: 1 })
  assert.equal(k.state, 'dead')
  assert.equal(t.last('shatter').id, 'k4')
}

// ---------- 回廊：指令表、店长下台、熄灯时的顾客 ----------
{
  const t = fresh(2)
  const { game: g, p } = t
  const m = g.manager
  t.use('OR', [20, 12.2])
  assert.ok(g.doors.OR.open, '带着播音证，闸机开了')
  t.goto(20, 14.4)
  t.advance(2)
  assert.equal(g.stage, 3)
  const shoppers = g.enemies.filter((e) => e.kind.startsWith('shopper'))
  assert.equal(shoppers.length, 15)
  assert.ok(shoppers.every((e) => e.state === 'still'))
  assert.equal(m.state, 'dormant')
  // 第一条固定是「停止走动」；照做完，「请继续购物」把顾客叫醒
  t.advance(sec(4.2), idle, watching)
  assert.deepEqual([g.dir.kind, g.dir.len], ['stop', PATTERN[0][1]])
  land(t, idle, watching)
  t.advance(sec(PATTERN[0][1] + 0.1), idle, watching)
  assert.ok(!g.dir && g.flags.resumed)
  assert.ok(shoppers.every((e) => e.state === 'hunt'))
  assert.equal(m.state, 'dormant', '照做的话店长不下台')
  // 刚被叫醒的那两秒：谁也还没迈步，更不会有人已经贴到背后
  assert.ok(shoppers.every((e) => e.cd > 1.9), '叫醒以后隔两秒多才迈第一步')
  const spots = shoppers.map((e) => [e.x, e.z])
  t.advance(sec(1.6), idle, away)
  assert.deepEqual(shoppers.map((e) => [e.x, e.z]), spots)
  assert.equal(p.hp, 100)
  t.advance(sec(2.5), idle, away)
  assert.ok(shoppers.some((e, i) => e.x !== spots[i][0] || e.z !== spots[i][1]), '然后才开始逛')
  for (const [i, e] of shoppers.entries()) Object.assign(e, { x: spots[i][0], z: spots[i][1] })
  endDirective(g, 'cut')
  g.c3.sched.t = PATTERN[0][2] - 0.1
  p.hp = 100
  // 接着按表往下排
  t.advance(sec(PATTERN[0][2] + 0.2), idle, watching)
  assert.equal(g.dir.kind, PATTERN[0][0])
  endDirective(g, 'cut')
  t.advance(sec(PATTERN[0][2] + 0.2), idle, watching)
  assert.equal(g.dir.kind, PATTERN[1][0])
  endDirective(g, 'cut')

  // 叫停时还走：指令当场作废，广播点名，店长下台追 HUNT 秒再回去
  g.god = true
  for (const e of shoppers) e.state = 'still'
  t.goto(4, 15)
  announce(g, 'stop', 5)
  land(t)
  t.clear()
  t.advance(sec(0.6), { mz: 1 })
  assert.equal(t.count('violation'), 1)
  assert.equal(t.last('directive').phase, 'broken')
  assert.deepEqual(voices(t), ['ch3_caught'])
  assert.deepEqual([m.state, m.mode], ['wake', 'hunt'])
  assert.equal(g.dir, null)
  // 指令作废以后屏幕上换成店长的提示条，一直挂到他回台上
  assert.deepEqual([ch.hud(g).kind, ch.hud(g).text], ['bad', '店长正在下台'])
  t.advance(sec(3.3))
  assert.equal(m.state, 'walk')
  assert.ok(KINDS.manager.chasing(m), '追逐配乐跟着他走')
  const d0 = dist(m, p)
  t.advance(sec(2))
  assert.ok(dist(m, p) < d0 - 4, '他在朝她走')
  assert.ok(ch.hud(g).kind === 'bad' && ch.hud(g).text.includes('店长在找你') && ch.hud(g).v > 0.7 && ch.hud(g).v < 0.9)
  // 他追人的时候广播不插话
  t.advance(sec(9))
  assert.equal(g.dir, null)
  // 这时候打他：和楼下一样只能打停，打不死
  for (let i = 0; i < 12; i++) g.damage(m, { zone: 'head', power: 1 })
  assert.ok(m.state === 'stagger' && m.hp === BOSS.HP, '工牌还在机器里：打不掉血')
  t.advance(sec(7 + HUNT))
  t.advance(sec(12))
  assert.deepEqual([m.state, m.mode, m.x, m.z], ['dormant', 'post', 20, 23])
  assert.equal(t.count('managerBack'), 1)
  assert.notEqual(ch.hud(g)?.kind, 'bad', '回台以后提示条收掉')
  g.god = false
  // 回到台上以后广播接着排
  t.goto(4, 15)
  t.advance(sec(10), idle, watching)
  assert.ok(g.dir)
  endDirective(g, 'cut')

  // 熄灯时亮着手电：广播点名，近处的顾客一齐近一步
  for (const e of shoppers) e.state = 'hunt'
  t.goto(20, 27.6, [20, 20])
  const near = shoppers.filter((e) => dist(e, p) < 12 && g.canSee(e.x, e.z, p.x, p.z))
  assert.ok(near.length >= 3)
  const before = near.map((e) => dist(e, p))
  announce(g, 'eyes', 5)
  land(t, idle, watching)
  t.clear()
  t.advance(sec(0.62), idle, watching)
  assert.equal(t.count('violation'), 1)
  assert.deepEqual(voices(t), ['ch3_peek'])
  assert.ok(near.filter((e, i) => dist(e, p) < before[i] - 1.5).length >= 3, '近处的都近了一大步')
  assert.equal(m.state, 'dormant', '睁眼归顾客管，店长不动')
  endDirective(g, 'cut')
}

// ---------- 服务台登记 → 卷帘 → 前厅 ----------
{
  const t = fresh(3)
  const { game: g, p } = t
  for (const e of g.enemies) if (KINDS[e.kind].crowd) e.state = 'still'
  assert.ok(!g.doors.RV.open)
  t.use('RV', [38.8, 23])
  assert.ok(t.last('locked').text.includes('登记'))
  t.goto(3.3, 29.6, [10, 25])
  t.advance(2)
  assert.equal(g.objectiveTarget(), 'reg')
  t.advance(sec(2.4), { interactHeld: true })
  assert.equal(g.holds.reg.notch, 1)
  assert.equal(g.enemy('hR1').state, 'rise', '登记到第二栏，长凳边的导购站起来了')
  // 松手只丢掉没扣牢的那一段
  t.advance(sec(3))
  assert.ok(g.holds.reg.v >= 1 / 3 - 0.001 && g.holds.reg.v < 0.4)
  g.enemy('hR1').state = 'dead'
  t.advance(sec(4.6), { interactHeld: true })
  assert.equal(g.stage, 4)
  assert.ok(g.doors.RV.open && !g.doors.RV.locked)
  assert.equal(g.enemy('hR2').state, 'rise')
  assert.equal(t.count('holdCatch'), 2)
  // 读档：卷帘开着，两位导购都醒着
  const again = new Game(ch, { save: JSON.parse(JSON.stringify(g.snapshot())) })
  assert.ok(again.doors.RV.open && again.stage === 4)
  assert.equal(again.enemy('hR2').state, 'chase')
  // 进前厅：回廊的指令到此为止
  g.enemy('hR2').state = 'dead'
  endDirective(g, 'cut')
  announce(g, 'eyes', 9)
  land(t)
  assert.equal(g.power, false)
  t.goto(41.2, 23)
  t.advance(2)
  assert.equal(g.stage, 5)
  assert.ok(g.power && !g.dir)
  assert.equal(t.last('pa').id, 'time', '进前厅时报时：21:17')
  t.advance(sec(30))
  assert.equal(g.dir, null, '前厅里没有指令')
  // 前厅的打卡机照常存档
  t.clear()
  t.use('clockV', [47.6, 16.4])
  assert.ok(t.count('saved') === 1 && t.count('checkpoint') === 1)
  // 呼叫铃：这时候按了没用
  t.use('bellS', [47, 29.6])
  assert.ok(!g.dir && t.last('say').text.includes('没有人来'))
  assert.equal(p.hp, 100)
}

// ---------- 广播室：老周、工牌机 ----------
{
  const t = fresh(5)
  const { game: g } = t
  t.use('VS', [50.5, 15.9])
  assert.ok(g.doors.VS.open)
  t.goto(50.5, 13.6)
  t.clear()
  t.advance(sec(1.2))
  assert.equal(t.last('scare').id, 'zhou')
  assert.deepEqual(voices(t), ['ph_zhoushu'])
  assert.ok(g.sheltered(), '广播室里它们进不来')
  assert.equal(g.zhou.state, 'sit')
  // 子弹不会落在他身上
  g.damage(g.zhou, { zone: 'head', power: 9 })
  assert.equal(g.zhou.state, 'sit')
  // 工牌机：没说过话之前拔不动
  t.goto(41.6, 9)
  t.advance(sec(4), { interactHeld: true })
  assert.equal(g.stage, 5)
  t.clear()
  t.use('zhou', [48.4, 7.8])
  // 他说着话的时候不再跳「和周叔说话」的提示，按了也不会从头再说一遍
  t.advance(1, { interactPressed: true }, { fx: -Math.sin(t.p.yaw), fz: -Math.cos(t.p.yaw), cos: 0.6 })
  assert.equal(g.prompt, null)
  t.advance(sec(22) - 1)
  assert.deepEqual(voices(t), ['ch3_zhou_1', 'ph_take_you_out', 'ch3_zhou_2', 'ch3_zhou_why', 'ch3_zhou_machine'])
  assert.equal(g.stage, 5)
  t.advance(sec(1))
  assert.equal(g.stage, 6)
  assert.equal(g.objectiveTarget(), 'punch')
  for (const id of ['script', 'tally']) {
    const n = g.thing(id)
    t.use(id, [n.x - 1.1, n.z])
  }
  // 拔工牌：店长成了「顾客」，站到前厅等；进阶段就是战前的存档
  t.goto(41.6, 9)
  t.clear()
  t.advance(sec(3.1), { interactHeld: true })
  assert.equal(g.stage, 7)
  assert.ok(g.has('mbadge'))
  const m = g.manager
  assert.ok(m.boss && m.state === 'wait' && m.hp === BOSS.HP && m.phase === 1)
  assert.equal(g.roomAt(m.x, m.z), 'V')
  assert.ok(types(t).includes('checkpoint'))
  assert.equal(t.last('voice').id, 'ch3_zhou_read')
  assert.ok(g.objective().includes('准备好'))
  // 他先站到广播室门外朝里看（进不来）：从工牌机那边一回头就能看见
  t.advance(sec(8))
  assert.ok(dist(m, { x: BOSS.DOOR[0], z: BOSS.DOOR[1] }) < 0.6 && !m.invited, '他先站在门外')
  assert.equal(g.roomAt(m.x, m.z), 'V')
  assert.ok(g.canSee(50.2, 10.5, m.x, m.z), '从屋里隔着门看得见他')
  t.goto(50.2, 10.5, [m.x, m.z])
  t.clear()
  t.advance(4)
  assert.equal(t.last('scare')?.id, 'door')
  // 她走近门口，他才让到前厅中间去等
  t.goto(50.5, 12)
  t.advance(sec(5))
  assert.ok(m.invited && dist(m, { x: BOSS.WAIT[0], z: BOSS.WAIT[1] }) < 0.6, '他走到前厅中间站定')
  assert.ok(!g.c3.fight, '人还在广播室里，战斗不开始')
  // 读档回来（战前存档在拔工牌那一下）：还是先到门外
  const again = new Game(ch, { save: JSON.parse(JSON.stringify(g.snapshot())) })
  assert.ok(again.manager.boss && again.manager.state === 'wait' && !again.manager.invited)
}

// ---------- 店长战 ----------
const boss = () => {
  const t = fresh(7)
  const { game: g } = t
  g.god = true
  t.goto(50.5, 16.6, [47, 22])
  t.advance(2)
  return t
}
const ring = (t, id = 'bellE') => {
  const b = t.game.thing(id)
  t.use(id, [b.x + (b.x < 41 ? 0.9 : b.x > 53 ? -0.9 : 0), b.z - (b.z > 30 ? 0.9 : 0)])
}
{
  const t = boss()
  const { game: g, p } = t
  const m = g.manager
  const c = g.c3
  assert.ok(c.fight && m.state === 'walk')
  assert.equal(t.count('bossStart'), 1)
  for (const id of ['VS', 'RV']) assert.ok(!g.doors[id].open && g.doors[id].locked, id + ' 关死了')
  t.use('VS', [50.5, 15.9])
  assert.ok(t.last('locked').text.includes('周叔'))
  assert.equal(ch.hud(g).kind, 'hint', '第一次按铃之前有提示')
  // 战斗里不让存档
  t.clear()
  t.use('clockV', [47.6, 16.4])
  assert.equal(t.count('saved'), 0)
  // 走着的时候：子弹只算一半；攒够了会硬直，而且越来越难打停
  Object.assign(m, { x: 42, z: 29, state: 'walk' })
  g.damage(m, { zone: 'body', power: 1 })
  assert.equal(m.hp, BOSS.HP - 0.5)
  for (let i = 0; i < 3; i++) g.damage(m, { zone: 'body', power: 1 })
  assert.equal(m.state, 'stagger')
  assert.equal(m.need, 5.5)
  g.damage(m, { zone: 'body', power: 1 })
  assert.equal(m.hp, BOSS.HP - 2 - 1.5, '硬直的时候一枪算一枪半')
  t.advance(sec(2.5))
  assert.equal(m.state, 'walk')

  // 按铃：周叔念「停止走动」，他定住，伤害翻倍，头再乘一倍半
  Object.assign(m, { x: 42, z: 29, state: 'walk' })
  ring(t)
  assert.deepEqual([g.dir.kind, g.dir.src, g.dir.len], ['stop', 'zhou', STOP_LEN[1]])
  assert.equal(t.count('bell'), 1)
  assert.equal(ch.hud(g).kind, 'warn')
  // 周叔开口到念完的那两秒：他听见了，脚步慢下来（不然按了铃还是先挨一下）
  const far = dist(m, p)
  land(t)
  assert.ok(far - dist(m, p) < 2.3 * BOSS.PACE[1] * BOSS.CALLED + 0.1 && far - dist(m, p) > 0.8, '铃响以后他只挪了 ' + (far - dist(m, p)))
  t.advance(2)
  assert.equal(m.state, 'frozen')
  assert.equal(t.count('managerFrozen'), 1)
  const at = [m.x, m.z]
  t.advance(sec(1))
  assert.deepEqual([m.x, m.z], at, '他一步也不动')
  let hp = m.hp
  g.damage(m, { zone: 'body', power: 1 })
  assert.equal(m.hp, hp - 2)
  g.damage(m, { zone: 'head', power: 1 })
  assert.equal(m.hp, hp - 5)
  assert.equal(KINDS.manager.kickable(m), '趁他不动踢击')
  // 同一只铃要等复位；别的铃也得隔一会儿
  t.advance(sec(STOP_LEN[1]))
  assert.ok(!g.dir && m.state === 'walk')
  assert.equal(t.count('managerFree'), 1)
  t.clear()
  Object.assign(m, { x: 42, z: 29, state: 'walk' })
  ring(t)
  assert.ok(!g.dir && t.count('bellDead') === 1, '同一只铃还没复位')
  ring(t, 'bellS')
  assert.ok(!g.dir && t.count('bellDead') === 2, '两次按铃之间有间隔')
  t.advance(sec(BELL_GAP + 0.1))
  Object.assign(m, { x: 42, z: 17, state: 'walk' })
  ring(t, 'bellS')
  assert.ok(g.dir && c.bells.bellS > BELL_CD - 0.1 && c.bells.bellE > 0)
  // 她自己动了：那一句当场作废，他跟着松开
  land(t)
  t.advance(2)
  assert.equal(m.state, 'frozen')
  t.clear()
  t.advance(sec(0.5), { mx: 1 })
  assert.equal(t.count('violation'), 1)
  assert.equal(t.last('directive').phase, 'broken')
  t.advance(2)
  assert.equal(m.state, 'walk')

  // 阶段：一轮打不穿两个阶段，多出来的伤害不算
  Object.assign(m, { x: 42, z: 17, state: 'walk' })
  t.clear()
  g.damage(m, { zone: 'head', power: 80 })
  assert.deepEqual([m.hp, m.phase, m.state], [BOSS.P2, 2, 'stagger'])
  assert.equal(t.last('managerPhase').phase, 2)
  assert.equal(m.need, 4)
  // 换阶段后百货插播「闭上眼睛」：这几秒他靠听的
  t.advance(sec(2.3))
  assert.deepEqual([g.dir.kind, g.dir.src], ['eyes', 'store'])
  t.advance(1, { lightPressed: true })
  land(t)
  assert.equal(g.power, false)
  Object.assign(m, { x: 42, z: 17, state: 'walk', tx: 42, tz: 28 })
  t.goto(52, 20)
  t.advance(sec(2))
  assert.ok(m.z > 20 && Math.abs(m.x - 42) < 1, '他朝最后见到她的地方摸过去，不是朝她')
  // 枪声会把他引过来
  g.noise(p.x, p.z, 18, 'shot')
  assert.deepEqual([m.tx, m.tz], [p.x, p.z])
  // 熄灯还亮着手电：他直接压低身子冲过来
  Object.assign(m, { x: 42, z: 20, state: 'walk', chargeCd: 9 })
  t.clear()
  t.advance(1, { lightPressed: true })
  t.advance(sec(0.7))
  assert.equal(t.count('violation'), 1)
  assert.ok(m.state === 'windup' && t.count('managerWindup') === 1)
  endDirective(g, 'cut')

  // 隔着柱子看不见她：不会起冲撞
  Object.assign(m, { x: 43.8, z: 17, yaw: Math.PI, state: 'walk', chargeCd: 0 })
  t.goto(43.8, 29.4)
  t.clear()
  t.advance(2)
  assert.equal(m.state, 'walk')
  assert.equal(t.count('managerWindup'), 0)
}
{
  // 没有遮挡的直线冲撞：躲不开就挨一下；横着走开就撞不到
  const t = boss()
  const { game: g, p } = t
  const m = g.manager
  g.god = false
  Object.assign(m, { phase: 2, hp: BOSS.P2, pace: BOSS.PACE[2], x: 41.5, z: 28.8, state: 'walk', chargeCd: 0 })
  t.goto(52.5, 28.8)
  t.advance(2)
  assert.equal(m.state, 'windup')
  t.advance(sec(BOSS.WINDUP))
  assert.equal(m.state, 'charge')
  assert.equal(t.count('managerCharge'), 1)
  t.advance(sec(1.2))
  assert.ok(p.hp < 100 && t.count('hurt') === 1, '站着不动会被撞到')
  assert.ok(['recover', 'crash', 'walk', 'swing'].includes(m.state))
  // 横着走开：他一头撞在墙上
  p.hp = 100
  p.invuln = 0
  Object.assign(m, { x: 44.5, z: 28.8, state: 'walk', chargeCd: 0, t: 0 })
  t.goto(52.5, 28.8, [52.5, 17])
  t.clear()
  t.advance(2)
  assert.equal(m.state, 'windup')
  t.advance(sec(BOSS.WINDUP + 1.3), { mz: 1 })
  assert.equal(t.count('hurt'), 0, '读招以后走开就撞不到')
  assert.equal(t.count('managerCrash'), 1)
  assert.equal(m.state, 'crash')
  assert.equal(KINDS.manager.kickable(m), '趁他不动踢击')
  let hp = m.hp
  g.damage(m, { zone: 'body', power: 2 })
  assert.equal(m.hp, hp - 3, '撞晕的时候一枪算一枪半')
  t.advance(sec(2.9))
  assert.equal(m.state, 'walk')
  // 柱子同样能让他撞晕
  Object.assign(m, { x: 43.8, z: 17, state: 'walk', chargeCd: 0, lx: 0, lz: 1 })
  m.state = 'charge'
  m.t = 0
  t.goto(52, 17)
  t.clear()
  t.advance(sec(0.4))
  assert.ok(t.count('managerCrash') === 1 && m.z < 19.5, '撞在柱子上')

  // 最后阶段：广播只能定住他一小会儿
  g.god = true
  Object.assign(m, { x: 42, z: 29, state: 'walk', t: 0 })
  g.c3.bellCd = 0
  t.clear()
  g.damage(m, { zone: 'head', power: 80 })
  assert.deepEqual([m.hp, m.phase], [BOSS.P3, 3])
  assert.ok(voices(t).includes('ch3_zhou_tired'))
  g.c3.eyesIn = 0
  t.advance(sec(2.5))
  Object.assign(m, { x: 42, z: 29, state: 'walk', chargeCd: 9 })
  ring(t)
  assert.equal(g.dir.len, STOP_LEN[3])
  land(t)
  t.advance(2)
  assert.equal(m.state, 'frozen')
  t.clear()
  t.advance(sec(BOSS.HOLD[3] + 0.05))
  assert.equal(m.state, 'walk', '他自己挣开了')
  assert.ok(t.last('managerFree').early)
  // 周叔那一句跟着收掉：横幅不再挂着「停止走动」，她马上迈步也不算违反
  assert.equal(g.dir, null)
  assert.equal(t.last('directive').phase, 'cut')
  t.advance(sec(0.6), { mz: 1 })
  assert.equal(t.count('violation'), 0)

  // 打空：只弹一次的补给
  assert.ok(!g.thingActive(g.thing('ammoV2')))
  for (const w of Object.values(p.weapons)) w.mag = 0
  p.ammo = { pistol: 0, shell: 0 }
  t.advance(sec(0.5), { aim: true })
  g.shoot(p.x, 1.4, p.z, 1, 0, 0)
  assert.ok(g.flags.dry && g.thingActive(g.thing('ammoV2')))
  assert.equal(t.last('scare').id, 'drawer')
  // 扣一下空枪（举稳了才扣得动）
  const click = () => {
    Object.assign(m, { x: 42, z: 17, state: 'walk' })
    t.clear()
    t.advance(sec(0.7), { aim: true })
    g.shoot(p.x, 1.4, p.z, 1, 0, 0)
    assert.equal(t.count('dry'), 1)
    return t.count('scare')
  }
  assert.equal(click(), 0, '抽屉里那盒还在：不会再弹')
  // 拿走以后又打空：隔 DRY_CD 秒再弹一盒，不会因为没子弹卡死在这一战
  t.use('ammoV2', [48.2, 29.5])
  assert.ok(p.ammo.pistol === 10 && !g.thingActive(g.thing('ammoV2')))
  p.ammo.pistol = 0
  assert.equal(click(), 0, '刚弹过，要等一阵')
  t.advance(sec(DRY_CD))
  assert.equal(click(), 1)
  assert.ok(t.last('scare').id === 'drawer' && g.thingActive(g.thing('ammoV2')))
  // 撞晕、硬直、定住的时候踢一脚也掉血：没子弹也磨得动
  Object.assign(m, { x: 46, z: 24, state: 'crash', t: 0 })
  let left = m.hp
  KINDS.manager.kicked(g, m)
  assert.equal(m.hp, left - BOSS.KICK)

  // 跪下 → 踢倒 → 碎
  Object.assign(m, { x: 46, z: 24, state: 'walk' })
  t.clear()
  g.damage(m, { zone: 'head', power: 80 })
  assert.deepEqual([m.hp, m.state], [0, 'kneel'])
  assert.equal(t.count('managerKneel'), 1)
  assert.ok(!KINDS.manager.chasing(m))
  // 定住的时候被打跪：那一句当场收走，她走过去不算违反
  m.state = 'walk'
  m.hp = 1
  announce(g, 'stop', 9, 'zhou')
  land(t)
  Object.assign(m, { x: 46, z: 24 })
  g.damage(m, { zone: 'body', power: 5 })
  assert.ok(m.state === 'kneel' && !g.dir && g.power)
  assert.equal(t.count('managerKneel'), 2)
  assert.ok(g.objective().includes('踢倒'))
  g.damage(m, { zone: 'head', power: 80 })
  assert.equal(m.state, 'kneel', '跪下以后子弹没用，得走过去')
  t.advance(sec(5))
  assert.equal(m.state, 'kneel')
  ring(t, 'bellW')
  assert.ok(!g.dir, '他跪着的时候不用再按铃')
  t.goto(46, 25.6, [46, 24])
  t.advance(2, idle, watching)
  assert.deepEqual([g.prompt.kind, g.prompt.label], ['kick', '踢倒店长'])
  t.advance(1, { interactPressed: true })
  t.advance(sec(0.7))
  assert.equal(m.state, 'dead')
  assert.ok(t.count('shatter') === 1 && t.count('managerDown') === 1)
  assert.equal(g.stage, 8)
  assert.ok(!g.c3.fight && g.power)
  for (const id of ['VS', 'RV']) assert.ok(g.doors[id].open && !g.doors[id].locked && g.doors[id].lock === ch.doors[id].lock, id + ' 重新打开')
  // 读档：店长已经不在了，门开着
  const again = new Game(ch, { save: JSON.parse(JSON.stringify(g.snapshot())) })
  assert.ok(again.stage === 8 && again.manager.state === 'dead' && again.doors.VS.open)
}
// 按了铃以后贴着脸也不再挨新的一下；贴着门口开打，他先顿一拍
{
  const t = boss()
  const { game: g, p } = t
  const m = g.manager
  g.god = false
  ring(t)
  Object.assign(m, { x: p.x - 1.2, z: p.z, state: 'walk', t: 0 })
  t.clear()
  land(t)
  assert.equal(t.count('stalkerSwing'), 0, '周叔念着的时候他不抬手')
  assert.equal(p.hp, 100)
  t.advance(2)
  assert.equal(m.state, 'frozen')
}
{
  const t = fresh(7)
  const { game: g, p } = t
  const m = g.manager
  Object.assign(m, { x: BOSS.DOOR[0], z: BOSS.DOOR[1], invited: false })
  t.goto(50.5, 16.6, [m.x, m.z])
  t.advance(2)
  assert.ok(g.c3.fight && m.state === 'recover', '他还堵在门口：开场先顿一拍')
  t.advance(sec(1.4))
  assert.ok(m.state === 'recover' && p.hp === 100)
  t.advance(sec(0.5))
  assert.ok(['walk', 'swing'].includes(m.state), '顿完才动手')
}
// 战前存档读回来：店长重新站到前厅等，战斗从头开始
{
  const t = fresh(6)
  const { game: g } = t
  t.goto(41.6, 9)
  t.advance(sec(3.1), { interactHeld: true })
  const save = JSON.parse(JSON.stringify(g.snapshot()))
  assert.equal(save.stage, 7)
  t.goto(50.5, 16.6)
  t.advance(2)
  assert.ok(g.c3.fight)
  g.damage(g.manager, { zone: 'head', power: 80 })
  g.reset(save)
  const m = g.manager
  assert.ok(!g.c3.fight && m.boss && m.state === 'wait' && m.hp === BOSS.HP && m.phase === 1)
  assert.ok(g.doors.VS.open && g.roomAt(g.p.x, g.p.z) === 'S')
  assert.equal(g.dir, null)
}

// ---------- 收尾平衡：一次违规一笔账、模特的步子、围观的一圈、店长战分段存档 ----------
{
  const { HUNT_RULE, WATCH } = ch.tune
  assert.deepEqual(HUNT_RULE, { SWING: 34, LOSE: 2.5 })
  assert.ok(ch.things.find((x) => x.id === 'shellV').label.includes('8'), '前厅那盒霰弹是八发')
  // 回廊里叫停时还走，然后站着让他追上
  const caught = (rank) => {
    const t = fresh(4)
    const { game: g } = t
    // 只量店长这一笔：顾客站着，回廊里的空壳先拿掉
    for (const e of g.enemies) {
      if (e.kind.startsWith('shopper')) e.state = 'still'
      else if (e.kind === 'hollow') e.state = 'dead'
    }
    g.rank = rank
    t.goto(4, 15)
    announce(g, 'stop', 5)
    land(t)
    t.advance(sec(0.6), { mz: 1 })
    assert.equal(g.manager.mode, 'hunt')
    return t
  }
  for (const rank of [5, 10]) {
    const t = caught(rank)
    const { game: g, p } = t
    const m = g.manager
    for (let i = 0; i < sec(40) && !t.count('managerBack'); i++) t.advance(1)
    const hurts = g.events.filter((ev) => ev.type === 'hurt')
    assert.equal(hurts.length, 1, '一次违规只挨一下')
    assert.ok(hurts[0].dmg >= 30 && hurts[0].dmg <= 45, `评级 ${rank}：这一下掉 ${hurts[0].dmg}`)
    assert.equal(p.hp, 100 - hurts[0].dmg)
    assert.deepEqual([m.state, m.mode], ['dormant', 'post'], '挥中以后自己回台上，不在身边接着抡')
    assert.equal(t.count('managerBack'), 1)
  }
  {
    // 被他看见以后躲到他看不见的地方：LOSE 秒就不找了
    const t = caught(5)
    const { game: g, p } = t
    const m = g.manager
    g.god = true
    while (!(m.state === 'walk' && m.found)) t.advance(1)
    assert.ok(ch.hud(g).text.includes('躲到他看不见的地方'), '提示条写着怎么甩掉他')
    const see = g.canSee
    g.canSee = (ax, az, bx, bz) => !((ax === m.x && az === m.z) || (bx === m.x && bz === m.z)) && see.call(g, ax, az, bx, bz)
    t.advance(sec(HUNT_RULE.LOSE - 0.2))
    assert.deepEqual([m.state, m.mode], ['walk', 'hunt'], '还差一点：他还在找')
    t.advance(sec(0.3))
    assert.equal(m.state, 'return')
    g.canSee = see
    assert.ok(m.huntT > 1, '不是追够了时间才回去的')
    assert.equal(p.hp, 100)
  }
  {
    // 还没看见过她就不算跟丢：在他看不见的拐角违规，他得真的走过来
    const t = caught(5)
    const { game: g } = t
    const m = g.manager
    g.god = true
    const see = g.canSee
    g.canSee = () => false
    while (m.state !== 'walk') t.advance(1)
    t.advance(sec(HUNT_RULE.LOSE + 1))
    assert.deepEqual([m.state, m.mode, !!m.found], ['walk', 'hunt', false])
    g.canSee = see
  }

  // 模特的步子跟着评级走：评级 1 比评级 5 慢一成左右
  const creep = (rank) => {
    const t = fresh(2)
    const { game: g, p } = t
    const k = g.enemy('k4')
    for (const e of g.enemies) if (e !== k && KINDS[e.kind].crowd) e.state = 'still'
    g.rank = rank
    Object.assign(k, { x: 17, z: 9.8, cd: 0 })
    t.goto(25, 9.8)
    const d0 = dist(k, p)
    t.advance(60)
    return d0 - dist(k, p)
  }
  const [slow, mid] = [creep(1), creep(5)]
  assert.ok(Math.abs(slow / mid - (0.88 + 0.024) / (0.88 + 5 * 0.024)) < 0.02, `评级 1 / 评级 5 的步子 ${(slow / mid).toFixed(3)}`)
}
{
  // 围观的一圈：第二阶段贴墙站，第三阶段往里收一步再添几位；每个阶段只摆一次
  const { WATCH } = ch.tune
  const t = boss()
  const { game: g, p } = t
  const m = g.manager
  const ws = g.enemies.filter((e) => e.kind === 'onlooker')
  assert.equal(ws.length, WATCH.RING.length + WATCH.MORE.length)
  assert.ok(ws.every((e) => e.state === 'hidden'), '开打的时候前厅里只有他')
  assert.equal(KINDS.onlooker.threat(), 0, '围观的不算追兵：不触发追逐配乐')
  // 走完整的流程：打进第二阶段 → 存一次 → 插播「闭上眼睛」→ 灯亮回来的那一刻人已经站好了
  t.goto(47, 23)
  Object.assign(m, { x: 42, z: 17, state: 'walk' })
  t.clear()
  g.damage(m, { zone: 'head', power: 80 })
  assert.equal(m.phase, 2)
  assert.deepEqual([t.count('checkpoint'), g.flags.bossPhase], [1, 2], '打进新阶段存一次')
  const snap2 = JSON.parse(JSON.stringify(g.snapshot()))
  t.advance(sec(2.3))
  t.advance(1, { lightPressed: true })
  land(t)
  assert.ok(ws.every((e) => e.state === 'hidden'), '熄着灯的时候还没人')
  while (g.dir) t.advance(1)
  assert.deepEqual([t.last('onlookers').phase, t.last('onlookers').n], [2, WATCH.RING.length])
  const ring2 = ws.slice(0, WATCH.RING.length)
  assert.deepEqual(ring2.map((e) => [e.x, e.z]), WATCH.RING)
  assert.ok(ring2.every((e) => e.state === 'still') && ws.slice(WATCH.RING.length).every((e) => e.state === 'hidden'))
  // 三只铃的站位和广播室门口都没被堵
  for (const id of ['bellE', 'bellS', 'bellW'].filter((x) => g.thing(x))) {
    const b = g.thing(id)
    assert.ok(ws.every((e) => e.state === 'hidden' || Math.hypot(e.x - b.x, e.z - b.z) > 1.6), id + ' 跟前没站人')
  }
  // 被看着不动也不伸手；背对着在跟前待满 HOLD 秒才挨一下，擦身而过不算
  const w = ring2[0]
  g.god = false
  p.hp = 100
  Object.assign(m, { x: 52, z: 29, state: 'stagger', t: -30 })
  t.goto(w.x + 0.7, w.z, [w.x, w.z])
  t.clear()
  t.advance(sec(2), idle, { fx: -1, fz: 0, cos: 0.62 })
  assert.equal(p.hp, 100, '看着它：不伸手')
  w.cd = 0
  t.advance(sec(WATCH.HOLD - 0.15))
  assert.equal(p.hp, 100, '背过身的头半秒：只听见关节响')
  assert.ok(t.count('creak') >= 1)
  t.advance(sec(0.3))
  assert.equal(t.count('grab'), 1)
  assert.equal(t.last('hurt').kind, 'onlooker')
  assert.ok(p.hp < 100 && p.hp >= 100 - Math.round(WATCH.GRAB * 1.3), '伸手一下 ' + (100 - p.hp))
  g.god = true
  // 打得碎
  const hp0 = ring2[1].hp
  for (let i = 0; i < 8 && ring2[1].state !== 'dead'; i++) g.damage(ring2[1], { zone: 'head', power: 1 })
  assert.equal(ring2[1].state, 'dead', '几枪打得碎（初始 ' + hp0 + '）')
  // 同一个阶段不重摆；第三阶段：活着的往厅心迈 STEP，碎了的不回来，墙边再添 MORE
  assert.equal(ch.tune.WATCH && t.count('onlookers'), 0)
  t.goto(47, 23)
  Object.assign(m, { x: 42, z: 17, state: 'walk', t: 0 })
  g.damage(m, { zone: 'head', power: 80 })
  assert.deepEqual([m.phase, g.flags.bossPhase], [3, 3])
  t.advance(sec(2.3))
  t.advance(1, { lightPressed: true })
  land(t)
  while (g.dir) t.advance(1)
  assert.equal(t.last('onlookers').phase, 3)
  const inward = (i) => Math.hypot(WATCH.RING[i][0] - WATCH.CENTER[0], WATCH.RING[i][1] - WATCH.CENTER[1]) - Math.hypot(ring2[i].x - WATCH.CENTER[0], ring2[i].z - WATCH.CENTER[1])
  for (const i of [0, 2, 3, 4, 5]) assert.ok(Math.abs(inward(i) - WATCH.STEP) < 1e-6, '第 ' + i + ' 位往里迈了一步')
  assert.equal(ring2[1].state, 'dead')
  assert.ok(ws.slice(WATCH.RING.length).every((e) => e.state === 'still'))
  // 灯亮回来时离她太近的位置空着：不在脸上变出人来
  {
    const t2 = boss()
    const g2 = t2.game
    g2.manager.phase = 2
    const [x, z] = WATCH.RING[0]
    t2.goto(x + WATCH.CLEAR - 0.3, z)
    const { stageOnlookers } = await import('../src/chapters/ch3/kinds.js')
    assert.equal(stageOnlookers(g2, 2), WATCH.RING.length - 1)
    assert.equal(g2.enemy('w1').state, 'hidden')
    assert.equal(stageOnlookers(g2, 2), 0, '同一个阶段只摆一次')
  }
  // 冲撞的路上撞到围观的：撞碎，不减速
  {
    const t2 = boss()
    const g2 = t2.game
    const m2 = g2.manager
    Object.assign(m2, { phase: 2, hp: BOSS.P2, pace: BOSS.PACE[2], x: 41.5, z: 28.8, state: 'walk', chargeCd: 0 })
    Object.assign(g2.enemy('w1'), { x: 46, z: 28.8, state: 'still' })
    t2.goto(52.5, 28.8)
    t2.advance(2)
    assert.equal(m2.state, 'windup')
    t2.advance(sec(BOSS.WINDUP + 1.2))
    assert.equal(g2.enemy('w1').state, 'dead')
    assert.equal(t2.count('shatter'), 1)
  }

  // 第二阶段的存档读回来：从第二阶段开头接着打，围观的已经站好，铃和门照旧
  const again = drive(new Game(ch, { save: snap2 }))
  const g3 = again.game
  const m3 = g3.manager
  assert.deepEqual([g3.stage, m3.boss, m3.phase, m3.hp, m3.pace, m3.holdLen], [7, true, 2, BOSS.P2, BOSS.PACE[2], BOSS.HOLD[2]])
  g3.god = true
  again.advance(2)
  assert.ok(g3.c3.fight, '人就在前厅里：读回来直接接着打')
  assert.equal(again.count('bossStart'), 1)
  const placed = g3.enemies.filter((e) => e.kind === 'onlooker' && e.state === 'still')
  assert.ok(placed.length >= WATCH.RING.length - 1 && placed.every((e) => dist(e, g3.p) > WATCH.CLEAR))
  for (const id of ['VS', 'RV']) assert.ok(!g3.doors[id].open && g3.doors[id].locked)
  // 没打进第二阶段的存档还是从头打
  const first = new Game(ch, { save: JSON.parse(JSON.stringify(fresh(7).game.snapshot())) })
  assert.deepEqual([first.manager.phase, first.manager.hp], [1, BOSS.HP])
  assert.equal(BOSS.KICK, 4)

  // 打空了还扣扳机：店长战里归前厅的抽屉管，衣袋里那几发不重复给；别处照常摸得出来
  const dry = (d) => {
    const q = d.p
    for (const w of Object.values(q.weapons)) w.mag = 0
    q.ammo = { pistol: 0, shell: 0 }
    d.advance(sec(0.5), { aim: true })
    d.clear()
    d.game.shoot(q.x, 1.4, q.z, 1, 0, 0)
    return [q.ammo.pistol, d.game.events.some((ev) => ev.type === 'pickup' && ev.id === 'pocket'), !!d.game.flags.dry]
  }
  assert.deepEqual(dry(boss()), [0, false, true])
  assert.deepEqual(dry(fresh(4)), [CFG.DRY_ROUNDS, true, false])
}

// ---------- 存读档与调试跳转：每个阶段都能接着跑 ----------
for (let s = 0; s <= 8; s++) {
  const t = fresh(s)
  const { game: g } = t
  assert.equal(g.stage, s)
  assert.ok(g.objective(), '阶段 ' + s + ' 有目标文字')
  const snap = JSON.parse(JSON.stringify(g.snapshot()))
  const again = new Game(ch, { save: snap })
  assert.deepEqual([again.stage, again.has('pass'), again.has('badge'), again.power], [s, s >= 2, true, true])
  assert.deepEqual(Object.keys(again.doors).filter((k) => again.doors[k].open), Object.keys(g.doors).filter((k) => g.doors[k].open))
  for (const d of [t, drive(again)]) {
    d.game.god = true
    d.advance(sec(4), { mz: 1 })
    d.advance(sec(2), { mz: -1, mx: 1, aim: true })
  }
  assert.deepEqual(
    again.enemies.filter((e) => KINDS[e.kind].crowd).map((e) => e.state === 'hunt'),
    g.enemies.filter((e) => KINDS[e.kind].crowd).map((e) => e.state === 'hunt'), '阶段 ' + s + ' 读档后模特的醒睡一致')
}
// 检查点落在「闭上眼睛」里：读回来灯是亮的
{
  const t = fresh(3)
  announce(t.game, 'eyes', 9)
  land(t)
  const snap = JSON.parse(JSON.stringify(t.game.snapshot()))
  assert.equal(snap.power, false)
  assert.equal(new Game(ch, { save: snap }).power, true)
}

// ---------- 两个结局 ----------
{
  const t = fresh(8)
  const { game: g, p } = t
  t.advance(sec(1.5))
  assert.ok(voices(t).includes('ch3_zhou_3'), '回到广播室，老周说了开关在哪')
  assert.ok(g.thingActive(g.thing('cut')) && g.thingActive(g.thing('mic')))
  assert.ok(dist(g.thing('cut'), g.thing('mic')) > 3.2, '两个选择隔得够远，不会同时按到')
  t.goto(45, 7.2, [45, 6])
  t.advance(2)
  // 走到跟前她各看一眼：只说眼前有什么
  assert.ok(g.events.some((ev) => ev.type === 'say' && ev.text.includes('闸把')) && !g.events.some((ev) => ev.type === 'say' && ev.text.includes('稿子')))
  t.advance(sec(1.5), { interactHeld: true })
  t.advance(sec(3))
  assert.ok(!g.c3.end && !g.ended, '松手就不算选')
  t.clear()
  t.advance(sec(2.7), { interactHeld: true })
  assert.deepEqual(t.last('ending'), { type: 'ending', ending: 'A' })
  assert.equal(g.flags.ending, 'A')
  assert.equal(g.power, false, '关掉广播：整层的灯跟着灭')
  t.advance(2)
  assert.equal(g.prompt, null, '演出里不再跳出互动提示')
  assert.equal(g.zhou.state, 'rest')
  const at = [p.x, p.z]
  t.advance(sec(8), { mz: 1, interactHeld: true })
  assert.deepEqual([p.x, p.z], at, '演出期间人站在原地')
  assert.deepEqual(voices(t), ['endA_time', 'endA_zhou'])
  assert.ok(!g.ended)
  t.advance(sec(3), { mz: 1 })
  assert.deepEqual([p.x, p.z], at)
  assert.deepEqual(t.last('chapterEnd'), { type: 'chapterEnd', chapter: 'ch3', next: null, ending: 'A' })
  t.advance(sec(2))
  assert.equal(t.count('chapterEnd'), 1)
  assert.equal(ch.results(g, 'A').title, '21:18')
  assert.ok(ch.epilogue(g, 'A').some((l) => l[2] === 'endA_zhou_2'))
}
{
  const t = fresh(8)
  const { game: g } = t
  const z = g.zhou
  // 提示出现的距离就按得动（试玩时站在一米五开外：有提示，按住却没反应）
  t.advance(sec(1.5))
  t.goto(48.97, 7.33, [49, 5.8])
  t.advance(2, idle, { fx: 0, fz: -1, cos: 0.6 })
  assert.equal(g.prompt?.id, 'mic')
  assert.ok(g.events.some((ev) => ev.type === 'say' && ev.text.includes('稿子')))
  t.clear()
  t.advance(sec(2.7), { interactHeld: true })
  assert.equal(t.last('ending').ending, 'B')
  assert.ok(g.power, '替他念完：灯还亮着，百货照常营业')
  t.advance(sec(4))
  assert.equal(z.state, 'leave')
  t.advance(sec(7))
  assert.ok(g.roomAt(z.x, z.z) === 'V' || z.z > 12, '他自己走出去了')
  assert.deepEqual(voices(t), ['endB_zhou', 'endB_pa_phoebe'])
  t.advance(sec(1.5))
  assert.deepEqual(t.last('chapterEnd'), { type: 'chapterEnd', chapter: 'ch3', next: null, ending: 'B' })
  assert.equal(ch.results(g, 'B').title, '21:17')
  assert.ok(ch.epilogue(g, 'B').some((l) => l[2] === 'endB_pa_phoebe_2'))
}

console.log('ok · ch3 规则')

// ---------- 实际走一遍：两个结局 ----------
// 照着真实输入走完全章：只给方向、朝向、扳机和按键；广播叫停就停、叫闭眼就关手电。
// 不改坐标、血量、门或敌人。固定随机数，免得不同机器走出另一场战斗。
// rebel：故意违规的那一遍——每种指令在每个场合各犯一次（办公区 / 人事部的两次教学、回廊的叫停和闭眼、
// 店长战里周叔的叫停和百货插播的闭眼），犯完就老实照做，看罚得清不清楚、还能不能通关。
function playthrough(ending, seed0, rebel = false) {
  const random = Math.random
  let seed = seed0
  Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  try {
    const game = new Game(ch)
    const p = game.p
    const count = {}
    const marks = []
    const todo = new Set(rebel ? ['stop@O', 'eyes@P', 'stop@R', 'eyes@R', 'stop@V', 'eyes@V'] : [])
    const broke = []
    const where = () => game.c3.fight ? 'V' : game.roomAt(p.x, p.z)
    const dist = (e) => Math.hypot(e.x - p.x, e.z - p.z)
    const face = (x, z) => { p.yaw = Math.atan2(p.x - x, p.z - z) }
    const tick = (inp = {}) => {
      const d = game.dir
      const auto = {}
      // 「闭上眼睛」：念到这一句就关手电，说可以睁开了再打开
      // 这一条打算不听：闭眼时手电照开着；叫停时接着往前走，直到广播抓到为止
      const defy = !!d && todo.has(d.kind + '@' + where())
      const dark = !defy && !!d && d.kind === 'eyes' && (d.phase === 'on' || d.src !== 'store' || d.t > LEAD + 0.4)
      if ((p.lamp !== false) === dark) auto.lightPressed = true
      if (p.hp < 56 && p.bands > 0 && p.heal <= 0 && p.reload <= 0 && !inp.aim) auto.healPressed = true
      if (defy && d.kind === 'stop' && d.phase === 'on') Object.assign(auto, { mz: 1, aim: false, interactHeld: false })
      const at = where()
      game.step(dt, { ...idle, ...inp, ...auto }, { fx: -Math.sin(p.yaw), fz: -Math.cos(p.yaw), cos: 0.62 })
      for (const ev of game.events) {
        count[ev.type] = (count[ev.type] || 0) + 1
        if (ev.type === 'violation' && todo.delete(ev.kind + '@' + at)) broke.push(ev.kind + '@' + at)
      }
      game.events.length = 0
      assert.ok(!p.dead, `结局 ${ending}：在阶段 ${game.stage} 倒下（${game.time.toFixed(1)} 秒）`)
    }
    // 「停止走动」生效（或马上生效）：这时候不能迈步
    const pinned = () => {
      const d = game.dir
      return !!d && d.kind === 'stop' && (d.phase === 'on' || d.warn - d.t < 0.3)
    }
    // 朝 e 开火；瞄头。打空了换弹，这把没弹了换另一把
    const fireAt = (e, y) => {
      const W = WEAPONS[p.weapon]
      const other = game.weaponList().find((id) => id !== p.weapon && (p.weapons[id].mag > 0 || p.ammo[WEAPONS[id].ammo] > 0))
      face(e.x, e.z)
      if (p.mag === 0 && p.reserve === 0 && other) return tick({ weaponSlot: WEAPONS[other].slot })
      tick({ aim: true, reloadPressed: p.mag === 0 && p.reserve > 0 })
      const d = dist(e)
      if (p.aim >= 0.7 && p.fireCd <= 0 && p.mag > 0 && p.reload <= 0 && W) game.shoot(p.x, 1.4, p.z, (e.x - p.x) / d, (y - 1.4) / d, (e.z - p.z) / d)
    }
    const headOf = (e) => e.h * (KINDS[e.kind].low?.(e) ?? 1) - 0.14
    // 眼前要先处理的东西：醒着的空壳、贴到身边的模特
    const threat = () => {
      let best = null
      for (const e of game.enemies) {
        if (e.state === 'dead' || e.state === 'hidden') continue
        const d = dist(e)
        if (!game.canSee(p.x, p.z, e.x, e.z)) continue
        if (e.kind === 'hollow') {
          const awake = e.state !== 'dormant' || (e.wake === 'near' && d < 6)
          if (awake && d < 8 && (!best || d < dist(best))) best = e
        } else if (KINDS[e.kind].crowd && e.state === 'hunt' && d < 2.3 && (!best || best.kind !== 'hollow')) {
          if (!best || d < dist(best)) best = e
        }
      }
      return best
    }
    // 店长下台追人的那十几秒：什么都放下，朝离他远、又不扎进人堆和墙角的方向走；他近了才跑（体力要省着用）
    const flee = () => {
      const m = game.manager
      if (m.boss || m.mode !== 'hunt' || m.state === 'dormant' || m.state === 'return') return false
      let best = null
      let score = -Infinity
      for (let i = 0; i < 16; i++) {
        const a = i * Math.PI / 8
        const x = p.x + Math.sin(a) * 3
        const z = p.z + Math.cos(a) * 3
        if (x < 1 || x > 39 || z < 14 || z > 32 || !game.canSee(p.x, p.z, x, z)) continue
        let s = Math.hypot(x - m.x, z - m.z) - 0.2 * Math.hypot(x - 20, z - 23)
        for (const e of game.enemies) if (KINDS[e.kind].crowd && e.state !== 'dead' && Math.hypot(e.x - x, e.z - z) < 1.8) s -= 4
        if (s > score) {
          score = s
          best = [x, z]
        }
      }
      if (best) face(...best)
      tick({ mz: 1, sprint: dist(m) < 7 })
      return true
    }
    const guard = () => {
      if (flee()) return true
      const e = threat()
      if (!e) return false
      const prone = KINDS[e.kind].prone?.(e)
      fireAt(e, prone ? 0.22 : headOf(e))
      return true
    }
    // 站着不动的时候往哪看：把最近的、正在摸过来的模特框进视野
    const watch = () => {
      const hunters = game.enemies.filter((e) => KINDS[e.kind].crowd && e.state === 'hunt' && dist(e) < 10 && game.canSee(p.x, p.z, e.x, e.z))
      if (!hunters.length) return
      let best = null
      let score = -1
      for (const c of hunters) {
        const yaw = Math.atan2(p.x - c.x, p.z - c.z)
        const fx = -Math.sin(yaw)
        const fz = -Math.cos(yaw)
        let s = 0
        for (const e of hunters) {
          const d = dist(e)
          if (((e.x - p.x) * fx + (e.z - p.z) * fz) / d > 0.66) s += 1 / (d * d + 0.2)
        }
        if (s > score) {
          score = s
          best = yaw
        }
      }
      p.yaw = best
    }
    const stepTo = (x, z, o = {}) => {
      if (guard()) return
      if (pinned()) {
        watch()
        return tick()
      }
      const d = Math.hypot(x - p.x, z - p.z)
      face(x, z)
      tick({ mz: Math.min(1, d * 2), sprint: !o.walk && d > 1.7 })
    }
    const walk = (...points) => {
      for (const [x, z] of points) {
        let frames = 0
        while (!game.ended && Math.hypot(p.x - x, p.z - z) > 0.25) {
          stepTo(x, z)
          assert.ok(++frames < 4000, `结局 ${ending}：路线阻塞 ${[x, z]}（人在 ${p.x.toFixed(1)}, ${p.z.toFixed(1)}）`)
        }
      }
    }
    const target = (id) => {
      const t = game.thing(id) || game.doors[id]
      return [t.x ?? (t.axis === 'x' ? t.at : t.pos), t.z ?? (t.axis === 'z' ? t.at : t.pos)]
    }
    const inspect = (id) => {
      const [hx, hz] = [p.x, p.z]
      for (let i = 0; i < 2400; i++) {
        if (guard()) continue
        // 被追着跑开了：先回到原来站的地方
        if (Math.hypot(p.x - hx, p.z - hz) > 0.3) {
          stepTo(hx, hz)
          continue
        }
        face(...target(id))
        tick()
        if (game.prompt?.id !== id) continue
        return tick({ interactPressed: true })
      }
      assert.fail(`结局 ${ending}：在 ${p.x.toFixed(1)}, ${p.z.toFixed(1)} 够不到 ${id}`)
    }
    const hold = (id, done) => {
      let frames = 0
      const [hx, hz] = [p.x, p.z]
      while (!done()) {
        assert.ok(++frames < 6000, `结局 ${ending}：${id} 按不完（人在 ${p.x.toFixed(1)}, ${p.z.toFixed(1)}，${game.dir ? game.dir.kind + ' ' + game.dir.phase : '无指令'}，店长 ${game.manager.state}，进度 ${game.holds[id]?.v?.toFixed(2)}）`)
        if (guard()) continue
        if (Math.hypot(p.x - hx, p.z - hz) > 0.3) {
          stepTo(hx, hz)
          continue
        }
        watch()
        tick({ interactHeld: true })
      }
    }
    const wait = (cond, limit = 3600) => {
      for (let i = 0; !cond(); i++) {
        assert.ok(i < limit, `结局 ${ending}：等不到（阶段 ${game.stage}）`)
        if (guard()) continue
        watch()
        tick()
      }
    }
    const mark = (name) => marks.push([name, game.time])

    // ---- 货梯厅、办公区 ----
    walk([5, 1.7])
    inspect('notice')
    walk([8.8, 4.5])
    inspect('LO')
    walk([11.2, 4.5], [13.2, 2.8])
    inspect('ammoO')
    walk([16.4, 6.4])
    wait(() => count.directive >= 3)
    if (rebel) assert.deepEqual([broke.join(), count.scare >= 2, game.manager.state], ['stop@O', true, 'dormant'], '办公区的教学没照做：只是所有的头转了过来')
    else assert.equal(count.violation || 0, 0, '办公区的教学照做了')
    walk([17, 11.6])
    inspect('roster')
    walk([20, 12.1])
    inspect('OR')
    assert.equal(game.stage, 1)
    mark('办公区')
    // ---- 人事部 ----
    walk([24, 8], [29, 6.5])
    inspect('OP')
    walk([31.2, 6.5], [35.5, 4.5])
    inspect('form')
    walk([37, 4.5])
    inspect('phone')
    wait(() => game.c3.tapeT <= 0)
    walk([38.5, 5.4])
    inspect('line')
    walk([39, 2.2])
    inspect('bandP')
    walk([32.4, 2])
    inspect('shellP')
    walk([33.2, 10.6])
    inspect('cabinet')
    assert.ok(game.tryCode(CODE))
    inspect('pass')
    assert.equal(game.stage, 2)
    wait(() => game.flags.eyesTutDone)
    if (rebel) assert.ok(game.flags.hpUp && !game.flags.hpMoved && broke.includes('eyes@P'), '人事部的教学没照做：墙角那位站起来了')
    else assert.ok(game.flags.hpMoved, '人事部的教学照做了')
    wait(() => p.lamp !== false && !threat(), rebel ? 3000 : 1200)
    if (rebel) assert.equal(game.enemy('hP').state, 'dead', '站起来的那一位得自己打掉')
    mark('人事部')
    // ---- 回办公区，过闸机 ----
    walk([31.2, 6.5], [28.6, 6.5], [23, 10.5], [20, 12.1])
    inspect('OR')
    walk([20, 14.3])
    assert.equal(game.stage, 3)
    // ---- 回廊：去服务台登记 ----
    walk([16.8, 17.6], [12.4, 22], [6.6, 23.6], [4.9, 29.5])
    inspect('ledger')
    walk([2.7, 29.5])
    hold('reg', () => game.stage >= 4)
    mark('登记')
    // 故意违规的那一遍：回廊的「闭上眼睛」还没轮到的话，在这儿等到它来，睁着眼挨完点名再走
    if (rebel) wait(() => !todo.has('eyes@R') && !game.dir, 6000)
    walk([6.4, 24.2], [9.2, 25.4])
    inspect('shellR')
    walk([13, 21], [17.4, 20.7], [20, 20.6])
    inspect('ammoR')
    walk([25.6, 20.7], [33.4, 23], [33.4, 29.3], [32.3, 29.3])
    inspect('bandR')
    walk([33.6, 29], [35, 24], [38.6, 23], [41.6, 23])
    assert.equal(game.stage, 5)
    mark('回廊')
    // ---- 前厅、广播室 ----
    walk([44.7, 16.8])
    inspect('ammoV')
    inspect('shellV')
    walk([47.6, 16.5])
    inspect('clockV')
    walk([50.5, 16])
    inspect('VS')
    walk([50.5, 13.6], [48.3, 7.6])
    inspect('zhou')
    wait(() => game.stage >= 6)
    walk([51.4, 9.7])
    inspect('script')
    walk([51.4, 8.2])
    inspect('tally')
    walk([52.3, 13.3])
    inspect('bandS')
    walk([47, 12.4], [42.2, 12.6])
    inspect('ammoS')
    walk([41.7, 9])
    hold('punch', () => game.stage >= 7)
    assert.equal(count.checkpoint >= 7, true)
    mark('广播室')
    // ---- 店长战 ----
    walk([47, 11.5], [50.5, 13.6], [50.5, 16.8])
    assert.ok(game.c3.fight)
    fight()
    assert.equal(game.stage, 8)
    mark('店长')
    // ---- 结局 ----
    // 前厅里只有正中的十字走道一定不撞柱子：先回到走道上，再去门口
    if (![43.8, 50.2].some((x) => Math.abs(p.x - x) < 1)) walk([p.x, 23])
    walk([47, p.z], [47, 17], [50.5, 16.5], [50.5, 13.4])
    if (ending === 'A') {
      walk([46.4, 8.4], [45, 7.2])
      hold('cut', () => !!game.c3.end)
    } else {
      walk([49, 6.95])
      hold('mic', () => !!game.c3.end)
    }
    for (let i = 0; i < 900 && !game.ended; i++) tick()
    assert.ok(game.ended && count.chapterEnd === 1)
    assert.equal(game.flags.ending, ending)
    assert.equal(game.read.size, 7, '七份文档都读了')
    return { game, count, marks, broke }

    // 店长战：按铃 → 站定 → 趁他定住开枪；铃没复位就绕着柱子走；他压低身子就横着跑开
    function fight() {
      const m = game.manager
      const c = game.c3
      const STAND = { bellW: [41.3, 18.2], bellE: [52.7, 23], bellS: [47, 29.7] }
      const LOOP = [[42, 17.4], [52, 17.4], [52, 29], [42, 29], [47, 23]]
      const clear = (x, z) => {
        // 去 (x,z) 的直线不从他身边擦过
        const dx = x - p.x
        const dz = z - p.z
        const len = Math.hypot(dx, dz) || 1
        const t = Math.max(0, Math.min(1, ((m.x - p.x) * dx + (m.z - p.z) * dz) / (len * len)))
        return Math.hypot(p.x + dx * t - m.x, p.z + dz * t - m.z) > 2.6
      }
      // 离他远一点：往四周各探两米半，挑离他最远、又不把自己逼进墙角的方向
      const away = (run) => {
        let best = 0
        let score = -Infinity
        for (let i = 0; i < 16; i++) {
          const a = i * Math.PI / 8
          const x = p.x + Math.sin(a) * 2.5
          const z = p.z + Math.cos(a) * 2.5
          if (x < 40.8 || x > 53.2 || z < 15.8 || z > 30.2 || !game.canSee(p.x, p.z, x, z)) continue
          const s = Math.hypot(x - m.x, z - m.z) - 0.3 * Math.hypot(x - 47, z - 23)
          if (s > score) {
            score = s
            best = a
          }
        }
        p.yaw = best + Math.PI
        tick({ mz: 1, sprint: run })
      }
      let frames = 0
      while (m.state !== 'dead') {
        assert.ok(++frames < 60 * 420, `结局 ${ending}：店长战拖得太久（阶段 ${m.phase}，剩 ${m.hp}）`)
        const d = dist(m)
        const dir = game.dir
        const sees = game.canSee(p.x, p.z, m.x, m.z)
        if (m.state === 'kneel') {
          if (d > 1.7) {
            face(m.x, m.z)
            tick({ mz: 1 })
          } else {
            face(m.x, m.z)
            tick()
            if (game.prompt?.kind === 'kick') tick({ interactPressed: true })
          }
          continue
        }
        const open = ['frozen', 'crash', 'stagger'].includes(m.state)
        if (pinned()) {
          if (open && sees) fireAt(m, 2.1)
          else {
            face(m.x, m.z)
            tick()
          }
          continue
        }
        // 撞晕、硬直：有距离才站着打，贴着脸就先拉开
        if (open && sees && d < 14 && (d > 2.6 || m.state === 'frozen')) {
          fireAt(m, 2.1)
          continue
        }
        if (dir && dir.kind === 'eyes') {
          // 熄灯：不开枪、不跑，离他最后听见的地方远一点
          away(false)
          continue
        }
        if (m.state === 'windup' || m.state === 'charge') {
          // 横着跑开
          const side = (m.z - p.z) * (47 - p.x) - (m.x - p.x) * (23 - p.z) > 0 ? 1 : -1
          p.yaw = Math.atan2(p.x - m.x, p.z - m.z) + side * Math.PI / 2
          tick({ mz: 1, sprint: true })
          continue
        }
        if (dir) {
          // 周叔正在念：离他远一点，念完之前站定
          away(d < 5)
          continue
        }
        if (c.bellCd <= 0) {
          const ready = Object.keys(STAND).filter((id) => !(c.bells[id] > 0) && clear(...STAND[id]))
            .sort((a, b) => Math.hypot(STAND[a][0] - p.x, STAND[a][1] - p.z) - Math.hypot(STAND[b][0] - p.x, STAND[b][1] - p.z))
          const id = ready.find((id) => Math.hypot(STAND[id][0] - m.x, STAND[id][1] - m.z) > 4.5)
          if (id) {
            const [x, z] = STAND[id]
            if (Math.hypot(x - p.x, z - p.z) > 0.3) {
              face(x, z)
              tick({ mz: 1, sprint: d < 7 })
            } else {
              face(...target(id))
              tick()
              if (game.prompt?.id === id) tick({ interactPressed: true })
            }
            continue
          }
        }
        away(d < 5)
      }
    }
  } finally {
    Math.random = random
  }
}

for (const [ending, seed] of [['A', 927], ['B', 2117]]) {
  const { game, count, marks } = playthrough(ending, seed)
  const p = game.p
  assert.equal(count.violation || 0, 0, '全程照着广播做，没有违规')
  assert.equal(count.stage, 8)
  assert.ok(count.bell >= 3 && count.managerFrozen >= 3, '店长是靠按铃打下来的')
  assert.ok(count.managerPhase === 2 && count.managerKneel === 1 && count.managerDown === 1)
  assert.ok(count.kill >= 2 && count.holdCatch === 2 && count.saved === 1)
  assert.equal(count.death || 0, 0)
  console.log(`结局 ${ending} · ${game.time.toFixed(0)} 秒模拟时间 · ${marks.map(([n, t]) => n + ' ' + t.toFixed(0)).join(' / ')} · 受伤 ${count.hurt || 0} 次 · 包扎 ${count.healed || 0} 次 · 按铃 ${count.bell} 次 · 剩手枪弹 ${p.weapons.pistol.mag + (p.ammo.pistol || 0)} 霰弹 ${p.weapons.shotgun.mag + (p.ammo.shell || 0)}`)
}
// ---------- 故意违规后仍能通关 ----------
// 六种场合各犯一次：罚得到（点名、店长下台、空壳起身、顾客逼近、周叔那一句作废、冲撞），但每一种都还有路走。
{
  const { game, count, marks, broke } = playthrough('A', 4242, true)
  const p = game.p
  assert.deepEqual([...broke].sort(), ['eyes@P', 'eyes@R', 'eyes@V', 'stop@O', 'stop@R', 'stop@V'], '每种指令、每个场合都违反过一次')
  assert.ok(count.violation >= 6)
  assert.ok(count.stalkerWake >= 1 && count.managerBack >= 1, '回廊叫停时走动：店长下台追了一阵，又回去了')
  assert.ok(count.paNow >= 2, '广播点了两次名（叫停、睁眼）')
  assert.ok(count.managerWindup >= 1, '店长战里熄灯亮着手电：他冲过来了')
  assert.equal(count.stage, 8)
  assert.ok(count.managerDown === 1 && count.chapterEnd === 1 && game.flags.ending === 'A')
  assert.equal(count.death || 0, 0)
  console.log(`故意违规 · ${game.time.toFixed(0)} 秒模拟时间 · ${marks.map(([n, t]) => n + ' ' + t.toFixed(0)).join(' / ')} · 违规 ${count.violation} 次（${broke.join(' ')}）· 受伤 ${count.hurt || 0} 次 · 包扎 ${count.healed || 0} 次 · 按铃 ${count.bell} 次 · 剩血 ${Math.round(p.hp)}`)
}
console.log('ok · ch3')
