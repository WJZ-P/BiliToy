// 恐怖音频：全部用 Web Audio 实时合成。
// 常驻低频嗡鸣 + 随恐惧值叠加的不协和层与心跳；店长追逐时加入打击与弦乐顿音；更衣室是八音盒。
// 预录语音（public/voice）走单独的 voice 总线，由 VoicePlayer 播放；广播再送一份进混响。
import { VoicePlayer } from './voice.js'

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12)
const BOX = [76, 79, 81, 76, 84, 83, 79, 76, 74, 77, 81, 74, 79, 77, 76, -1]

export class HorrorAudio {
  constructor() {
    this.ctx = null
    this.lx = 0
    this.lz = 0
    this.lyaw = 0
    this.beatT = 0
    this.chaseT = 0
    this.chaseStep = 0
    this.boxT = 0
    this.boxStep = 0
    this.eventT = 12
  }

  init(st) {
    if (this.ctx) return
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext
    if (!AC) return
    const ctx = this.ctx = new AC()
    const g = (v, dest) => {
      const n = ctx.createGain()
      n.gain.value = v
      if (dest) n.connect(dest)
      return n
    }
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -16
    comp.ratio.value = 5
    comp.connect(ctx.destination)
    this.master = g(0.8, comp)
    this.lp = ctx.createBiquadFilter()
    this.lp.type = 'lowpass'
    this.lp.frequency.value = 18000
    this.lp.connect(this.master)
    // duck / amb：广播时压低配乐和环境底噪用的独立增益，不去动玩家设置的音量
    this.duck = g(1, this.lp)
    this.music = g(0.7, this.duck)
    this.sfx = g(0.8, this.lp)
    this.amb = g(1, this.sfx)
    // 语音单独一路音量：设成 0 就是「只看字幕」
    this.voiceBus = g(1, this.lp)
    this.duckUntil = 0
    // 又长又暗的混响
    const len = ctx.sampleRate * 3.4
    const ir = ctx.createBuffer(2, len, ctx.sampleRate)
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c)
      let last = 0
      for (let i = 0; i < len; i++) {
        last = last * 0.72 + (Math.random() * 2 - 1) * 0.28
        d[i] = last * Math.pow(1 - i / len, 2.2) * 2.4
      }
    }
    const conv = ctx.createConvolver()
    conv.buffer = ir
    this.roomTail = g(0.6, this.lp)
    conv.connect(this.roomTail)
    this.rev = g(1, conv)
    const nb = this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const nd = nb.getChannelData(0)
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1
    // 常驻层
    const osc = (type, freq, dest, det = 0) => {
      const o = ctx.createOscillator()
      o.type = type
      o.frequency.value = freq
      o.detune.value = det
      o.connect(dest)
      o.start()
      return o
    }
    const filt = (type, freq, q, dest) => {
      const f = ctx.createBiquadFilter()
      f.type = type
      f.frequency.value = freq
      f.Q.value = q
      f.connect(dest)
      return f
    }
    this.drone = g(0.13, this.music)
    this.drone.connect(this.rev)
    const df = this.droneF = filt('lowpass', 150, 2, this.drone)
    osc('sawtooth', 41.2, df, -9)
    osc('sawtooth', 41.2, df, 11)
    osc('sine', 55, this.drone)
    osc('sawtooth', 61.7, df, 4)
    // 紧张层：小二度音簇 + 颤音
    this.tense = g(0, this.music)
    this.tense.connect(this.rev)
    const trem = g(0.5, this.tense)
    const lfo = osc('sine', 6.3, g(0.5, trem.gain))
    lfo.frequency.value = 6.3
    const tf = filt('bandpass', 1900, 0.8, trem)
    for (const [m, d] of [[83, -12], [84, 9], [90, -4], [91, 14], [72, 0]]) osc('sawtooth', mtof(m), tf, d)
    // 空调与电流
    const loop = (type, freq, q, vol) => {
      const s = ctx.createBufferSource()
      s.buffer = nb
      s.loop = true
      const gain = g(vol, this.amb)
      s.connect(filt(type, freq, q, gain))
      s.start()
      return gain
    }
    this.air = loop('lowpass', 320, 0.4, 0.05)
    this.hum = g(0, this.amb)
    osc('sawtooth', 100, filt('lowpass', 420, 1, this.hum))
    this.breath = loop('bandpass', 1100, 1.4, 0)
    this.setVolumes(st)
    // init 只在首次用户手势（启动页点击）之后调用，此时才去取 manifest，不在页面加载时抢带宽
    this.voice = new VoicePlayer()
    this.voice.load()
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume()
  }

  setVolumes(st) {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    this.master.gain.setTargetAtTime(st.master, t, 0.05)
    this.music.gain.setTargetAtTime(st.music, t, 0.05)
    this.sfx.gain.setTargetAtTime(st.sfx, t, 0.05)
    this.voiceBus.gain.setTargetAtTime(st.voice ?? 1, t, 0.05)
  }

  setMuffled(on) {
    if (this.ctx) this.lp.frequency.setTargetAtTime(on ? 420 : 18000, this.ctx.currentTime, 0.15)
  }

  listener(x, z, yaw) {
    this.lx = x
    this.lz = z
    this.lyaw = yaw
  }

  // 世界坐标 → 声像与距离衰减
  at(x, z, reach = 0.22) {
    const dx = x - this.lx
    const dz = z - this.lz
    const d = Math.hypot(dx, dz)
    const pan = d < 0.3 ? 0 : Math.max(-1, Math.min(1, (dx * Math.cos(this.lyaw) - dz * Math.sin(this.lyaw)) / d))
    return { pan, vol: 1 / Math.pow(1 + d * reach, 1.5), d }
  }

  out(node, o) {
    let n = node
    if (o.pan) {
      const p = this.ctx.createStereoPanner()
      p.pan.value = o.pan
      n.connect(p)
      n = p
    }
    n.connect(o.dest || this.sfx)
    if (o.rev) {
      const s = this.ctx.createGain()
      s.gain.value = o.rev
      n.connect(s)
      s.connect(this.rev)
    }
  }

  tone(freq, dur, o = {}) {
    const ctx = this.ctx
    if (!ctx) return
    const t = (o.when ?? ctx.currentTime) + 0.001
    const osc = ctx.createOscillator()
    osc.type = o.type || 'sine'
    osc.frequency.setValueAtTime(freq, t)
    if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t + dur)
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.linearRampToValueAtTime(o.vol ?? 0.2, t + (o.attack ?? 0.004))
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    let node = osc
    if (o.cut) {
      const f = ctx.createBiquadFilter()
      f.type = o.ftype || 'lowpass'
      f.frequency.value = o.cut
      f.Q.value = o.q ?? 0.7
      osc.connect(f)
      node = f
    }
    node.connect(gain)
    this.out(gain, o)
    osc.start(t)
    osc.stop(t + dur + 0.05)
  }

  noise(dur, o = {}) {
    const ctx = this.ctx
    if (!ctx) return
    const t = (o.when ?? ctx.currentTime) + 0.001
    const src = ctx.createBufferSource()
    src.buffer = this.noiseBuf
    src.playbackRate.value = o.rate || 1
    const f = ctx.createBiquadFilter()
    f.type = o.type || 'lowpass'
    f.frequency.setValueAtTime(o.freq || 1000, t)
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + dur)
    f.Q.value = o.q ?? 0.7
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.linearRampToValueAtTime(o.vol ?? 0.2, t + (o.attack ?? 0.003))
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(f)
    f.connect(gain)
    this.out(gain, o)
    src.start(t, Math.random() * 1.5)
    src.stop(t + dur + 0.05)
  }

  // s: {active, fear, hp, chase, safe, quiet, power, tired}
  update(dt, s) {
    const ctx = this.ctx
    if (!ctx || ctx.state !== 'running') return
    const t = ctx.currentTime
    const fear = s.active ? s.fear : 0.15
    const quiet = s.safe || s.quiet
    this.roomTail.gain.setTargetAtTime(quiet ? 0.24 : 0.6, t, 0.4)
    this.tense.gain.setTargetAtTime(quiet ? 0 : fear * fear * 0.1, t, 0.5)
    this.drone.gain.setTargetAtTime(quiet ? 0.025 : 0.11 + fear * 0.08, t, 0.8)
    this.droneF.frequency.setTargetAtTime(130 + fear * 260 + Math.sin(t * 0.13) * 30, t, 0.5)
    this.hum.gain.setTargetAtTime(s.power ? 0.035 : 0, t, 0.3)
    this.breath.gain.setTargetAtTime(s.active && (s.tired || fear > 0.8) ? 0.05 * (0.5 + 0.5 * Math.sin(t * (s.tired ? 9 : 6))) : 0, t, 0.05)
    if (!s.active) return
    // 心跳：恐惧或濒死时出现，越怕越快
    const hb = quiet ? 0 : Math.max(fear, s.hp < 35 ? 0.75 : 0)
    this.beatT -= dt
    if (hb > 0.3 && this.beatT <= 0) {
      this.beatT = 60 / (58 + hb * 80)
      const v = (hb - 0.25) * 0.5
      this.tone(62, 0.13, { to: 38, vol: v })
      this.tone(54, 0.12, { to: 34, vol: v * 0.7, when: t + 0.13 })
    }
    // 追逐：不规则的低鼓 + 小二度弦乐顿音
    this.chaseT -= dt
    if (!quiet && s.chase && this.chaseT <= 0) {
      const i = this.chaseStep++ % 10
      this.chaseT = 0.23
      if ('x..x.x..x.'[i] === 'x') {
        this.tone(78, 0.3, { to: 36, vol: 0.4, dest: this.music, rev: 0.3 })
        this.noise(0.08, { freq: 300, vol: 0.2, dest: this.music })
      }
      if (i % 2 === 0) this.tone(mtof(i % 4 === 0 ? 40 : 41), 0.16, { type: 'sawtooth', cut: 900, vol: 0.13, dest: this.music, rev: 0.2 })
      if (i === 7) this.noise(0.5, { type: 'bandpass', freq: 2600, to: 5200, q: 6, vol: 0.05, dest: this.music, rev: 0.6, attack: 0.3 })
    }
    // 安全屋八音盒
    this.boxT -= dt
    if (s.safe && this.boxT <= 0) {
      this.boxT = 0.46
      const n = BOX[this.boxStep++ % BOX.length]
      if (n > 0) {
        this.tone(mtof(n), 1.6, { vol: 0.07, dest: this.music, rev: 0.7 })
        this.tone(mtof(n) * 2.99, 0.3, { vol: 0.012, dest: this.music })
        if (this.boxStep % 4 === 1) this.tone(mtof(n - 24), 2.2, { vol: 0.05, type: 'triangle', dest: this.music, rev: 0.5 })
      }
    }
    // 远处的动静：越安静越容易听见
    if (!quiet) this.eventT -= dt
    if (this.eventT <= 0 && !quiet) {
      this.eventT = 9 + Math.random() * 16
      const pan = Math.random() * 2 - 1
      const k = Math.floor(Math.random() * 5)
      if (k === 0) {
        this.noise(0.5, { type: 'bandpass', freq: 900 + Math.random() * 800, q: 9, vol: 0.09, pan, rev: 1.2 })
        this.tone(310 + Math.random() * 200, 1.8, { vol: 0.03, pan, rev: 1.2 })
      } else if (k === 1) for (let i = 0; i < 4; i++) this.tone(70, 0.12, { to: 45, vol: 0.09, when: t + i * 0.52, pan, rev: 1 })
      else if (k === 2) this.noise(0.35, { freq: 220, vol: 0.2, pan, rev: 1.4 })
      else if (k === 3) for (let i = 0; i < 6; i++) this.noise(0.12, { type: 'bandpass', freq: 1400 + Math.random() * 1600, q: 3, vol: 0.025, when: t + i * 0.16 + Math.random() * 0.05, pan, rev: 1, attack: 0.04 })
      else this.tone(1200 + Math.random() * 600, 0.4, { to: 700, type: 'triangle', vol: 0.012, pan, rev: 1.5, attack: 0.1 })
    }
  }

  // ---------- 枪械 ----------
  gunshot(remaining) {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    this.noise(0.012, { type: 'highpass', freq: 3500, vol: 0.9 })
    this.noise(0.16, { type: 'bandpass', freq: 1300, to: 380, q: 0.6, vol: 0.85, rev: 0.5 })
    this.tone(170, 0.2, { to: 48, vol: 0.9 })
    this.noise(0.56, { freq: 900, to: 160, vol: 0.15, rev: 0.75, attack: 0.02 })
    this.noise(0.03, { type: 'bandpass', freq: 3200, q: 4, vol: 0.2, when: t + 0.07 })
    this.noise(0.035, { type: 'bandpass', freq: 2300, q: 5, vol: 0.16, when: t + 0.11 })
    // 低弹量不叠提示音：留下簧片的一声细响；最后一发再加空仓卡住的双响。
    if (remaining <= 2) this.tone(1580, 0.1, { to: 710, type: 'triangle', vol: 0.11, when: t + 0.14 })
    if (remaining === 0) this.noise(0.055, { type: 'bandpass', freq: 3100, q: 3, vol: 0.34, when: t + 0.21 })
    const ping = 3600 + Math.random() * 900
    for (const [dl, v] of [[0.42, 0.05], [0.53, 0.03], [0.6, 0.016]]) this.tone(ping * (1 + dl * 0.1), 0.09, { type: 'triangle', vol: v, when: t + dl + Math.random() * 0.03, pan: 0.5, rev: 0.3 })
  }

  dry() {
    this.noise(0.032, { type: 'bandpass', freq: 2300, q: 5, vol: 0.43 })
    this.tone(630, 0.048, { to: 280, type: 'triangle', vol: 0.14 })
  }

  reload(phase) {
    if (phase === 0) {
      this.noise(0.05, { type: 'bandpass', freq: 1700, q: 4, vol: 0.25 })
      this.noise(0.12, { type: 'bandpass', freq: 700, to: 300, q: 2, vol: 0.12, when: this.ctx ? this.ctx.currentTime + 0.1 : 0 })
    } else if (phase === 1) {
      this.noise(0.04, { type: 'bandpass', freq: 1200, q: 3, vol: 0.3 })
      this.tone(210, 0.05, { vol: 0.12 })
    } else {
      const t = this.ctx ? this.ctx.currentTime : 0
      this.noise(0.05, { type: 'bandpass', freq: 2600, q: 4, vol: 0.3 })
      this.noise(0.05, { type: 'bandpass', freq: 1900, q: 4, vol: 0.34, when: t + 0.09 })
    }
  }

  impact(kind, zone, x, z) {
    if (!this.ctx) return
    const a = this.at(x, z, 0.08)
    const when = this.ctx.currentTime + Math.min(0.08, 0.035 + a.d / 360)
    const pan = a.pan * 0.75
    const vol = 0.32 + a.vol * 0.68
    if (kind === 'hollow') {
      const freq = zone === 'head' ? 2400 : zone === 'arm' ? 1450 : zone === 'leg' ? 570 : 850
      this.noise(0.07, { type: 'bandpass', freq, to: freq * 0.46, vol: vol * 0.58, when, pan })
      this.tone(zone === 'head' ? 220 : 118, 0.105, { to: 55, type: 'triangle', vol: vol * 0.30, when, pan })
    } else if (kind === 'wall') this.noise(0.065, { type: 'bandpass', freq: 2100, q: 2, vol: a.vol * 0.27, when, pan, rev: 0.35 })
    else {
      this.tone(760, 0.09, { to: 490, type: 'triangle', vol: 0.32 * vol, when, pan, rev: 0.35 })
      this.noise(0.045, { type: 'highpass', freq: 2850, vol: 0.27 * vol, when, pan })
    }
  }

  // ---------- 角色 ----------
  // soft: 踩在地毯上
  step(run, soft) {
    const hard = !soft
    const r = 0.85 + Math.random() * 0.3
    const v = run ? 0.2 : 0.11
    if (hard) {
      this.noise(0.03, { type: 'bandpass', freq: 1900 * r, q: 2.5, vol: v, rev: 0.35 })
      this.tone(120 * r, 0.05, { to: 70, vol: v * 0.6 })
    } else this.noise(0.07, { freq: 420 * r, vol: v * 0.9 })
  }

  hurt() {
    this.noise(0.14, { freq: 520, vol: 0.4 })
    this.tone(520, 0.28, { to: 300, type: 'triangle', vol: 0.13, cut: 1800 })
    this.sting(0.5)
  }

  kickStart() {
    this.noise(0.14, { type: 'bandpass', freq: 290, to: 1250, vol: 0.20, attack: 0.06 })
  }

  kick({ count }) {
    this.noise(0.1, { freq: 380, vol: 0.5 })
    this.tone(95, 0.16, { to: 45, vol: 0.45 })
    // 第二个人跌倒比脚掌着体慢一拍，而不是把同一声调响。
    if (count > 1) this.noise(0.18, { freq: 820, to: 240, vol: 0.42, when: (this.ctx?.currentTime ?? 0) + 0.19, rev: 0.35 })
  }

  nearMiss(x, z) {
    const { pan, vol } = this.at(x, z, 0.1)
    this.noise(0.22, { type: 'bandpass', freq: 2400, to: 360, attack: 0.025, q: 1.4, vol: 0.42 * vol, pan })
  }

  shatter(x, z) {
    if (!this.ctx) return
    const { pan, vol } = this.at(x, z, 0.07)
    const t = this.ctx.currentTime
    this.noise(0.16, { type: 'bandpass', freq: 2950, to: 820, q: 1.1, vol: vol * 0.8, pan, rev: 0.45 })
    this.tone(211, 0.19, { to: 75, type: 'triangle', vol: vol * 0.43, pan })
    for (const [delay, hz] of [[0.16, 740], [0.28, 1130], [0.37, 1560], [0.51, 910]]) {
      this.tone(hz, 0.086, { to: hz * 0.71, type: 'triangle', vol: (0.24 - delay * 0.31) * vol, when: t + delay, pan: pan * 0.75 + (Math.random() - 0.5) * 0.25, rev: 0.32 })
    }
  }

  heal(done) {
    if (done) this.tone(520, 0.5, { to: 780, vol: 0.05, rev: 0.6, attack: 0.1 })
    else for (let i = 0; i < 4; i++) this.noise(0.12, { type: 'bandpass', freq: 2200, q: 1.5, vol: 0.06, when: this.ctx ? this.ctx.currentTime + i * 0.3 : 0, attack: 0.05 })
  }

  pickup() {
    this.tone(880, 0.09, { type: 'triangle', vol: 0.08 })
    this.tone(1320, 0.16, { type: 'triangle', vol: 0.06, when: this.ctx ? this.ctx.currentTime + 0.07 : 0, rev: 0.4 })
  }

  paper() {
    this.noise(0.22, { type: 'bandpass', freq: 3200, to: 1600, q: 1, vol: 0.08, attack: 0.05 })
  }

  door(shutter) {
    if (shutter) {
      this.noise(4, { type: 'bandpass', freq: 240, q: 2, vol: 0.3, rev: 0.6, attack: 0.3 })
      for (let i = 0; i < 16; i++) this.noise(0.05, { type: 'bandpass', freq: 1700, q: 5, vol: 0.09, when: this.ctx ? this.ctx.currentTime + i * 0.24 : 0 })
    } else {
      this.tone(340, 0.5, { to: 190, type: 'sawtooth', cut: 900, q: 6, vol: 0.05, rev: 0.6, attack: 0.1 })
      this.noise(0.07, { freq: 500, vol: 0.2 })
    }
  }

  locked() {
    this.noise(0.04, { type: 'bandpass', freq: 900, q: 3, vol: 0.25 })
    this.noise(0.04, { type: 'bandpass', freq: 800, q: 3, vol: 0.2, when: this.ctx ? this.ctx.currentTime + 0.12 : 0 })
    this.tone(180, 0.18, { type: 'square', cut: 600, vol: 0.06 })
  }

  beep(ok) {
    this.tone(ok ? 1320 : 240, ok ? 0.3 : 0.4, { type: 'square', cut: 3000, vol: 0.06 })
  }

  key() {
    this.tone(1100, 0.04, { type: 'square', cut: 2600, vol: 0.05 })
  }

  ui(type) {
    if (type === 'hover') this.tone(900, 0.03, { type: 'triangle', vol: 0.025 })
    else if (type === 'back') this.tone(300, 0.12, { to: 190, type: 'triangle', vol: 0.07 })
    else this.tone(190, 0.22, { to: 130, vol: 0.14, rev: 0.5 })
  }

  // ---------- 敌人 ----------
  creak(x, z, soft) {
    const a = this.at(x, z)
    const v = a.vol * (soft ? 0.25 : 0.7)
    this.tone(180 + Math.random() * 60, 0.05, { type: 'square', cut: 1300, vol: v * 0.3, pan: a.pan, rev: 0.6 })
    this.tone(1500 + Math.random() * 900, 0.24, { to: 900 + Math.random() * 500, type: 'sawtooth', cut: 2800, ftype: 'bandpass', q: 9, vol: v * 0.1, pan: a.pan, rev: 0.7, attack: 0.03 })
    this.noise(0.04, { type: 'bandpass', freq: 800, q: 4, vol: v * 0.3, pan: a.pan })
  }

  groan(x, z, loud) {
    const a = this.at(x, z)
    const f = 80 + Math.random() * 35
    const v = a.vol * (loud ? 0.5 : 0.24)
    for (const [mul, q] of [[1, 6], [1.5, 5]]) this.tone(f, loud ? 0.55 : 1.3, { to: loud ? f * 2.6 : f * 0.75, type: 'sawtooth', ftype: 'bandpass', cut: (loud ? 1100 : 600) * mul, q, vol: v, pan: a.pan, rev: 0.5, attack: loud ? 0.03 : 0.25 })
    this.noise(loud ? 0.5 : 1, { type: 'bandpass', freq: loud ? 2200 : 900, q: 2, vol: v * 0.25, pan: a.pan, attack: 0.1 })
  }

  stalkerStep(x, z) {
    const a = this.at(x, z, 0.1)
    this.tone(58, 0.3, { to: 30, vol: a.vol * 0.8, pan: a.pan, rev: 0.5 })
    this.noise(0.1, { freq: 260, vol: a.vol * 0.4, pan: a.pan })
    this.tone(900, 0.06, { type: 'square', cut: 1600, vol: a.vol * 0.05, pan: a.pan, when: this.ctx ? this.ctx.currentTime + 0.05 : 0 })
  }

  // 惊吓重音：低频撞击 + 尖锐不协和音簇
  sting(k = 1) {
    if (!this.ctx) return
    this.tone(48, 1.8, { to: 30, vol: 0.5 * k, rev: 0.6 })
    this.noise(0.25, { freq: 400, vol: 0.4 * k, rev: 0.6 })
    for (const m of [86, 87, 93, 94]) this.tone(mtof(m), 1.6 * k, { type: 'sawtooth', cut: 4200, vol: 0.05 * k, rev: 0.9, attack: 0.01 })
  }

  blackout() {
    this.tone(120, 0.5, { to: 30, type: 'sawtooth', cut: 800, vol: 0.3 })
    this.noise(0.12, { type: 'highpass', freq: 3000, vol: 0.2 })
  }

  powerOn() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    this.noise(0.12, { freq: 500, vol: 0.7 })
    this.tone(70, 0.6, { to: 32, vol: 0.7, rev: 0.5 })
    this.tone(50, 3, { to: 100, type: 'sawtooth', cut: 500, vol: 0.14, attack: 1.2 })
    for (let i = 0; i < 9; i++) this.noise(0.05, { type: 'highpass', freq: 4000, vol: 0.12, when: t + 3 + i * 0.27, pan: Math.random() * 2 - 1, rev: 0.5 })
  }

  musicbox() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    BOX.slice(0, 9).forEach((n, i) => n > 0 && this.tone(mtof(n) * (1 - i * 0.012), 1.2, { vol: 0.06 * (1 - i * 0.07), when: t + i * (0.34 + i * 0.05), pan: 0.6, rev: 0.9 }))
  }

  // 广播：叮咚 + 共振峰合成的「人声」，听不清在说什么。预录语音可用时 main.js 只调 chime，人声换成录音。
  pa(syllables, low) {
    if (!this.ctx) return
    this.chime(low)
    this.babble(syllables, low, this.ctx.currentTime + PA_LEAD)
  }

  // 广播前的叮咚提示音；人声从 PA_LEAD 秒后开始
  chime(low) {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    const tinny = { ftype: 'bandpass', cut: 1500, q: 1.1, rev: 0.9 }
    this.tone(mtof(76), 0.9, { ...tinny, type: 'triangle', vol: 0.12, when: t })
    this.tone(mtof(72) * (low ? 0.94 : 1), 1.3, { ...tinny, type: 'triangle', vol: 0.12, when: t + 0.55 })
  }

  // 语音缺失时的退路：合成的含混音节
  babble(syllables, low, when = this.ctx?.currentTime) {
    if (!this.ctx) return
    for (let i = 0; i < syllables; i++) {
      const dur = (low ? 0.26 : 0.15) + Math.random() * 0.08
      const f0 = (low ? 96 : 190) * (1 + Math.sin(i * 0.9) * 0.12 - i * 0.004)
      for (const fm of [300 + Math.random() * 500, 1000 + Math.random() * 1300]) {
        this.tone(f0, dur, { to: f0 * 0.93, type: 'sawtooth', ftype: 'bandpass', cut: fm, q: 7, vol: 0.085, when, rev: 0.9, attack: 0.03 })
      }
      when += dur + (Math.random() < 0.18 ? 0.22 : 0.02)
    }
  }

  // 广播期间把配乐和环境底噪压低，seconds 秒后慢慢回来。重叠的广播取较晚的结束时间，
  // 全部用参数自动化排好，不依赖游戏计时器（暂停、换章都不会把音乐卡在压低状态）。
  duckFor(seconds, depth = 0.4) {
    const ctx = this.ctx
    if (!ctx || !this.duck) return
    const t = ctx.currentTime
    this.duckUntil = Math.max(this.duckUntil, t + seconds)
    for (const [node, v] of [[this.duck, depth], [this.amb, depth + 0.15]]) {
      const p = node.gain
      p.cancelScheduledValues(t)
      p.setValueAtTime(p.value, t)
      p.setTargetAtTime(v, t, 0.18)
      p.setTargetAtTime(1, this.duckUntil, 0.6)
    }
  }

  // 播一条预录语音。广播（channel 'pa'）送一份进混响，像在空卖场里回荡；其余是贴耳的干声。
  // 返回 VoicePlayer.play 的结果：false 表示没播成，调用方退回纯字幕。
  speak(id, opts = {}) {
    if (!this.ctx || !this.voice) return Promise.resolve(false)
    const pa = this.voice.info(id)?.channel === 'pa'
    return this.voice.play(id, this.ctx, this.voiceBus, pa ? { send: this.rev, sendGain: 0.35, ...opts } : opts)
  }
}

export const PA_LEAD = 1.7
