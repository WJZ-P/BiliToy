// 第三章「营业中」—— 顶层。整层灯火通明、音乐照放，一个活人也没有；广播开始直接对「顾客」下命令。
// 流程：货梯厅 → 办公区（学「停止走动」）→ 人事部（留言、档案柜、播音证，学「闭上眼睛」）
//      → 中庭回廊（在模特堆里照着广播走，去服务台登记）→ 前厅 → 广播室（老周）
//      → 拔掉店长的工牌 → 前厅的店长战 → 回广播室二选一。
// 数据与台词在 ch3/map.js，敌人种类在 ch3/kinds.js，广播指令在 ch3/directive.js，画面在 ch3/view.js。
// 接口说明见 docs/chapter-api.md。
import { DEVICES } from '../registry.js'
import { holdDevice, keypadDevice } from '../devices.js'
import {
  rooms, walls, doors, lockText, props, things, notes, items, enemies, lamps, emergency, decals,
  objectives, intro, pa, LINES, BELLS, epilogues, endings
} from './ch3/map.js'
import { kinds, BOSS, HUNT_RULE, WATCH, wakeCrowd, crowdSurge, crowdRelease, clerksStare, startHunt, endHunt, armBoss, stageOnlookers } from './ch3/kinds.js'
import { announce, endDirective, stepDirective, directiveHud } from './ch3/directive.js'
import { view } from './ch3/view.js'

const CODE = '0927'
// 回廊里的指令表：[种类, 生效秒数, 下一条之前的间隔]。第一条固定是「停止走动」
const PATTERN = [['stop', 4.5, 8], ['eyes', 5.5, 9], ['stop', 5, 8], ['stop', 4, 9], ['eyes', 6.5, 9]]
const HUNT = 13
// 店长战：老周念一次「停止走动」管多久（按阶段）；同一只铃要等多久才复位
const STOP_LEN = [0, 4.6, 4.4, 4.4]
const BELL_CD = 22
const BELL_GAP = 5
// 打空以后南墙抽屉的补给：拿走以后再打空，隔这么久再弹一盒
const DRY_CD = 25
const tune = { CODE, PATTERN, HUNT, HUNT_RULE, WATCH, STOP_LEN, BELL_CD, BELL_GAP, DRY_CD, BOSS }

// ---------- 小工具 ----------
const say = (g, text, who) => g.emit('say', { text, who })
// 有名字的台词：有录音就出声，没有就只出字幕
const line = (g, id, delay = 0) => g.emit('voice', { id, text: LINES[id][1], style: LINES[id][0], delay })
// 广播里要立刻开口的句子（抓到违规、最后一次报时）：不走通用的「叮咚 + 等一拍」，由 view 直接播
const paNow = (g, id) => g.emit('paNow', { id })
// 脚本用的定时器：跟着游戏时间走，不进存档（读档后由阶段和标记重新起头）
const after = (g, t, fn) => g.c3.q.push({ t, fn })

function rise(g, id) {
  const e = g.enemy(id)
  if (e.state !== 'dormant') return
  e.state = 'rise'
  e.t = 0
  g.emit('rise', { id })
}

function shut(g, id) {
  Object.assign(g.doors[id], { open: false, t: 0, locked: true, lock: 'fight' })
  g.rebuildBlockers()
}

function reopen(g, id) {
  const d = g.doors[id]
  d.locked = false
  d.lock = doors[id].lock
  g.openDoor(id)
}

const managerIdle = (g) => !g.manager.boss && g.manager.state === 'dormant'

// ---------- 广播指令的后果 ----------
function onViolation(g, d) {
  const c = g.c3
  if (c.fight) {
    const m = g.manager
    // 她自己动了：周叔那一句就不作数了，店长跟着松开
    if (d.kind === 'stop') return endDirective(g, 'broken')
    // 熄灯时亮着手电，等于替他指路
    m.tx = g.p.x
    m.tz = g.p.z
    if (m.state === 'walk') {
      m.state = 'windup'
      m.t = 0
      g.emit('managerWindup', { id: m.id, x: m.x, z: m.z })
    }
    return
  }
  if (d.kind === 'stop') {
    if (g.stage < 3) {
      // 办公区的第一次：没有人来抓，只是所有的头一齐转了过来
      clerksStare(g)
      return g.emit('scare', { id: 'stare' })
    }
    endDirective(g, 'broken')
    startHunt(g, HUNT)
    return paNow(g, 'ch3_caught')
  }
  if (g.stage < 3) {
    // 人事部的第一次：墙角那位趁黑站起来了
    g.flags.hpUp = true
    return rise(g, 'hP')
  }
  if (d.count === 1) paNow(g, 'ch3_peek')
  crowdSurge(g, 2.2)
}

// 人事部的「闭上眼睛」结束：照做了的，墙角那位只是换了个地方坐；没照做的，它已经站起来了
function eyesTutEnd(g, clean) {
  const f = g.flags
  f.eyesTutDone = true
  if (clean && !f.hpUp) {
    f.hpMoved = true
    moveHP(g)
    g.emit('scare', { id: 'corner' })
  }
  // 办公区的同事趁这几秒站起来了
  wakeCrowd(g, ['O'])
  g.emit('checkpoint')
}

function moveHP(g) {
  const h = g.enemy('hP')
  if (h.state === 'dormant') Object.assign(h, { x: 31.3, z: 8.9, yaw: 2.3, wake: 'near', dist: 2.6, minStage: 0 })
}

// ---------- 店长战 ----------
function startFight(g) {
  const c = g.c3
  c.fight = true
  c.eyesIn = 0
  c.bellCd = 0
  c.bells = {}
  shut(g, 'VS')
  shut(g, 'RV')
  const m = g.manager
  // 贴着墙摸到门口才看见他的话，他还没来得及让开：开场先顿一拍，不让第一下落在门槛上
  const close = Math.hypot(m.x - g.p.x, m.z - g.p.z) < 4.5
  m.state = close ? 'recover' : 'walk'
  m.t = close ? -0.9 : 0
  // 读档从后面的阶段接着打：围观的那一圈已经站在那儿了
  if (m.phase > 1) stageOnlookers(g, m.phase)
  g.emit('bossStart', { x: m.x, z: m.z })
}

function fightStep(g, dt) {
  const c = g.c3
  // 两次按铃之间的间隔从上一句念完算起：周叔也要喘口气
  if (!g.dir) c.bellCd = Math.max(0, c.bellCd - dt)
  c.dryCd = Math.max(0, c.dryCd - dt)
  for (const id of BELLS) c.bells[id] = Math.max(0, (c.bells[id] || 0) - dt)
  // 换阶段以后，百货自己插播一条「闭上眼睛」：这几秒谁也看不见谁
  if (c.eyesIn > 0 && (c.eyesIn -= dt) <= 0 && !announce(g, 'eyes', c.eyesLen)) c.eyesIn = 0.5
}

function endFight(g) {
  const c = g.c3
  c.fight = false
  c.eyesIn = 0
  endDirective(g, 'cut')
  g.power = true
  reopen(g, 'VS')
  reopen(g, 'RV')
  g.setStage(8)
}

// ---------- 老周 ----------
function startTalk(g) {
  const c = g.c3
  c.talking = true
  const seq = [[0, 'ch3_zhou_1'], [3.4, 'ph_take_you_out'], [6.4, 'ch3_zhou_2'], [10.6, 'ch3_zhou_why'], [16.6, 'ch3_zhou_machine']]
  for (const [t, id] of seq) after(g, t, () => line(g, id))
  after(g, 22.5, () => {
    c.talking = false
    g.flags.talked = true
    g.setStage(6)
  })
}

// ---------- 结局 ----------
// 选完以后人就站在原地：剩下的十来秒是看和听，然后才收场
function startEnding(g, ending) {
  const c = g.c3
  const p = g.p
  const z = g.zhou
  g.flags.ending = ending
  c.end = { ending, x: p.x, z: p.z }
  endDirective(g, 'cut')
  g.emit('ending', { ending })
  if (ending === 'A') {
    // 关掉广播：整层的灯跟着灭，百货停在 21:18
    g.power = false
    z.state = 'rest'
    z.t = 0
    after(g, 1.4, () => paNow(g, 'endA_time'))
    after(g, 6.8, () => line(g, 'endA_zhou'))
    after(g, 10.4, () => g.finish({ ending }))
  } else {
    // 替他念完：他站起来走出去，话筒前换了人
    after(g, 0.6, () => line(g, 'endB_zhou'))
    after(g, 1.2, () => {
      z.state = 'stand'
      z.t = 0
    })
    after(g, 5, () => paNow(g, 'endB_pa_phoebe'))
    after(g, 12, () => g.finish({ ending }))
  }
}

// ---------- 装置 ----------
const devices = {
  // 人事部的电话：两段留言。「人事」从头到尾只是一条接在广播上的线
  phone: {
    label: (g) => g.flags.tape ? '再听一遍留言' : '听留言',
    use(g) {
      const c = g.c3
      if (c.tapeT > 0) return
      const first = !g.flags.tape
      g.flags.tape = true
      c.tapeT = 9
      g.emit('tape')
      line(g, 'ch3_hr_tape1', 0.5)
      line(g, 'ch3_hr_tape2', 5.6)
      if (first) after(g, 9.6, () => say(g, '……人事部没有人。'))
    }
  },
  // 候补档案柜：按工号归档。「下一位」的工号印在在岗表最后一行，也印在她自己的工牌上
  cabinet: keypadDevice({
    code: CODE, title: '候补档案柜',
    hint(g, misses) {
      if (misses >= 2) return '办公区南墙的在岗表，最后一行是打印的：替班，菲比。工号印在名字前面。'
      if (misses === 1) return '红灯闪了一下。标签写的是「候补」——下一位到岗的是谁？'
      return '四位数。柜门上贴着标签：「候补档案 · 按工号归档」。'
    }
  }),
  // 服务台登记：三栏，按住的时候背后没有人替她看着
  reg: holdDevice({
    time: 6.5, steps: 3, radius: 1.9, text: '登记', unit: '栏',
    use(g) {
      if (g.stage > 3) say(g, '登记簿合上了。最后一行的墨已经干了。')
    },
    active: (g) => g.stage === 3,
    done(g) {
      g.doors.RV.locked = false
      g.openDoor('RV')
      g.setStage(4)
    }
  }),
  // 打卡机照常存档；店长战里不让存
  save: {
    use(g, t) {
      if (g.c3.fight) return say(g, '现在不行。')
      DEVICES.save.use(g, t)
    }
  },
  zhou: {
    label: (g) => g.stage === 5 && !g.c3.talking ? '和周叔说话' : '周叔',
    use(g) {
      const c = g.c3
      if (c.end || c.talking || c.zhouCd > 0) return
      if (g.stage <= 5) return startTalk(g)
      c.zhouCd = 6
      line(g, g.stage === 6 ? 'ch3_zhou_machine' : g.stage === 7 ? 'ch3_zhou_read' : 'ch3_zhou_3')
    }
  },
  // 工牌机：店长的牌还插着，所以他是「员工」，广播管不到他。拔掉以后他只是个没走的顾客
  punch: holdDevice({
    time: 3, radius: 1.9, text: '拔出店长的工牌',
    use(g) {
      if (g.stage < 6) say(g, '墙上的工牌机。最上面一格插着一张牌：0001。')
      else if (g.stage > 6) say(g, '最上面那一格空了。')
    },
    active: (g) => g.stage === 6,
    done(g) {
      g.p.items.mbadge = true
      g.blackout = 0.9
      armBoss(g)
      g.emit('pickup', { id: 'mbadge', label: '店长的工牌' })
      g.emit('scare', { id: 'punch' })
      // 进阶段 = 存检查点：店长战之前的最后一个存档就在这里
      g.setStage(7)
      // 等「楼下有什么东西转过了头」那一句看完，周叔再开口
      line(g, 'ch3_zhou_read', 4.2)
    }
  }),
  // 前厅墙上的呼叫铃：按一下，周叔替她念一句「停止走动」。没了工牌的店长也得停
  bell: {
    label: (g, t) => !g.c3.fight ? '呼叫铃' : g.c3.bells[t.id] > 0 ? '呼叫铃（还没复位）' : '按呼叫铃',
    use(g, t) {
      const c = g.c3
      const m = g.manager
      if (!c.fight) return say(g, g.stage >= 8 ? '铃不响了。' : '呼叫铃。按下去，没有人来。')
      if (c.bells[t.id] > 0 || c.bellCd > 0 || g.dir || m.state === 'kneel') return g.emit('bellDead', { id: t.id })
      if (!announce(g, 'stop', STOP_LEN[m.phase], 'zhou')) return
      c.bells[t.id] = BELL_CD
      c.bellCd = BELL_GAP
      g.flags.bellUsed = true
      g.emit('bell', { id: t.id, x: t.x, z: t.z })
    }
  },
  // 两个结局：都要按住，免得路过时碰到。半径和互动提示一样大：看得见提示却按不动，会让人以为坏了
  cut: holdDevice({
    time: 2.6, radius: 1.9, text: '拉下总闸',
    active: (g) => g.stage === 8 && !g.c3.end,
    done: (g) => startEnding(g, 'A')
  }),
  mic: holdDevice({
    time: 2.6, radius: 1.9, text: '替他念完',
    active: (g) => g.stage === 8 && !g.c3.end,
    done: (g) => startEnding(g, 'B')
  })
}

// ---------- 目标 ----------
function objectiveTarget(g) {
  const room = g.roomAt(g.p.x, g.p.z)
  switch (g.stage) {
    case 0: return 'OR'
    case 1: return room !== 'P' ? 'OP' : g.flags.cabinetOpen ? 'pass' : 'cabinet'
    case 2: return 'OR'
    case 3: return 'reg'
    case 4: return 'RV'
    case 5: return room === 'S' ? 'zhou' : 'VS'
    case 6: return 'punch'
    case 7: {
      // 最近的一只还能按的铃
      const p = g.p
      const ready = BELLS.filter((id) => !(g.c3.bells[id] > 0)).map((id) => g.thing(id))
      ready.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))
      return ready[0]?.id ?? null
    }
  }
  return null
}

function objective(g) {
  if (g.flags.ending) return ''
  if (g.stage === 1 && g.roomAt(g.p.x, g.p.z) === 'P') return g.flags.cabinetOpen ? '拿上抽屉里的播音证' : '打开人事部的候补档案柜（四位工号）'
  if (g.stage === 7 && !g.c3.fight) return '他在前厅等着。准备好了再出去'
  if (g.stage === 7 && g.manager.state === 'kneel') return '他跪下了。走过去，踢倒他'
  if (g.stage === 7) {
    const m = g.manager
    if (m.state === 'frozen') return '店长定住了。站着别动，开枪打他'
    if (g.dir?.src === 'zhou' && g.dir.phase === 'warn') return '周叔在念了。站住，准备开枪'
    if (m.state === 'stagger' || m.state === 'crash') return '他踉跄了。开枪，或者贴上去踢他'
    if (!g.dir && g.c3.bellCd > 0) return '等周叔缓口气，再去按另一只呼叫铃'
  }
  // 只说屋里有什么，不说按了会怎样
  if (g.stage === 8 && g.roomAt(g.p.x, g.p.z) === 'S') return '桌子底下有电闸。周叔旁边空着一个播音席'
  return objectives[g.stage]
}

// ---------- 每步 ----------
function triggers(g, once, room) {
  const p = g.p
  const c = g.c3
  once('open', g.time > 1.5, () => g.emit('pa', { id: 'open' }))
  once('bright', g.time > 9 && room === 'L', () => say(g, '灯全亮着。音乐也放着。……人呢。'))
  once('office', room === 'O', () => g.emit('scare', { id: 'office' }))
  // 第一次「停止走动」：办公区里没有东西会来抓她，只是让她知道广播在对谁说话
  once('tutStop', room === 'O' && p.x > 15.2 && !g.dir, () => announce(g, 'stop', 5))
  once('enterP', room === 'P', () => {
    g.setStage(1)
    // 留言不是必经的：把人往电话那边引一句，「人事是谁」才不会只留给翻东西的人
    say(g, '人事部。桌上的电话，留言灯在闪。')
  })
  once('atrium', room === 'R' && g.stage >= 2, () => g.setStage(3))
  once('front', room === 'V' && g.stage >= 4, () => {
    // 前厅听不到回廊的指令；店长也不追到这里
    endDirective(g, 'cut')
    g.power = true
    endHunt(g)
    g.setStage(5)
    g.emit('pa', { id: 'time' })
  })
  once('seeZhou', room === 'S', () => {
    g.emit('scare', { id: 'zhou' })
    line(g, 'ph_zhoushu', 0.9)
  })
  // 拔了工牌以后第一次看见他：就站在门外，进不来
  once('bossDoor', g.stage === 7 && !c.fight && g.manager.stare > 0, () => g.emit('scare', { id: 'door' }))
  if (g.stage === 7 && !c.fight && room === 'V' && p.z > 16.4) startFight(g)
  once('zhou3', g.stage === 8 && room === 'S', () => line(g, 'ch3_zhou_3', 0.8))
  // 两样东西各看一眼：只说眼前有什么，不说按下去会怎样
  if (g.stage === 8 && room === 'S' && !c.end && g.flags.zhou3) {
    once('nearCut', Math.hypot(p.x - 45, p.z - 6.05) < 2, () => say(g, '闸把上落了一层灰。只有一处是干净的，四个指头宽。'))
    once('nearMic', Math.hypot(p.x - 49, p.z - 5.8) < 2, () => say(g, '稿子摊在最后一页。旁边那把椅子空着，高度已经调好了——是她的身高。'))
  }
}

function playerStep(g, dt, inp) {
  const c = g.c3
  const p = g.p
  const room = g.roomAt(p.x, p.z)
  if (c.end) {
    // 结局演出：人钉在原地
    p.x = c.end.x
    p.z = c.end.z
    p.vx = p.vz = p.speed = 0
  }
  for (let i = c.q.length - 1; i >= 0; i--) if ((c.q[i].t -= dt) <= 0) c.q.splice(i, 1)[0].fn()
  if (g.ended || c.end) return
  c.tapeT = Math.max(0, c.tapeT - dt)
  c.zhouCd = Math.max(0, c.zhouCd - dt)
  stepDirective(g, dt, inp, onViolation)
  // 人事部：拿到播音证以后一小会儿，「请顾客闭上眼睛」
  if (g.stage === 2 && !g.flags.eyesTut && !g.dir && room === 'P') {
    c.tutT += dt
    if (c.tutT > 1.4) {
      g.flags.eyesTut = true
      announce(g, 'eyes', 6)
    }
  }
  // 回廊：照着指令表一条一条播。店长下台追人的时候广播不插话
  if ((g.stage === 3 || g.stage === 4) && room === 'R' && !g.dir && managerIdle(g)) {
    c.sched.t -= dt
    if (c.sched.t <= 0) {
      const [kind, len, gap] = g.flags.resumed ? PATTERN[c.sched.i++ % PATTERN.length] : PATTERN[0]
      announce(g, kind, len)
      c.sched.t = gap
    }
  }
  if (c.fight) fightStep(g, dt)
}

// HUD 提示条：广播指令；店长战里第一次按铃之前提示一下铃是干什么的
function hud(g) {
  const n = directiveHud(g)
  if (n) return n
  // 违规以后店长下台的那十几秒：指令已经作废，但账还没算完，屏幕上得一直看得见
  const m = g.manager
  if (!m.boss && m.mode === 'hunt' && m.state !== 'dormant' && m.state !== 'return') {
    return { kind: 'bad', v: Math.max(0, m.huntT) / HUNT, text: m.state === 'wake' ? '店长正在下台' : '店长在找你　·　躲到他看不见的地方' }
  }
  if (g.c3.fight && !g.flags.bellUsed) return { kind: 'hint', v: 0, text: '按墙上的呼叫铃　·　周叔念「停止走动」时，店长会定住' }
  return null
}

// 店长战的血条：两道刻度是换阶段的地方；最后一段打空他跪下，要走过去踢倒
function bossBar(g) {
  const m = g.manager
  if (g.stage !== 7 || !g.c3.fight || !m?.boss || m.state === 'dead') return null
  const state = m.state === 'frozen' ? '定住了 · 伤害加倍' : m.state === 'kneel' ? '跪下了 · 踢倒他' : m.state === 'stagger' || m.state === 'crash' ? '踉跄' : ''
  return { name: '店长', v: Math.max(0, m.hp) / BOSS.HP, marks: [BOSS.P2 / BOSS.HP, BOSS.P3 / BOSS.HP], state }
}

// ---------- 读档 / 调试 ----------
// 敌人不存位置：按阶段和标记把该醒的叫醒、该挪的挪好
function wake(g) {
  const f = g.flags
  const up = (id) => {
    const e = g.enemy(id)
    if (e.state === 'dormant') e.state = 'chase'
  }
  // 检查点可能正好落在「闭上眼睛」的那几秒里：读回来灯是亮的
  g.power = true
  if (f.eyesTutDone) wakeCrowd(g, ['O'])
  // 没照做的那一位：读回来时让它从墙角重新站起来，别一睁眼就已经在背后追
  if (f.hpUp) {
    const h = g.enemy('hP')
    if (h.state === 'dormant') Object.assign(h, { state: 'rise', t: 0 })
  } else if (f.hpMoved) moveHP(g)
  if (f.resumed) wakeCrowd(g, ['R'])
  if (g.holds.reg?.notch >= 1 || g.holds.reg?.done) up('hR1')
  if (g.stage >= 4) up('hR2')
  if (g.stage === 7) armBoss(g, f.bossPhase || 1)
  if (g.stage >= 8) g.manager.state = 'dead'
  g.c3.sched.i = f.resumed ? 1 : 0
}

function debug(g, stage) {
  const p = g.p
  const f = g.flags
  const at = (x, z, yaw = 0) => Object.assign(p, { x, z, yaw })
  const open = (...ids) => ids.forEach((id) => {
    g.doors[id].locked = false
    g.doors[id].open = true
    g.doors[id].t = 1
  })
  Object.assign(f, { open: true, bright: true, office: true, tutStop: true })
  open('LO')
  if (stage >= 1) {
    f.enterP = true
    at(28.4, 6.5, -Math.PI / 2)
  }
  if (stage >= 2) {
    Object.assign(f, { tape: true, cabinetSeen: true, cabinetOpen: true, eyesTut: true, eyesTutDone: true, hpMoved: true })
    g.taken.add('pass')
    p.items.pass = true
    open('OP')
    at(31.6, 6.5, Math.PI / 2)
  }
  if (stage >= 3) {
    f.atrium = true
    open('OR')
    at(20, 14.6, Math.PI)
  }
  if (stage >= 4) {
    f.resumed = true
    g.holds.reg = { v: 1, notch: 2, done: true }
    open('RV')
    at(5.2, 28.6, -Math.PI / 2)
  }
  if (stage >= 5) {
    f.front = true
    at(41.6, 23, -Math.PI / 2)
  }
  if (stage >= 6) {
    Object.assign(f, { seeZhou: true, talked: true })
    open('VS')
    at(46.4, 9.4, 0.5)
  }
  if (stage >= 7) {
    g.holds.punch = { v: 1, notch: 0, done: true }
    p.items.mbadge = true
    at(50.5, 13.4, Math.PI)
  }
  if (stage >= 8) {
    f.bellUsed = true
    at(47.4, 11.6, 0)
  }
  g.stage = stage
  g.rebuildBlockers()
  wake(g)
}

export default {
  id: 'ch3', kicker: '第三章', title: '营业中', mapTitle: '白鲸百货 · 顶层', next: null,
  // 「回到最后的选择」摆到这一阶段：店长倒下，广播室里电闸和话筒都在
  choiceStage: 8,
  // 这一层灯火通明：一开始就通着电，而且灯不会像一层那样闪回应急红
  power: true, steadyLight: true,
  rooms, walls, doors, lockText, props, things, notes, items, enemies, lamps, emergency, decals,
  start: { x: 2.2, z: 4.5, yaw: -Math.PI / 2 },
  // 不经第二章直接进来：带着第二章通关时差不多的家当（霰弹枪是负一层发的）
  loadout: {
    hp: 100, bands: 2, weapon: 'pistol', weapons: { pistol: { mag: 8 }, shotgun: { mag: 4 } },
    ammo: { pistol: 20, shell: 4 }, items: { badge: true }
  },
  objectives, intro, pa, kinds, tune,

  setup(g) {
    g.dir = null
    g.manager = g.enemy('manager')
    g.zhou = g.enemy('zhou')
    // 工牌是一路带上来的；万一上一章的记录里没有，也不能把人关在货梯厅
    g.p.items.badge = true
    // 本章脚本的临时状态（不进存档）
    g.c3 = { q: [], sched: { i: 0, t: 4 }, tutT: 0, tapeT: 0, zhouCd: 0, talking: false, fight: false, bells: {}, bellCd: 0, dryCd: 0, eyesIn: 0, eyesLen: 0, end: null }
  },
  restore: wake,
  on: {
    pickup(g, ev) {
      if (ev.id === 'pass') g.setStage(2)
    },
    // 闸机不认工牌：这才知道要去人事部
    locked(g, ev) {
      if (ev.id === 'OR') g.setStage(1)
    },
    codeOk(g, ev) {
      if (ev.id === 'cabinet') say(g, '抽屉里只有一份档案。封面上是她自己的名字。')
    },
    holdCatch(g, ev) {
      // 登记到第二栏：长凳边的导购站起来了
      if (ev.id === 'reg' && ev.notch === 1) rise(g, 'hR1')
    },
    stage(g, ev) {
      if (ev.stage === 4) rise(g, 'hR2')
    },
    directive(g, ev) {
      // 店长战换阶段的那一次「闭上眼睛」念完：灯亮回来，前厅里多了一圈人
      if (g.c3.fight && ev.kind === 'eyes' && ev.phase === 'end') stageOnlookers(g, g.manager.phase)
      if (ev.phase !== 'end' || ev.src !== 'store' || g.c3.fight) return
      if (ev.kind === 'eyes' && g.stage === 2 && !g.flags.eyesTutDone) return eyesTutEnd(g, ev.clean)
      if (ev.kind !== 'stop') return
      // 叫停的这几秒它们围到了身边：放行以后缓一拍再伸手
      crowdRelease(g)
      // 回廊里第一次听完「请继续购物」：顾客们开始逛了
      if (g.stage >= 3 && !g.flags.resumed) {
        g.flags.resumed = true
        wakeCrowd(g, ['R'])
      }
    },
    managerPhase(g, ev) {
      const c = g.c3
      endDirective(g, 'cut')
      c.eyesIn = 2.2
      c.eyesLen = ev.phase === 2 ? 5.5 : 6.5
      if (ev.phase === 3) line(g, 'ch3_zhou_tired', 1)
      // 每打进一个阶段存一次：倒下以后从这个阶段接着打，前面磨掉的血不用再磨一遍
      g.flags.bossPhase = ev.phase
      g.emit('checkpoint')
    },
    // 他跪下了：周叔不用再念，她走过去不算违反
    managerKneel(g) {
      g.c3.eyesIn = 0
      endDirective(g, 'cut')
    },
    // 最后阶段他自己挣开：周叔那一句也就到这儿。不然横幅还挂着「停止走动」，她得陪着站在原地等他走过来
    managerFree(g, ev) {
      if (ev.early) endDirective(g, 'cut')
    },
    managerDown: endFight,
    // 两把枪都打空了还没打倒他：南墙的铃底下弹出一盒子弹。拿走以后又打空，隔一阵再弹一盒——
    // 这一战不该因为前面花光了子弹就变成只能读档
    dry(g) {
      const p = g.p
      const c = g.c3
      if (!c.fight || c.dryCd > 0) return
      const left = Object.values(p.weapons).reduce((n, w) => n + w.mag, 0) + Object.values(p.ammo).reduce((n, a) => n + a, 0)
      if (left > 0) return
      // 上一盒还躺在抽屉里：不用再弹
      if (g.flags.dry && !g.taken.has('ammoV2')) return
      g.flags.dry = true
      g.taken.delete('ammoV2')
      c.dryCd = DRY_CD
      g.emit('scare', { id: 'drawer' })
    }
  },
  devices, objectiveTarget, objective, triggers, playerStep, hud, bossBar, debug,
  // 店长战里两把枪都打空有南墙的抽屉（见上面的 dry），不再走通用的「衣袋里最后几发」
  ownDry: (g) => g.c3.fight,
  // 最后一章：按结局给收尾过场和结算页
  epilogue: (g, ending) => epilogues[ending] || null,
  results: (g, ending) => endings[ending] || null,
  view
}
