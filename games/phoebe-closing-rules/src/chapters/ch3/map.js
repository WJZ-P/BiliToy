// 第三章的数据：顶层的房间、墙、门、道具、物件、文档、敌人摆位与全部台词。
// 坐标：x 向东 0–54，z 向南 0–33。流程脚本在 ../ch3.js，敌人种类在 kinds.js，画面在 view.js。
import { defProps } from '../../map.js'

export const rooms = [
  { id: 'L', name: '货梯厅', x0: 0, z0: 0, x1: 10, z1: 9, floor: 'tile' },
  { id: 'O', name: '行政办公区', x0: 10, z0: 0, x1: 30, z1: 13, floor: 'carpet' },
  { id: 'P', name: '人事部', x0: 30, z0: 0, x1: 40, z1: 13, floor: 'carpet' },
  { id: 'R', name: '中庭回廊', x0: 0, z0: 13, x1: 40, z1: 33, floor: 'tile' },
  { id: 'V', name: '广播室前厅', x0: 40, z0: 15, x1: 54, z1: 31, floor: 'tile' },
  // 广播室里它们进不来：老周坐在这里念了三个礼拜，一次也没有被碰过
  { id: 'S', name: '广播室', x0: 40, z0: 3, x1: 54, z1: 15, floor: 'carpet', safe: true }
]

export const walls = [
  { axis: 'x', at: 0, from: 0, to: 9 },
  { axis: 'x', at: 0, from: 13, to: 33 },
  { axis: 'z', at: 0, from: 0, to: 40 },
  { axis: 'z', at: 9, from: 0, to: 10 },
  { axis: 'x', at: 10, from: 0, to: 13, doors: ['LO'] },
  { axis: 'z', at: 13, from: 0, to: 40, doors: ['OR'] },
  { axis: 'x', at: 30, from: 0, to: 13, doors: ['OP'] },
  { axis: 'x', at: 40, from: 0, to: 33, doors: ['RV'] },
  { axis: 'z', at: 33, from: 0, to: 40 },
  { axis: 'z', at: 3, from: 40, to: 54 },
  { axis: 'x', at: 54, from: 3, to: 31 },
  { axis: 'z', at: 15, from: 40, to: 54, doors: ['VS'] },
  { axis: 'z', at: 31, from: 40, to: 54 }
]

export const doors = {
  LO: { axis: 'x', at: 10, pos: 4.5, w: 1.6, rooms: ['L', 'O'], lock: null, label: '办公区的门' },
  OP: { axis: 'x', at: 30, pos: 6.5, w: 1.3, rooms: ['O', 'P'], lock: 'badge', label: '人事部' },
  OR: { axis: 'z', at: 13, pos: 20, w: 2.4, rooms: ['O', 'R'], lock: 'pass', label: '回廊的闸机' },
  RV: { axis: 'x', at: 40, pos: 23, w: 3, rooms: ['R', 'V'], lock: 'reg', label: '前厅的卷帘', shutter: true },
  VS: { axis: 'z', at: 15, pos: 50.5, w: 1.4, rooms: ['V', 'S'], lock: 'pass', label: '广播室' }
}

export const lockText = {
  badge: '读卡器亮着红灯。需要工牌。',
  pass: '闸机不认工牌。屏幕上滚着一行字：「广播区域 · 凭播音证通行。证件由人事部核发。」',
  reg: '卷帘上贴着告示：「营业时间内，访客请先到回廊服务台登记。」',
  fight: '门从里面顶住了。门缝底下，周叔的声音还在念。'
}

// 道具：[type, cx, cz, sx, sz, h]。planter / kiosk / pillar / console 的造型在 view.js。
export const props = defProps([
  // L 货梯厅
  ['bench', 5, 0.65, 2.6, 0.5, 0.45], ['planter', 9.3, 0.8, 0.8, 0.8, 1.3], ['planter', 9.3, 8.2, 0.8, 0.8, 1.3],
  // O 行政办公区：北排三张、南排两张办公桌，中间留一条通到人事部的过道
  ['counter', 13.4, 1.6, 3.2, 1, 1.05],
  ['desk', 17.5, 2.5, 1.9, 0.9, 0.78], ['desk', 21.5, 2.5, 1.9, 0.9, 0.78], ['desk', 25.5, 2.5, 1.9, 0.9, 0.78],
  ['desk', 14, 10.6, 1.9, 0.9, 0.78], ['desk', 25.5, 10.6, 1.9, 0.9, 0.78],
  ['cabinet', 29.35, 2.2, 0.9, 2.6, 2.1], ['cabinet', 10.65, 10.5, 0.9, 3, 2.1], ['planter', 28.9, 12.1, 0.8, 0.8, 1.3],
  // P 人事部
  ['desk', 36.2, 3.2, 2.6, 1, 0.78], ['shelf', 31.4, 0.6, 2, 0.7, 1.9],
  ['cabinet', 33.2, 12.3, 3.2, 0.9, 2.1], ['cabinet', 39.35, 9, 0.9, 3, 2.1],
  // R 中庭回廊：正中的展台、四座售货亭、四根柱子、西南角的服务台
  ['podium', 20, 23, 3, 3, 0.35],
  ['bench', 20, 19.6, 2.6, 0.5, 0.45], ['bench', 20, 26.4, 2.6, 0.5, 0.45],
  ['planter', 15.8, 23, 0.9, 2.4, 1.1], ['planter', 24.2, 23, 0.9, 2.4, 1.1],
  ['kiosk', 9, 18.5, 2.6, 2.2, 2.3], ['kiosk', 31, 18.5, 2.6, 2.2, 2.3], ['kiosk', 9, 27.5, 2.6, 2.2, 2.3], ['kiosk', 31, 27.5, 2.6, 2.2, 2.3],
  ['pillar', 14, 16, 0.9, 0.9, 3.2], ['pillar', 26, 16, 0.9, 0.9, 3.2], ['pillar', 14, 30, 0.9, 0.9, 3.2], ['pillar', 26, 30, 0.9, 0.9, 3.2],
  ['counter', 4, 30.8, 4.4, 1, 1.05], ['bench', 11, 32.3, 2.4, 0.5, 0.45],
  ['rack', 36.5, 31.2, 2.6, 0.7, 1.55], ['rack', 2, 16.6, 0.7, 2.6, 1.55], ['rack', 35.6, 14.6, 2.6, 0.7, 1.55],
  // V 广播室前厅：四根柱子就是店长战的全部掩体
  ['pillar', 43.8, 19.5, 1.1, 1.1, 3.2], ['pillar', 50.2, 19.5, 1.1, 1.1, 3.2], ['pillar', 43.8, 26.5, 1.1, 1.1, 3.2], ['pillar', 50.2, 26.5, 1.1, 1.1, 3.2],
  ['bench', 44.6, 15.6, 2.2, 0.5, 0.45],
  // S 广播室
  ['console', 47, 5.2, 5, 1.2, 0.85], ['desk', 53, 9, 1.2, 2.6, 0.78], ['locker', 41.2, 13.9, 1.8, 0.7, 2], ['shelf', 42, 3.5, 2.4, 0.6, 1.9]
])

export const BELLS = ['bellW', 'bellE', 'bellS']

export const things = [
  // L
  { id: 'notice', kind: 'note', x: 5, z: 0.75, y: 0.5, label: '《顾客须知》' },
  // O
  { id: 'ammoO', kind: 'item', x: 13.2, z: 1.7, y: 1.1, label: '手枪弹（8）', ammo: 8 },
  { id: 'roster', kind: 'note', model: 'none', x: 17, z: 12.6, y: 1.5, label: '在岗表' },
  // P
  { id: 'phone', kind: 'device', model: 'none', x: 37, z: 3.25, y: 0.86, label: '人事部的电话' },
  { id: 'form', kind: 'note', x: 35.5, z: 3.3, y: 0.8, label: '入职登记表' },
  { id: 'line', kind: 'note', model: 'none', x: 39.6, z: 5.4, y: 0.4, label: '电话线' },
  // 档案柜打开以后，柜门换成抽屉里的那张证
  { id: 'cabinet', kind: 'device', model: 'none', x: 33.2, z: 11.75, y: 1.2, label: '上锁的档案柜', hidden: (g) => !!g.flags.cabinetOpen },
  { id: 'pass', kind: 'item', item: true, model: 'card', color: 0xb8c4d8, x: 33.2, z: 11.72, y: 1.12, label: '播音证', hidden: (g) => !g.flags.cabinetOpen },
  { id: 'shellP', kind: 'item', x: 31.4, z: 1.05, y: 1, label: '霰弹（2）', ammo: 2, ammoType: 'shell' },
  { id: 'bandP', kind: 'item', x: 39.2, z: 1.1, y: 0.3, label: '急救绷带', band: 1 },
  // R
  { id: 'reg', kind: 'device', model: 'none', x: 3.3, z: 30.35, y: 1.1, label: '访客登记' },
  { id: 'ledger', kind: 'note', x: 5.3, z: 30.45, y: 1.08, label: '访客登记簿' },
  { id: 'ammoR', kind: 'item', x: 20, z: 19.6, y: 0.5, label: '手枪弹（8）', ammo: 8 },
  { id: 'shellR', kind: 'item', x: 9, z: 26, y: 0.3, label: '霰弹（2）', ammo: 2, ammoType: 'shell' },
  { id: 'bandR', kind: 'item', x: 31, z: 29, y: 0.3, label: '急救绷带', band: 1 },
  // V
  { id: 'clockV', kind: 'device', device: 'save', model: 'clock', rot: Math.PI / 2, x: 47.6, z: 15.42, y: 1.3, label: '打卡机', toast: '已打卡 · 进度已记录', light: [0, 0.55] },
  { id: 'bellW', kind: 'device', device: 'bell', model: 'none', x: 40.42, z: 18.2, y: 1.25, label: '呼叫铃' },
  { id: 'bellE', kind: 'device', device: 'bell', model: 'none', x: 53.58, z: 23, y: 1.25, label: '呼叫铃' },
  { id: 'bellS', kind: 'device', device: 'bell', model: 'none', x: 47, z: 30.58, y: 1.25, label: '呼叫铃' },
  { id: 'ammoV', kind: 'item', x: 44.4, z: 15.7, y: 0.5, label: '手枪弹（16）', ammo: 16 },
  { id: 'shellV', kind: 'item', x: 45.1, z: 15.7, y: 0.5, label: '霰弹（8）', ammo: 8, ammoType: 'shell' },
  { id: 'bandV', kind: 'item', x: 41, z: 30.2, y: 0.3, label: '急救绷带', band: 1 },
  // 打空了还没打倒他：南墙呼叫铃底下的抽屉弹开，只弹一次
  { id: 'ammoV2', kind: 'item', x: 48.2, z: 30.3, y: 0.3, label: '手枪弹（10）', ammo: 10, hidden: (g) => !g.flags.dry },
  // S
  // 他正说着话、或者已经选完了：不再跳「和周叔说话」的提示
  { id: 'zhou', hidden: (g) => !!g.flags.ending || !!g.c3?.talking, kind: 'device', model: 'none', x: 47, z: 6.7, y: 1, label: '周叔' },
  { id: 'punch', kind: 'device', model: 'none', x: 40.45, z: 9, y: 1.4, label: '工牌机' },
  { id: 'script', kind: 'note', x: 52.6, z: 9.7, y: 0.82, label: '播音稿' },
  { id: 'tally', kind: 'note', model: 'none', x: 52.6, z: 8.2, y: 0.82, label: '桌沿的刻痕' },
  { id: 'bandS', kind: 'item', x: 53, z: 14, y: 0.3, label: '急救绷带', band: 1 },
  // 老周的配枪早就不在了，子弹还锁在他的柜子里
  { id: 'ammoS', kind: 'item', x: 41.2, z: 13.3, y: 1.1, label: '手枪弹（12）', ammo: 12 },
  // 两个结局各一件，隔着老周坐的那把椅子
  { id: 'cut', kind: 'device', model: 'none', stage: 8, x: 45, z: 6.05, y: 0.35, label: '桌下的总闸', hidden: (g) => !!g.flags.ending },
  { id: 'mic', kind: 'device', model: 'none', stage: 8, x: 49, z: 5.8, y: 1, label: '话筒', hidden: (g) => !!g.flags.ending }
]

export const notes = {
  notice: {
    title: '白鲸百货 · 顾客须知',
    body: [
      '一、本层正在营业。请像顾客一样走动。',
      '二、广播请您停止走动时，请停止走动。没有停下的顾客，由店长接待。',
      '三、广播请您闭上眼睛时，请熄灭随身的光源。亮着的，算睁着。',
      '四、陈列中的顾客不会走在您前面。如果您觉得谁近了一步，请继续看着它。',
      '五、广播室谢绝参观。',
      '（背面是周叔的字：「它念什么，你就照做。别跟它讲理。我讲过。」）'
    ]
  },
  roster: {
    title: '顶层 · 在岗表',
    body: [
      '店长　　0001　　在岗',
      '人事　　——　　　内线 2117',
      '播音　　0926　　周　（原先印的名字被刮掉了，「周」是手写的）',
      '替班　　0927　　菲比',
      '最后一行是打印的，和表头同一批油墨。表头的日期是三个礼拜以前。'
    ]
  },
  form: {
    title: '入职登记表',
    body: [
      '姓名：菲比　　岗位：替班（播音候补）',
      '到岗时间：21:17　　离岗时间：——',
      '招聘方式：熟人语音，已代拨。本人已应答。',
      '底下附了一行试音记录：「菲比，到店里来一趟。灯修好了。」　合格。',
      '介绍人一栏空着。'
    ]
  },
  line: {
    title: '电话线',
    body: ['人事部的电话没有拨号盘，只有一个留言灯。', '线从桌子后面绕出来，没有进墙上的电话口。', '它插在旁边一只灰盒子上。盒子上印着：「广播分线 · 人事」。']
  },
  ledger: {
    title: '访客登记簿',
    body: [
      '「来访事由」一栏，每一行写的都是同两个字：接人。',
      '「离店时间」一栏，每一行都空着，旁边盖一个蓝章：已陈列。',
      '最后一行已经填好了。菲比。接人。',
      '笔迹不是她的，也不是周叔的。'
    ]
  },
  script: {
    title: '播音稿',
    body: [
      '守则抄了三十几页，每一页都翻得卷了边。',
      '最后一页只有一行：「以上守则，由本班播音员念毕。」',
      '页脚有一行小字：念毕者可离岗。下一班播音员须已在座。',
      '周叔在旁边写：「念不到这一页。每回翻到，前面就多出一页。」'
    ]
  },
  tally: {
    title: '桌沿的刻痕',
    body: ['四个「正」字，又一横。二十一道，一晚一道。', '底下是钥匙尖刻的字：', '「手已经搭在闸上了。广播里是菲比的声音，叫我去修灯。」', '「守则第三条。我应了。」']
  }
}

export const items = {
  badge: { glyph: '牌', name: '工牌', desc: '照片是周叔。名字是新印的：菲比。底下一行小字，工号 0927。' },
  pass: { glyph: '证', name: '播音证', desc: '「播音候补 · 菲比」。塑封的边已经磨毛了，像在抽屉里等了很久。' },
  mbadge: { glyph: '牌', name: '店长的工牌', desc: '工号 0001。没有照片，也没有名字。磁条磨穿了。' }
}

// 敌人摆位。同事（clerk）坐在办公桌前，to 是它们站起来以后的位置；顾客（shopper*）摆在回廊里。
const OFFICE = ['O']
const HALL = ['R']
const clerk = (id, x, z, yaw, to) => ({ id, kind: 'clerk', x, z, yaw, state: 'seat', to, rooms: OFFICE, pace: 2.3, pack: 2 })
const crowd = [
  [17.6, 15.6], [22.9, 16.4], [11.8, 20.6], [5.5, 17.2], [3.4, 22.8], [12.8, 24.6], [6.2, 25.6], [16.4, 31.3],
  [18.2, 28.6], [23.6, 30.8], [28.4, 21.4], [33.6, 24.2], [36.4, 20.4], [29.6, 31.4], [36.6, 27.2]
]
export const enemies = [
  clerk('k1', 17.5, 3.5, 0, [27.4, 5]), clerk('k2', 21.5, 3.5, 0, [24, 8.6]), clerk('k3', 25.5, 3.5, 0, [26.4, 7.4]),
  clerk('k4', 14, 9.6, Math.PI, [17.2, 9.8]), clerk('k5', 25.5, 9.6, Math.PI, [22.2, 10.6]),
  ...crowd.map(([x, z], i) => ({ id: 's' + (i + 1), kind: 'shopper' + 'ABC'[i % 3], x, z, yaw: (i * 2.4) % 6.28, pose: (i * 3 + 1) % 7, rooms: HALL, pace: 2.4, pack: 3 })),
  // 人事部角落里坐着的那位：档案柜打开、灯再亮起来以后才起身
  { id: 'hP', kind: 'hollow', x: 38.3, z: 12, yaw: 0.63, state: 'dormant' },
  // 服务台旁的导购：登记到第一栏时起身。回廊东头的那位：卷帘升起时起身
  { id: 'hR1', kind: 'hollow', x: 10.4, z: 31.2, yaw: 1.2, state: 'dormant' },
  { id: 'hR2', kind: 'hollow', x: 37.6, z: 17.4, yaw: 2.4, state: 'dormant' },
  // 店长战换阶段时站进前厅围观的十位：平时不在场（位置由 kinds.js 的 WATCH 摆）
  ...Array.from({ length: 10 }, (_, i) => ({ id: 'w' + (i + 1), kind: 'onlooker', x: 47, z: 23, yaw: 0, state: 'hidden', pose: (i * 2 + 3) % 7 })),
  { id: 'manager', kind: 'manager', x: 20, z: 23, yaw: 0, podium: 0.35 },
  { id: 'zhou', kind: 'zhou', x: 47, z: 6.7, yaw: 0 }
]

const grid = (xs, zs) => xs.flatMap((x) => zs.map((z) => [x, z]))
export const lamps = [
  [5, 4.5], ...grid([15, 21, 27], [3.5, 9.5]), [35, 4], [35, 9.5],
  ...grid([5, 12.5, 20, 27.5, 35], [16.5, 23, 29.5]), ...grid([44, 50], [19, 27]), [47, 9]
]
// 应急灯都让开门头：门楣上挂的是指示牌
export const emergency = [[9.6, 7.6], [24, 12.6], [29.6, 10], [16.5, 13.4], [0.4, 23], [39.6, 20.4], [20, 32.6], [8, 32.6], [47, 30.6], [40.4, 26], [44, 15.4], [43, 3.4]]
export const decals = [[38.2, 11.8, 1.7]]

// 阶段：0 出货梯 1 知道闸机要播音证 2 拿到播音证 3 进回廊 4 登记完、卷帘开 5 进前厅 6 和老周说过话
//       7 工牌机关了（店长战）8 店长倒下（选结局）
export const objectives = [
  '穿过办公区，往南面的闸机走。广播室在回廊另一头',
  '闸机要播音证。去人事部找',
  '带着播音证，过办公区南面的闸机',
  '到回廊西南角的服务台登记，前厅的卷帘才会开',
  '卷帘开了。穿过回廊，去东侧的前厅',
  '广播室在前厅北面',
  '拔掉墙上那台工牌机里店长的工牌',
  '按呼叫铃让周叔念「停止走动」，店长定住时开枪打他',
  '回广播室'
]

export const intro = [
  ['', '货梯往上走。楼层灯一格一格地亮，哪一层都没有停。'],
  ['', '门缝里先漏进来的是光，然后是音乐——百货白天放的那一种。'],
  ['菲比', '「……还开着？」'],
  ['', '她按亮手机。21:17。']
]

// 广播：[音节数, 是否压低, 字幕, 录音 id]
export const pa = {
  open: [12, false, ['「白鲸百货营业中。欢迎光临。」'], 'ch3_open'],
  // 和一层那一条是同一段录音：同一分钟，同一句话
  time: [18, false, ['「现在是晚上九点十七分。白鲸百货祝您晚安。」'], 'pa_time']
}

// 有名有姓的台词：id 与 public/voice/manifest.json 对应，录音缺失时只出字幕。[字幕样式, 文本]
export const LINES = {
  ch3_stop: ['pa', '「请所有顾客停止走动。」'],
  ch3_resume: ['pa', '「感谢配合。请继续购物。」'],
  ch3_eyes: ['pa', '「请顾客闭上眼睛。」'],
  ch3_eyes_open: ['pa', '「好了。可以睁开了。」'],
  ch3_caught: ['pa', '「有顾客没有停下。店长，请到回廊。」'],
  ch3_peek: ['pa', '「有顾客还睁着眼睛。」'],
  ch3_hr_tape1: ['phone', '「值班人员已到岗。陈列缺口一处，已补。」'],
  ch3_hr_tape2: ['phone', '「下一位的名字，已经印好了。」'],
  ph_zhoushu: ['think', '周叔？'],
  ph_take_you_out: ['think', '周叔，我带你出去。'],
  ch3_zhou_1: ['zhou', '「菲比……你不该来的。」'],
  ch3_zhou_2: ['zhou', '「念了三个礼拜了。停不下来。」'],
  ch3_zhou_why: ['zhou', '「闸我摸到过。它学你的声音叫我，我应了一声。」'],
  ch3_zhou_machine: ['zhou', '「闸有店长守着，他站着，谁也拉不下来。墙上那台工牌机，他的牌还插着——拔了它，他也得听广播。」'],
  ch3_zhou_read: ['zhou', '「他来了。去前厅，按铃。我念，你别动——他也动不了。」'],
  ch3_zhou_tired: ['zhou', '「菲比……我快念不动了。」'],
  ch3_zhou_3: ['zhou', '「开关在桌子底下。关了它，我就能下班了。」'],
  endA_time: ['pa', '「现在是……晚上九点十八分。」'],
  endA_zhou: ['zhou', '「好。下班了。」'],
  endB_zhou: ['zhou', '「那……我先走一步。」'],
  endB_pa_phoebe: ['pa', '「现在是晚上九点十七分。白鲸百货祝您晚安。」']
}

// 两个结局的收尾过场（格式同 intro，第三项是录音 id）与结算页
export const epilogues = {
  A: [
    ['', '话筒上的红灯灭了。扶梯、卷帘、货梯，一样一样停下来。'],
    ['', '椅子上坐着一具模特，穿保安制服，袖口少一颗扣子，用蓝线绕着。'],
    ['', '菲比按亮手机。21:18。'],
    ['', '她低头看那张工牌。新印上去的名字不见了。照片底下，还是周叔的名字。'],
    ['周叔', '「走吧。灯，我修好了。」', 'endA_zhou_2'],
    ['', '卸货口外面是街。路灯亮着，有风。']
  ],
  B: [
    ['', '稿子只剩最后一页。菲比把它念完了。'],
    ['', '周叔站起来，朝门口走。左手的指头，一根一根有了颜色。'],
    ['', '他在门口回了一次头，像是想不起来话筒前面坐的是谁。'],
    ['广播', '「周师傅，有人接班了。」', 'endB_pa_phoebe_2'],
    ['', '第二天晚上，21:17。念守则的换了一个声音。'],
    ['', '教堂那盏灯，有人来修好了。']
  ]
}

export const endings = {
  A: { kicker: '结局 A　·　下班', title: '21:18', lines: ['广播关了。她带着周叔的工牌，从卸货口走了出去。', '白鲸百货第二天照常开门。夜班的岗位，没有再招人。'] },
  B: { kicker: '结局 B　·　接班', title: '21:17', lines: ['周师傅下班了。', '播音：菲比。到岗时间 21:17。离岗时间一栏，空着。'] }
}
