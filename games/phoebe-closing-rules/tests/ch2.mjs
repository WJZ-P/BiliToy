// 第二章「负一层」的规则测试：node tests/ch2.mjs
// 前半是每条新规则的单测（可以瞬移、可以摆敌人）；最后一段是从头到尾实走一遍：
// 只给规则层方向、扳机和按键，不改坐标、血量、门或敌人，也不开无敌。
import assert from 'node:assert/strict'
import { Game, CFG, WEAPONS } from '../src/game.js'
import { loadChapter } from '../src/chapters/index.js'
import { drive, checkChapter, idle, away, watching, dt } from './helpers.mjs'
import { STOCKER, HANGER } from '../src/chapters/ch2/kinds.js'

const ch = await loadChapter('ch2')
const T = ch.tune
const sec = (s) => Math.round(s / dt)
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const at = (game, stage) => {
  const d = drive(new Game(ch))
  if (stage) ch.debug(d.game, stage)
  return d
}
const said = (d) => d.game.events.filter((ev) => ev.type === 'say').map((ev) => ev.text).join('|')
const voices = (d) => d.game.events.filter((ev) => ev.type === 'voice').map((ev) => ev.id)
// 固定随机数：空壳的侧移、掉落、霰弹散布都走 Math.random
const seeded = (seed, fn) => {
  const random = Math.random
  Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  try {
    return fn()
  } finally {
    Math.random = random
  }
}
// 举枪、朝某一点开一枪（单测用：射线从她肩高出发）
const fireAt = (d, x, y, z) => {
  const p = d.p
  p.yaw = Math.atan2(-(x - p.x), -(z - p.z))
  d.advance(sec(1.1), { aim: true })
  const l = Math.hypot(x - p.x, y - 1.4, z - p.z)
  return d.game.shoot(p.x, 1.4, p.z, (x - p.x) / l, (y - 1.4) / l, (z - p.z) / l)
}

// ---------- 数据自洽 ----------
checkChapter(ch)
assert.ok(!ch.placeholder, '第二章不再是占位')
assert.equal(ch.next, 'ch3')
assert.ok(Object.keys(ch.notes).length >= 6, '至少六份文档')
for (const key in T.VO) assert.match(T.VO[key][0], /^(ch2_|ph_|pa_)/, '语音 id 走 manifest 的命名')
{
  // 走得通：门全开以后，每一样东西都能从起点走到跟前
  const d = at(null, 8)
  const nav = d.game.b1.nav
  for (const t of ch.things) assert.ok(nav.reachable(ch.start.x, ch.start.z, t.x, t.z), `走不到 ${t.id}`)
  assert.ok(nav.reachable(ch.start.x, ch.start.z, T.LIFT_X + 1, 32), '走不进货梯')
  // 门没开的时候走不到
  const shut = at(null, 0)
  assert.ok(!shut.game.b1.nav.reachable(ch.start.x, ch.start.z, 20, 4), '防火门关着')
  // 每个调试阶段都摆得出来，目标指向真实存在的东西
  for (let s = 0; s <= 8; s++) {
    const q = at(null, s)
    const target = q.game.objectiveTarget()
    assert.ok(q.game.thing(target) || q.game.doors[target], `阶段 ${s} 的目标 ${target} 不存在`)
    assert.ok(q.game.objective(), `阶段 ${s} 没有目标文字`)
    assert.ok(q.game.roomAt(q.p.x, q.p.z), `阶段 ${s} 的调试落点不在房间里`)
    q.advance(30)
    assert.ok(!q.p.dead)
  }
}

// ---------- 开场：守则第二页夹在门把手上 ----------
{
  const d = at()
  assert.equal(d.game.objectiveTarget(), 'rules2')
  d.use('RS', [9.2, 4])
  assert.ok(d.game.doors.RS.locked && d.count('locked') === 1, '没取下那页纸，门不开')
  d.use('rules2', [8.9, 4.7])
  assert.equal(d.game.stage, 1)
  assert.ok(!d.game.doors.RS.locked)
  assert.ok(voices(d).includes('ch2_signin'))
  assert.ok(!d.game.thingActive(d.game.thing('rules2')), '纸取下来了')
  d.use('RS', [9.2, 4])
  assert.ok(d.game.doors.RS.open)
  // 进了仓储区：理货员开工，广播念第七条
  d.goto(11, 4)
  d.advance(2)
  assert.equal(d.game.enemy('s1').state, 'patrol')
  assert.ok(voices(d).includes('ch2_no_running'))
}

// ---------- 守则七：负一层请勿奔跑 ----------
{
  // 遵守：从它身边走过去，它不理
  const d = at(null, 1)
  const s = d.game.enemy('s1')
  Object.assign(s, { x: 21, z: 8.1, wp: 0 })
  d.goto(26, 7, [10, 7])
  d.advance(sec(5), { mz: 1 })
  assert.ok(d.p.x < 16 && Math.abs(d.p.z - 7) < 0.3, '她走过去了')
  assert.equal(s.state, 'patrol', '走路不出声')
  assert.equal(d.count('stockerHear') + d.count('hurt'), 0)
  assert.equal(d.count('din'), 0, '走路没有动静')

  // 违反：跑起来，每一步它都听得见；跑到第三步它就冲过来
  d.goto(30, 7, [10, 7])
  Object.assign(s, { x: 21.5, z: 8.1 })
  for (let i = 0; i < 60 && !d.count('stockerHear'); i++) d.advance(1, { mz: 1, sprint: true })
  assert.equal(s.state, 'seek', '第一步：它转过来了')
  assert.deepEqual([d.last('stockerHear').src, d.last('stockerHear').level], ['run', 'seek'])
  assert.ok(d.game.events.some((ev) => ev.type === 'din' && ev.src === 'run'), '奔跑的动静画得出来')
  assert.ok(voices(d).includes('ch2_quiet'), '第一次惊动它，广播替它说话')
  d.advance(sec(0.7), { mz: 1, sprint: true })
  assert.ok(['charge', 'windup', 'swing'].includes(s.state), '接着跑：它冲过来')
  d.advance(sec(2.5), { mz: 1, sprint: true })
  assert.ok(d.count('hurt') >= 1 && d.last('hurt').kind === 'stocker', '代价：挨了一下')
  assert.ok(d.count('stockerSwing') >= 1)
}
{
  // 它打的是「声音在的地方」：弄出动静以后走开，它扑个空
  const d = at(null, 1)
  const s = d.game.enemy('s1')
  Object.assign(s, { x: 30, z: 8.1, wp: 0 })
  d.goto(20, 7)
  d.game.noise(20, 7, 18, 'shot')
  assert.equal(s.state, 'charge')
  assert.deepEqual([s.tx, s.tz], [20, 7])
  d.goto(20, 3)
  d.advance(sec(4))
  assert.equal(s.state, 'search', '到了地方没有人：站着听')
  assert.ok(dist(s, { x: 20, z: 7 }) < 1.6)
  assert.equal(d.count('hurt'), 0)
  d.advance(sec(8))
  assert.equal(s.state, 'patrol', '听够了，回去补货')
  // 留在原地：挨打
  d.goto(26, 7)
  Object.assign(s, { x: 33, z: 8.1 })
  d.game.noise(26, 7, 18, 'shot')
  d.advance(sec(3))
  assert.equal(d.count('hurt'), 1)
  assert.equal(d.last('hurt').kind, 'stocker')
  // 听见它抬手就往旁边走：挥空
  const e = at(null, 1)
  const s2 = e.game.enemy('s1')
  Object.assign(s2, { x: 28, z: 7.6 })
  e.goto(26.8, 7.6, [26.8, 0])
  e.advance(1)
  assert.equal(s2.state, 'windup', '碰到它：不用听也知道你在哪')
  e.advance(sec(1.2), { mz: 1 })
  assert.equal(e.count('hurt'), 0, '抬手的半秒里走得开')
  assert.equal(e.count('nearMiss'), 1)
}
{
  // 值班室的门关得住声音；隔着墙只听得见一半远；被引开时是聋的
  const d = at(null, 1)
  const s = d.game.enemy('s1')
  Object.assign(s, { x: 30, z: 13 })
  d.game.noise(35, 20, 18, 'shot')
  assert.equal(s.state, 'patrol', '值班室里开枪它听不见')
  d.game.noise(13.5, 20.5, 18, 'shot')
  assert.equal(s.state, 'patrol', '收货间里的枪声传不到十八米外')
  s.deaf = 2
  d.game.noise(30, 12, 18, 'shot')
  assert.equal(s.state, 'patrol')
  s.deaf = 0
  // 霰弹：推得动它，打得死它，只是很贵
  d.game.damage(s, { zone: 'body', power: 3.2, knock: [1, 0] })
  assert.equal(s.state, 'stagger')
  d.advance(sec(0.5))
  assert.ok(s.x > 30.5, '被推开了')
  d.advance(sec(1.5))
  assert.equal(s.state, 'search')
  for (let i = 0; i < 3 && s.state !== 'dead'; i++) d.game.damage(s, { zone: 'body', power: 3.2 })
  assert.equal(s.state, 'dead')
  assert.equal(d.last('kill').kind, 'stocker')
  assert.equal(STOCKER.HP, 22)
}
{
  // 可以利用：它只认最响的那一处。收音机响着的时候，开枪它也不理
  const d = at(null, 3)
  const s = d.game.enemy('s1')
  assert.equal(s.state, 'stock')
  assert.ok(dist(s, { x: T.POST[0], z: T.POST[1] }) < 0.1, '签到以后它守在收货间门口')
  d.goto(11.4, 15)
  d.advance(2)
  assert.ok(d.game.flags.postSeen)
  assert.match(d.game.objective(), /引开/)
  // 不引开就硬挤：门口过不去
  d.goto(14.05, 16.5, [14.05, 18])
  d.advance(2)
  assert.equal(s.state, 'windup', '从它身边挤不过去')
  const q = at(null, 2)
  const s1 = q.game.enemy('s1')
  q.use('radio1', [22.9, 12.4])
  assert.equal(q.count('radioOn'), 1)
  q.goto(17, 11.7)
  q.advance(sec(6))
  assert.deepEqual([s1.tx, s1.tz], [24, 12.4], '它朝收音机去了')
  assert.ok(dist(s1, { x: T.POST[0], z: T.POST[1] }) > 6, '门口空出来了')
  q.game.noise(12, 21, 18, 'shot')
  assert.deepEqual([s1.tx, s1.tz], [24, 12.4], '收音机响着，枪声盖不过它')
  assert.equal(q.count('hurt'), 0)
  const hears = q.count('stockerHear')
  q.advance(sec(7))
  assert.ok(q.count('stockerHear') - hears <= 1, '站在收音机跟前只是接着听，不反复惊动')
  q.use('radio1', [22.9, 12.4])
  assert.match(said(q), /不会再响/)
  q.goto(36, 20)
  q.advance(sec(30))
  assert.equal(s1.state, 'stock', '收音机哑了，它回到门口')
}
{
  // 消防铃：打中它会响上一阵；碰倒的瓶子也会响
  const d = at(null, 1)
  const s = d.game.enemy('s1')
  Object.assign(s, { x: 14, z: 13, wp: 2 })
  d.goto(36.6, 14.5)
  const [bx, bz, by] = T.BELLS[0]
  assert.ok(fireAt(d, bx + 0.04, by, bz))
  assert.equal(d.count('bell'), 1)
  assert.ok(d.game.b1.bells[0] > 8)
  d.advance(sec(1))
  assert.deepEqual([s.tx, s.tz], [bx, bz], '铃比枪响：它朝铃去，不朝开枪的人去')
  d.advance(sec(12))
  assert.ok(dist(s, { x: bx, z: bz }) < 2.2)
  assert.equal(d.count('hurt'), 0)
  assert.equal(d.game.b1.bells[0] <= 0, true)
  const q = at(null, 1)
  const [x, z] = T.BOTTLES[0]
  q.goto(x, z - 1.2, [x, z])
  q.advance(sec(0.8), { mz: 1 })
  assert.ok(q.game.flags.bt0)
  assert.equal(q.game.events.filter((ev) => ev.type === 'din' && ev.src === 'bottle').length, 1, '一只瓶子只倒一次')
  assert.ok(q.game.enemy('s1').state !== 'patrol' || dist(q.game.enemy('s1'), q.p) > 10)
}

// ---------- 签到、名单与储物箱 ----------
{
  const d = at(null, 1)
  d.use('box3', [32, 1.9])
  assert.match(said(d), /签到后开启/)
  assert.ok(!d.game.flags.box3)
  d.use('cabinet', [11.9, 20.5])
  assert.ok(d.game.flags.cabSeen && !d.game.flags.cabOpen)
  d.p.hp = 30
  d.use('signin', [38.8, 20.6])
  assert.equal(d.game.stage, 2)
  assert.equal(d.p.hp, 60, '签到机也是存档点')
  assert.ok(d.count('saved') === 1 && d.count('checkpoint') >= 1)
  assert.equal(d.game.enemy('s1').mode, 'post')
  assert.equal(d.game.objectiveTarget(), 'dutylog')
  d.use('dutylog', [37, 18.1])
  assert.equal(d.game.objectiveTarget(), 'roster')
  assert.match(ch.notes.dutylog.body.join(''), /最早来的那个替班/)
  // 名单：最后一行是菲比；最早到岗的是 №5
  const rows = ch.notes.roster.body.filter((l) => l.startsWith('№'))
  assert.equal(rows.length, 8)
  assert.match(rows[7], /菲　比/)
  const when = (l) => {
    const [, y, m, day] = l.match(/(去年|今年) (\d+)·(\d+)/)
    return (y === '今年' ? 10000 : 0) + m * 100 + +day
  }
  const first = rows.slice(0, 7).sort((a, b) => when(a) - when(b))[0]
  assert.ok(first.startsWith('№' + T.KEYBOX), '线索链对得上：最早的一行就是有钥匙的那一格')
  d.use('roster', [28.6, 1.4])
  d.use('mybox', [37, 1.9])
  assert.ok(d.game.read.has('mybox'))
  // 开错：门自己摔上（很响），提示一级一级给
  d.clear()
  d.use('box3', [32, 1.9])
  assert.ok(d.game.flags.box3 && !d.game.has('cabkey'))
  assert.equal(d.game.events.filter((ev) => ev.type === 'din' && ev.src === 'slam').length, 1)
  assert.match(said(d), /最早来的那个替班/)
  d.use('box3', [32, 1.9])
  assert.equal(d.game.flags.boxMiss, 1, '同一格不重复罚')
  d.clear()
  d.use('box1', [30, 1.9])
  assert.match(said(d), /找最早的那一行/)
  d.clear()
  d.use('box2', [31, 1.9])
  assert.match(said(d), /许桂兰，№5/)
  d.use('box' + T.KEYBOX, [34, 1.9])
  assert.ok(d.game.has('cabkey'))
  assert.equal(d.game.stage, 3)
  assert.equal(d.game.objectiveTarget(), 'cabinet')
}

// ---------- 值班柜：霰弹枪、灯灭、货箱后面的空壳 ----------
seeded(7, () => {
  const d = at(null, 3)
  const g = d.game
  const s = g.enemy('s1')
  d.use('cabinet', [11.9, 20.5])
  assert.ok(g.flags.cabOpen && !g.has('cabkey'))
  assert.equal(d.count('cabOpen'), 1)
  g.rank = 5
  d.use('shotgun', [11.9, 20.5])
  assert.equal(g.stage, 4)
  assert.equal(d.p.weapon, 'shotgun', '拿到就换上')
  assert.deepEqual([d.p.mag, d.p.reserve], [4, 2], '弹很少')
  assert.ok(g.has('coldkey'), '冷库钥匙系在枪带上')
  assert.ok(g.blackout > 1 && g.flags.dark, '灯灭')
  const up = T.AMBUSH.map((id) => g.enemy(id)).filter((e) => e.state === 'rise')
  assert.equal(up.length, 4, '货箱后面站起来四个')
  assert.equal(g.enemy('a5').state, 'hidden', '第五个只在评级高的时候来')
  assert.ok(s.deaf > 10 && s.state === 'seek' && s.tx > 35, '配电箱那一声把理货员引到东北角')
  assert.match(g.objective(), /活下来/)
  // 第一枪：贴近了一枪掀翻一片
  d.advance(sec(4))
  const a1 = g.enemy('a1')
  const a3 = g.enemy('a3')
  for (const id of ['a2', 'a4']) g.enemy(id).state = 'hidden'
  d.goto(11.8, 20.5, [14.3, 20.5])
  d.advance(sec(1.1), { aim: true })
  Object.assign(a1, { x: 14.2, z: 20.2, state: 'chase', hp: 6 })
  Object.assign(a3, { x: 14.4, z: 20.8, state: 'chase', hp: 6 })
  d.clear()
  assert.ok(g.shoot(11.8, 1.4, 20.5, 2.5, -0.3, 0))
  const struck = new Set(d.game.events.filter((ev) => ev.type === 'hit').map((ev) => ev.id))
  assert.ok(struck.has('a1') && struck.has('a3'), '一枪打着两个')
  assert.ok(['down', 'dead'].includes(a1.state) && ['down', 'dead'].includes(a3.state), '近距离直接掀倒')
  assert.equal(d.last('shot').weapon, 'shotgun')
  assert.equal(d.game.events.find((ev) => ev.type === 'din' && ev.src === 'shot').r, WEAPONS.shotgun.loud)
  // 打完：喘一口气，记一个检查点
  for (const id of T.AMBUSH) if (g.enemy(id).state !== 'hidden') g.kill(g.enemy(id))
  d.clear()
  d.advance(2)
  assert.ok(g.flags.ambushClear && voices(d).includes('ph_breathe') && d.count('checkpoint') === 1)
  // 评级高：五个
  const hard = at(null, 3)
  hard.game.rank = 8.5
  hard.use('cabinet', [11.9, 20.5])
  hard.use('shotgun', [11.9, 20.5])
  assert.equal(T.AMBUSH.filter((id) => hard.game.enemy(id).state === 'rise').length, 5)
  // 没打完就倒下：读档回来再灭一次灯
  const snap = JSON.parse(JSON.stringify(g.snapshot()))
  delete snap.flags.ambushClear
  snap.dead = []
  const again = drive(new Game(ch, { save: snap }))
  again.advance(2)
  assert.ok(again.game.blackout > 1)
  assert.equal(T.AMBUSH.filter((id) => again.game.enemy(id).state === 'rise').length >= 4, true)
})

// 伏击的站位：前三只挤在东头货箱的缺口里，离值班柜四米；她站着不动，也要四秒多才挨第一下
seeded(11, () => {
  const d = at(null, 3)
  const g = d.game
  d.use('cabinet', [11.9, 20.5])
  g.rank = 5
  d.use('shotgun', [11.9, 20.5])
  const front = ['a1', 'a2', 'a3'].map((id) => g.enemy(id))
  assert.ok(front.every((e) => dist(e, d.p) > 3.4), '前三只离她够远，转得过身来')
  assert.ok(front.every((a) => front.every((b) => dist(a, b) < 1.7)), '前三只挤成一堆：一枪的事')
  assert.ok(front.every((e) => g.canSee(d.p.x, d.p.z, e.x, e.z)), '手电亮回来就照得见它们')
  assert.ok(T.AMBUSH_AT[3] - T.AMBUSH_AT[2] >= 1.5, '第四只晚一拍：先让她打出第一枪')
  let hurtAt = null
  for (let i = 0; i < sec(12) && hurtAt == null; i++) {
    d.advance(1)
    if (d.count('hurt')) hurtAt = i * dt
  }
  assert.ok(hurtAt == null || hurtAt > 4.5, '站着不动也不会在 ' + hurtAt + ' 秒就挨打')
})

// 霰弹的气浪：弹丸只吃在中间那只身上，紧挨着的同类也跟着倒；隔远的、别的种类、射程外的不算
seeded(5, () => {
  const d = at(null, 4)
  const g = d.game
  const [a1, a2, a3, a4] = ['a1', 'a2', 'a3', 'a4'].map((id) => g.enemy(id))
  const put = (e, x, z) => Object.assign(e, { x, z, state: 'chase', hp: 6, kx: 0, kz: 0, t: 0 })
  d.goto(11.8, 20.5, [14.2, 20.5])
  g.equip('shotgun')
  d.advance(sec(1.2), { aim: true })
  put(a1, 14.2, 20.5), put(a2, 14.3, 19.55), put(a3, 14.3, 21.45), put(a4, 14.2, 23.1)
  d.clear()
  assert.ok(g.shoot(11.8, 1.4, 20.5, 2.4, -0.3, 0))
  assert.ok(d.last('shot').hits.filter((h) => h.enemy).every((h) => h.enemy === a1), '弹丸全在中间那只身上')
  assert.equal(a1.state, 'dead', '正面吃满一发')
  assert.ok(a2.state === 'down' && a3.state === 'down', '两边的被掀倒')
  assert.ok(Math.abs(a2.hp - (6 - 2 * 2 * WEAPONS.shotgun.dmg)) < 1e-9 && a2.kx > 0, '只算两颗弹丸的伤，往后推')
  assert.equal(a4.state, 'chase', '隔了两步的不受影响')
  // 六米外：掀不倒，也没有气浪
  d.p.fireCd = 0
  put(a2, 17.9, 20.5), put(a3, 17.9, 21.3)
  for (const e of [a1, a4]) e.state = 'hidden'
  g.shoot(11.8, 1.4, 20.5, 6.1, -0.3, 0)
  assert.ok(a2.state !== 'down' && a3.state === 'chase', '远了只是擦伤')
})

// 提示不靠字幕排队：广播一响字幕就被顶掉，「怎么对付它」挂在屏幕上方，广播也往后让
{
  const d = at(null, 3)
  const g = d.game
  assert.equal(ch.hud(g), null)
  d.goto(11.4, 15)
  d.advance(2)
  assert.ok(g.flags.postSeen)
  assert.match(ch.hud(g).text, /收音机.*消防铃/, '看见它堵门以后，引开它的办法一直挂着')
  assert.ok(d.game.events.find((ev) => ev.type === 'voice' && ev.id === T.VO.quiet[0]).delay >= 6, '「保持安静」等提示说完再播')
  g.enemy('s1').state = 'seek'
  assert.equal(ch.hud(g), null, '它一动就收起来')
  // 冷库：拿到卡以后「盯着它们走」留十几秒
  const k = at(null, 4)
  k.use('SK', [39.2, 7])
  k.game.b1.flick = 99
  k.use('liftcard', [56.2, 7])
  assert.match(ch.hud(k.game).text, /盯着它们走/)
  assert.ok(k.game.events.find((ev) => ev.type === 'voice' && ev.id === 'ph_dont_look').delay >= 4, '「别回头」等她那句话说完')
  k.game.b1.flick = 99
  k.advance(sec(T.HUNT_HINT + 0.5))
  assert.equal(ch.hud(k.game), null, '过了就收')
}

// 守点的最后一拨踩着报时进门：货梯落地前的那几秒，厅里不是空的
{
  const last = T.WAVES.at(-1)
  assert.ok(last[0] > 66 && last[0] < T.HOLD_TIME && T.HOLD_TIME + T.ARRIVE - last[0] < 14, '最后一拨和到站之间没有十几秒的空档')
  assert.ok(last[1].every((id) => ch.enemies.find((e) => e.id === id).hp === 4), '收尾的两只是瘦的')
}

// ---------- 守则八：冷库里挂着的不是货，请勿清点 ----------
{
  const d = at(null, 4)
  const g = d.game
  d.use('SK', [39.2, 7])
  assert.ok(g.doors.SK.open && voices(d).includes('ch2_coldstore'))
  const hangers = g.enemies.filter((e) => e.kind === 'hanger')
  assert.equal(hangers.length, 9, '盘点表上写的也是九')
  // 遵守：不数、不碰，它们只是挂着（最多转过来）
  d.goto(41.2, 7, [58, 7])
  const z0 = hangers.map((e) => e.z)
  g.b1.flick = 99
  d.advance(sec(6), {}, away)
  assert.deepEqual(hangers.map((e) => e.z), z0, '没人招惹它们，它们不动')
  assert.equal(d.count('hurt'), 0)
  // 手电每隔几秒闪灭一次，先有预兆；第一次闪灭挪了一个
  g.b1.flick = 1
  d.advance(sec(0.5))
  assert.equal(d.count('flickWarn'), 1)
  d.advance(sec(0.6))
  assert.ok(g.blackout > 0 && g.flags.coldShift)
  assert.notEqual(g.enemy('k3').z, z0[3], '刚才它不在这一格')
  assert.ok(g.b1.flick > 5, '下一次闪灭排好了')
  // 违反：照着表数一遍
  d.use('tally', [41.2, 4.6])
  d.clear()
  d.use('count', [41.2, 3.5])
  assert.ok(g.flags.counted && g.blackout > 1)
  assert.ok(!g.thingActive(g.thing('count')))
  const down = g.enemies.filter((e) => e.kind === 'mannequin' && e.state === 'hunt')
  assert.equal(down.length, 2, '多出来的落了地')
  assert.ok(g.enemy('k0').state === 'hidden' && g.enemy('k4').state === 'hidden')
  assert.ok(hangers.filter((e) => e.state === 'hunt').length === 7, '剩下的开始对账')
  g.b1.flick = 99
  d.goto(46.3, 7, [58, 7])
  d.advance(sec(4), {}, away)
  assert.ok(d.count('hurt') >= 1, '代价：背对着它们站住，会被抓')
  // 读档回来，数过就是数过
  const again = new Game(ch, { save: JSON.parse(JSON.stringify(g.snapshot())) })
  assert.equal(again.enemies.filter((e) => e.kind === 'mannequin' && e.state === 'hunt').length, 2)
}
{
  // 取下钥匙卡以后：看着不动，不看才动，只沿轨道滑；手电闪灭的时候照样动
  const d = at(null, 4)
  const g = d.game
  d.use('SK', [39.2, 7])
  g.b1.flick = 99
  d.use('liftcard', [56.2, 7])
  assert.equal(g.stage, 5)
  assert.ok(g.has('liftcard') && g.blackout > 1)
  assert.equal(g.enemy('hs').state, 'hidden', '钩子上空了')
  assert.equal(g.enemy('hk').state, 'rise', '回去的路上多了一个站着的')
  assert.ok(voices(d).includes('ph_dont_look'))
  const hangers = g.enemies.filter((e) => e.kind === 'hanger')
  assert.ok(hangers.every((e) => e.state === 'hunt'))
  for (const x of [44.5, 48, 51.5, 55]) assert.ok(hangers.some((e) => e.rail === x && Math.abs(e.z - 7) < 0.6), `轨道 ${x} 上有一个挪到了回程上`)
  g.enemy('hk').state = 'hidden'
  g.blackout = 0
  d.goto(53.2, 4, [40, 4])
  const snap = () => hangers.map((e) => [e.x, e.z])
  let before = snap()
  d.advance(sec(3), {}, watching)
  assert.deepEqual(snap(), before, '照着的时候一个都不动')
  d.advance(sec(HANGER.DELAY - 0.1), {}, away)
  assert.deepEqual(snap(), before, '视线刚移开的半拍还不动')
  d.advance(sec(1.2), {}, away)
  const after = snap()
  assert.ok(after.some(([, z], i) => z !== before[i][1]), '不看它们，它们就动')
  assert.ok(after.every(([x], i) => x === before[i][0]), '只沿自己的轨道滑')
  for (const a of hangers) for (const b of hangers) if (a !== b && a.rail === b.rail) assert.ok(Math.abs(a.z - b.z) >= HANGER.GAP - 0.05, '同一条轨道上不会挤到一起')
  assert.ok(d.count('railSlide') >= 1)
  // 闪灭：看着也没用
  d.advance(sec(1), {}, watching)
  d.goto(53.2, 9.5, [40, 9.5])
  before = snap()
  g.blackout = 0.9
  d.advance(sec(0.85), {}, watching)
  assert.ok(snap().some(([, z], i) => z !== before[i][1]), '手电一灭它们就动')
  // 够得着就抓；打得碎
  d.clear()
  const k = hangers.find((e) => e.rail === 51.5 && e.state === 'hunt')
  d.goto(52.2, k.z + 0.3, [58, k.z])
  d.advance(sec(1.2), {}, away)
  assert.equal(d.last('hurt')?.kind, 'hanger')
  assert.equal(d.count('grab'), 1)
  assert.equal(ch.kinds.hanger.deathLine, '冷库里挂着的不是货。')
  d.game.damage(k, { zone: 'head', power: 1 })
  assert.equal(k.state, 'hunt')
  d.game.damage(k, { zone: 'head', power: 1 })
  assert.equal(k.state, 'dead')
  assert.equal(d.count('shatter'), 1)
  // 出了冷库：记一个检查点，它们不跟出来
  d.clear()
  d.goto(38.5, 7)
  before = snap()
  d.advance(sec(2), {}, away)
  assert.deepEqual(snap(), before)
  assert.ok(g.flags.coldOut && d.count('checkpoint') === 1)
}

// 拿了卡往回走的三十米：照规矩走一下也不挨；闷头直走会被抓，而且屏幕上重新告诉她为什么
{
  const trip = (mode, seed) => seeded(seed, () => {
    const d = at(null, 4)
    const { game: g, p } = d
    d.use('SK', [39.2, 7])
    d.use('liftcard', [56.2, 7])
    // 只量挂件：别的先拿掉
    for (const e of g.enemies) if (e.kind === 'hollow' || e.kind === 'mannequin') e.state = 'dead'
    g.enemy('hk').state = 'hidden'
    d.clear()
    const hp0 = p.hp
    let t = 0
    let rehint = false
    while (p.x > 39.6 && t < 90 && !p.dead) {
      const hs = g.enemies.filter((e) => e.kind === 'hanger' && e.state === 'hunt')
      let inp = { mz: 1 }
      let yaw = Math.PI / 2   // 朝西
      let view = { fx: -1, fz: 0, cos: 0.62 }
      if (mode === 'obey') {
        // 经过哪个盯哪个；手电要闪了就站到两条轨道中间等它亮回来
        const rail = RAILS.slice().sort((x, y) => Math.abs(x - p.x) - Math.abs(y - p.x))[0]
        const pass = hs.filter((e) => Math.abs(e.x - p.x) < 1.3).sort((x, y) => dist(x, p) - dist(y, p))[0]
        if (pass) view = { fx: (pass.x - p.x) / dist(pass, p), fz: (pass.z - p.z) / dist(pass, p), cos: 0.62 }
        if (g.blackout > 0 || g.b1.flick < 0.6) {
          if (Math.abs(rail - p.x) < 1.3 && p.x < 57) yaw = p.x > rail ? -Math.PI / 2 : Math.PI / 2
          else inp = {}
        }
      }
      p.yaw = yaw
      g.step(dt, { ...idle, ...inp }, view)
      t += dt
      if (d.count('grab') && /盯着它们走/.test(ch.hud(g)?.text || '')) rehint = true
    }
    return { lost: hp0 - p.hp, grabs: d.count('grab'), out: p.x <= 39.6, rehint, hint: g.b1.huntHint }
  })
  // 挂件只沿着自己那条轨道滑：轨道的位置就是它们的 x
  const RAILS = [...new Set(ch.enemies.filter((e) => e.kind === 'hanger').map((e) => e.x))]
  assert.deepEqual(RAILS.slice().sort((x, y) => x - y), [44.5, 48, 51.5, 55])
  for (const seed of [1, 2, 3, 4]) {
    const obey = trip('obey', seed)
    assert.deepEqual([obey.out, obey.lost, obey.grabs], [true, 0, 0], '照规矩走：一下也不挨（种子 ' + seed + '）')
    const blunt = trip('straight', seed)
    assert.ok(blunt.out && blunt.grabs >= 1 && blunt.lost >= HANGER.DMG * 0.7 && blunt.lost <= 45, `闷头直走：被抓 ${blunt.grabs} 下掉 ${blunt.lost}（种子 ${seed}）`)
    assert.ok(blunt.rehint, '被抓以后「盯着它们走」重新挂出来')
  }
  // 弹药表：冷库和停车场各多给了几发（普通玩家打到这儿常常已经空了）
  const amount = (id) => ch.things.find((x) => x.id === id).ammo
  assert.deepEqual([amount('ammoK'), amount('ammoP'), amount('shellsK')], [8, 10, 3])
  for (const id of ['ammoK', 'ammoP', 'shellsK']) assert.ok(ch.things.find((x) => x.id === id).label.includes(String(amount(id))), id + ' 的标签和数量一致')
}

// ---------- 停车场：摇把、店长的车、备用发电机 ----------
{
  const d = at(null, 5)
  const g = d.game
  const s = g.enemy('s2')
  assert.ok(!g.has('liftcard') || g.doors.SP.locked)
  d.use('SP', [20, 23.2])
  assert.ok(g.doors.SP.open, '钥匙卡刷开门禁')
  Object.assign(s, { x: 40, z: 30.8, wp: 0 })
  d.goto(20, 25.5)
  d.advance(2)
  assert.equal(g.objectiveTarget(), 'gen')
  d.use('gen', [12.9, 31])
  assert.ok(g.flags.genSeen)
  assert.match(said(d), /摇把被人拆走了/)
  assert.equal(g.objectiveTarget(), 'trunk')
  d.advance(sec(3), { interactHeld: true })
  assert.ok(!g.holds.gen?.v, '没有摇把摇不动')
  d.use('carnote', [31.7, 35.9])
  d.use('tape', [31.7, 37.3])
  assert.ok(voices(d).includes('ch2_zhou_tape'), '录音机里是周叔')
  const shells = d.p.ammo.shell || 0
  d.use('trunk', [30.4, 39.42])
  assert.equal(voices(d).filter((id) => id === 'ch2_zhou_tape').length, 1, '听过磁带的，开后备箱不再放一遍')
  assert.ok(g.has('crank'))
  assert.equal(d.p.ammo.shell, shells + 2)
  assert.equal(g.objectiveTarget(), 'gen')
  d.use('exitramp', [11.2, 38.4])
  assert.match(said(d), /同一个箭头/)
  // 摇发电机：两道棘齿，每扣上一道都会响
  d.goto(12.9, 31, [T.GEN.x, T.GEN.z])
  d.clear()
  d.advance(sec(T.GEN_TIME * 0.4), { interactHeld: true })
  assert.equal(d.count('holdCatch'), 1)
  assert.equal(g.events.filter((ev) => ev.type === 'din' && ev.src === 'crank').length, 1)
  assert.ok(!g.power)
  d.advance(sec(T.GEN_TIME * 0.7), { interactHeld: true })
  assert.ok(g.power && g.stage === 6)
  assert.ok(g.doors.PL.open && !g.has('crank'))
  assert.equal(d.count('power'), 1)
  d.advance(sec(2))
  assert.ok(g.events.some((ev) => ev.type === 'din' && ev.src === 'gen'), '发电机在吼')
  assert.deepEqual([s.tx, s.tz], [T.GEN.x, T.GEN.z], '理货员朝发电机来了：该走了')
}
{
  // 没翻过后座录音机的人：摇把是必经的，开后备箱时磁带自己转起来——「别让她下来」不能只留给翻东西的人
  const d = at(null, 5)
  d.use('trunk', [30.4, 39.42])
  const tape = d.game.events.find((ev) => ev.type === 'voice' && ev.id === 'ch2_zhou_tape')
  assert.ok(tape && tape.delay >= 6, '等「摇把」和「录音机自己转了起来」两句说完再出声')
  assert.match(said(d), /录音机自己转了起来/)
}
{
  // 「停车场的车辆请勿启动」：发动机一响，它们全过来 —— 也可以拿来把理货员留在车边
  const d = at(null, 5)
  const g = d.game
  d.use('SP', [20, 23.2])
  d.goto(28.4, 34.2)
  d.advance(2)
  assert.ok(voices(d).includes('ch2_car'))
  const s = g.enemy('s2')
  Object.assign(s, { x: 14, z: 33.2, wp: 3 })
  g.god = true
  d.use('ignition', [28.4, 35.9])
  assert.ok(g.flags.carOn)
  assert.ok(['p1', 'p2', 'p3'].every((id) => g.enemy(id).state !== 'dormant'), '盖着布的车边上，都站起来了')
  d.advance(sec(2))
  assert.deepEqual([s.tx, s.tz], [T.CAR.x, T.CAR.z])
  d.use('ignition', [28.4, 35.9])
  assert.match(said(d), /油表的针一动不动/)
}

// ---------- 守则九：货梯只在闭店广播时运行 ----------
{
  const d = at(null, 5)
  d.game.doors.PL.open = true
  d.game.rebuildBlockers()
  d.use('liftpanel', [57, 29.6])
  assert.match(said(d), /没有电/)
  assert.equal(d.game.stage, 5)
}
{
  // 遵守：门开了也不进。它带走离门最近的两个
  const d = at(null, 6)
  const g = d.game
  assert.equal(g.objectiveTarget(), 'PL')
  d.use('liftnote', [57, 34.4])
  d.use('liftpanel', [57, 29.6])
  assert.equal(g.stage, 7)
  assert.ok(voices(d).includes('ch2_lift') && d.count('checkpoint') >= 1)
  // 催它没有用，蜂鸣器倒是很响
  d.clear()
  d.use('liftpanel', [57, 29.6])
  d.use('liftpanel', [57, 29.6])
  assert.equal(g.events.filter((ev) => ev.type === 'din' && ev.src === 'buzzer').length, 1)
  assert.equal(g.stage, 7)
  g.god = true
  d.goto(55, 36)
  d.advance(sec(4))
  assert.ok(g.enemy('w1').state === 'chase' && g.enemy('w2').state === 'chase', '第一拨')
  d.advance(sec(18))
  assert.ok(g.enemy('s3').state !== 'hidden', '理货员也来了')
  d.advance(sec(10))
  assert.ok(g.enemy('w3').state !== 'hidden' && g.enemy('w4').state !== 'hidden', '第二拨')
  assert.equal(g.enemy('w5').state, 'hidden')
  assert.ok(!g.doors.LF.open)
  d.advance(sec(T.FAKE_AT - 32 + 0.5))
  assert.ok(g.doors.LF.open && g.b1.fake > 0, '广播没响，门开了')
  assert.equal(d.last('scare').id, 'fakeLift')
  assert.equal(g.stage, 7)
  const near = ['w1', 'w2'].map((id) => Object.assign(g.enemy(id), { x: 56.5, z: id === 'w1' ? 31.4 : 32.6, state: 'stagger', t: 0 }))
  Object.assign(g.enemy('w3'), { x: 46, z: 26, state: 'stagger', t: 0 })
  d.advance(sec(T.FAKE_OPEN) - 40)
  near.forEach((e, i) => Object.assign(e, { x: 56.8, z: 31.4 + i * 1.2, state: 'stagger', t: 0 }))
  d.advance(60)
  assert.ok(!g.doors.LF.open && g.flags.fakeObeyed && !g.flags.fakeTaken)
  assert.ok(near.every((e) => e.state === 'hidden'), '好处：它替你带走两个')
  assert.notEqual(g.enemy('w3').state, 'hidden', '远处的不归它管')
  assert.equal(d.last('scare').n, 2)
  // 报时响了，货梯才是真的
  d.advance(sec(T.HOLD_TIME - T.FAKE_AT - T.FAKE_OPEN - 0.5))
  assert.ok(g.enemy('w5').state !== 'hidden' && g.enemy('w7').state !== 'hidden' && g.enemy('w8').state !== 'hidden', '后两拨都来过了')
  assert.ok(voices(d).includes(T.VO.time[0]) && g.stage === 7)
  assert.equal(T.VO.time[0], 'pa_time', '三章的闭店报时是同一段录音')
  d.goto(T.LIFT_X + 0.3, 32)
  g.stepPlayer(dt, idle)
  assert.ok(!g.ended, '报时响完之前进不去')
  d.goto(55, 36)
  d.advance(sec(T.ARRIVE) + 2)
  assert.equal(g.stage, 8)
  assert.ok(g.doors.LF.open && !g.doors.LF.locked && voices(d).includes('ch2_lift_arrive'))
  assert.equal(g.objectiveTarget(), 'LF')
  // 读档回来，门还开着
  const again = new Game(ch, { save: JSON.parse(JSON.stringify(g.snapshot())) })
  assert.ok(again.doors.LF.open && again.stage === 8)
  d.goto(T.LIFT_X + 0.3, 32)
  g.stepPlayer(dt, idle)
  assert.ok(g.ended)
  assert.deepEqual(d.last('chapterEnd'), { type: 'chapterEnd', chapter: 'ch2', next: 'ch3' })
  const carry = g.carry()
  assert.ok(carry.weapons.shotgun && carry.items.liftcard === undefined && carry.read.ch2.includes('liftnote'), '霰弹枪和读过的文档带去顶层，钥匙卡留下')
}
{
  // 违反：那不是货梯
  const d = at(null, 6)
  const g = d.game
  d.use('liftpanel', [57, 29.6])
  g.god = true
  d.goto(55, 36)
  d.advance(sec(T.FAKE_AT + 1))
  g.god = false
  for (const e of g.enemies) if (e.kind === 'hollow' && e.state !== 'hidden') e.state = 'hidden'
  g.enemy('s3').state = 'hidden'
  const hp = d.p.hp
  d.clear()
  d.goto(T.LIFT_X + 0.2, 32)
  d.advance(1)
  assert.ok(d.p.hp < hp && d.count('hurt') === 1, '代价：进去的人被扔出来')
  assert.ok(g.flags.fakeTaken && !g.flags.fakeObeyed && !g.ended)
  assert.ok(!g.doors.LF.open && d.p.x < 57.8, '门合上，人在门外')
  assert.equal(g.enemy('wf').state, 'recover', '它还放出来一个')
  d.advance(sec(1.1))
  assert.ok(['chase', 'windup', 'lunge'].includes(g.enemy('wf').state))
  assert.equal(g.stage, 7)
  // 守点中途的存档只有刷卡那一刻：读回来重新等，门是关着的
  g.openDoor('LF')
  const again = new Game(ch, { save: JSON.parse(JSON.stringify(g.snapshot())) })
  assert.ok(!again.doors.LF.open && again.b1.hold === 0)
}

// ---------- 存读档：每个阶段读回来都接得上 ----------
for (let s = 0; s <= 8; s++) {
  const d = at(null, s)
  const snap = JSON.parse(JSON.stringify(d.game.snapshot()))
  const g = new Game(ch, { save: snap })
  assert.equal(g.stage, s)
  assert.equal(g.objectiveTarget(), d.game.objectiveTarget(), `阶段 ${s} 读档后的目标变了`)
  const s1 = g.enemy('s1')
  if (s === 2 || s === 3) assert.ok(s1.state === 'stock' && s1.mode === 'post', '读档回来它还守在门口')
  if (s >= 1) assert.notEqual(s1.state, 'idle')
  if (s >= 5) assert.equal(g.enemy('hs').state, 'hidden')
  for (let i = 0; i < 60; i++) g.step(dt, idle, away)
  assert.ok(!g.p.dead)
}

// ---------- 寻路：同一间屋里也要绕开长货架 ----------
{
  const d = at(null, 1)
  const g = d.game
  g.god = true
  g.enemy('s1').state = 'hidden'
  const e = g.spawn({ id: 'probe', kind: 'hollow', x: 17, z: 8, state: 'chase' })
  d.goto(17, 13)
  assert.ok(!g.canSee(e.x, e.z, d.p.x, d.p.z), '中间隔着一排货架')
  d.advance(sec(14))
  assert.ok(dist(e, d.p) < 2.2, '它绕过来了，没有蹭在货架上')
}

// ---------- 从头到尾实走一遍 ----------
seeded(2117, () => {
  const game = new Game(ch)
  const p = game.p
  const count = {}
  const dins = {}
  const log = process.env.CH2_LOG ? (...a) => console.log(game.time.toFixed(1).padStart(6), ...a) : () => {}
  const tick = (inp = {}) => {
    game.step(dt, { ...idle, ...inp }, { fx: -Math.sin(p.yaw), fz: -Math.cos(p.yaw), cos: 0.62 })
    for (const ev of game.events) {
      count[ev.type] = (count[ev.type] || 0) + 1
      if (ev.type === 'din') dins[ev.src] = (dins[ev.src] || 0) + 1
      if (ev.type === 'hurt') log('hurt', ev.kind, ev.dmg, 'hp', p.hp)
      if (ev.type === 'stage') log('stage', ev.stage)
    }
    game.events.length = 0
    assert.ok(!p.dead, `在阶段 ${game.stage} 倒下（${p.x.toFixed(1)}, ${p.z.toFixed(1)}）`)
  }
  const face = (x, z) => { p.yaw = Math.atan2(p.x - x, p.z - z) }
  const heal = () => p.hp < 62 && p.bands > 0 && p.heal <= 0
  // 只走不跑：这一层的规矩
  const walk = (...points) => {
    for (const [x, z] of points) {
      let frames = 0
      while (!game.ended && Math.hypot(p.x - x, p.z - z) > 0.2) {
        face(x, z)
        tick({ mz: Math.min(1, Math.hypot(p.x - x, p.z - z) * 2.5), healPressed: heal() })
        assert.ok(++frames < 1500, `路线阻塞：${[x, z]}（人在 ${p.x.toFixed(1)}, ${p.z.toFixed(1)}）`)
      }
    }
  }
  const wait = (cond, max, what) => {
    let frames = 0
    while (!cond()) {
      tick({ healPressed: heal() })
      assert.ok(++frames < sec(max), '等不到：' + what)
    }
  }
  const inspect = (id) => {
    const t = game.thing(id) || game.doors[id]
    face(t.x ?? (t.axis === 'x' ? t.at : t.pos), t.z ?? (t.axis === 'z' ? t.at : t.pos))
    tick()
    assert.equal(game.prompt?.id, id, `在 ${p.x.toFixed(1)}, ${p.z.toFixed(1)} 应该能互动 ${id}`)
    tick({ interactPressed: true })
  }
  const swap = (id) => {
    if (p.weapon === id) return
    tick({ weaponSlot: WEAPONS[id].slot })
    for (let i = 0; i < sec(CFG.SWAP) + 2; i++) tick()
    assert.equal(p.weapon, id)
  }
  const reload = () => {
    if (p.reserve <= 0 || p.mag >= WEAPONS[p.weapon].mag) return
    tick({ reloadPressed: true })
    while (p.reload > 0) tick()
  }
  // 朝一点开一枪：转身、举枪、等准星收住
  const shoot = (x, y, z) => {
    if (p.mag === 0) reload()
    face(x, z)
    while (p.aim < 0.75 || p.fireCd > 0) tick({ aim: true })
    const l = Math.hypot(x - p.x, y - 1.4, z - p.z)
    return game.shoot(p.x, 1.4, p.z, (x - p.x) / l, (y - 1.4) / l, (z - p.z) / l)
  }
  const awake = (e) => e.kind === 'hollow' && !['hidden', 'dead', 'dormant'].includes(e.state)
  const threats = (r) => game.enemies.filter((e) => awake(e) && dist(e, p) < r && game.canSee(p.x, p.z, e.x, e.z)).sort((a, b) => dist(a, p) - dist(b, p))
  // 清掉视线里的空壳：近了用霰弹，远了用手枪
  // keep：手枪弹只剩这么多发时当它没有（留着打铃），改用霰弹
  const fight = (r = 8, keep = 0) => {
    for (let n = 0; n < 60; n++) {
      const e = threats(r)[0]
      if (!e) break
      const d = dist(e, p)
      const shells = (p.weapons.shotgun?.mag || 0) + (p.ammo.shell || 0)
      const pistol = Math.max(0, p.weapons.pistol.mag + (p.ammo.pistol || 0) - keep)
      swap(shells > 0 && (d < 3.6 || pistol === 0) ? 'shotgun' : 'pistol')
      assert.ok(p.mag + p.reserve > 0, '子弹打光了')
      const prone = e.state === 'down'
      shoot(e.x, prone ? 0.25 : p.weapon === 'pistol' && d < 6 ? 1.6 : 1.05, e.z)
    }
    tick({ aim: false })
  }
  // 捡起附近掉在地上的补给
  const loot = () => {
    for (const d of [...game.drops]) {
      if (dist(d, p) > 8 || !game.canSee(p.x, p.z, d.x, d.z)) continue
      walk([d.x + (p.x > d.x ? 0.5 : -0.5), d.z])
      face(d.x, d.z)
      tick()
      if (game.prompt?.id === d.id) tick({ interactPressed: true })
    }
  }
  const s1 = game.enemy('s1')
  const far = (s, x, z, r) => () => s.state === 'dead' || (dist(s, { x, z }) > r && ['patrol', 'stock'].includes(s.state))

  // 坡道：取下那页纸，开门
  assert.equal(game.objectiveTarget(), 'rules2')
  walk([8.9, 4.6])
  inspect('rules2')
  walk([9.1, 4])
  inspect('RS')
  walk([11.5, 4], [13, 3])
  assert.equal(s1.state, 'patrol')
  // 仓储区：等它走到东头，从两排货架的缺口穿过去（缺口里立着瓶子，贴边走），再绕过值班室门口那两只
  const chicane = [[28.6, 16.75], [30.1, 16.75], [30.1, 17.9], [29.3, 18.9], [29.7, 20]]
  const cut = [[27.3, 3], [27.3, 8.6], [21.5, 8.6], [21.5, 11.7], [19.9, 13.2], [19.9, 16.8]]
  walk([27.3, 3])
  wait(() => s1.state === 'patrol' && s1.x > 36 && s1.z > 9, 70, '理货员走到东头')
  walk(...cut, ...chicane, [30.2, 20])
  inspect('SD')
  walk([32.5, 20], [38.6, 20.6])
  inspect('signin')
  assert.equal(game.stage, 2)
  walk([38.4, 18]), inspect('shellsD')
  walk([37, 18.1]), inspect('dutylog')
  walk([36, 18]), inspect('ammoD')
  walk([33.2, 21.6]), inspect('bandD')
  // 名单与储物箱：它去收货间门口站定了再出门
  wait(() => s1.state === 'stock', 80, '理货员到岗')
  walk([32.5, 20], ...[...chicane].reverse(), ...[...cut].reverse(), [28.8, 1.5])
  inspect('roster')
  walk([37, 1.9])
  inspect('mybox')
  walk([34, 1.9])
  inspect('box' + T.KEYBOX)
  assert.equal(game.stage, 3)
  assert.equal(s1.state, 'stock', '它守在收货间门口')
  // 拧开收音机把它引开，贴着货架从它身边错过去
  walk([27.3, 3], [27.3, 8.6], [21.5, 8.6], [21.5, 11.7], [22.9, 12.4])
  inspect('radio1')
  walk([21.4, 11.7], [14, 11.7], [11.4, 12.4], [11.4, 16], [13.5, 16.3])
  inspect('SC')
  walk([13.5, 18.2], [11.9, 20.5])
  assert.ok(dist(s1, p) > 6, '它被收音机留在了货架那头')
  inspect('cabinet')
  inspect('shotgun')
  assert.equal(game.stage, 4)
  // 灯灭：背靠值班柜，把站起来的都打掉
  wait(() => game.blackout <= 0, 4, '灯灭结束')
  for (let i = 0; i < 40 && !game.flags.ambushClear; i++) {
    fight(9)
    for (let k = 0; k < 20; k++) tick()
  }
  assert.ok(game.flags.ambushClear, '伏击清完')
  swap('shotgun')
  reload()
  loot()
  walk([12.3, 21.8]), inspect('ammoC')
  // 去冷库：从它那一圈的外面绕 —— 西边的过道、北边的巷子、东头
  walk([13.5, 18.2], [13.5, 16.4], [11.2, 15.6])
  wait(() => s1.state === 'patrol' && dist(s1, { x: 12, z: 10.5 }) > 11, 90, '理货员离开西边的过道')
  walk([11.2, 3], [37.9, 3])
  wait(() => s1.state === 'patrol' && dist(s1, { x: 38.3, z: 8.1 }) > 7 && s1.wp !== 3, 90, '理货员离开东头')
  walk([37.9, 6.6], [39.3, 7])
  inspect('SK')
  const hurtBefore = count.hurt || 0
  walk([41, 7])
  // 冷库：盘点表读一遍，不数，只取卡
  walk([41.2, 4.6]), inspect('tally')
  walk([43.2, 5.6], [56, 5.6], [56.3, 2])
  inspect('shellsK')
  walk([56.2, 7])
  assert.equal(count.hurt || 0, hurtBefore, '不数、不碰：取卡之前冷库里没有东西伤她')
  inspect('liftcard')
  assert.equal(game.stage, 5)
  wait(() => game.blackout <= 0, 4, '灯灭结束')
  // 回程：一条轨道一条轨道过。挡在路上的，盯着它打碎；其余的别背对着站住
  const hunting = () => game.enemies.filter((e) => e.kind === 'hanger' && e.state === 'hunt')
  const lane = 7
  for (const rail of [55, 51.5, 48, 44.5]) {
    walk([Math.min(56.2, rail + 2.6), lane])
    for (let n = 0; n < 12; n++) {
      fight(7)
      const gate = hunting().filter((e) => e.rail === rail && Math.abs(e.z - lane) < 1.9).sort((a, b) => Math.abs(a.z - lane) - Math.abs(b.z - lane))[0]
      if (!gate) break
      swap('pistol')
      shoot(gate.x, 1.97, gate.z)
    }
    tick({ aim: false })
    walk([rail - 1.6, lane])
  }
  fight(8)
  loot()
  walk([41.4, 7])
  wait(() => s1.state === 'patrol' && s1.x < 22, 90, '理货员走到西头')
  walk([39.4, 7], [39.4, 13.3], [32, 13.4], [30.1, 14.5], [30.1, 16.75], [30.1, 17.9], [29.3, 18.9], [28.9, 21.6], [20.3, 22.4], [20.3, 23.3])
  assert.ok(game.flags.coldOut)
  inspect('SP')
  // 停车场：先看发电机，再去店长的车里找摇把
  const s2 = game.enemy('s2')
  walk([20.3, 25.2], [11.7, 25.8]), inspect('ammoP')
  wait(() => s2.state === 'patrol' && s2.x > 24, 90, '理货员离开西头')
  walk([12.9, 27], [12.9, 30.6])
  inspect('gen')
  assert.ok(game.flags.genSeen)
  walk([13.2, 28.1], [31.6, 28.1])
  wait(far(s2, 31.6, 32, 9), 90, '理货员离开车道')
  walk([31.7, 34.6], [31.7, 35.9])
  inspect('carnote')
  walk([31.7, 37.3])
  inspect('tape')
  walk([31.7, 39.4], [30.4, 39.42])
  inspect('trunk')
  assert.ok(game.has('crank'))
  walk([31.7, 39.4], [31.7, 34.6])
  wait(far(s2, 31.6, 32, 9), 90, '理货员离开车道')
  walk([31.6, 28.1], [13.2, 28.1])
  // 等它走到停车场那头再摇：棘齿的响声传十六米
  wait(() => s2.state === 'patrol' && s2.x > 30 && s2.wp === 0, 90, '理货员走到东头')
  walk([12.9, 30.6])
  face(T.GEN.x, T.GEN.z)
  for (let i = 0; i < sec(T.GEN_TIME + 2) && !game.power; i++) tick({ interactHeld: true })
  assert.equal(game.stage, 6)
  // 发电机在吼：贴着北边走，别回头
  walk([13.2, 28.1], [37.2, 28.1], [37.2, 29.6], [42.4, 29.9], [43.2, 32], [45.2, 32])
  walk([46.5, 25.9]), inspect('shellsL')
  walk([47.4, 25.9]), inspect('ammoL')
  walk([48.2, 25.9]), inspect('bandL')
  walk([56.9, 34.4]), inspect('liftnote')
  swap('shotgun'), reload()
  swap('pistol'), reload()
  walk([56.9, 29.7]), inspect('liftpanel')
  assert.equal(game.stage, 7)
  // 守点：站在东南角。理货员进来了就打响北墙的铃把它钉住；门中途开了不进
  const home = [55.6, 36.2]
  walk(home)
  const s3 = game.enemy('s3')
  const [bx, bz, by] = T.BELLS[1]
  let rings = 0
  while (game.stage === 7) {
    const live = !['hidden', 'dead'].includes(s3.state)
    if (live && game.b1.bells[1] < 2.5 && p.weapons.pistol.mag + (p.ammo.pistol || 0) > 0) {
      swap('pistol')
      const h = shoot(bx, by, bz + 0.03)
      rings++
      log('ring', game.b1.bells[1] > 8, h && h.kind, 's3', s3.state, s3.x.toFixed(1), s3.z.toFixed(1), 'hp', s3.hp, 'hold', game.b1.hold.toFixed(1), 'ammo', p.mag, p.reserve)
    }
    // 省着打：放进六米再打头；手枪弹见底以后留四发给铃，放它们走近了用霰弹——铃还响着，理货员不会被这一枪引过来
    const spare = p.weapons.pistol.mag + (p.ammo.pistol || 0)
    fight(spare > 4 ? 6 : 3.4, 4)
    assert.ok(p.x < T.LIFT_X - 0.5, '门开着也不进')
    for (let k = 0; k < 12 && game.stage === 7; k++) tick({ healPressed: heal() })
    if (dist(p, { x: home[0], z: home[1] }) > 1.2 && !threats(5).length) walk(home)
  }
  assert.ok(game.flags.fakeObeyed && !game.flags.fakeTaken)
  fight(6)
  walk([56.6, 32], [T.LIFT_X + 0.5, 32])
  assert.ok(game.ended && count.chapterEnd === 1)
  assert.ok(game.time > 240, '熟练路线也不该短于四分钟')
  assert.equal(dins.run || 0, 0, '全程没有跑过')
  assert.equal(dins.bottle || 0, 0, '没碰倒瓶子')
  assert.equal(count.holdCatch, 2)
  assert.ok(count.shatter >= 1 && count.kill >= 8)
  assert.ok(rings >= 3 && rings <= 12, '铃要接着打，但不是每秒都打')
  assert.ok(!['dead', 'hidden'].includes(s3.state) && (count.stockerSwing || 0) === 0, '理货员一直被铃留着，没朝她挥过手')
  assert.equal(game.read.size, 8, '八份文档都读到了')
  console.log(`负一层固定路线 · ${game.time.toFixed(1)} 秒模拟时间 · 受伤 ${count.hurt || 0} 次 · 包扎 ${count.healed || 0} 次 · 击杀 ${count.kill} · 打碎 ${count.shatter} · 敲铃 ${rings} 次 · 余弹 手枪 ${p.weapons.pistol.mag + (p.ammo.pistol || 0)} 霰弹 ${p.weapons.shotgun.mag + (p.ammo.shell || 0)} · 生命 ${p.hp}`)
})

console.log('ch2 ok')
