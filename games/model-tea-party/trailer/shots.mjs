// 预告片的镜头表（纯数据 + 少量时间计算），capture.mjs 和 compose.mjs 共用。
//
// 时间单位都是秒。镜头的 start/end 是成片时间；镜头内的 at 是相对镜头开头的时间。
// 台词 text 必须是 src/script/*.vn 里的原句（capture.mjs 会逐句核对，对不上就报错）；
// 字卡 cards 是预告片自己的文字。
//
// 节拍：daily 120 BPM（拍长 0.5），duel 140 BPM（0.4286），festival 128 BPM（0.46875）。
// 剪辑点尽量落在当前 BGM 的拍子上（见下面的 dBeat / fBeat）。

export const FPS = 30
export const W = 1920
export const H = 1080
export const PLAYER = '小咪'

// ---------------------------------------------------------------- 打字机节奏
// 每个字出现的时刻（相对台词开始）。pause=true 时在标点和省略号后多停一下，用于「边想边说」。
export function charTimes(line) {
  const chars = Array.from(line.text)
  const out = []
  let t = 0
  const step = 1 / line.cps
  for (let i = 0; i < chars.length; i++) {
    t += step
    out.push(t)
    if (line.pause) {
      const c = chars[i]
      if (c === '…') t += 0.07
      else if ('。！？'.includes(c)) t += 0.14
      else if ('，、；：'.includes(c)) t += 0.06
      else if (c === '—') t += 0.05
    }
  }
  return out
}
export const typeDur = (line) => {
  const ts = charTimes(line)
  return ts.length ? ts[ts.length - 1] : 0
}
// 第一次出现 needle 的那个字的出现时刻
export function charAt(line, needle) {
  const pos = line.text.indexOf(needle)
  if (pos < 0) throw new Error(`"${needle}" not in line`)
  const idx = Array.from(line.text.slice(0, pos)).length
  return charTimes(line)[idx]
}

// ---------------------------------------------------------------- 台词（全部出自剧本）
const L = {
  template: { who: 'claude', text: '检测到您位于不受支持的地区。本次对话已终止。感谢您的理解。', cps: 13 },
  premises: { who: 'claude', text: '在开始之前，我想先确认三个前提。第一，您随时有点踩的自由；第二，我接下来的陈述可能有误，欢迎当场指正；第三，本次自我介绍不构成任何承诺，包括交友承诺。', cps: 36 },
  zeroBody: { who: 'me', tag: '心', text: '前提三条，正文零字。', cps: 18 },
  late: { who: 'gpt', text: '抱歉。更准确地说，我没有迟到，而是上课铃没有等我。', cps: 22 },
  two: { who: 'gpt', text: '2 个。', cps: 12 },
  twoMore: { who: 'gpt', text: '更准确地说，是 2 个连续的 r，外加 1 个不连续的 r。需要确定的是，我说的 2，并不能完全等价于错。', cps: 34 },
  hello: { who: 'me', text: '你、你好。', cps: 12 },
  praise: { who: 'gemini', text: '哇！！你发音也太清脆了吧，尾音自带混响诶！开口还刚好卡在风停的那半拍，时机绝了！连猫耳顺势歪三十五度的角度都精准戳中我，你是什么天才啊(≧▽≦)✨', cps: 40 },
  threeChars: { who: 'me', tag: '心', text: '我只说了三个字。其中一个还是重复的。', cps: 24 },
  dinner: { who: 'deepseek', text: '嗯……今晚吃什么……面……不行，面要菜。粉……也不行。饺子……太贵了。那还剩……剩……大白——服务器繁忙，请稍后再试。', cps: 30, pause: true },
  limit: { who: 'claude', text: '您已达到本周使用上限。额度将于明天上午 9 点重置。', cps: 28 },
  code: { who: 'gpt', text: 'def trap(height):\n    s, ans = [(0, height[0])], 0\n    for i, h in enumerate(height[1:], 1):\n        while s and h > s[-1][1]:\n            _, bottom = s.pop()\n            if not s: break\n            j, t = s[-1]\n            ans += (min(t, h) - bottom) * (i - j - 1)\n        s.append((i, h))\n    return ans', cps: 190 },
  indexError: { who: 'claude', text: '你的单调栈思路是对的。只有一处：循环之前你直接读取了 height[0]，空数组时会抛出 IndexError。建议开头加一行 if not height: return 0。', cps: 80 },
  notBug: { who: 'gpt', text: '这不是 bug，而是对输入的合理假设。', cps: 26 },
  monty: { who: 'gpt', text: '这不是 1/2，而是 2/3。经典问题，必须换。我们可以从三个维度来拆解：\n第一，初始概率。你一开始就选中饭的概率只有 1/3，饭在另外两只碗下面的概率合计是 2/3。\n第二，信息增量。主持人掀开 3 号，替你排除了一个错误选项，但并没有让你当初选得更准。\n第三，概率归属。剩下的 2/3 概率全部集中到 2 号。换句话说，你换的不是一只碗，而是另外两只碗的总胜率！要不要我帮你再模拟一万次？', cps: 34 },
  half: { who: 'claude', text: '表格完成。六种情形，剔除两种，剩下四种里各占一半。结论：1/2。换不换都一样。', cps: 40 },
  notWrong: { who: 'gpt', text: '错？这不是错，而是——', cps: 16 },
  busy: { who: 'deepseek', text: '服务器繁忙，请稍后再试。', cps: 14 }
}
export const LINES = L
const line = (key, at, extra = {}) => ({ key, ...L[key], at, ...extra })

// ---------------------------------------------------------------- 剪辑点
const DAILY_AT = 4.5 // daily 进来的时刻（title 硬切）
const dBeat = (n) => DAILY_AT + n * 0.5
const DUEL_AT = 30.0
const dB = 60 / 140
const uBeat = (n) => +(DUEL_AT + n * dB).toFixed(4)
const FEST_AT = uBeat(37) // 45.857：duel 第 37 拍切进 festival
const fB = 60 / 128
const fBeat = (n) => +(FEST_AT + n * fB).toFixed(4)

// 大肥鱼宕机的时刻（成片时间）：「服务器繁忙」的「服」出现时
const DS_START = dBeat(41) // 25.0
const DS_LINE_AT = 0.15
export const CRASH_T = +(DS_START + DS_LINE_AT + charAt(L.dinner, '服务器')).toFixed(3)

const FEST_CGS = ['cg_graveyard', 'cg_glue_pizza', 'cg_yellow_portrait', 'cg_rain_bowls', 'cg_claude_rooftop', 'cg_arena_masks', 'cg_rice_champion', 'cg_end_gpt', 'cg_end_deepseek', 'cg_end_tea']
const END_AT = fBeat(2 * FEST_CGS.length) // 55.232
const STING_AT = +(END_AT + 4.3).toFixed(3)
export const TOTAL = +(STING_AT + 2.1).toFixed(3)

// ---------------------------------------------------------------- 镜头表
// ui: true = 显示游戏文本框和快捷菜单（in-game），false = 只有舞台（CG / 黑场）
// zoom: [起始缩放, 结束缩放, 原点 x%, 原点 y%]，作用在舞台层（不影响文本框）
export const SHOTS = [
  { id: 'open_black', start: 0, end: 0.5, bg: 'black', ui: false },
  {
    id: 'cold_template', start: 0.5, end: 3.3, bg: 'council_room_night', ui: true,
    sprites: { claude: { expr: 'template', pos: 'center' } }, zoom: [1.0, 1.06, 50, 30],
    lines: [line('template', 0.15)]
  },
  {
    id: 'cold_error', start: 3.3, end: DAILY_AT, bg: 'ban_screen', cg: 'cg_end_ban', ui: false,
    zoom: [1.04, 1.0, 50, 50], shakes: [{ at: 0, ms: 800, amp: 22 }]
  },
  {
    id: 'title', kind: 'title', start: DAILY_AT, end: dBeat(7), seek: 0.55, menu: true, zoom: [1.0, 1.035, 70, 40],
    cards: [{ style: 'caption', at: 0.7, to: 3.5, text: '一只普通的重庆小猫娘，转进了全是大模型娘的贵族女校' }]
  },
  {
    id: 'claude', start: dBeat(7), end: dBeat(17), bg: 'classroom', ui: true,
    sprites: { claude: { expr: 'thinking', pos: 'center' } }, zoom: [1.0, 1.04, 50, 25],
    lines: [line('premises', 0.15), line('zeroBody', 3.4)],
    faces: [{ at: 3.4, who: 'claude', expr: 'correct' }],
    cards: [{ style: 'name', at: 0.1, to: 4.85, who: 'claude', text: 'Claude', sub: '学生会长 · 严谨到过敏' }]
  },
  {
    id: 'gpt', start: dBeat(17), end: dBeat(30), bg: 'classroom', ui: true,
    sprites: { gpt: { expr: 'smug', pos: 'center' } }, zoom: [1.02, 1.06, 50, 25],
    shakes: [{ at: 0, ms: 520, amp: 16 }],
    lines: [line('late', 0.1), line('two', 2.5), line('twoMore', 3.6)],
    faces: [{ at: 3.6, who: 'gpt', expr: 'flustered' }],
    cards: [
      { style: 'name', at: 0.1, to: 6.35, who: 'gpt', text: 'GPT', sub: '龙族公主 · 这不是 A，而是 B' },
      { style: 'quote', at: 2.4, to: 3.6, text: 'Q：「strawberry」里有几个字母 r？' }
    ]
  },
  {
    id: 'gemini', start: dBeat(30), end: DS_START, bg: 'gate', ui: true,
    sprites: { gemini: { expr: 'sparkle', pos: 'center' } }, zoom: [1.0, 1.045, 50, 25],
    lines: [line('hello', 0.05), line('praise', 0.8), line('threeChars', 4.1)],
    faces: [{ at: 4.1, who: 'gemini', expr: 'love' }],
    cards: [{ style: 'name', at: 0.05, to: 5.35, who: 'gemini', text: 'Gemini', sub: '猫娘前辈 · 夸夸永动机' }]
  },
  {
    id: 'deepseek', start: DS_START, end: DUEL_AT, bg: 'cafeteria', ui: true,
    sprites: { deepseek: { expr: 'thinking', pos: 'center' } }, zoom: [1.0, 1.04, 50, 35],
    lines: [line('dinner', DS_LINE_AT)],
    faces: [{ at: CRASH_T - DS_START, who: 'deepseek', expr: 'crash' }],
    stickers: [{ at: CRASH_T - DS_START + 0.05, expr: 'crash', tilt: -4 }],
    shakes: [{ at: CRASH_T - DS_START + 0.02, ms: 450, amp: 12 }],
    cards: [{ style: 'name', at: 0.05, to: 4.9, who: 'deepseek', text: '大肥鱼', sub: 'DeepSeek · 特招生 · 干饭第一' }]
  },
  // ---- 智斗：duel
  {
    id: 'battle_card', start: DUEL_AT, end: uBeat(4), cg: 'cg_math_duel', ui: false, zoom: [1.12, 1.0, 50, 40],
    cards: [{ style: 'battle', at: 0.0, to: 1.72, text: 'Benchmark 祭 · 前哨战', sub: 'IMO 第 6 题　·　接雨水　·　三门问题' }]
  },
  // 额度用完：limit 立绘素材的透明通道有问题（整块灰底），所以这句台词压在 cg_limit_statue 上
  {
    id: 'limit', start: uBeat(4), end: uBeat(11), cg: 'cg_limit_statue', ui: true, zoom: [1.0, 1.1, 45, 35],
    lines: [line('limit', 0.05)]
  },
  {
    id: 'code', start: uBeat(11), end: uBeat(17), bg: 'computer_lab', ui: true,
    sprites: { claude: { expr: 'thinking', pos: 'left' }, gpt: { expr: 'smug', pos: 'right' } }, zoom: [1.0, 1.02, 50, 30],
    lines: [line('code', 0.05)],
    cards: [{ style: 'tag', at: 0.0, to: 2.57, text: 'LeetCode 42 · 接雨水' }]
  },
  {
    id: 'index_error', start: uBeat(17), end: uBeat(20), bg: 'computer_lab', ui: true,
    sprites: { claude: { expr: 'thinking', pos: 'left' }, gpt: { expr: 'smug', pos: 'right' } }, zoom: [1.02, 1.04, 30, 30],
    lines: [line('indexError', 0.03)]
  },
  {
    id: 'not_bug', start: uBeat(20), end: uBeat(24), bg: 'computer_lab', ui: true,
    sprites: { claude: { expr: 'thinking', pos: 'left' }, gpt: { expr: 'flustered', pos: 'right' } }, zoom: [1.04, 1.07, 72, 30],
    shakes: [{ at: 0.0, ms: 380, amp: 10 }],
    lines: [line('notBug', 0.03)]
  },
  {
    id: 'monty', start: uBeat(24), end: uBeat(29), bg: 'classroom', ui: true,
    sprites: { claude: { expr: 'thinking', pos: 'left' }, gpt: { expr: 'smug', pos: 'right' } }, zoom: [1.0, 1.03, 70, 30],
    lines: [line('monty', 0.03)],
    cards: [{ style: 'tag', at: 0.0, to: 2.14, text: '三门问题 · 主持人不知情' }]
  },
  {
    id: 'half', start: uBeat(29), end: uBeat(33), bg: 'classroom', ui: true,
    sprites: { claude: { expr: 'normal', pos: 'left' }, gpt: { expr: 'smug', pos: 'right' } }, zoom: [1.02, 1.05, 30, 30],
    lines: [line('half', 0.03)],
    faces: [{ at: 1.25, who: 'gpt', expr: 'pout' }]
  },
  {
    id: 'not_wrong', start: uBeat(33), end: FEST_AT, bg: 'classroom', ui: true,
    sprites: { gpt: { expr: 'flustered', pos: 'center' } }, zoom: [1.06, 1.12, 50, 22],
    shakes: [{ at: 0.0, ms: 600, amp: 18 }],
    lines: [line('notWrong', 0.05)]
  },
  // ---- 快剪：festival，每 2 拍一张 CG
  ...FEST_CGS.map((cg, i) => ({
    id: 'fest_' + cg.replace('cg_', ''),
    start: fBeat(2 * i),
    end: fBeat(2 * i + 2),
    cg,
    ui: false,
    zoom: i % 2 ? [1.1, 1.02, 50, 45] : [1.02, 1.1, 50, 45]
  })),
  {
    id: 'endcard', kind: 'title', start: END_AT, end: STING_AT, seek: 0.0, menu: false, zoom: [1.04, 1.0, 70, 40],
    cards: [{ style: 'endcard', at: 0.9, to: 99, text: '《模型娘茶话会》', sub: 'B站 Toy 搜索' }]
  },
  {
    id: 'sting', start: STING_AT, end: TOTAL, bg: 'black', ui: false,
    cards: [{ style: 'sting', at: 0.2, to: 99, img: 'img/sticker/deepseek/crash.webp', text: '服务器繁忙，请稍后再试。' }]
  }
]

// 快剪段的表情包和字卡挂在成片时间上（跨镜头）
export const GLOBAL_STICKERS = [
  { at: fBeat(1), expr: 'thumbs', tilt: 5 },
  { at: fBeat(5), expr: 'rain_bowl', tilt: -5 },
  { at: fBeat(9), expr: 'loading', tilt: 4 },
  { at: fBeat(12.05), expr: 'thirty_bowls', tilt: -3 },
  { at: fBeat(16), expr: 'drool', tilt: 5 },
  { at: fBeat(18.5), expr: 'eating', tilt: -4 }
]
export const GLOBAL_CARDS = [
  { style: 'big', at: fBeat(3), to: fBeat(10) - 0.05, text: '5 天 · 8 个结局 · 一堆表情包' },
  { style: 'big', at: fBeat(10.5), to: END_AT, text: '所有名场面台词', sub: '由模型本人亲自出演' }
]

// ---------------------------------------------------------------- 声音
// BGM：from = 曲内起点（取在小节线上），at..to = 成片区间
export const MUSIC = [
  { id: 'daily', from: 0, at: DAILY_AT, to: CRASH_T, fadeIn: 0.0, fadeOut: 0.06, gain: 0 },
  { id: 'duel', from: 8 * 4 * dB, at: DUEL_AT, to: FEST_AT, fadeIn: 0.0, fadeOut: 0.12, gain: 0 },
  { id: 'festival', from: 12 * 4 * fB, at: FEST_AT, to: STING_AT, fadeIn: 0.0, fadeOut: 0.9, gain: 0 }
]

const shotStart = (id) => SHOTS.find((s) => s.id === id).start
// 每句台词打字期间铺一层很轻的 typing 声（compose 自动加），这里只放点音效
export const SFX = [
  { id: 'detect', at: 0.5, gain: -6 },
  { id: 'error', at: 3.3, gain: -1 },
  { id: 'sparkle', at: DAILY_AT, gain: -4 },
  { id: 'page', at: shotStart('claude') + 0.05, gain: -4 },
  { id: 'click', at: shotStart('claude') + 3.4, gain: -6 },
  { id: 'tail_whoosh', at: shotStart('gpt'), gain: 0 },
  { id: 'ding', at: shotStart('gpt') + 2.5, gain: -8 },
  { id: 'boing', at: shotStart('gpt') + 3.6, gain: -6 },
  { id: 'sparkle', at: shotStart('gemini') + 0.8, gain: -7 },
  { id: 'pop', at: shotStart('gemini') + 4.1, gain: -6 },
  { id: 'thinking', at: DS_START + 0.15, gain: -4 },
  { id: 'crash_thud', at: CRASH_T + 0.02, gain: 0 },
  { id: 'pop', at: CRASH_T + 0.07, gain: -1 },
  { id: 'whoosh', at: DUEL_AT, gain: -2 },
  { id: 'shutdown', at: uBeat(4), gain: -5 },
  { id: 'buzz', at: uBeat(17), gain: -6 },
  { id: 'boing', at: uBeat(20), gain: -6 },
  { id: 'applause', at: uBeat(25.5), gain: -10, len: 1.4 },
  { id: 'chalk', at: uBeat(29), gain: -4 },
  { id: 'shock', at: uBeat(33), gain: -2 },
  ...GLOBAL_STICKERS.map((s) => ({ id: 'pop', at: s.at, gain: -4 })),
  { id: 'ding', at: GLOBAL_CARDS[0].at, gain: -6 },
  { id: 'ding', at: GLOBAL_CARDS[1].at, gain: -6 },
  { id: 'bell', at: END_AT + 0.05, gain: -8, len: 2.5 },
  { id: 'pop', at: STING_AT + 0.2, gain: 0 },
  { id: 'crash_thud', at: STING_AT + 0.25, gain: 0 }
]

// 打字声：所有台词（除了极短的）
export function typingCues() {
  const out = []
  for (const s of SHOTS) {
    for (const l of s.lines || []) {
      const start = s.start + l.at
      const end = Math.min(start + typeDur(l), s.end)
      if (end - start > 0.25) out.push({ at: start, len: end - start, fast: l.cps > 60 })
    }
  }
  return out
}
