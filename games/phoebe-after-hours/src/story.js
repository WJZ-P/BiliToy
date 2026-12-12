// 白鲸百货 · 第一章。纯文本；页面插图、输入、触发和节奏由 UI / 关卡负责。
// Scene tuple: [roll, location, title, narration, voice, button]. Keep captions concise.
export const pages = {
  intro: [
    '01 / 寻人启事', '菲比的末日行者', '闭店之后',
    '白鲸百货断电七天了。每晚九点十七分，门口的喇叭照旧找人。',
    '「捡到我姐姐的人，麻烦把她送到一楼。谢谢。」',
    '进入商场'
  ],
  power: [
    '02 / 夜班', '白鲸百货 · 西侧配电箱', '请勿敲击玻璃',
    '灯亮了。东边的展缸里传来三声轻响。隔壁那扇玻璃也跟着响了三声。',
    '菲比：「……那我换个敲法呢？」',
    '去东边看看'
  ],
  fish: [
    '03 / 失物招领', '水族展区', '玻璃另一侧',
    '菲比：「广播里那个孩子，管你叫姐姐？」',
    '大肥鱼：「他在家只叫我大肥鱼。……最后那声『谢谢』，是我教他的。」',
    '去看看南门'
  ],
  boss: [
    '04 / 闭店播报', '潮汐剧场', '最后一位顾客',
    '帷幕后伸出一只手，把「营业中」的牌子翻了过来。那只手还套着白鲸百货的工牌。',
    '大肥鱼：「它每次都说最后一个，可它从来不数我。」',
    '走进剧场'
  ],
  win: [
    '05 / 雨棚下', '第一章 · 完', '留一块',
    '离场凭证上的时间跳到 21:18。两人在雨棚下分饼干，大肥鱼把唯一完整的一块裹好，放回袋底。',
    '大肥鱼：「我弟挑食。碎的，他不吃。」',
    '再玩一次'
  ],
  lose: [
    'REC / 新录音', '白鲸百货', '九点十七分',
    '喇叭咳了一声。再开口时，听着像菲比。',
    '「捡到我的人，麻烦把我送到一楼。谢谢。」',
    '重新挑战'
  ]
}

// The journal is optional. Nothing here gates the puzzle, and no stored number
// is the answer: one of the two responses matches this attempt.
export function journal(snapshot = {}) {
  if (snapshot.rescued) {
    return ['寻人启事 · 背面', '纸背画着一大一小两条鱼。小的那条在吐泡泡，每个泡泡里都歪歪扭扭写着「姐」。']
  }
  if (snapshot.archiveActive && snapshot.power && !snapshot.hasKey) {
    return snapshot.frameFound
      ? ['半张小票', '男孩把收据撕成两半，藏了一半在白鲸嘴里。另一半，后来谁拿去了？']
      : ['值班室便签', '「把录像往回倒。两盘带子上，溅起来的水花挂在同一个地方，一分钟都没落下来。」']
  }
  if (snapshot.power) {
    return ['夜班交接簿', '「我故意敲错了一下。一个也跟着错了，另一个还在敲昨天的。明晚再试。」']
  }
  if (snapshot.grabbed?.some(Boolean)) {
    return ['揉皱的小票', '白鲸百货，二十一点十七分。牛奶饼干一包，纸袋两只。收银员在背面画了条胖乎乎的鱼。']
  }
  return ['菲比的手记', '喇叭背后只剩两根断线。说到「谢谢」时，它们会轻轻碰一下。']
}

export const itemLore = {
  1: '灯壳上的星星有三道小小的牙印。用拾光专用弹，小弹盒上有同样的星纹。',
  2: '靠在耳边，能听到退潮。用鲸歌专用弹。靠得越近，越容易打中晃动的目标。',
  medkit: '药棉下面压着一张贴纸：「今天没有哭。」恢复最多 35 点体力。',
  ammo: '两种弹药分开存放。按 R 换弹，余量从背包中对应口径的弹盒扣除。'
}

export const lines = {
  start: '西侧有个配电箱。靠近后按 E 合闸。',
  power: '东边的展缸亮了。去看看谁在敲玻璃。',
  listen: '自己敲三下。哪一边回得一模一样？',
  wrong: '又是那段旧声。按 E 重试，找出跟着你敲的那一边。',
  rescue: '大肥鱼：「南门那边有风。我们先去看看，别又跟着喇叭走。」',
  objectives: {
    panel: '给西侧配电箱合闸',
    tank: '找到东侧展缸',
    echo: '听谁跟着你敲',
    exit: '先去南门，确认撤离通道'
  }
}

// Optional extension between power and tank. Import only when the desk and
// locker interactions exist; this module never changes play state by itself.
export const archive = {
  frames: [
    { time: '21:16', label: '失物台', text: '男孩把小票撕成两半。一半塞进白鲸嘴里，另一半攥在手里。', real: true },
    { time: '21:17', label: '柜台前', text: '纸袋落进积水。一小朵水花，恰好遮住男孩的脸。', real: false },
    { time: '21:18', label: '柜台前', text: '纸袋落进积水。一小朵水花，恰好遮住男孩的脸。', real: false }
  ],
  lockers: [
    { id: 'shell', name: '贝壳柜', correct: false },
    { id: 'whale', name: '白鲸柜', correct: true },
    { id: 'star', name: '海星柜', correct: false }
  ],
  power: '展缸的门锁着。去失物招领处看看，值班屏亮了。',
  desk: '从哪一分钟起，画面开始重播？找出重播前的最后一段。',
  wrongFrame: '那朵水花还没落下来。往前倒一段试试。',
  foundFrame: '菲比：「他把半张小票塞进了白鲸嘴里。」',
  wrongLocker: '空的。再想想，男孩伸手摸的是哪一张嘴？',
  gotKey: '半张小票包着一把小钥匙，上面刻着「东侧展缸」。',
  locked: '钥匙孔边的铜牌：备用钥匙，寄存于失物招领处。',
  note: '隔着纸，有人用铅笔写了两遍「别丢了」。',
  objectives: {
    desk: '前往失物招领处',
    frame: '找出重播前的最后一段录像',
    locker: '在白鲸柜里找半张小票',
    tank: '用钥匙打开东侧展缸'
  }
}

// Optional authored beats for the expanded staff route. These carry no game state.
export const chapterOne = {
  exitLocked: '闸机吐出一张空白纸。大肥鱼翻到背面，手写的小字还湿着：「没有离场凭证，不要进剧场。」',
  safeRoom: '余晖：「这间屋没有喇叭。要是听见有人说欢迎光临，就别转身。」',
  pumpKey: '钥匙缠着一截蓝色毛线。大肥鱼认出来了，没问是谁系的。',
  returnThreat: '来时没响过的员工铃，隔着拐角响了一下。',
  arena: '广播：「请最后一名顾客离店。」它重复了一次，第二次却换成了菲比的声音。',
  afterBoss: '打印机卡了一下，吐出一张温热的纸。最下面一行，第一次不是 21:17。',
  exitReady: '大肥鱼：「这下关门了吗？」菲比：「关的是它们那边。」'
}
