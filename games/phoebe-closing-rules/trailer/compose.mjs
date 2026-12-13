#!/usr/bin/env node
// 预告片合成：raw/ 里的逐帧截图 + 字卡 + 合成配乐 → trailer.mp4、cover.jpg、contact.jpg。
//   node trailer/compose.mjs            全做
//   node trailer/compose.mjs --audio    只重做配乐（build/mix.wav、build/master.wav）
// 先跑 node tools/record.mjs 把镜头录到 trailer/raw/。时间线、字卡、声音提示点都在本文件里。
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..')
const BUILD = join(HERE, 'build')
const FPS = 30
const BAR = 138 // 2.39:1 遮幅
mkdirSync(BUILD, { recursive: true })

const ff = (args, opts = {}) => {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-y', ...args], { cwd: BUILD, encoding: 'utf8', maxBuffer: 1 << 28, ...opts })
  if (r.status !== 0) throw new Error('ffmpeg 失败：\n' + String(r.stderr).slice(-3000))
  return r
}

// ---------------------------------------------------------------------
// 时间线：按顺序排的片段。shot 取 raw/<shot>/ 的 [from, to) 秒；black 是黑场。id 用来挂字卡和声音
// ---------------------------------------------------------------------
const SEGS = [
  { black: 3.6, id: 'open' },
  { shot: 'c1_corridor', from: 0.6, to: 3.9, id: 'corridor' },
  { shot: 'c1_womens', from: 0.9, to: 4.3, id: 'womens' },
  { shot: 'c1_mannequin', from: 1.3, to: 7.5, id: 'mq' },
  { shot: 'c1_face', from: 0, to: 0.5, id: 'scare1' },
  { black: 2.1, id: 'rule1' },
  { shot: 'c2_cold', from: 0.3, to: 2.9, id: 'cold' },
  { shot: 'c2_aisle', from: 1.9, to: 4.5, id: 'aisle' },
  { shot: 'c2_pass', from: 1.0, to: 4.0, id: 'pass' },
  { black: 1.7, id: 'rule2' },
  { shot: 'c2_charge', from: 1.3, to: 1.9, id: 'fl1' },
  { black: 0.1 },
  { shot: 'c1_stalker', from: 2.5, to: 3.0, id: 'fl2' },
  { shot: 'c3_atrium', from: 0.9, to: 3.9, id: 'atrium' },
  { shot: 'c3_stop', from: 0.2, to: 4.8, id: 'stop' },
  { shot: 'c3_eyes', from: 0.3, to: 5.6, id: 'eyes' },
  { black: 1.9, id: 'rule3' },
  { shot: 'c1_stalker', from: 0.4, to: 1.3, id: 'm1' },
  { shot: 'c3_boss', from: 0.5, to: 1.3, id: 'm2' },
  { shot: 'c2_charge', from: 1.35, to: 1.95, id: 'm3' },
  { shot: 'c1_stalker', from: 1.5, to: 2.0, id: 'm4' },
  { shot: 'c3_eyes', from: 4.3, to: 4.7, id: 'm5' },
  { shot: 'c1_stalker', from: 2.6, to: 2.95, id: 'm6' },
  { shot: 'c2_cold', from: 2.0, to: 2.3, id: 'm7' },
  { shot: 'c3_boss', from: 1.55, to: 2.55, id: 'm8' },
  { black: 0.5, id: 'hit' },
  { black: 5.2, id: 'title' },
  { black: 1.2, id: 'hush' },
  { shot: 'end_face', from: 0.03, to: 0.5, id: 'sting' },
  { black: 1.0, id: 'out' }
]
const frames = []
const AT = {}
for (const s of SEGS) {
  s.start = frames.length / FPS
  if (s.id) AT[s.id] = s.start
  if (s.black) for (let i = 0; i < Math.round(s.black * FPS); i++) frames.push(null)
  else {
    for (let f = Math.round(s.from * FPS); f < Math.round(s.to * FPS); f++) {
      const file = join(HERE, 'raw', s.shot, String(f).padStart(6, '0') + '.jpg')
      if (!existsSync(file)) throw new Error('缺帧 ' + file + '（先跑 node tools/record.mjs）')
      frames.push(file)
    }
  }
  s.end = frames.length / FPS
}
const TOTAL = frames.length / FPS
// 镜头内的时刻换算到成片时刻
const inShot = (id, t) => { const s = SEGS.find((q) => q.id === id); return s.start + (t - s.from) }

// 字卡：[文字, 起, 止, 样式]。sub 写在下遮幅里，card 在黑场正中
const TEXTS = [
  ['晚上九点十七分，白鲸百货闭店。', 0.9, 3.4, 'card'],
  ['看夜班的周叔，三个礼拜没回家。', AT.corridor + 0.5, AT.corridor + 2.9, 'sub'],
  ['店里说，他每晚都在岗。', AT.womens + 0.5, AT.womens + 3.0, 'sub'],
  ['规则一：别让它们离开你的视线。', AT.rule1 + 0.5, AT.rule1 + 2.0, 'card'],
  ['规则二：别出声。', AT.rule2 + 0.15, AT.rule2 + 1.6, 'card'],
  ['规则三：广播让你停下，就停下。', AT.rule3 + 0.3, AT.rule3 + 1.8, 'card'],
  ['别让它们离开你的视线', AT.title + 1.2, AT.title + 5.0, 'tag'],
  ['三章 · 双结局 · B站 Toy', AT.title + 2.0, AT.title + 5.0, 'info'],
  ['请戴耳机游玩', AT.title + 2.0, AT.title + 5.0, 'small']
]
const STYLE = {
  card: { size: 54, y: '(h-text_h)/2', color: 'white@0.94', fade: 0.35 },
  sub: { size: 44, y: 'h-' + (BAR - 44), color: 'white@0.92', fade: 0.4 }, // 压在下遮幅里，不盖她的帽子
  tag: { size: 52, y: 590, color: '0xd8d2cc', fade: 0.8 },
  info: { size: 38, y: 716, color: '0xb0aaa4', fade: 0.8 },
  small: { size: 30, y: 784, color: '0x8a8480', fade: 0.8 }
}

// 声音提示点（成片时刻）
const CUE = {
  scare1: inShot('mq', 7.34),          // 转回来，它已经到了跟前
  creak1: inShot('mq', 3.6),
  creak2: inShot('mq', 6.9),
  stopOn: inShot('stop', 0.8),         // 「停止走动」横幅出现，背景音乐被掐掉
  dark: inShot('eyes', 0.9),
  scare2: inShot('eyes', 4.0),         // 灯回来
  hit: AT.hit,
  sting: AT.sting
}

// ---------------------------------------------------------------------
// 配乐：全部在这里合成（底噪、心跳、上行噪声、惊吓音、叮咚、走调的商场音乐、枪声）+ public/voice 的录音
// ---------------------------------------------------------------------
const SR = 48000
function buildAudio() {
  const N = Math.ceil(TOTAL * SR)
  const L = new Float32Array(N)
  const R = new Float32Array(N)
  let seed = 20211117
  const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const white = () => rnd() * 2 - 1
  const TAU = Math.PI * 2
  // fn(t) 返回单声道样本或 [l, r]
  const put = (t0, dur, fn, gain = 1) => {
    const s0 = Math.round(t0 * SR)
    const n = Math.round(dur * SR)
    for (let i = 0; i < n; i++) {
      const k = s0 + i
      if (k < 0 || k >= N) continue
      const v = fn(i / SR, i)
      if (typeof v === 'number') { L[k] += v * gain; R[k] += v * gain } else { L[k] += v[0] * gain; R[k] += v[1] * gain }
    }
  }
  const env = (t, keys) => {
    if (t <= keys[0][0]) return keys[0][1]
    for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) return keys[i - 1][1] + (keys[i][1] - keys[i - 1][1]) * (t - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0])
    return keys[keys.length - 1][1]
  }

  // 底噪：棕噪 + 几条走调的低频正弦。惊吓之后收掉，留出安静
  const droneEnv = [
    [0, 0], [0.5, 0.25], [AT.corridor, 0.45], [AT.mq, 0.6], [CUE.scare1 - 0.05, 0.95], [CUE.scare1 + 0.7, 0.3], [AT.rule1 + 0.5, 0.12],
    [AT.cold, 0.5], [AT.pass, 0.75], [AT.rule2, 0.8], [AT.rule2 + 0.3, 0.3], [AT.atrium - 0.05, 0.5], [AT.atrium, 0.06], [CUE.stopOn, 0.06],
    [CUE.stopOn + 0.4, 0.4], [CUE.dark, 0.7], [CUE.scare2, 0.9], [CUE.scare2 + 1.2, 0.5], [AT.rule3, 0.3], [AT.m1, 0.6], [CUE.hit, 1],
    [CUE.hit + 0.5, 0.25], [AT.title, 0.2], [AT.hush - 0.4, 0.2], [AT.hush, 0], [TOTAL, 0]
  ]
  {
    let bl = 0, br = 0, ll = 0, lr = 0
    for (let i = 0; i < N; i++) {
      const t = i / SR
      const e = env(t, droneEnv)
      bl = (bl + 0.02 * white()) / 1.02
      br = (br + 0.02 * white()) / 1.02
      ll += (bl - ll) * 0.02
      lr += (br - lr) * 0.02
      const lfo = 0.75 + 0.25 * Math.sin(TAU * 0.11 * t)
      const tone = Math.sin(TAU * 55 * t) * 0.5 + Math.sin(TAU * 55.7 * t) * 0.5 + Math.sin(TAU * 82.9 * t) * 0.22 * lfo + Math.sin(TAU * 116.9 * t) * 0.1 * (1 - lfo) + Math.sin(TAU * 36.7 * t) * 0.35
      L[i] += (ll * 7 + tone * 0.09) * e * 0.5
      R[i] += (lr * 7 + tone * 0.09) * e * 0.5
    }
  }

  const heartbeat = (t0, g) => {
    const thump = (t) => Math.sin(TAU * (38 * t + 65 / 8 * (1 - Math.exp(-t * 8)))) * Math.exp(-t * 15)
    put(t0, 0.5, thump, g)
    put(t0 + 0.27, 0.5, thump, g * 0.65)
  }
  const chime = (t0, g) => {
    const note = (f) => (t) => (Math.sin(TAU * f * t) + 0.4 * Math.sin(TAU * 2 * f * t) + 0.18 * Math.sin(TAU * 3.01 * f * t)) * Math.exp(-t * 2.3) * (1 - Math.exp(-t * 400))
    for (const [dt, f] of [[0, 659.3], [0.62, 523.3]]) for (const [d, a] of [[0, 1], [0.11, 0.35], [0.24, 0.2], [0.41, 0.1]]) put(t0 + dt + d, 2.4, note(f), g * a)
  }
  const riser = (t0, dur, g) => {
    let lp = 0, bp = 0, ph = 0
    put(t0, dur, (t) => {
      const k = t / dur
      const f = 180 * Math.pow(30, k)
      const w = 2 * Math.sin(Math.PI * Math.min(0.24, f / SR))
      const x = white()
      lp += w * bp
      const hp = x - lp - 0.35 * bp
      bp += w * hp
      ph += TAU * (70 * Math.pow(9, k)) / SR
      const trem = 0.6 + 0.4 * Math.sin(TAU * (3 + 14 * k * k) * t)
      const a = Math.pow(k, 2.2)
      const m = bp * 0.9 * a + (Math.sin(ph) + 0.5 * Math.sin(ph * 1.498)) * 0.22 * a * trem
      return [m, m * 0.92]
    }, g)
  }
  // 惊吓音：低频砸一下 + 噪声爆 + 一簇不协和的高音往下掉
  const stinger = (t0, g, dur = 2.2) => {
    const fs = [466.2, 493.9, 698.5, 987.8, 1046.5, 1480, 1568]
    const ph = fs.map(() => 0)
    let sub = 0
    put(t0, dur, (t) => {
      sub += TAU * (30 + 62 * Math.exp(-t * 5)) / SR
      let s = Math.sin(sub) * Math.exp(-t * 2.6) * 1.1
      s += white() * (Math.exp(-t * 9) * 0.9 + Math.exp(-t * 60) * 0.8)
      let sc = 0
      for (let i = 0; i < fs.length; i++) {
        ph[i] += TAU * fs[i] * (1 - 0.1 * Math.min(1, t * 0.8)) * (1 + 0.012 * Math.sin(TAU * (6 + i) * t)) / SR
        sc += ((ph[i] / TAU) % 1) * 2 - 1
      }
      s += sc / fs.length * 0.75 * Math.exp(-t * 2.1) * (0.75 + 0.25 * Math.sin(TAU * 27 * t))
      const o = Math.tanh(s * 1.4)
      return [o, o]
    }, g)
  }
  const gunshot = (t0, g) => put(t0, 0.7, (t) => white() * (Math.exp(-t * 34) + 0.16 * Math.exp(-t * 6)) + Math.sin(TAU * 95 * t) * Math.exp(-t * 22) * 0.9, g)
  const creak = (t0, g) => {
    let ph = 0, lp = 0
    put(t0, 0.42, (t) => {
      ph += TAU * (150 + 60 * Math.sin(TAU * 2.6 * t) + 25 * white()) / SR
      const saw = ((ph / TAU) % 1) * 2 - 1
      lp += (saw - lp) * 0.25
      return lp * Math.pow(Math.sin(Math.PI * t / 0.42), 0.6)
    }, g)
    put(t0 + 0.4, 0.12, (t) => white() * Math.exp(-t * 70), g * 0.9)
  }
  const whoosh = (t0, dur, g) => {
    let lp = 0
    put(t0, dur, (t) => {
      const k = Math.sin(Math.PI * t / dur)
      lp += (white() - lp) * (0.02 + 0.12 * k)
      return [lp * k, lp * k * 0.8]
    }, g)
  }
  // 手推车：低频滚动 + 轮子每转一圈吱一声
  const cart = (t0, dur, g, grow = 1) => {
    let lp = 0
    put(t0, dur, (t) => {
      lp += (white() - lp) * 0.03
      const fadeK = Math.min(1, t / 0.6, (dur - t) / 0.3) * (1 + (grow - 1) * t / dur)
      const sq = (t % 0.82) < 0.07 ? Math.sin(TAU * 1850 * t) * Math.sin(Math.PI * (t % 0.82) / 0.07) * 0.12 : 0
      return (lp * 3.2 * (0.65 + 0.35 * Math.sin(TAU * 2.3 * t)) + sq) * fadeK
    }, g)
  }
  // 商场背景音乐：小喇叭里的八分音符琶音，略微走调；t1 前 0.7 秒像磁带一样拖停
  const muzak = (t0, t1, g) => {
    const seq = [0, 4, 7, 4, 9, 7, 4, 7, 5, 9, 12, 9, 7, 4, 2, -1]
    const dur = t1 - t0
    const tmp = new Float32Array(Math.round(dur * SR))
    let tau = 0, ph = 0, phB = 0, hp = 0, lp = 0
    for (let i = 0; i < tmp.length; i++) {
      const t = i / SR
      const left = dur - t
      const rate = (left < 0.7 ? Math.pow(left / 0.7, 0.7) : 1) * (1 + 0.005 * Math.sin(TAU * 0.6 * t))
      tau += rate / SR
      const step = Math.floor(tau / 0.25)
      const frac = tau / 0.25 - step
      const f = 523.25 * Math.pow(2, seq[step % 16] / 12)
      ph += TAU * f * rate / SR
      phB += TAU * 130.8 * Math.pow(2, [0, 0, 5, 7][Math.floor(step / 4) % 4] / 12) * rate / SR
      const e = Math.exp(-frac * 2.6) * (1 - Math.exp(-frac * 60))
      const x = (Math.sin(ph) + 0.3 * Math.sin(ph * 2) + 0.12 * Math.sin(ph * 3)) * e + Math.sin(phB) * 0.35
      lp += (x - lp) * 0.3
      hp += (lp - hp) * 0.04
      tmp[i] = (lp - hp) * Math.min(1, t / 0.15)
    }
    for (const [d, a] of [[0, 1], [0.19, 0.4], [0.37, 0.25], [0.61, 0.12]]) put(t0 + d, dur, (t, i) => tmp[i], g * a)
  }
  // 日光灯的嗡声：顶层亮着的时候一直在
  const hum = (t0, t1, g) => put(t0, t1 - t0, (t) => (Math.sin(TAU * 100 * t) + 0.5 * Math.sin(TAU * 200 * t) + 0.3 * Math.sin(TAU * 300 * t) + white() * 0.25) * Math.min(1, t / 0.05, (t1 - t0 - t) / 0.05), g)

  // 录音
  const FX = {
    pa: 'highpass=f=260,lowpass=f=3800,aecho=0.8:0.6:70|150|260:0.4|0.25|0.15',
    phone: 'highpass=f=450,lowpass=f=2700',
    phoebe: 'aecho=0.8:0.5:40|90:0.2|0.1'
  }
  const used = []
  // cut：到这个时刻掐掉（0.12 秒淡出）
  const voice = (id, t0, fx, g, cut = Infinity) => {
    const r = spawnSync('ffmpeg', ['-v', 'error', '-i', join(ROOT, 'public', 'voice', id + '.ogg'), '-af', FX[fx] + ',apad=pad_dur=0.8', '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 })
    if (r.status !== 0) throw new Error('解码失败 ' + id)
    const a = new Float32Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.byteLength >> 2)
    put(t0, a.length / SR, (t, i) => a[i] * Math.max(0, Math.min(1, (cut - t0 - t) / 0.12)), g)
    used.push([id, t0])
  }

  // ---- 排声音 ----
  chime(0.25, 0.2)
  voice('pa_time', 1.3, 'pa', 0.85)                       // 「现在是晚上九点十七分。白鲸百货祝您晚安。」
  voice('intro_voicemail', AT.womens + 0.1, 'phone', 0.8)  // 「菲比，到店里来一趟。灯修好了。」
  voice('ph_seven', AT.mq + 0.9, 'phoebe', 0.75)           // 「七个。跟本子上写的一样。」
  for (let t = AT.mq + 1.9, gap = 1.05; t < CUE.scare1 - 0.25; t += gap, gap = Math.max(0.5, gap * 0.9)) heartbeat(t, 0.5)
  whoosh(inShot('mq', 2.4), 0.9, 0.1)
  creak(CUE.creak1, 0.16)
  whoosh(inShot('mq', 4.1), 0.9, 0.1)
  whoosh(inShot('mq', 6.3), 0.5, 0.13)
  creak(CUE.creak2 - 0.15, 0.2)
  riser(CUE.scare1 - 1.5, 1.5, 0.3)
  stinger(CUE.scare1, 0.8)
  voice('ch2_coldstore', AT.cold + 0.2, 'pa', 0.8)         // 「冷库里挂着的不是货。请勿清点。」
  voice('ch2_quiet', AT.aisle + 2.3, 'pa', 0.8)            // 「理货员正在补货。请保持安静。」
  cart(AT.aisle, AT.pass - AT.aisle, 0.07, 2.5)
  cart(AT.pass, AT.rule2 - AT.pass, 0.2, 1.3)
  for (let t = AT.pass + 0.3; t < AT.rule2 - 0.2; t += 0.72) heartbeat(t, 0.45)
  stinger(AT.fl1, 0.5, 1.2)
  cart(AT.fl1, 0.6, 0.5)
  whoosh(AT.fl2, 0.5, 0.3)
  put(AT.fl2 + 0.35, 0.8, (t) => Math.sin(TAU * (40 + 50 * Math.exp(-t * 9)) * t) * Math.exp(-t * 6), 0.7)
    muzak(AT.atrium, CUE.stopOn + 0.05, 0.1)
  hum(AT.atrium, CUE.dark, 0.012)
  voice('ch3_open', AT.atrium + 0.15, 'pa', 0.75, CUE.stopOn + 0.05) // 「白鲸百货营业中。欢迎光临。」跟着音乐一起被掐掉
  voice('ch3_stop', CUE.stopOn + 0.1, 'pa', 0.9)           // 「请所有顾客停止走动。」
  for (let i = 0; i < 7; i++) creak(inShot('stop', 1.75 + i * 0.36), 0.07 + i * 0.012)
  voice('ch3_eyes', AT.eyes - 0.9, 'pa', 0.9)              // 「请顾客闭上眼睛。」
  put(CUE.dark, 0.5, (t) => Math.sin(TAU * 48 * t) * Math.exp(-t * 9) + white() * Math.exp(-t * 50) * 0.5, 0.6) // 总闸
  voice('ph_breathe', CUE.dark + 0.9, 'phoebe', 0.85, CUE.scare2) // 「呼……没事。没事的。」最后半句被惊吓音盖掉
  for (let t = CUE.dark + 0.5; t < CUE.scare2 - 0.2; t += 0.78) heartbeat(t, 0.5)
  for (const d of [1.5, 2.1, 2.5, 2.8]) creak(CUE.dark + d, 0.07)
  stinger(CUE.scare2, 0.9)
  hum(CUE.scare2, AT.rule3, 0.02)
  voice('ch3_caught', AT.rule3 + 1.5, 'pa', 0.85)          // 「有顾客没有停下。店长，请到回廊。」
  riser(AT.m1 - 0.3, CUE.hit - AT.m1 + 0.3, 0.42)
  for (const t of [0.7, 1.2]) if (t >= 0.4 && t < 1.3) gunshot(inShot('m1', t) + 0.03, 0.45)
  for (const t of [0.55, 0.95]) gunshot(inShot('m2', t) + 0.03, 0.45)
  cart(AT.m3, 0.6, 0.5)
  gunshot(inShot('m4', 1.65) + 0.03, 0.5)
  for (const id of ['m2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8']) put(AT[id], 0.25, (t) => Math.sin(TAU * (45 + 40 * Math.exp(-t * 20)) * t) * Math.exp(-t * 14), 0.5)
  gunshot(inShot('m6', 2.7) + 0.03, 0.5)
  gunshot(inShot('m8', 1.6) + 0.03, 0.5)
  stinger(CUE.hit, 0.95, 2.6)
  voice('ch2_zhou_tape', AT.title + 1.6, 'phone', 0.8)     // 「要是菲比来了……别让她下来。」
  stinger(CUE.sting, 1.15, 1.9)
  // 片尾惊吓音跟着硬切一起收掉
  {
    const cut = Math.round((AT.out + 0.02) * SR)
    for (let i = cut; i < N; i++) { const k = Math.exp(-(i - cut) / SR * 14); L[i] *= k; R[i] *= k }
  }

  // 写 32 位浮点 WAV
  const data = Buffer.alloc(N * 8)
  for (let i = 0; i < N; i++) { data.writeFloatLE(L[i], i * 8); data.writeFloatLE(R[i], i * 8 + 4) }
  const head = Buffer.alloc(44)
  head.write('RIFF', 0); head.writeUInt32LE(36 + data.length, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16)
  head.writeUInt16LE(3, 20); head.writeUInt16LE(2, 22); head.writeUInt32LE(SR, 24); head.writeUInt32LE(SR * 8, 28)
  head.writeUInt16LE(8, 32); head.writeUInt16LE(32, 34); head.write('data', 36); head.writeUInt32LE(data.length, 40)
  writeFileSync(join(BUILD, 'mix.wav'), Buffer.concat([head, data]))

  // 母带：整体增益对到 -14 LUFS；限幅在 4 倍过采样下做（锯齿和噪声的采样间峰值比采样峰值高得多），限幅顶设在 -5 dB：AAC 编码后惊吓音的真峰值还会再涨 2～3 dB，成片要 ≤ -1 dBTP。
  // 多量几轮，因为限幅会吃掉一点响度
  const measure = (file) => {
    const r = ff(['-nostats', '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-'])
    const s = r.stderr.slice(r.stderr.lastIndexOf('Summary:'))
    return { I: Number(/I:\s+(-?[\d.]+) LUFS/.exec(s)[1]), LRA: Number(/LRA:\s+(-?[\d.]+) LU/.exec(s)[1]), TP: Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(s)[1]) }
  }
  let gain = -14 - measure('mix.wav').I
  let m
  for (let pass = 0; pass < 3; pass++) {
    ff(['-i', 'mix.wav', '-af', `volume=${gain.toFixed(2)}dB,lowpass=f=15000,aresample=192000,alimiter=limit=0.56:attack=2:release=60:level=disabled,aresample=${SR}`, '-c:a', 'pcm_s24le', 'master.wav'])
    m = measure('master.wav')
    if (Math.abs(m.I + 14) < 0.3) break
    gain += -14 - m.I
  }
  console.log(`[audio] 增益 ${gain.toFixed(2)} dB → I ${m.I} LUFS，LRA ${m.LRA} LU，真峰值 ${m.TP} dBTP`)
  console.log('[audio] 录音：\n' + used.map(([id, t]) => `  ${t.toFixed(2)}s  ${id}`).join('\n'))
  return m
}

// ---------------------------------------------------------------------
// 画面
// ---------------------------------------------------------------------
function buildVideo() {
  copyFileSync('C:/Windows/Fonts/STSONG.TTF', join(BUILD, 'song.ttf'))
  copyFileSync('C:/Windows/Fonts/STZHONGS.TTF', join(BUILD, 'zhong.ttf'))
  ff(['-f', 'lavfi', '-i', 'color=black:s=1920x1080', '-frames:v', '1', '-q:v', '2', 'black.jpg'])
  // 标题卡：红色的字糊开当光晕，上面再压一层字
  writeFileSync(join(BUILD, 'title.txt'), '闭店守则')
  ff(['-f', 'lavfi', '-i', 'color=black:s=1920x1080', '-vf',
    "drawtext=fontfile=zhong.ttf:textfile=title.txt:fontsize=200:fontcolor=0xd0142c:x=(w-text_w)/2:y=330,gblur=sigma=30,eq=contrast=2.2:saturation=1.3," +
    'drawtext=fontfile=zhong.ttf:textfile=title.txt:fontsize=200:fontcolor=0xa01020:x=(w-text_w)/2:y=330,gblur=sigma=5,' +
    'drawtext=fontfile=zhong.ttf:textfile=title.txt:fontsize=200:fontcolor=0xf1e8e2:x=(w-text_w)/2:y=330',
    '-frames:v', '1', 'title.png'])
  const black = join(BUILD, 'black.jpg')
  writeFileSync(join(BUILD, 'frames.txt'), 'ffconcat version 1.0\n' + frames.map((f) => `file '${(f || black).replace(/\\/g, '/')}'\nduration ${(1 / FPS).toFixed(6)}`).join('\n') + '\n')
  // 标题卡在的那几秒不要再盖遮幅以外的东西；字卡用 textfile，省得转义
  const pre = [`fps=${FPS}`, 'eq=gamma=1.14:contrast=1.04:saturation=0.96',
    `drawbox=x=0:y=0:w=iw:h=${BAR}:color=black:t=fill`, `drawbox=x=0:y=ih-${BAR}:w=iw:h=${BAR}:color=black:t=fill`]
  const chain = []
  TEXTS.forEach(([text, a, b, style], i) => {
    const st = STYLE[style]
    writeFileSync(join(BUILD, `t${i}.txt`), text)
    chain.push(`drawtext=fontfile=song.ttf:textfile=t${i}.txt:fontsize=${st.size}:fontcolor=${st.color}:x=(w-text_w)/2:y=${st.y}` +
      (st.shadow ? ':shadowcolor=black@0.9:shadowx=0:shadowy=3:borderw=2:bordercolor=black@0.55' : '') +
      `:alpha='clip((t-${a.toFixed(3)})/${st.fade},0,1)*clip((${b.toFixed(3)}-t)/${st.fade},0,1)':enable='between(t,${a.toFixed(3)},${b.toFixed(3)})'`)
  })
  const ta = AT.title + 0.2
  const tb = AT.title + 5.0
  const graph = `[0:v]${pre.join(',')}[base];` +
    `[1:v]format=rgba,fade=t=in:st=${ta.toFixed(3)}:d=0.9:alpha=1,fade=t=out:st=${(tb - 0.5).toFixed(3)}:d=0.5:alpha=1[ttl];` +
    `[base][ttl]overlay=enable='between(t,${ta.toFixed(3)},${tb.toFixed(3)})',${chain.join(',')},scale=in_range=pc:out_range=tv,format=yuv420p[v]`
  writeFileSync(join(BUILD, 'graph.txt'), graph)
  ff(['-f', 'concat', '-safe', '0', '-i', 'frames.txt', '-loop', '1', '-framerate', String(FPS), '-t', TOTAL.toFixed(3), '-i', 'title.png', '-i', 'master.wav',
    '-/filter_complex', 'graph.txt', '-map', '[v]', '-map', '2:a', '-r', String(FPS), '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-t', TOTAL.toFixed(3), join(HERE, 'trailer.mp4')], { stdio: ['ignore', 'ignore', 'pipe'] })
}

function buildExtras() {
  // 审片用的缩略图：每 2 秒一格（取每格中间那一帧）
  const n = Math.ceil(TOTAL / 2)
  const cols = 6
  ff(['-i', join(HERE, 'trailer.mp4'), '-vf', `select='not(mod(n\\,60))',scale=480:270,drawtext=fontfile=song.ttf:text='%{eif\\:t\\:d}s':fontsize=22:fontcolor=yellow:x=8:y=8:box=1:boxcolor=black@0.6,tile=${cols}x${Math.ceil(n / cols)}`,
    '-fps_mode', 'passthrough', '-frames:v', '1', '-q:v', '3', join(HERE, 'contact.jpg')])
  // 封面：片尾那张脸 + 标题
  writeFileSync(join(BUILD, 'c1.txt'), '闭店守则')
  writeFileSync(join(BUILD, 'c2.txt'), '别让它们离开你的视线')
  writeFileSync(join(BUILD, 'c3.txt'), '菲比 · 三章恐怖 Toy')
  const src = join(HERE, 'raw', 'end_face', '000004.jpg')
  // 画面放大、脸挪到左半边，右半边压暗放字；光晕在 RGB 里叠（YUV 里 screen 会偏紫）
  ff(['-i', src, '-vf',
    'scale=2688:1512,crop=1920:1080:740:300,eq=gamma=1.25:contrast=1.12:saturation=0.9,vignette=PI/4.5,' +
    [0, 1, 2, 3, 4, 5, 6, 7].map((i) => `drawbox=x=${820 + i * 40}:y=0:w=${1100 - i * 40}:h=ih:color=black@0.09:t=fill`).join(',') + ',format=gbrp,' +
    'split[a][b];[b]drawbox=x=0:y=0:w=iw:h=ih:color=black:t=fill,drawtext=fontfile=zhong.ttf:textfile=c1.txt:fontsize=212:fontcolor=0xe0142c:x=1020:y=300,gblur=sigma=22[g];' +
    '[a][g]blend=all_mode=screen,' +
    'drawtext=fontfile=zhong.ttf:textfile=c1.txt:fontsize=212:fontcolor=0xf6eee8:x=1020:y=300:borderw=3:bordercolor=black@0.7,' +
    'drawtext=fontfile=song.ttf:textfile=c2.txt:fontsize=72:fontcolor=0xf0e6e0:x=1030:y=590:borderw=2:bordercolor=black@0.7,' +
    'drawtext=fontfile=song.ttf:textfile=c3.txt:fontsize=52:fontcolor=0xe0a8a0:x=1030:y=720:borderw=2:bordercolor=black@0.7,format=yuvj420p',
    '-frames:v', '1', '-q:v', '2', join(HERE, 'cover.jpg')])
}

console.log(`[compose] 总长 ${TOTAL.toFixed(2)}s，${frames.length} 帧`)
console.log('[compose] 片段：\n' + SEGS.map((s) => `  ${s.start.toFixed(2).padStart(6)}–${s.end.toFixed(2).padStart(6)}  ${s.shot ? s.shot + ` [${s.from}–${s.to}]` : '黑场'}${s.id ? '  (' + s.id + ')' : ''}`).join('\n'))
console.log('[compose] 提示点：' + JSON.stringify(Object.fromEntries(Object.entries(CUE).map(([k, v]) => [k, +v.toFixed(2)]))))
buildAudio()
if (!process.argv.includes('--audio')) {
  buildVideo()
  buildExtras()
  for (const f of ['trailer.mp4', 'cover.jpg', 'contact.jpg']) console.log(`[compose] ${f}  ${(statSync(join(HERE, f)).size / 1048576).toFixed(2)} MB`)
}
