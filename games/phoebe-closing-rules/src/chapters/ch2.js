// 第二章「负一层」：卸货坡道 → 仓储区 → 值班室 → 收货间 → 冷库 → 停车场 → 货梯厅。
// 数据与流程脚本在这个文件；敌人种类在 ch2/kinds.js，寻路在 ch2/nav.js，画面与台词在 ch2/view.js。
// 章节接口说明见 docs/chapter-api.md。坐标：x 向东 -6–62，z 向南 0–40。
import { defProps } from '../map.js'
import { WEAPONS } from '../registry.js'
import { holdDevice } from '../devices.js'
import { kinds, lure, arrangeHangers } from './ch2/kinds.js'
import { createNav } from './ch2/nav.js'
import { view } from './ch2/view.js'

// ---------- 数值 ----------
const KEYBOX = 5          // 值班柜钥匙所在的储物箱：名单上到岗最早的那一行
const GEN_TIME = 8        // 摇满发电机要按住的秒数
const HOLD_TIME = 78      // 刷卡之后到闭店报时的秒数
const FAKE_AT = 42        // 中途「门自己开了」的时刻
const FAKE_OPEN = 10
const ARRIVE = 7.5        // 报时响起到货梯真正到达
const POST = [13.5, 16.2, 0]              // 理货员在收货间门口补货的岗位 [x, z, yaw]
const CAR = { x: 30, z: 36.6 }
const GEN = { x: 12.1, z: 31 }
const LIFT_X = 58.7                       // 迈过这条线就算进了轿厢
const PANEL = { x: 57.7, z: 29.6 }
const HUNT_HINT = 14      // 挂件开始对账之后，「盯着它们走」那条提示在屏幕上方留多少秒

// 立在地上的空瓶：碰倒了会响。位置都让开一条能走的缝。
const BOTTLES = [
  [25.5, 5.1], [26.2, 5.9], [25.7, 6.4], [22.1, 10.2], [22.9, 11.1], [27.6, 12], [28.2, 13.7],
  [29.3, 17.6], [30.2, 18.9], [18.4, 21.6], [36.2, 7.2], [22, 31.9], [33.6, 30.1], [26.4, 34.6]
]
// 墙上的消防铃：[x, z, 高度]。打中它会响上一阵，比枪声更能留住理货员。
const BELLS = [[39.8, 12.6, 2.3], [54, 24.2, 2.3]]

// ---------- 数据 ----------
const rooms = [
  { id: 'D', name: '仓储值班室', x0: 31, z0: 16, x1: 40, z1: 24, floor: 'tile', safe: true, inner: true },
  { id: 'C', name: '收货间', x0: 10, z0: 17, x1: 17, z1: 24, floor: 'concrete', inner: true },
  { id: 'R', name: '卸货坡道', x0: -6, z0: 0, x1: 10, z1: 8, floor: 'concrete' },
  { id: 'S', name: '仓储区', x0: 10, z0: 0, x1: 40, z1: 24, floor: 'concrete' },
  { id: 'K', name: '冷库', x0: 40, z0: 0, x1: 58, z1: 14, floor: 'tile' },
  { id: 'P', name: '停车场', x0: 10, z0: 24, x1: 44, z1: 40, floor: 'concrete' },
  { id: 'L', name: '货梯厅', x0: 44, z0: 24, x1: 58, z1: 40, floor: 'tile' },
  // 轿厢：只用来判定「进去了」，地面和四壁由 view.build 自己搭
  { id: 'LIFT', name: '货梯', x0: 58, z0: 30, x1: 62, z1: 34, floor: 'concrete', outside: true }
]

const walls = [
  { axis: 'z', at: 0, from: -6, to: 58 },
  { axis: 'x', at: -6, from: 0, to: 8 },
  { axis: 'z', at: 8, from: -6, to: 10 },
  { axis: 'x', at: 10, from: 0, to: 40, doors: ['RS'] },
  { axis: 'x', at: 40, from: 0, to: 24, doors: ['SK'] },
  { axis: 'z', at: 24, from: 10, to: 58, doors: ['SP'] },
  { axis: 'x', at: 58, from: 0, to: 14 },
  { axis: 'z', at: 14, from: 40, to: 58 },
  { axis: 'z', at: 16, from: 31, to: 40 },
  { axis: 'x', at: 31, from: 16, to: 24, doors: ['SD'] },
  { axis: 'z', at: 17, from: 10, to: 17, doors: ['SC'] },
  { axis: 'x', at: 17, from: 17, to: 24 },
  { axis: 'z', at: 40, from: 10, to: 58 },
  { axis: 'x', at: 44, from: 24, to: 40, doors: ['PL'] },
  { axis: 'x', at: 58, from: 24, to: 40, doors: ['LF'] },
  { axis: 'z', at: 30, from: 58, to: 62 },
  { axis: 'z', at: 34, from: 58, to: 62 },
  { axis: 'x', at: 62, from: 30, to: 34 }
]

const doors = {
  RS: { axis: 'x', at: 10, pos: 4, w: 2, rooms: ['R', 'S'], lock: 'page', label: '防火门', lockText: '门把手上夹着一页纸。先把它取下来。' },
  SD: { axis: 'x', at: 31, pos: 20, w: 1.3, rooms: ['S', 'D'], lock: null, label: '值班室的门' },
  SC: { axis: 'z', at: 17, pos: 13.5, w: 1.6, rooms: ['S', 'C'], lock: null, label: '收货间的铁门' },
  SK: { axis: 'x', at: 40, pos: 7, w: 1.6, rooms: ['S', 'K'], lock: 'coldkey', label: '冷库的保温门' },
  SP: { axis: 'z', at: 24, pos: 20, w: 2.2, rooms: ['S', 'P'], lock: 'liftcard', label: '通往停车场的门禁' },
  PL: { axis: 'x', at: 44, pos: 32, w: 3, rooms: ['P', 'L'], lock: 'power', label: '货梯厅的卷帘', shutter: true },
  LF: { axis: 'x', at: 58, pos: 32, w: 2.6, rooms: ['L', 'LIFT'], lock: 'lift', label: '货梯的栅门', shutter: true }
}

const lockText = {
  coldkey: '保温门锁着。锁眼里结了一圈霜。',
  liftcard: '读卡器亮着红灯。工牌刷不开，上面印着「货梯 · 停车场」。',
  power: '卷帘没有电，纹丝不动。',
  lift: '栅门关着。门缝里没有灯。'
}

// 道具：[type, cx, cz, sx, sz, h]。pallet 是整排的货架（挡视线），造型在 view 里。
const props = defProps([
  // R 坡道
  ['crate', -1.5, 7, 2.2, 1.4, 1.3], ['cart', 6.5, 1, 1.3, 0.8, 1],
  // S 仓储区：四排货架，缺口错开
  ['pallet', 19.5, 5.6, 11, 1.2, 2.4], ['pallet', 32.5, 5.6, 9, 1.2, 2.4],
  ['pallet', 17, 10.6, 8, 1.2, 2.4], ['pallet', 30, 10.6, 12, 1.2, 2.4],
  ['pallet', 24.5, 15.4, 8, 1.2, 2.4], ['pallet', 23.5, 19.8, 8, 1.2, 2.4],
  ['crate', 16, 1.1, 3, 1.6, 1.6], ['crate', 22.5, 0.9, 2, 1.2, 1.2], ['boxes', 33.5, 0.45, 8, 0.7, 2],
  ['crate', 13.5, 14, 2, 1.2, 1.2], ['crate', 24, 12.4, 1.1, 0.9, 0.8], ['crate', 34.2, 14.6, 2.4, 1.6, 1.7],
  ['crate', 19, 23, 1.6, 1.4, 1.4],
  // C 收货间
  ['gunlocker', 10.55, 20.5, 0.7, 1.5, 2.05], ['crate', 15.6, 18.3, 1.6, 1.6, 1.5], ['crate', 15.8, 22.7, 1.6, 1.6, 1.5],
  ['crate', 12.2, 23.3, 2.2, 1.1, 1.2], ['crate', 11, 17.9, 1.3, 1, 1.1],
  // D 值班室
  ['desk', 37.3, 16.9, 3.4, 1, 0.8], ['locker', 34, 23.5, 3.4, 0.7, 2], ['bench', 32.3, 22.2, 0.5, 2.2, 0.45],
  // K 冷库
  ['crate', 41.6, 12.4, 2, 1.6, 1.4], ['crate', 57, 12.9, 1.4, 1.4, 1], ['crate', 56.9, 1.1, 1.6, 1.4, 0.9],
  // P 停车场
  ['pillar', 18, 29.4, 0.7, 0.7, 3.2], ['pillar', 27, 29.4, 0.7, 0.7, 3.2], ['pillar', 36, 29.4, 0.7, 0.7, 3.2],
  ['pillar', 18, 35, 0.7, 0.7, 3.2], ['pillar', 27, 35, 0.7, 0.7, 3.2], ['pillar', 36, 35, 0.7, 0.7, 3.2],
  ['car', CAR.x, CAR.z, 1.9, 4.4, 1.45], ['wreck', 14.5, 37.4, 1.9, 4.4, 1.45], ['wreck', 39.6, 26.6, 1.9, 4.4, 1.45],
  ['wreck', 26, 26.2, 4.4, 1.9, 1.45], ['gen', 10.9, 31, 1.3, 2.2, 1.3], ['crate', 42.6, 38.6, 1.6, 1.6, 1.1],
  // L 货梯厅
  ['desk', 47.2, 24.8, 2.6, 1, 0.8], ['crate', 50, 28.2, 2, 1.6, 1.5], ['crate', 52.6, 36.8, 2.2, 1.6, 1.5],
  ['pillar', 50.6, 32, 0.8, 0.8, 3.2], ['crate', 45.2, 39, 1.1, 1.1, 0.8]
])

// 储物箱：北墙一排八个，№1–№7 是装置，№8 是一份文档
const BOXES = [1, 2, 3, 4, 5, 6, 7].map((n) => ({
  id: 'box' + n, kind: 'device', device: 'box', n, x: 29 + n, z: 0.95, y: 1.2, label: `№${n} 储物箱`
}))

const things = [
  // 门开了以后这页纸就收进背包里了，不留在门洞中间
  { id: 'rules2', kind: 'note', x: 9.6, z: 4.7, y: 1.1, label: '夹在门把手上的纸', hidden: (g) => g.stage >= 1 },
  { id: 'radio1', kind: 'device', device: 'radio', x: 24, z: 12.4, y: 0.82, label: '收音机' },
  // S 北墙：名单与储物箱
  { id: 'roster', kind: 'note', x: 28.6, z: 0.35, y: 1.5, label: '替班人员登记表' },
  ...BOXES,
  { id: 'mybox', kind: 'note', model: 'none', x: 37, z: 0.95, y: 1.2, label: '№8 储物箱', hidden: (g) => g.stage < 2 },
  // D 值班室
  { id: 'signin', kind: 'device', device: 'save', model: 'clock', x: 39.6, z: 20.6, y: 1.3, label: '签到机', toast: '№8　菲比　21:17 到岗 · 进度已记录', light: [-0.55, 0] },
  { id: 'dutylog', kind: 'note', x: 37, z: 17.2, y: 0.85, label: '仓储值班记录' },
  { id: 'shellsD', kind: 'item', x: 38.4, z: 17.1, y: 0.86, label: '霰弹（2）', ammo: 2, ammoType: 'shell' },
  { id: 'ammoD', kind: 'item', x: 36, z: 17.1, y: 0.86, label: '手枪弹（8）', ammo: 8 },
  { id: 'bandD', kind: 'item', x: 32.4, z: 22.2, y: 0.5, label: '急救绷带', band: 1 },
  // C 收货间：值班柜。打开以后里面的枪才拿得到
  { id: 'cabinet', kind: 'device', x: 11, z: 20.5, y: 1.2, label: '值班柜', hidden: (g) => g.flags.cabOpen },
  { id: 'shotgun', kind: 'item', weapon: 'shotgun', ammo: 2, model: 'shotgun', rot: Math.PI / 2, x: 10.95, z: 20.5, y: 1.1, label: '霰弹枪', hidden: (g) => !g.flags.cabOpen },
  { id: 'ammoC', kind: 'item', x: 12.2, z: 22.6, y: 0.3, label: '手枪弹（6）', ammo: 6 },
  // K 冷库
  { id: 'tally', kind: 'note', x: 40.35, z: 4.6, y: 1.4, label: '冷库盘点表' },
  { id: 'count', kind: 'device', model: 'none', x: 40.4, z: 3.5, y: 1.3, label: '照着表清点挂件', hidden: (g) => g.flags.counted },
  { id: 'liftcard', kind: 'item', item: true, color: 0x7fb0c8, x: 57.06, z: 7, y: 1.5, label: '货梯钥匙卡' },
  { id: 'shellsK', kind: 'item', x: 56.9, z: 1.2, y: 0.95, label: '霰弹（3）', ammo: 3, ammoType: 'shell' },
  { id: 'bandK', kind: 'item', x: 57, z: 12.8, y: 1.05, label: '急救绷带', band: 1 },
  { id: 'ammoK', kind: 'item', x: 41.6, z: 12.2, y: 1.45, label: '手枪弹（8）', ammo: 8 },
  // P 停车场
  // 店长的车：车头朝北，车尾对着南墙。驾驶座在西侧
  { id: 'carnote', kind: 'note', model: 'none', glint: true, x: 31.08, z: 35.9, y: 1.02, label: '副驾上的字条' },
  { id: 'tape', kind: 'note', model: 'none', glint: true, x: 31.08, z: 37.3, y: 1.02, label: '后座上的录音机' },
  { id: 'ignition', kind: 'device', x: 28.92, z: 35.9, y: 1, label: '拧动车钥匙' },
  { id: 'trunk', kind: 'device', glint: true, x: 30, z: 38.95, y: 0.95, label: '打开后备箱' },
  { id: 'gen', kind: 'device', x: GEN.x, z: GEN.z, y: 1, label: '备用发电机' },
  { id: 'exitramp', kind: 'device', x: 10.6, z: 38.4, y: 1.3, label: '「出口」' },
  { id: 'ammoP', kind: 'item', x: 11, z: 25.2, y: 0.3, label: '手枪弹（10）', ammo: 10 },
  { id: 'bandP', kind: 'item', x: 42.6, z: 38.4, y: 1.15, label: '急救绷带', band: 1 },
  // L 货梯厅
  { id: 'liftpanel', kind: 'device', x: PANEL.x, z: PANEL.z, y: 1.3, label: '货梯读卡器' },
  { id: 'liftnote', kind: 'note', x: 57.7, z: 34.4, y: 1.4, label: '栅门边的纸条' },
  { id: 'shellsL', kind: 'item', x: 46.5, z: 25, y: 0.86, label: '霰弹（3）', ammo: 3, ammoType: 'shell' },
  { id: 'ammoL', kind: 'item', x: 47.4, z: 25, y: 0.86, label: '手枪弹（10）', ammo: 10 },
  { id: 'bandL', kind: 'item', x: 48.2, z: 25, y: 0.86, label: '急救绷带', band: 1 },
  { id: 'radio2', kind: 'device', device: 'radio', x: 45.2, z: 38.9, y: 0.82, label: '收音机' }
]

const notes = {
  rules2: {
    title: '白鲸百货 · 夜班守则（第二页）',
    body: [
      '（接上一页）——他就是还没下班。没下班的人，广播管不着。',
      '七、负一层请勿奔跑。理货员不看人，只听。它朝你走过来的时候，请站到一边，不要出声，不要道歉。',
      '八、冷库里挂着的不是货。请勿清点。如果已经数了，不要把数字写下来。',
      '九、货梯只在闭店广播时运行。广播没有响、门却开了——那不是货梯。',
      '十、替班人员下到负一层，请先到仓储值班室签到。',
      '（前面是周叔抄的。第十条是后来印上去的。页脚有一行铅笔字，也是他的：）',
      '「别签。——算了。不签，这一层的门不开。签完就走，别看你的箱子。」'
    ]
  },
  dutylog: {
    title: '仓储值班记录',
    body: [
      '夜班　周　　（日期那一栏，每一行都是同一天。）',
      '理货员没有眼睛。跑、开枪、碰倒瓶子，它都听得见。从它身边走过去，它不理。',
      '它只认最响的那一处。货架上的收音机、墙上的消防铃，都比我响。',
      '值班柜里有一支长枪，冷库的钥匙系在枪带上。柜子的钥匙我没带在身上：放在最早来的那个替班的箱子里。她不会再开它了。',
      '箱子在北墙，名单贴在旁边。开错了，门会自己摔上。很响。',
      '货梯要钥匙卡。卡在冷库，别在一个人身上。我用完，又给他别了回去。'
    ]
  },
  roster: {
    title: '替班人员登记表',
    body: [
      '箱号　　姓名　　　到岗',
      '№1　　何立军　　今年 01·18',
      '№2　　宋　敏　　去年 11·21',
      '№3　　冯小川　　今年 03·02',
      '№4　　陶　静　　去年 12·30',
      '№5　　许桂兰　　去年 09·12',
      '№6　　白　岩　　今年 04·27',
      '№7　　甘　露　　今年 06·15',
      '№8　　菲　比　　——',
      '八行字是一次印好的，纸已经发黄。前七行的「离岗」一栏都空着。',
      '最后一行不是后添的。墨色、字距，和第一行一模一样。'
    ]
  },
  mybox: {
    title: '№8 储物箱',
    body: [
      '箱门没有锁。里面挂着一套制服，是她的尺码。',
      '胸牌已经别好了：「替班　菲比」。别针是旧的，磨得发亮。',
      '制服底下压着一张唱诗班的节目单，今天这一场的。她没有给过任何人。'
    ]
  },
  tally: {
    title: '冷库盘点表',
    body: [
      '品名一栏印着「挂件」。底下是周叔的字：',
      '周四　9。',
      '周五　9。',
      '周六　9。我数了两遍，第二遍是 10。',
      '多出来的那一个站在我身后。我没有回头，把 10 划掉，写回 9。',
      '别数。数了，它就要跟你对账。'
    ]
  },
  carnote: {
    title: '副驾上的字条',
    body: [
      '保温杯是周叔的。杯盖上那道磕痕，是替她修自行车那年留下的。',
      '杯子底下压着一张加油小票，背面写着：',
      '「钥匙插着，车能发动。出口的坡道开上去，拐两个弯，还是这一层。试了四次，油表一格没掉。」',
      '「发动机一响，它们全过来。摇把我放回后备箱了。备用电在西墙。」'
    ]
  },
  tape: {
    title: '后座上的录音机',
    body: [
      '磁带停在中间。按下去，先是很长一段轮子的声音。',
      '然后是周叔，离话筒很近：',
      '「要是菲比来了……别让她下来。」',
      '话没说完。闭店广播响了，他按了停。'
    ]
  },
  liftnote: {
    title: '栅门边的纸条',
    body: [
      '用透明胶贴在读卡器旁边，是周叔的字：',
      '「刷了卡要等。等多久不知道，手机没用。」',
      '「中间门会开一次。里面有灯，没有按钮。别进。让它们进。」',
      '「听见报时再上。我先上去了，去把广播关掉。」'
    ]
  }
}

// 开错的箱子里是什么：每一样都停在同一分钟
const BOX_TEXT = {
  1: '一只饭盒。隔着铝皮，饭还是温的。',
  2: '一部手机，屏幕亮着：21:17。电量百分之百。',
  3: '半包烟，一只打火机。打火机打不着。',
  4: '一双布鞋，鞋尖朝外，摆得很齐。',
  6: '一本台历。每一页都是同一天。',
  7: '空的。箱底有一行指甲划出来的字：「别跑」。'
}

const items = {
  badge: { glyph: '牌', name: '工牌', desc: '照片是周叔。名字是新印的：菲比。底下一行小字，工号 0927。' },
  cabkey: { glyph: '钥', name: '值班柜钥匙', desc: '系着一截红绳。许桂兰的箱子里找到的。' },
  coldkey: { glyph: '钥', name: '冷库钥匙', desc: '系在霰弹枪的枪带上，摸着是冰的。' },
  liftcard: { glyph: '卡', name: '货梯钥匙卡', desc: '印着「货梯 · 停车场」。夹子上还带着一小片制服的布。' },
  crank: { glyph: '摇', name: '摇把', desc: '备用发电机的手摇柄。周叔放回后备箱的。' }
}

// 敌人摆位。hidden 的由脚本叫出来；冷库的挂件按轨道（x）分组。
const WAVE = (id, x, z) => ({ id, kind: 'hollow', x, z, yaw: -Math.PI / 2, state: 'hidden' })
const enemies = [
  { id: 's1', kind: 'stocker', x: 21, z: 8.1, yaw: Math.PI / 2, state: 'idle', route: [[12, 8.1], [12, 13], [38.3, 13], [38.3, 8.1]], post: POST },
  // 收货间：拿到枪、灯灭之后从货箱后面站起来的。
  // 前三只挤在东头两只货箱之间的缺口里，离值班柜四米：她转过身来，它们正好排成一排走进霰弹的射程。
  // 第四只晚两秒，从南边的货箱后面出来：第一枪打完，还得再转一次身。
  { id: 'a1', kind: 'hollow', x: 15.7, z: 19.75, yaw: 1.4, state: 'hidden' },
  { id: 'a2', kind: 'hollow', x: 15.6, z: 21.25, yaw: 1.8, state: 'hidden' },
  { id: 'a3', kind: 'hollow', x: 16.3, z: 20.5, yaw: 1.6, state: 'hidden' },
  { id: 'a4', kind: 'hollow', x: 13.9, z: 22.55, yaw: 2.4, state: 'hidden', hp: 4 },
  { id: 'a5', kind: 'hollow', x: 13.6, z: 18.2, yaw: 0.6, state: 'hidden', hp: 4 },
  // 冷库：四条轨道九个挂件；两只是「数过之后」落地的；最东头挂着的替班；取卡后堵在回程上的那一个
  ...[[44.5, 3], [44.5, 9.5], [48, 2], [48, 6.5], [48, 11.5], [51.5, 4.5], [51.5, 10], [55, 3], [55, 8.6]]
    .map(([x, z]) => ({ kind: 'hanger', x, z, yaw: Math.PI / 2 })),
  { kind: 'mannequin', x: 44.5, z: 3, yaw: Math.PI / 2, extra: true, rooms: ['K'], pace: 2.5 },
  { kind: 'mannequin', x: 48, z: 11.5, yaw: Math.PI / 2, extra: true, rooms: ['K'], pace: 2.5 },
  { id: 'hs', kind: 'hungstaff', x: 57.25, z: 7, yaw: Math.PI / 2 },
  { id: 'hk', kind: 'hollow', x: 46.3, z: 7.3, yaw: -Math.PI / 2, state: 'hidden' },
  // 停车场
  { id: 's2', kind: 'stocker', x: 30, z: 30.8, yaw: -Math.PI / 2, route: [[41, 30.8], [41, 33.2], [14, 33.2], [14, 30.8]] },
  { id: 'p1', kind: 'hollow', x: 16.4, z: 37.4, yaw: -1.6, stage: 5, wake: 'near', dist: 4.5 },
  { id: 'p2', kind: 'hollow', x: 37.6, z: 37.2, yaw: 1.2, stage: 5, wake: 'near', dist: 5 },
  { id: 'p3', kind: 'hollow', x: 28.1, z: 37.7, yaw: 0, stage: 5, wake: 'near', dist: 2.6 },
  // 货梯厅守点：从卷帘外面一拨一拨进来
  WAVE('w1', 41.5, 31), WAVE('w2', 41.5, 33.2), WAVE('w3', 40, 31.2), WAVE('w4', 40.5, 33),
  WAVE('w5', 41, 30.6), WAVE('w6', 41, 33.4), WAVE('w7', 41.2, 31), WAVE('w8', 41.2, 33), WAVE('w9', 39.4, 32),
  // 踩着报时进门的两只是瘦的：到这时候弹已经见底了
  { ...WAVE('w10', 40.8, 31.3), hp: 4 }, { ...WAVE('w11', 40.2, 32.9), hp: 4 },
  { id: 'wf', kind: 'hollow', x: 57, z: 30.8, yaw: Math.PI / 2, state: 'hidden' },
  { id: 's3', kind: 'stocker', x: 36.5, z: 32, yaw: -Math.PI / 2, state: 'hidden', route: [[47, 26.6], [55, 26.6], [55, 35.2], [47, 35.2]] }
]
const AMBUSH = ['a1', 'a2', 'a3', 'a4', 'a5']
// 灯灭之后各自过多久开始起身（起身本身还要 1.6 秒）：手电在 1.5 秒时亮回来，她看得见它们从地上撑起来
const AMBUSH_AT = [1.3, 1.6, 1.9, 3.6, 4.2]
// 第三拨卡在门「自己开了」的前两秒：它们走到货梯门口的时候，那扇门正要合上
// 最后一拨踩着报时进门：广播念完、货梯落地的那七秒半里，厅里不是空的
const WAVES = [[3, ['w1', 'w2']], [20, ['s3']], [28, ['w3', 'w4']], [40, ['w5', 'w6']], [60, ['w7', 'w8', 'w9']], [73, ['w10', 'w11']]]

const lamps = [[18, 29.5], [27, 32.2], [36, 35], [14, 36], [40, 29], [48, 28], [54, 36], [51, 32]]
// 坡道那一盏偏在门的北侧：正中是「B1 仓储」的牌子，别让灯壳压住字
const emergency = [[9.6, 2.3], [10.4, 12], [39.6, 3], [30.6, 20], [20, 23.6], [40.4, 7], [43.6, 32], [57.6, 28.4], [10.4, 28], [30, 39.6]]
const decals = [[13.5, 19.5, 2.6], [20, 8.4, 2], [29.8, 14.5, 2.2], [56.5, 7, 1.8], [30, 34.4, 2.4], [50, 31, 3]]

// 阶段：0 坡道 1 进仓储 2 签到 3 拿到柜钥匙 4 拿到霰弹枪 5 拿到钥匙卡 6 备用电 7 守点 8 货梯到了
const objectives = [
  '取下防火门把手上的那页纸',
  '穿过仓储区，去东南角的值班室签到',
  '找到值班柜的钥匙',
  '打开收货间里的值班柜',
  '用枪带上的钥匙打开冷库，找货梯钥匙卡',
  '带着钥匙卡去停车场，给货梯厅的卷帘通电',
  '去货梯厅，在读卡器上刷钥匙卡',
  '守在货梯厅，等闭店广播',
  '报时响了。进货梯'
]

const intro = [
  ['', '坡道拐了两个弯。越往下，空调的声音越像有人在很远的地方推着一辆车。'],
  ['', '尽头是一扇防火门。门把手上夹着一页纸，裁口和更衣室那本《夜班守则》对得上。'],
  ['菲比', '「周叔，你也是从这儿下去的吗。」']
]
const outro = [
  ['', '栅门落下。楼层键只有一颗亮着：顶层。'],
  ['', '广播还在念。从更衣室到这里，念的一直是同一个人。'],
  ['菲比', '「你叫我别下来。……那我上去找你。」']
]

// 预录语音（public/voice/manifest.json）。text 与 manifest 一致，语音没载入时照样出字幕。
const VO = {
  signin: ['ch2_signin', '「替班人员，请到仓储值班室签到。」', 'pa'],
  norun: ['ch2_no_running', '「负一层地面湿滑。请勿奔跑。」', 'pa'],
  quiet: ['ch2_quiet', '「理货员正在补货。请保持安静。」', 'pa'],
  cold: ['ch2_coldstore', '「冷库里挂着的不是货。请勿清点。」', 'pa'],
  car: ['ch2_car', '「停车场的车辆请勿启动。车主仍在店内。」', 'pa'],
  lift: ['ch2_lift', '「货梯只在闭店广播时运行。请在货梯厅耐心等候。」', 'pa'],
  // 报时和一层那一条是同一段录音：同一分钟，同一句话
  time: ['pa_time', '「现在是晚上九点十七分。白鲸百货祝您晚安。」', 'pa'],
  arrive: ['ch2_lift_arrive', '「货梯已到达负一层。请替班人员上楼。」', 'pa'],
  tape: ['ch2_zhou_tape', '「要是菲比来了……别让她下来。」', 'phone'],
  breathe: ['ph_breathe', '呼……没事。没事的。', 'think'],
  dontlook: ['ph_dont_look', '别回头……别回头。', 'think'],
  zhoushu: ['ph_zhoushu', '周叔？', 'think'],
  takeout: ['ph_take_you_out', '周叔，我带你出去。', 'think']
}

// ---------- 流程脚本（规则层，Node 可测） ----------
const speak = (g, key, delay = 0) => g.emit('voice', { id: VO[key][0], text: VO[key][1], style: VO[key][2], babble: 13, delay })
const think = (g, text) => g.emit('say', { text, who: 'think' })

// 一处响动：通知靠听觉的敌人，同时发事件给画面层画出「声音传到哪儿」
function din(g, x, z, r, src) {
  g.noise(x, z, r, src)
  g.emit('din', { x, z, r, src })
}

const alive = (e) => e && e.state !== 'dead' && e.state !== 'hidden'

function wake(g, id, delay = 0) {
  const e = g.enemy(id)
  if (!e || e.state !== 'hidden') return
  e.state = 'rise'
  e.t = -delay
  g.emit('rise', { id })
}

// 拿到霰弹枪：灯灭，货箱后面的空壳站起来。配电箱在东北角炸了一声，把理货员引开一阵。
function ambush(g) {
  g.flags.dark = true
  g.blackout = 1.5
  const n = g.rank >= 7.5 ? 5 : 4
  AMBUSH.slice(0, n).forEach((id, i) => wake(g, id, AMBUSH_AT[i]))
  const s = g.enemy('s1')
  if (alive(s)) {
    s.mode = 'patrol'
    lure(s, 37.4, 2.6)
    s.deaf = 12
  }
  g.emit('scare', { id: 'ambush' })
}

// 数了挂件：两只落地（换成会走的模特），其余的开始往这边滑
function counted(g) {
  const pair = [['k0', 'm0'], ['k4', 'm1']]
  for (const [k, m] of pair) {
    const h = g.enemy(k)
    const e = g.enemy(m)
    // 读档重放时：已经打碎的不再复原
    if (h.state === 'dead' || e.state === 'dead') continue
    h.state = 'hidden'
    Object.assign(e, { x: h.x, z: h.z, state: 'hunt', seen: false })
  }
  for (const e of g.enemies) if (e.kind === 'hanger' && alive(e)) e.state = 'hunt'
  g.b1.huntHint = HUNT_HINT
}

// 取下钥匙卡：钩子上的替班不见了，回程上多了一个站着的；挂件全部转过来
function cardTaken(g) {
  g.enemy('hs').state = 'hidden'
  const e = g.enemy('hk')
  if (e.state === 'hidden') {
    e.state = 'rise'
    e.t = 0.2
  }
  arrangeHangers(g, g.p.z)
  g.b1.huntHint = HUNT_HINT
}

function powerOn(g) {
  g.power = true
  delete g.p.items.crank
  g.doors.PL.locked = false
  g.openDoor('PL')
  g.b1.roar = 9
  g.setStage(6)
  g.emit('power')
}

// 中途开的那一次门：没人进去就带走离门最近的两只空壳；进去的人会被扔出来
function closeFake(g, trapped) {
  const d = g.doors.LF
  g.b1.fake = 0
  d.open = false
  d.t = 0
  if (g.p.x > 57.7 && Math.abs(g.p.z - 32) < 2) g.p.x = 57.4
  g.rebuildBlockers()
  if (trapped) return
  const near = g.enemies
    .filter((e) => e.kind === 'hollow' && alive(e) && e.state !== 'dormant' && Math.hypot(e.x - 58, e.z - 32) < 8)
    .sort((a, b) => Math.hypot(a.x - 58, a.z - 32) - Math.hypot(b.x - 58, b.z - 32)).slice(0, 2)
  for (const e of near) e.state = 'hidden'
  g.flags.fakeObeyed = true
  g.blackout = Math.max(g.blackout, 0.6)
  g.emit('scare', { id: 'fakeGone', n: near.length })
}

function trap(g) {
  g.flags.fakeTaken = true
  g.hurt(26, 61, g.p.z, 'hollow')
  g.blackout = 1.2
  closeFake(g, true)
  const e = g.enemy('wf')
  if (e.state === 'hidden') {
    // 先晃一秒再扑：被扔出来的人来得及转身
    e.state = 'recover'
    e.t = 0
    e.groan = 0.4
  }
  g.emit('scare', { id: 'trap' })
}

function arrive(g) {
  g.b1.fake = 0
  g.doors.LF.locked = false
  g.openDoor('LF')
  g.setStage(8)
  speak(g, 'arrive')
  g.emit('scare', { id: 'liftArrive' })
}

const devices = {
  // 储物箱：对着名单找最早到岗的那一行。开错了门会自己摔上，很响。
  box: {
    label: (g, t) => g.flags['box' + t.n] ? `№${t.n} 储物箱（开过了）` : t.label,
    use(g, t) {
      const f = g.flags
      if (g.stage < 2) return think(g, '箱门的小灯是红的。牌子上写着：「签到后开启」。')
      if (f['box' + t.n]) return think(g, '已经看过了。')
      f['box' + t.n] = true
      if (t.n === KEYBOX) {
        g.p.items.cabkey = true
        g.emit('boxOpen', { n: t.n, key: true })
        g.emit('pickup', { id: 'cabkey', label: '值班柜钥匙' })
        think(g, '一件叠好的毛衣。毛衣上放着一把系红绳的小钥匙。')
        g.setStage(3)
        return
      }
      const misses = f.boxMiss = (f.boxMiss || 0) + 1
      g.emit('boxOpen', { n: t.n, key: false })
      think(g, BOX_TEXT[t.n])
      din(g, t.x, t.z, 13, 'slam')
      // 卡住时逐级给线索：先指向文档，再指向做法，最后直接说
      if (misses === 1) think(g, g.read.has('dutylog') ? '门自己摔上了。……周叔写的是「最早来的那个替班」。' : '门自己摔上了。值班室桌上那本记录里，也许写着钥匙在哪一格。')
      else if (misses === 2) think(g, '名单上有到岗的日子。找最早的那一行。')
      else think(g, '去年 09·12。许桂兰，№5。')
    }
  },
  cabinet: {
    use(g) {
      if (!g.has('cabkey')) {
        g.flags.cabSeen = true
        return think(g, '值班柜上着锁。钥匙孔是老式的。')
      }
      delete g.p.items.cabkey
      g.flags.cabOpen = true
      g.emit('cabOpen')
    }
  },
  // 收音机：响上一阵。它只认最响的那一处。
  radio: {
    label: (g, t) => g.flags[t.id] ? '收音机（不响了）' : '拧开收音机（会很吵）',
    use(g, t) {
      if (g.flags[t.id]) return think(g, '旋钮拧到头了。它不会再响。')
      g.flags[t.id] = true
      g.b1.radios.push({ id: t.id, x: t.x, z: t.z, left: 14, next: 1.1 })
      g.emit('radioOn', { id: t.id, x: t.x, z: t.z })
    }
  },
  count: {
    use(g) {
      g.flags.counted = true
      g.blackout = 1.4
      counted(g)
      g.emit('scare', { id: 'count' })
    }
  },
  ignition: {
    label: (g) => g.flags.carOn ? '车钥匙（已经拧到底）' : '拧动车钥匙',
    use(g) {
      if (g.flags.carOn) return think(g, '发动机在转。油表的针一动不动。')
      g.flags.carOn = true
      g.b1.engine = 24
      for (const id of ['p1', 'p2', 'p3']) {
        const e = g.enemy(id)
        if (e.state === 'dormant') {
          e.state = 'rise'
          e.t = 0
          g.emit('rise', { id })
        }
      }
      g.emit('scare', { id: 'engine' })
    }
  },
  trunk: {
    label: (g) => g.flags.trunk ? '后备箱（空了）' : '打开后备箱',
    use(g) {
      if (g.flags.trunk) return think(g, '后备箱里只剩一条叠好的毯子。')
      g.flags.trunk = true
      g.p.items.crank = true
      g.addAmmo('shell', 2)
      g.emit('pickup', { id: 'crank', label: '摇把　·　霰弹（2）' })
      // 摇把是必经的，后座的磁带不是。那一句是上顶层的由头：没翻过录音机的人，让它自己转起来
      if (!g.read.has('tape')) {
        think(g, '后备箱盖一震。后座的录音机自己转了起来。')
        speak(g, 'tape', 6.4)
      }
    }
  },
  // 备用发电机：两道棘齿。每扣上一道它都会突突响几声 —— 理货员听得见。
  gen: holdDevice({
    time: GEN_TIME, steps: 3, radius: 2.1, text: '摇发电机', unit: '道棘齿',
    use(g) {
      if (g.power) return think(g, '发电机在转。别站在它旁边。')
      if (g.stage < 5) return think(g, '一台手摇启动的备用发电机。摇把的方榫是空的。')
      if (!g.has('crank')) {
        g.flags.genSeen = true
        think(g, '摇把被人拆走了。方榫上有新的划痕。')
      }
    },
    active: (g) => g.stage === 5 && g.has('crank') && !g.power,
    done: powerOn
  }),
  exitramp: {
    use: (g) => think(g, '坡道往上拐。拐过去，是同一面墙上的同一个箭头。')
  },
  liftpanel: {
    label: (g) => g.stage === 7 ? '货梯读卡器（等候中）' : '货梯读卡器',
    use(g) {
      if (!g.power) return think(g, '读卡器是黑的。这一片没有电。')
      if (g.stage === 6) {
        if (!g.has('liftcard')) return think(g, '要刷货梯的钥匙卡。')
        g.setStage(7)
        speak(g, 'lift')
        return
      }
      if (g.stage === 7) {
        // 催它没有用，蜂鸣器倒是很响
        if (g.b1.buzz > 0) return
        g.b1.buzz = 1.5
        din(g, PANEL.x, PANEL.z, 20, 'buzzer')
        return think(g, '小屏上只有一行字：「请耐心等候」。蜂鸣器很响。')
      }
      think(g, '小屏上写着：「负一层 · 到达」。')
    }
  }
}

function objectiveTarget(g) {
  const room = g.roomAt(g.p.x, g.p.z)
  switch (g.stage) {
    case 0: return 'rules2'
    case 1: return room === 'D' ? 'signin' : 'SD'
    case 2: return g.read.has('dutylog') ? 'roster' : 'dutylog'
    case 3: return 'cabinet'
    case 4: return room === 'K' ? 'liftcard' : 'SK'
    case 5:
      if (room !== 'P') return 'SP'
      return !g.has('crank') && g.flags.genSeen ? 'trunk' : 'gen'
    case 6: return room === 'L' ? 'liftpanel' : 'PL'
    case 7: return 'liftpanel'
    default: return 'LF'
  }
}

function objective(g) {
  const f = g.flags
  if (g.stage === 2 && !g.read.has('dutylog')) return '值班柜上着锁。看看值班室桌上的记录'
  if (g.stage === 2) return '钥匙在「最早来的那个替班」的储物箱里。去北墙对名单'
  if (g.stage === 3 && f.postSeen && g.enemy('s1').state === 'stock') return '理货员挡在收货间门口。弄出点动静，把它引开'
  if (g.stage === 4 && !f.ambushClear) return '先活下来'
  if (g.stage === 5 && g.roomAt(g.p.x, g.p.z) === 'P') {
    if (g.has('crank')) return '回西墙，摇起备用发电机'
    if (f.genSeen) return '发电机缺一根摇把。在停车场里找找'
    return '找到西墙的备用发电机，给货梯厅的卷帘通电'
  }
  return objectives[g.stage]
}

// 屏幕上方的提示条：这一层的两条「怎么对付它」不靠字幕排队（广播一响字幕就被顶掉），该用的时候一直挂着
function hud(g) {
  const p = g.p
  const room = g.roomAt(p.x, p.z)
  if (room === 'K' && g.b1.huntHint > 0) return { kind: 'hint', v: 0, text: '盯着它们走　·　手电一闪，它们就动' }
  const s1 = g.enemy('s1')
  if (g.flags.postSeen && g.stage >= 2 && g.stage <= 3 && s1.state === 'stock' && room === 'S' && Math.hypot(POST[0] - p.x, POST[1] - p.z) < 11) {
    return { kind: 'hint', v: 0, text: '它只认最响的那一处　·　货架上的收音机、墙上的消防铃' }
  }
  return null
}

// 位置 / 阶段触发的脚本事件（每个只触发一次，记在 flags 里随存档走）
function triggers(g, once, room) {
  const p = g.p
  const f = g.flags
  const s1 = g.enemy('s1')
  once('enterS', room === 'S', () => {
    if (s1.state === 'idle') s1.state = 'patrol'
    speak(g, 'norun', 0.6)
  })
  // 第一次看清它：从门口斜望过去，它推着车横穿过巷口
  once('stockerSeen', alive(s1) && s1.state !== 'idle' && Math.hypot(s1.x - p.x, s1.z - p.z) < 9.5 && g.canSee(p.x, p.z, s1.x, s1.z), () => g.emit('scare', { id: 'stocker' }))
  once('postSeen', g.stage >= 2 && g.stage <= 3 && s1.state === 'stock' && Math.hypot(POST[0] - p.x, POST[1] - p.z) < 8.5 && g.canSee(p.x, p.z, s1.x, s1.z), () => {
    // 广播的字幕会顶掉排着队的台词：让「怎么引开它」那句提示先说完
    if (!f.quiet) {
      f.quiet = true
      speak(g, 'quiet', 7.2)
    }
    g.emit('scare', { id: 'post' })
  })
  once('ambush', g.stage >= 4, () => ambush(g))
  once('ambushClear', f.ambush && g.stage >= 4 && AMBUSH.every((id) => !alive(g.enemy(id))), () => {
    speak(g, 'breathe', 0.8)
    g.emit('checkpoint')
  })
  once('coldIn', room === 'K', () => g.emit('scare', { id: 'cold' }))
  once('coldOut', g.stage >= 5 && room === 'S', () => g.emit('checkpoint'))
  once('enterP', room === 'P', () => g.emit('scare', { id: 'parking' }))
  once('carPA', room === 'P' && Math.hypot(CAR.x - p.x, CAR.z - p.z) < 6.5, () => speak(g, 'car'))
  once('enterL', room === 'L', () => g.emit('scare', { id: 'hall' }))
}

// 玩家这一拍：碰倒瓶子、各种会响的东西的计时、冷库里闪灭的手电、守点的波次、进货梯
function playerStep(g, dt) {
  const p = g.p
  const f = g.flags
  const b = g.b1
  const room = g.roomAt(p.x, p.z)
  BOTTLES.forEach(([x, z], i) => {
    if (f['bt' + i] || Math.hypot(x - p.x, z - p.z) > 0.4) return
    f['bt' + i] = true
    din(g, x, z, 10, 'bottle')
  })
  for (const r of b.radios) {
    r.left -= dt
    r.next -= dt
    if (r.next <= 0 && r.left > 0) {
      r.next = 0.9
      din(g, r.x, r.z, 18, 'radio')
    }
  }
  b.radios = b.radios.filter((r) => r.left > 0)
  b.bells.forEach((left, i) => {
    if (left <= 0) return
    b.bells[i] = left - dt
    b.bellNext -= dt
    if (b.bellNext <= 0) {
      b.bellNext = 0.7
      din(g, BELLS[i][0], BELLS[i][1], 30, 'bell')
    }
  })
  b.buzz = Math.max(0, b.buzz - dt)
  for (const [key, x, z, r, src] of [['engine', CAR.x, CAR.z, 26, 'engine'], ['roar', GEN.x, GEN.z, 24, 'gen']]) {
    if (b[key] <= 0) continue
    b[key] -= dt
    b[key + 'Next'] = (b[key + 'Next'] || 0) - dt
    if (b[key + 'Next'] <= 0) {
      b[key + 'Next'] = 0.8
      din(g, x, z, r, src)
    }
  }

  if (room === 'K') b.huntHint = Math.max(0, b.huntHint - dt)
  // 冷库：手电每隔几秒闪灭一次，先有半秒的预兆。挂件在这半秒里会动。
  if (room === 'K' && g.stage >= 4 && !p.dead) {
    b.flick -= dt
    if (b.flick < 0.55 && !b.flickWarned) {
      b.flickWarned = true
      g.emit('flickWarn')
    }
    if (b.flick <= 0) {
      const hunting = g.enemies.some((e) => e.kind === 'hanger' && e.state === 'hunt')
      g.blackout = Math.max(g.blackout, hunting ? 0.8 : 0.6)
      b.flick = 5.2 + Math.random() * 2.6
      b.flickWarned = false
      // 还没人招惹它们的时候，第一次闪灭只挪一个：让人看见「刚才它不在那儿」
      if (!f.coldShift && !hunting) {
        f.coldShift = true
        const e = g.enemy('k3')
        if (alive(e)) {
          e.z = Math.max(3.2, Math.min(10.5, p.z + (p.z > e.z ? -0.9 : 0.9)))
          e.yaw = Math.atan2(-(p.x - e.x), -(p.z - e.z))
        }
        g.emit('scare', { id: 'coldShift' })
      }
    }
  }

  // 守点：刷卡之后的波次、中途那次假到站、报时与真正的到达
  if (g.stage === 7 && !p.dead) {
    const before = b.hold
    b.hold += dt
    const at = (t) => before < t && b.hold >= t
    for (const [t, ids] of WAVES) {
      if (!at(t)) continue
      for (const id of ids) {
        const e = g.enemy(id)
        if (!e || e.state !== 'hidden') continue
        // 最后一拨的第三只只在评级高的时候来
        if (id === 'w9' && g.rank < 6) continue
        if (e.kind === 'stocker') {
          e.state = 'patrol'
          lure(e, 50.6, 30.4)
        } else {
          e.state = 'chase'
          e.groan = 0.3 + Math.random()
        }
      }
      g.emit('wave', { t })
    }
    if (at(FAKE_AT)) {
      g.openDoor('LF')
      b.fake = FAKE_OPEN
      g.emit('scare', { id: 'fakeLift' })
    }
    if (at(HOLD_TIME)) speak(g, 'time')
    if (at(HOLD_TIME + ARRIVE)) arrive(g)
  }
  if (b.fake > 0) {
    b.fake -= dt
    if (p.x > LIFT_X - 0.1) trap(g)
    else if (b.fake <= 0) closeFake(g, false)
  }
  // 出口判定放在玩家这一拍里：迈进去的那一步就算数
  if (p.x > LIFT_X && g.stage >= 8) g.finish()
}

// 调试 / 截图用：直接摆到某个阶段，给上那时候该有的东西
function debug(g, stage) {
  const p = g.p
  const f = g.flags
  const at = (x, z, yaw = 0) => Object.assign(p, { x, z, yaw })
  const open = (...ids) => ids.forEach((id) => {
    g.doors[id].locked = false
    g.doors[id].open = true
    g.doors[id].t = 1
  })
  const s1 = g.enemy('s1')
  if (stage >= 1) {
    g.read.add('rules2')
    Object.assign(f, { enterS: true })
    open('RS')
    s1.state = 'patrol'
    at(11.2, 4, -Math.PI / 2)
  }
  if (stage >= 2) {
    open('SD')
    s1.mode = 'post'
    Object.assign(s1, { x: POST[0], z: POST[1], yaw: POST[2], state: 'stock' })
    at(37.5, 20.5, -Math.PI / 2)
  }
  if (stage >= 3) {
    g.read.add('dutylog').add('roster')
    f['box' + KEYBOX] = true
    p.items.cabkey = true
    at(33, 2.2, 0)
  }
  if (stage >= 4) {
    delete p.items.cabkey
    g.taken.add('shotgun')
    g.giveWeapon('shotgun')
    g.addAmmo('shell', 2)
    p.weapon = 'shotgun'
    p.items.coldkey = true
    Object.assign(f, { cabOpen: true, dark: true, postSeen: true, quiet: true })
    open('SC')
    s1.mode = 'patrol'
    Object.assign(s1, { x: 38.3, z: 10, state: 'patrol', wp: 3 })
    at(11.6, 20.5, Math.PI / 2)
  }
  if (stage >= 5) {
    Object.assign(f, { ambush: true, ambushClear: true, coldIn: true, coldShift: true })
    for (const id of AMBUSH) Object.assign(g.enemy(id), { state: 'dead', t: 9 })
    g.taken.add('liftcard')
    p.items.liftcard = true
    g.enemy('hs').state = 'hidden'
    open('SK')
    at(38.6, 7, Math.PI / 2)
  }
  if (stage >= 6) {
    Object.assign(f, { coldOut: true, enterP: true, carPA: true, trunk: true, genSeen: true })
    g.holds.gen = { v: 1, notch: 2, done: true }
    g.power = true
    open('SP', 'PL')
    at(40.5, 32, -Math.PI / 2)
  }
  if (stage >= 7) {
    f.enterL = true
    at(56.4, 30.2, -Math.PI / 2)
  }
  if (stage >= 8) open('LF')
  g.stage = stage
  g.rebuildBlockers()
}

export default {
  id: 'ch2', kicker: '第二章', title: '负一层', mapTitle: '白鲸百货 · 负一层', next: 'ch3',
  rooms, walls, doors, lockText, props, things, notes, items, enemies, lamps, emergency, decals,
  start: { x: -4.4, z: 4, yaw: -Math.PI / 2 },
  // 不经第一章直接进来（章节选择里没有继承记录、或调试跳转）时的装备
  loadout: { hp: 100, bands: 1, weapon: 'pistol', weapons: { pistol: { mag: 8 } }, ammo: { pistol: 16 } },
  // 工牌要一路带到顶层
  carryItems: ['badge'],
  objectives, intro, outro, kinds,
  tune: { KEYBOX, GEN_TIME, HOLD_TIME, FAKE_AT, FAKE_OPEN, ARRIVE, POST, BOTTLES, BELLS, CAR, GEN, LIFT_X, AMBUSH, AMBUSH_AT, HUNT_HINT, WAVES, VO },

  setup(g) {
    // 不进存档的本章临时状态：正在响的东西、计时器、寻路格子
    g.b1 = { nav: createNav(g), radios: [], bells: BELLS.map(() => 0), bellNext: 0, buzz: 0, engine: 0, roar: 0, flick: 4, flickWarned: false, hold: 0, fake: 0, huntHint: 0 }
  },
  // 货架迷宫里同一间屋也要绕路：寻路交给本章的格子
  navTarget: (g, x, z, tx, tz) => g.b1.nav.next(x, z, tx, tz),

  // 读档不还原敌人位置：按阶段和标记把该在场的摆回去
  restore(g) {
    const f = g.flags
    const s1 = g.enemy('s1')
    if (f.enterS && s1.state === 'idle') s1.state = 'patrol'
    if (g.stage >= 2 && g.stage <= 3 && alive(s1)) {
      s1.mode = 'post'
      Object.assign(s1, { x: POST[0], z: POST[1], yaw: POST[2], state: 'stock' })
    }
    // 伏击没打完就倒下：再来一遍灯灭
    if (g.stage >= 4 && !f.ambushClear) delete f.ambush
    if (f.counted && g.stage < 6) counted(g)
    if (g.stage >= 5) {
      g.enemy('hs').state = 'hidden'
      if (g.roomAt(g.p.x, g.p.z) === 'K') cardTaken(g)
    }
    if (f.carOn) for (const id of ['p1', 'p2', 'p3']) if (g.enemy(id).state === 'dormant') g.enemy(id).state = 'chase'
    // 中途那次假到站不存档：门只在真的到站之后才开着
    if (g.stage < 8 && g.doors.LF.open) {
      g.doors.LF.open = false
      g.doors.LF.t = 0
    }
  },

  on: {
    // 被挂件抓了一下：把「盯着它们走」那条提示重新挂出来 —— 挨了打得知道是为什么
    hurt(g, ev) {
      if (ev.kind === 'hanger') g.b1.huntHint = HUNT_HINT
    },
    note(g, ev) {
      if (ev.id === 'rules2' && g.stage === 0) {
        g.doors.RS.locked = false
        g.setStage(1)
        speak(g, 'signin', 1.2)
      } else if (ev.id === 'tape' && ev.first) speak(g, 'tape', 0.5)
    },
    saved(g, ev) {
      if (ev.id === 'signin' && g.stage === 1) g.setStage(2)
    },
    stage(g, ev) {
      const s1 = g.enemy('s1')
      // 签到之后它就守在收货间门口补货，直到灯灭
      if (ev.stage === 2 && alive(s1)) s1.mode = 'post'
      if (ev.stage === 7) g.b1.hold = 0
    },
    pickup(g, ev) {
      if (ev.id === 'shotgun') {
        g.p.items.coldkey = true
        g.equip('shotgun')
        g.setStage(4)
      } else if (ev.id === 'liftcard') {
        g.blackout = 1.6
        cardTaken(g)
        g.setStage(5)
        g.emit('scare', { id: 'card' })
        // 灯亮回来那句「钩子上是空的」说完，她才开口
        speak(g, 'dontlook', 4.5)
      }
    },
    unlock(g, ev) {
      if (ev.id === 'SK') speak(g, 'cold', 0.4)
    },
    // 通用规则层的三种动静也画出来
    step(g, ev) {
      if (ev.run) g.emit('din', { x: g.p.x, z: g.p.z, r: 9, src: 'run' })
    },
    shot(g, ev) {
      g.emit('din', { x: g.p.x, z: g.p.z, r: WEAPONS[ev.weapon].loud, src: 'shot' })
      // 打中消防铃：它会响上九秒；响着的时候再打中一次，就接着响
      BELLS.forEach(([x, z, y], i) => {
        if (!ev.hits.some((h) => Math.hypot(h.x - x, h.y - y, h.z - z) < 0.45)) return
        if (g.b1.bells[i] <= 0) {
          g.b1.bellNext = 0.15
          g.emit('bell', { i, x, z })
        }
        g.b1.bells[i] = 9
      })
    },
    kick(g) {
      g.emit('din', { x: g.p.x, z: g.p.z, r: 6, src: 'kick' })
    },
    holdCatch(g, ev) {
      if (ev.id === 'gen') din(g, GEN.x, GEN.z, 16, 'crank')
    },
    // 理货员第一次被惊动时，广播替它说话
    stockerHear(g) {
      if (g.flags.quiet) return
      g.flags.quiet = true
      // 晚两秒半：先让「它听见了，走开」那句提示在屏幕上待够
      speak(g, 'quiet', 2.6)
    }
  },
  devices, objectiveTarget, objective, hud, triggers, playerStep, debug,
  view
}
