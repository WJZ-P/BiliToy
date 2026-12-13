// 第一章「闭店」：白鲸百货一层。数据 + 本章流程脚本 + 本章专属的画面 / 台词。
// 章节接口说明见 docs/chapter-api.md；最小模板见 ch2.js。
// 坐标：x 向东 0–46，z 向南 0–32。
import { defProps } from '../map.js'
import { arrangeMannequins } from '../enemies.js'
import { holdDevice, keypadDevice } from '../devices.js'

const CODE = '2117'
const HOIST_TIME = 9
const HOIST = { x: 45.3, z: 30.6 }

// ---------- 数据 ----------
const rooms = [
  { id: 'G', name: '试衣间', x0: 0, z0: 18, x1: 7, z1: 24, floor: 'carpet', inner: true },
  { id: 'A', name: '员工更衣室', x0: 0, z0: 0, x1: 10, z1: 8, floor: 'tile', safe: true },
  { id: 'B', name: '员工通道', x0: 10, z0: 0, x1: 34, z1: 8, floor: 'concrete' },
  { id: 'F', name: '保安室', x0: 34, z0: 0, x1: 46, z1: 8, floor: 'tile' },
  { id: 'C', name: '女装区', x0: 0, z0: 8, x1: 26, z1: 24, floor: 'carpet' },
  { id: 'E', name: '玩具区', x0: 26, z0: 8, x1: 46, z1: 24, floor: 'carpet' },
  { id: 'H', name: '配电间', x0: 10, z0: 24, x1: 20, z1: 32, floor: 'concrete' },
  { id: 'I', name: '卸货通道', x0: 20, z0: 24, x1: 46, z1: 32, floor: 'concrete' },
  // 卷帘外面：不是街，是往下的坡道。只用来判定「出去了」，地面由 view.build 自己搭。
  { id: 'OUT', name: '卸货坡道', x0: 46, z0: 26, x1: 54, z1: 30, floor: 'concrete', outside: true }
]

// 墙线：axis 'x' 表示墙在 x=at 处沿 z 延伸；doors 是墙上的门洞
const walls = [
  { axis: 'x', at: 0, from: 0, to: 24 },
  { axis: 'z', at: 0, from: 0, to: 46 },
  { axis: 'x', at: 46, from: 0, to: 32, doors: ['exit'] },
  { axis: 'z', at: 32, from: 10, to: 46 },
  { axis: 'x', at: 10, from: 24, to: 32 },
  { axis: 'z', at: 24, from: 0, to: 10 },
  { axis: 'x', at: 10, from: 0, to: 8, doors: ['AB'] },
  { axis: 'x', at: 34, from: 0, to: 8, doors: ['BF'] },
  { axis: 'z', at: 8, from: 0, to: 46, doors: ['BC'] },
  { axis: 'x', at: 26, from: 8, to: 24, doors: ['CE'] },
  { axis: 'z', at: 24, from: 10, to: 46, doors: ['CH', 'EI'] },
  { axis: 'x', at: 20, from: 24, to: 32 },
  { axis: 'x', at: 7, from: 18, to: 24, doors: ['CG'] },
  { axis: 'z', at: 18, from: 0, to: 7 }
]

const doors = {
  AB: { axis: 'x', at: 10, pos: 4, w: 1.3, rooms: ['A', 'B'], lock: null, label: '更衣室的门' },
  BF: { axis: 'x', at: 34, pos: 4, w: 1.3, rooms: ['B', 'F'], lock: 'badge', label: '保安室' },
  BC: { axis: 'z', at: 8, pos: 16, w: 2.2, rooms: ['B', 'C'], lock: null, label: '通往卖场的双开门' },
  CE: { axis: 'x', at: 26, pos: 16, w: 2.2, rooms: ['C', 'E'], lock: 'badge', label: '玩具区的员工门' },
  CG: { axis: 'x', at: 7, pos: 21, w: 1.2, rooms: ['G', 'C'], lock: null, label: '试衣间的门帘' },
  CH: { axis: 'z', at: 24, pos: 15, w: 1.2, rooms: ['C', 'H'], lock: 'key', label: '配电间' },
  EI: { axis: 'z', at: 24, pos: 36, w: 3, rooms: ['E', 'I'], lock: 'power', label: '卸货通道的卷帘', shutter: true },
  exit: { axis: 'x', at: 46, pos: 28, w: 3, rooms: ['I', 'OUT'], lock: 'hoist', label: '卸货口卷帘', shutter: true }
}

const lockText = {
  badge: '读卡器亮着红灯。需要工牌。', key: '锁着。需要钥匙。',
  power: '卷帘没有电，纹丝不动。', hoist: '得用旁边的手拉链把它升起来。'
}

// 道具：[type, cx, cz, sx, sz, h]
const props = defProps([
  // A 更衣室
  ['locker', 4, 0.5, 6.4, 0.7, 2], ['bench', 5, 4.3, 2.4, 0.5, 0.45], ['locker', 0.5, 5.6, 0.7, 3, 2],
  // B 员工通道
  ['crate', 14, 1.3, 2.2, 1.6, 1.6], ['crate', 22, 6.7, 3, 1.4, 1.25], ['cart', 28, 1.6, 1.3, 0.8, 1], ['crate', 31.5, 6.6, 2.4, 1.6, 1.9],
  // F 保安室
  ['desk', 42, 1.1, 3.4, 1, 0.8], ['shelf', 37.5, 7.4, 3.4, 0.6, 1.9], ['locker', 45.4, 5.5, 0.7, 2.2, 2],
  // C 女装区
  ['rack', 5, 11, 2.6, 0.7, 1.55], ['rack', 10.5, 11, 2.6, 0.7, 1.55], ['rack', 21, 12.5, 0.7, 2.6, 1.55],
  ['rack', 4.5, 15, 2.6, 0.7, 1.55], ['rack', 19.5, 17, 2.6, 0.7, 1.55],
  ['rack', 11.5, 21, 2.6, 0.7, 1.55], ['rack', 21.5, 21.5, 2.6, 0.7, 1.55],
  ['podium', 13, 15.5, 2.6, 2.6, 0.35], ['counter', 22.5, 9.6, 3.2, 1, 1.05],
  // G 试衣间
  ['stall', 2.3, 19.2, 0.12, 2.2, 2.1], ['stall', 4.6, 19.2, 0.12, 2.2, 2.1],
  // E 玩具区
  ['shelf', 30, 11.5, 0.8, 4.4, 1.9], ['shelf', 34.5, 11.5, 0.8, 4.4, 1.9], ['shelf', 42, 11.5, 0.8, 4.4, 1.9],
  ['shelf', 30, 20.5, 0.8, 4.4, 1.9], ['shelf', 42.5, 20, 0.8, 4.4, 1.9],
  ['case', 38, 19.6, 1.7, 0.9, 1.1], ['plush', 44, 15.6, 2.4, 2.4, 0.7],
  // H 配电间
  ['cabinet', 11, 28, 0.9, 3.2, 2.1], ['cabinet', 19, 27, 0.9, 2.2, 2.1],
  // I 卸货通道
  ['crate', 25, 30.4, 2.2, 2, 1.7], ['crate', 31, 25.6, 2.6, 1.6, 1.1], ['crate', 39, 30.6, 2, 1.8, 1.4], ['cart', 42, 26, 1.3, 0.8, 1]
])

// 可互动物：note 文档、item 拾取、device 装置
const things = [
  { id: 'rules', kind: 'note', x: 5, z: 4.3, y: 0.5, label: '《夜班守则》' },
  { id: 'clock', kind: 'device', device: 'save', model: 'clock', x: 9.6, z: 6.4, y: 1.3, label: '打卡机', toast: '已打卡 · 进度已记录', light: [-0.55, 0] },
  { id: 'corpse', kind: 'note', model: 'none', x: 12.3, z: 1.2, y: 0.4, label: '靠墙坐着的人', hidden: (g) => g.flags.h1gone },
  { id: 'fitting', kind: 'note', x: 5.9, z: 23.2, y: 0.6, label: '揉皱的小票' },
  { id: 'badge', kind: 'item', item: true, color: 0xd9d9e2, x: 1.1, z: 19.1, y: 0.5, label: '工牌' },
  { id: 'pistol', kind: 'item', weapon: 'pistol', ammo: 8, model: 'pistol', x: 41.2, z: 1.5, y: 0.9, label: '保安的手枪' },
  { id: 'key', kind: 'item', item: true, x: 43, z: 1.5, y: 0.9, label: '配电间钥匙' },
  { id: 'guard', kind: 'note', x: 42.1, z: 1.6, y: 0.9, label: '值班记录' },
  { id: 'cctv', kind: 'note', model: 'none', x: 40.4, z: 1.2, y: 1.1, label: '监控屏' },
  { id: 'ammoF', kind: 'item', x: 37.5, z: 7, y: 1.1, label: '手枪弹（8）', ammo: 8 },
  { id: 'bandF', kind: 'item', x: 45, z: 5.4, y: 1, label: '急救绷带', band: 1 },
  { id: 'bandA', kind: 'item', x: 3, z: 0.95, y: 1, label: '急救绷带', band: 1 },
  { id: 'ammoB', kind: 'item', x: 31.4, z: 5.6, y: 0.3, label: '手枪弹（5）', ammo: 5, stage: 2 },
  { id: 'case', kind: 'device', model: 'none', x: 38, z: 19, y: 1.1, label: '上锁的展示柜' },
  { id: 'toy', kind: 'note', x: 34.5, z: 14, y: 1, label: '儿童画' },
  { id: 'ammoE', kind: 'item', x: 44.6, z: 9, y: 0.3, label: '手枪弹（6）', ammo: 6 },
  { id: 'bandE', kind: 'item', x: 30, z: 23.2, y: 0.3, label: '急救绷带', band: 1 },
  { id: 'elec', kind: 'note', x: 12, z: 28, y: 1.2, label: '贴在柜门上的便签' },
  { id: 'breaker', kind: 'device', model: 'panel', x: 15, z: 31.5, y: 1.4, label: '总配电箱' },
  { id: 'ammoH', kind: 'item', x: 18.4, z: 30.8, y: 0.3, label: '手枪弹（6）', ammo: 6 },
  { id: 'hoist', kind: 'device', model: 'chain', x: HOIST.x, z: HOIST.z, y: 1.2, label: '卷帘手拉链' }
]

const notes = {
  rules: {
    title: '白鲸百货 · 夜班守则',
    body: [
      '一、闭店后，女装区的模特是 7 个。如果你数出来不是 7 个，不要数第二遍。',
      '二、模特不会动。如果你觉得它动了，请一直看着它，倒退着离开。',
      '三、闭店只播一次报时。第二遍若改叫你的名字，不要应答，继续手里的事。',
      '四、穿制服的同事如果不回答你，那就不是你的同事。',
      '五、有事回更衣室。更衣室是安全的。',
      '六、店长不巡夜。如果你看见店长——',
      '（第六条写到这里，后面一页被撕掉了。第五条的「是安全的」被人划掉，又在旁边重新写了一遍。）'
    ]
  },
  corpse: {
    title: '靠墙坐着的人',
    body: ['菲比蹲下来，把两根手指搭在他的腕上。等了很久。', '制服和周叔那身一样。袖口的扣子却是齐的——周叔少一颗，一直用蓝线绕着。不是他。', '胸牌上只印着「替班」，名字那一栏磨平了。另一只手攥着半截衣架，塑料上印着「女装 · 试衣间」。']
  },
  fitting: {
    title: '揉皱的小票',
    body: ['「退换原因：数量不符。」', '单子上钉过东西，留下两个针眼。背面是周叔的字：','「给下一个来的人。刷开保安室，看桌上的本子。别领新牌。」']
  },
  guard: {
    title: '保安值班记录',
    body: [
      '周四　21:17　例行闭店报时。已清场。',
      '周五　21:17　报时响了第二遍，是菲比的声音，叫我去修灯。我没应。给教堂打了电话，她没来过。',
      '周六　拔下保险丝以后，展台那双鞋才停下。卸货门也跟着没了电。',
      '保险丝收在玩具区展示柜，柜锁照例用每晚的报时时刻。配电间钥匙留在这里。',
      '拿工牌的人：合闸就走。卸货口里面有手拉链。别回来找我。　周'
    ]
  },
  cctv: {
    title: '监控屏',
    body: ['只有最左边那台还有画面。展台上，西装裤脚底下露出一截白脚踝。', '屏幕边沿贴着一小片透明胶。周叔用笔在上面描了两只鞋的位置。', '左脚还在线里。右脚没有。']
  },
  toy: {
    title: '儿童画',
    body: ['纸上画了一列牵着手的小人，穿西装的太高，头画到了纸背面。', '「老师说闭店要跟着音乐走。保安伯伯说，这边。」', '一支蓝色圆珠笔画的箭头，从货架一直指到卸货口。']
  },
  elec: {
    title: '便签',
    body: ['柜门上贴着两条标签。', '「卸货卷帘」底下原来还有一行，被胶带盖住了。掀开，是「女装展台」。', '两根线，接在同一个闸上。']
  }
}

// 钥匙类物品在背包里的样子
const items = {
  badge: { glyph: '牌', name: '工牌', desc: '照片是周叔。名字是新印的：菲比。底下一行小字，工号 0927。' },
  key: { glyph: '钥', name: '配电间钥匙', desc: '挂着「配电间」的塑料牌。' },
  fuse: { glyph: '丝', name: '备用保险丝', desc: '从玩具区展示柜里取出来的。配电间少的就是它。' }
}

// 敌人摆位。顺序即结算顺序：模特（含初始站位与拿到工牌后「重新摆好」的站位）、空壳、店长、拉卷帘时才出现的两只。
const SALES = ['C', 'G']
const enemies = [
  ...[
    { x: 11.4, z: 15.5, yaw: 1.2, to: [8.3, 21] },
    { x: 14.6, z: 15.5, yaw: -1.2, to: [9.5, 17.5] },
    { x: 5, z: 12.4, yaw: 0, to: [12.5, 12.5] },
    { x: 3, z: 15.2, yaw: 0.6, to: [16, 10.2] },
    { x: 19.5, z: 18.4, yaw: 2, to: [18.5, 14] },
    { x: 23, z: 20, yaw: 2.6, to: [14.2, 9.4] },
    { x: 8.5, z: 9.4, yaw: 0, to: [5.5, 16.5] },
    { x: -5, z: -5, yaw: 0, to: [17.8, 9.3], extra: true }
  ].map((m) => ({ kind: 'mannequin', rooms: SALES, ...m })),
  { id: 'h1', kind: 'hollow', x: 12.3, z: 1.2, yaw: 1.6, stage: 2, wake: 'armed' },
  { id: 'h2', kind: 'hollow', x: 40, z: 14.5, yaw: 3, stage: 2, wake: 'near', dist: 9 },
  { id: 'h3', kind: 'hollow', x: 32.2, z: 21.6, yaw: 0.5, stage: 2, wake: 'case' },
  { id: 'h4', kind: 'hollow', x: 44.2, z: 22.6, yaw: 0, stage: 2, wake: 'near', dist: 5 },
  { id: 'h5', kind: 'hollow', x: 23.5, z: 28, yaw: -1.6, stage: 5, wake: 'near', dist: 12 },
  { id: 'stalker', kind: 'stalker', x: 13, z: 15.5, yaw: 0 },
  { id: 's0', kind: 'hollow', x: 21.5, z: 26, yaw: -1.6, stage: 5, state: 'hidden', hp: 4, groan: 1 },
  { id: 's1', kind: 'hollow', x: 22, z: 30, yaw: -1.6, stage: 5, state: 'hidden', hp: 4, groan: 2 }
]

// 吊灯位置（通电后亮），以及常亮的应急红灯
const lamps = [
  [5, 4], [16, 4], [28, 4], [40, 4], [6, 13], [13, 13], [20, 13], [6, 20.5], [13, 20.5], [20, 20.5],
  [31, 13], [38, 13], [31, 20], [38, 20], [15, 28], [27, 28], [35, 28], [42, 28]
]
const emergency = [[10.4, 4], [16, 8.4], [33.6, 4], [25.6, 16], [15, 23.6], [36, 24.4], [45.6, 28]]
// 血迹与拖痕：[x, z, 尺寸]
const decals = [[12.6, 1.6, 2.2], [1.4, 19.3, 2], [20, 4.4, 3], [33, 21, 2.6], [15, 29, 2.4], [38, 27.5, 3.5], [9, 21, 1.6]]

// 章节阶段：0 开始 1 拿到工牌 2 拿到手枪 3 拿到保险丝 4 合闸（追逐）5 拉卷帘 6 逃出
const objectives = [
  '去女装区的试衣间，找一张能用的工牌',
  '带着工牌回员工通道，打开保安室',
  '保险丝锁在玩具区的展示柜里',
  '去配电间，装上保险丝合闸',
  '穿过玩具区南面的卷帘，跑向卸货口',
  '拉住手拉链；听到棘齿扣住，就能松手周旋',
  '钻出卸货口，离开百货'
]

// 开场与收尾的过场：[说话人, 台词]，说话人为空是旁白
const intro = [
  ['', '礼拜天，唱诗班又在那盏坏灯底下唱完了整首歌。答应来修灯的周叔，三个礼拜没回家。'],
  ['', '他在白鲸百货看夜班。百货说，他每晚都在岗。'],
  ['语音留言 · 周叔', '「菲比，到店里来一趟。灯修好了。」', 'intro_voicemail'],
  ['', '菲比拨回去。听筒里是百货打烊的音乐。'],
  ['电话 · 人事', '「周师傅没交班。今晚有人替他，他才好走。你从员工门进。」', 'intro_hr'],
  ['菲比', '「那我替他。先让他接电话，好吗？」'],
  ['', '门禁响了一声。更衣室的长凳上，摊着一本《夜班守则》。']
]
const outro = [
  ['', '卷帘升过头顶。外面没有街灯，也没有风。'],
  ['', '一条水泥坡道往下拐进黑里。墙上刷着箭头：「B1　卸货 · 仓储」。'],
  ['', '菲比按亮手机。21:17。从广播响起到现在，分钟那一格没有动过。'],
  ['菲比', '「……周叔，出去的路，不该是往下走的。」'],
  ['', '身后，卷帘自己落了下来。']
]

// 广播：[音节数, 是否压低, 字幕]
// 第四项是 public/voice 里的录音；录音缺失时退回合成的含混人声
const pa = {
  time: [18, false, ['「现在是晚上九点十七分。白鲸百货祝您晚安。」'], 'pa_time'],
  call: [14, false, ['「菲比，到店里来一趟。灯修好了。」'], 'pa_call'],
  manager: [14, true, ['「展台供电正常。请各位留在原位。」'], 'pa_manager'],
  last: [8, true, ['「周师傅，有人接班了。」'], 'pa_last']
}

// ---------- 流程脚本（规则层，Node 可测） ----------
function wakeStalker(g, instant) {
  const s = g.stalker
  if (s.state !== 'dormant') return
  s.state = instant ? 'walk' : 'wake'
  s.t = 0
}

// 合闸后模特更快、同时围上来的多一只；拉卷帘时店长再提速。跟着阶段走，读档后也要重算。
function tune(g) {
  for (const e of g.enemies) {
    if (e.kind !== 'mannequin') continue
    e.pace = g.stage >= 4 ? 3.3 : 2.7
    e.pack = g.stage >= 4 ? 3 : 2
  }
  g.stalker.pace = g.stage >= 5 ? 3.15 : 2.85
}

function powerOn(g) {
  g.power = true
  delete g.p.items.fuse
  g.doors.EI.locked = false
  g.openDoor('EI')
  g.setStage(4)
  g.emit('power')
  wakeStalker(g, false)
}

function codeHint(g, misses) {
  if (misses >= 3) return '周叔写的是夜班时间：晚上九点十七分，用二十四小时制。'
  if (misses === 2) return '蜂鸣声惊动了货架后面的东西。密码是广播播报的时刻，四位数。'
  if (misses === 1) return '红灯闪了一下。周叔在保安室的值班记录里留过线索。'
  return '屏幕有四格。柜门上贴着「夜间报时」。'
}

const devices = {
  // 展示柜：四位密码；第二次输错的蜂鸣会惊动货架后的空壳。打开后再调查一次才取走保险丝。
  case: keypadDevice({
    code: CODE, title: '展示柜', hint: codeHint,
    wrong(g, misses) {
      if (misses === 2) g.flags.caseAlarm = true
    },
    opened(g) {
      g.taken.add('case')
      g.p.items.fuse = true
      g.emit('pickup', { id: 'fuse', label: '备用保险丝' })
      g.flags.caseTaken = true
      g.setStage(3)
    }
  }),
  breaker: {
    use(g) {
      if (!g.has('fuse')) g.emit('say', { text: '少了一根保险丝。' })
      else if (!g.power) powerOn(g)
    }
  },
  // 手拉链：两道棘齿，松手只丢掉本段尚未扣牢的进度
  hoist: holdDevice({
    time: HOIST_TIME, steps: 3, radius: 2, text: '拉链', unit: '道棘齿',
    use(g) {
      if (g.stage < 4) g.emit('say', { text: '卷帘没有通电，拉不动。' })
      else if (g.stage === 4) g.setStage(5)
    },
    active: (g) => g.stage === 5,
    done(g) {
      g.doors.exit.locked = false
      g.openDoor('exit')
      g.setStage(6)
    }
  })
}

function objectiveTarget(g) {
  if (g.stage === 0) return 'badge'
  if (g.stage === 1) return 'pistol'
  if (g.stage <= 3 && !g.has('key')) return 'key'
  if (g.stage === 2 && !g.flags.caseOpen && !g.read.has('guard') && (!g.flags.caseSeen || g.flags.caseMisses)) return 'guard'
  // 配电间和卸货通道只隔一堵实墙，先指向可穿过的卷帘，再标里面的手拉链。
  if (g.stage === 4) return g.roomAt(g.p.x, g.p.z) === 'I' ? 'hoist' : 'EI'
  return ['badge', 'pistol', 'case', 'breaker', 'hoist', 'hoist', 'exit'][g.stage]
}

function objective(g) {
  const target = objectiveTarget(g)
  if (target === 'key') return '拿上保安室桌边的配电间钥匙'
  if (target === 'guard') return '翻看保安室的值班记录，找周叔锁柜子的线索'
  if (target === 'case' && g.flags.caseOpen) return '取走玩具区展示柜里的备用保险丝'
  if (g.stage === 4 && target === 'hoist') return '找到卸货口卷帘旁的手拉链'
  return objectives[g.stage]
}

// 位置 / 阶段触发的脚本事件（每个只触发一次）
function triggers(g, once, room) {
  const p = g.p
  const f = g.flags
  once('pa1', room === 'B', () => g.emit('pa', { id: 'time' }))
  once('hall', room === 'C' && p.z > 10, () => g.emit('scare', { id: 'hall' }))
  once('pa2', g.stage >= 1 && room === 'C' && p.x > 7.6, () => g.emit('pa', { id: 'call' }))
  once('h1gone', p.weapons.pistol && room === 'B', () => {
    const h = g.enemy('h1')
    if (h.state === 'dormant') {
      h.state = 'rise'
      h.t = 0
    }
    g.emit('scare', { id: 'locker' })
  })
  once('musicbox', room === 'E', () => g.emit('scare', { id: 'musicbox' }))
  once('caseWake', f.caseTaken || f.caseAlarm, () => {
    const h = g.enemy('h3')
    if (h.state === 'dormant') {
      h.state = 'rise'
      h.t = 0
      g.emit('rise', { id: h.id })
    }
  })
  once('breakerRest', g.stage === 3 && room === 'H', () => {
    g.emit('checkpoint')
  })
  once('pa3', g.stage >= 4, () => g.emit('pa', { id: 'manager' }))
  once('siege', g.stage >= 5, () => {
    // 拉卷帘时从通道西侧涌来的空壳
    const first = g.enemy('s0')
    if (first.state === 'hidden') first.state = 'chase'
    g.emit('pa', { id: 'last' })
  })
  if (g.stage >= 5 && (g.holds.hoist?.notch || 0) >= 1) {
    const next = g.enemy('s1')
    if (next.state === 'hidden') {
      next.state = 'rise'
      next.t = 0
      g.emit('rise', { id: next.id })
    }
  }
}

// 调试 / 截图用：直接摆到某个阶段，给上那时候该有的东西
function debug(g, stage) {
  const p = g.p
  const at = (x, z, yaw = 0) => Object.assign(p, { x, z, yaw })
  const open = (...ids) => ids.forEach((id) => {
    g.doors[id].locked = false
    g.doors[id].open = true
    g.doors[id].t = 1
  })
  if (stage >= 1) {
    g.taken.add('badge')
    p.items.badge = true
    open('AB', 'BC', 'CG')
    at(8.6, 21, Math.PI / 2)
  }
  if (stage >= 2) {
    g.taken.add('pistol')
    g.giveWeapon('pistol')
    g.addAmmo('pistol', 16)
    p.bands = 1
    open('BF')
    at(38, 4, Math.PI / 2)
  }
  if (stage >= 3) {
    g.taken.add('key').add('case')
    p.items.key = true
    p.items.fuse = true
    Object.assign(g.flags, { caseSeen: true, caseOpen: true, caseTaken: true, h1gone: true })
    open('CE')
    at(36, 17.5, Math.PI)
  }
  if (stage >= 4) {
    delete p.items.fuse
    g.power = true
    open('CH', 'EI')
    at(15, 29, Math.PI)
  }
  if (stage >= 5) at(43, 29, -Math.PI / 2)
  if (stage >= 6) {
    g.holds.hoist = { v: 1, notch: 2, done: true }
    open('exit')
  }
  g.stage = stage
  g.rebuildBlockers()
  if (stage >= 1) arrangeMannequins(g)
  if (stage >= 4) wakeStalker(g, true)
  tune(g)
}

// ---------- 画面与台词（浏览器；three 由渲染层从 ctx 递进来） ----------
const view = {
  // 本章专属的道具造型；ctx.box(p) 是默认的盒子
  props: {
    case(ctx, p) {
      const { THREE, mesh, std, refs } = ctx
      mesh(new THREE.BoxGeometry(p.sx, 0.7, p.sz), std({ color: 0x1c1c20, roughness: 0.4 }), p.x, 0.35, p.z)
      refs.glass = mesh(new THREE.BoxGeometry(p.sx - 0.06, 0.4, p.sz - 0.06), new THREE.MeshStandardMaterial({ color: 0x9fd0d8, transparent: true, opacity: 0.18, roughness: 0.05 }), p.x, 0.9, p.z)
      refs.glass.castShadow = false
      refs.keypad = mesh(new THREE.BoxGeometry(0.16, 0.2, 0.03), new THREE.MeshBasicMaterial({ color: 0xc81e2e }), p.x + 0.55, 0.6, p.z - p.sz / 2 - 0.02)
      refs.fuse = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.16, 8), new THREE.MeshStandardMaterial({ color: 0xd8c48a, emissive: 0x6a5a20, metalness: 0.8, roughness: 0.3 }), p.x, 0.78, p.z)
      refs.fuse.rotation.z = Math.PI / 2
    },
    desk(ctx, p) {
      const { THREE, mesh, refs } = ctx
      ctx.box(p)
      // 监控屏：雪花 + 一块仍在工作的画面
      for (let i = 0; i < 3; i++) {
        const scr = mesh(new THREE.BoxGeometry(0.62, 0.42, 0.05), new THREE.MeshBasicMaterial({ color: i === 0 ? 0x7fa6a0 : 0x1a2426 }), p.x - 0.95 + i * 0.7 - 0.6, p.h + 0.3, p.z - 0.2)
        scr.castShadow = false
        if (i === 0) refs.screen = scr
      }
    }
  },

  // 卷帘外面的坡道：只在最后几秒看得见，但它得读得出是「往下」的。
  // 旧版是一截九米的平顶小间，尽头一堵墙被手电照得发白，看上去像储物间。
  // 现在地面、顶板和两侧墙一起往下斜十六米，尽头沉在手电够不着的黑里；门口吊一块指示牌。
  build(ctx) {
    const { THREE, mesh, std, tex } = ctx
    const A = 0.2
    const L = 16
    const cx = 46 + Math.cos(A) * L / 2 - 0.15
    const wall = std({ color: 0x4a4c4e, roughness: 0.95 })
    const slab = (h, y, z, d, mat) => {
      const m = mesh(new THREE.BoxGeometry(L, h, d), mat, cx, y - Math.sin(A) * L / 2, z)
      m.rotation.z = -A
      return m
    }
    slab(0.2, -0.1, 28, 3.6, std({ color: 0x3c3e40, roughness: 0.9 }))
    slab(0.3, 3.35, 28, 4, wall)
    for (const z of [26.2, 29.8]) slab(4.2, 1.6, z, 0.3, wall)
    mesh(new THREE.BoxGeometry(0.3, 5, 4), std({ color: 0x0c0d0e, roughness: 1 }), 46 + Math.cos(A) * L, 1.6 - Math.sin(A) * L, 28)
    // 地上一道往下的黄线，把坡度画出来
    const paint = new THREE.MeshBasicMaterial({ color: 0x6a5a1c })
    const line = slab(0.02, 0.01, 28, 0.14, paint)
    line.castShadow = line.receiveShadow = false
    // 吊牌：画布是方的，牌子是 4:1，所以字在画布上竖着拉长四倍
    const sign = tex(512, (g, S) => {
      g.fillStyle = '#1b2420'
      g.fillRect(0, 0, S, S)
      g.scale(1, 4)
      g.fillStyle = '#c9b46a'
      g.font = '600 50px "Microsoft YaHei", "PingFang SC", sans-serif'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText('B1　卸货 · 仓储　↓', S / 2, S / 8 + 2)
    })
    const board = mesh(new THREE.PlaneGeometry(2.4, 0.6), new THREE.MeshBasicMaterial({ map: sign, color: 0x9a9a9a }), 48.6, 2.05, 28)
    board.rotation.y = -Math.PI / 2
    board.castShadow = false
    for (const z of [27.1, 28.9]) mesh(new THREE.BoxGeometry(0.03, 0.75, 0.03), wall, 48.62, 2.7, z).castShadow = false
  },

  update(ctx) {
    const { refs, game } = ctx
    refs.fuse.visible = !game.flags.caseTaken
    refs.glass.visible = !game.flags.caseOpen
    refs.keypad.material.color.set(game.flags.caseOpen ? 0x30ff70 : 0xc81e2e)
    refs.screen.material.color.setScalar(0.35 + Math.random() * 0.25)
  },

  // 从章节起点开始游玩的第一句话
  // 自语都配了录音：c.voice 出声并出字幕，文本仍以这里写的为准
  start({ voice }) {
    voice('ph_bench', { text: '长凳上那本，是周叔的字。' })
  },

  // 规则事件 → 本章的声音与台词。通用反馈（拾取音、枪声…）由 main.js 先处理过了。
  event(ev, { game, scene, audio, ui, later, binding, voice }) {
    const p = game.p
    switch (ev.type) {
      case 'pickup':
        if (ev.id === 'pistol') ui.say('右键举枪，左键射击。打腿跪地后，靠近按 ' + binding('interact') + ' 踢开。', 'tip')
        break
      case 'scare':
        if (ev.id === 'hall') {
          audio.creak(p.x + 6, p.z + 8, true)
          voice('ph_seven', { text: '七个。跟本子上写的一样。' })
        } else if (ev.id === 'badge') {
          audio.blackout()
          later(1.1, () => {
            audio.sting(1)
            scene.flicker(0.8)
            ui.say('工牌上是周叔的照片。姓名那一栏，油墨还没干：菲比。', 'think')
          })
        } else if (ev.id === 'locker') {
          audio.noise(0.3, { freq: 300, vol: 0.7, pan: -0.7, rev: 0.8 })
          audio.sting(0.45)
          scene.shake(0.05)
          if (game.read.has('corpse')) ui.say('刚才他坐的地方，只剩下那截衣架。', 'think')
          else {
            // 录音只有开头那声「周叔？」，后半句留在字幕里
            voice('ph_zhoushu', { sub: false })
            ui.say('周叔？……不是。周叔的袖口，是用蓝线绕着的。', 'think')
          }
        } else if (ev.id === 'musicbox') {
          audio.musicbox()
          ui.say('货架深处的八音盒，漏了最后一个音。', 'think')
        }
        break
      case 'shatter':
        if (!game.flags.shatterSaid) {
          game.flags.shatterSaid = true
          voice('ph_empty', { text: '里面是空的。' })
        }
        break
      case 'stalkerWake':
        ui.say('鞋底刮过了展台的边沿。', 'think', true)
        break
      case 'stalkerStagger':
        if (!game.flags.stunSaid) {
          game.flags.stunSaid = true
          voice('ph_stopped', { text: '它停了。走。' })
        }
        break
    }
  }
}

export default {
  id: 'ch1', kicker: '第一章', title: '闭店', mapTitle: '白鲸百货 · 一层', next: 'ch2',
  rooms, walls, doors, lockText, props, things, notes, items, enemies, lamps, emergency, decals,
  start: { x: 3.2, z: 5.2, yaw: -Math.PI / 2 },
  titleView: { x: 4.9, y: 0.85, z: 4.8, yaw: 2.1, pitch: -0.04 },
  objectives, intro, outro, pa,
  // 工牌要一路带到顶层
  carryItems: ['badge'],
  tune: { CODE, HOIST_TIME },

  setup(g) {
    g.stalker = g.enemy('stalker')
  },
  // 读档不还原敌人位置：按阶段和标记把该醒的叫醒
  restore(g) {
    delete g.flags.siege
    for (const e of g.enemies) {
      if (e.state !== 'dormant' || e.kind !== 'hollow') continue
      if ((e.id === 'h1' && g.flags.h1gone) || (e.id === 'h3' && (g.flags.caseTaken || g.flags.caseAlarm))) e.state = 'chase'
    }
    if (g.stage >= 1) arrangeMannequins(g)
    if (g.stage >= 4) wakeStalker(g, true)
    tune(g)
  },
  on: {
    pickup(g, ev) {
      if (ev.id === 'badge') {
        g.blackout = 1.6
        arrangeMannequins(g)
        g.setStage(1)
        g.emit('scare', { id: 'badge' })
      } else if (ev.id === 'pistol') g.setStage(2)
      else if (ev.id === 'key') g.emit('checkpoint')
    },
    stage: tune
  },
  devices, objectiveTarget, objective, triggers, debug,
  // 通电前，保安室和配电间是喘息点；更衣室（safe）一直安全
  sheltered: (g, room) => !g.power && (room === 'F' || room === 'H'),
  // 出口判定放在玩家这一拍里：迈出去的那一步就算数，不给身后的东西补最后一下
  playerStep(g) {
    if (g.p.x > 46.6 && g.stage >= 6) g.finish()
  },
  view
}
