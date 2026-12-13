// 音频层：全部用 Web Audio 实时合成，不含任何外部音频素材。
// 配乐按区域分层（越往上越满，穿云后转大调），音效按动作触发。

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12)

const MINOR = [
  { bass: 0, notes: [0, 7, 10, 14, 15] },
  { bass: -4, notes: [-4, 3, 7, 12, 15] },
  { bass: -7, notes: [-7, 0, 3, 8, 12] },
  { bass: -5, notes: [-5, 2, 5, 10, 14] }
]
const MAJOR = [
  { bass: 0, notes: [0, 7, 11, 14, 16] },
  { bass: -7, notes: [-7, 0, 4, 9, 12] },
  { bass: -3, notes: [-3, 4, 7, 12, 16] },
  { bass: -5, notes: [-5, 2, 4, 9, 11] }
]

// 每个区域的编配：16 步一小节
const SCORE = [
  { bpm: 72, tr: 0, chords: MINOR, pad: 0.5, cut: 700, arp: '....x.......x...', bass: '', kick: '', hat: '', snare: '', bell: false },
  { bpm: 92, tr: 0, chords: MINOR, pad: 0.42, cut: 950, arp: 'x...x..x..x...x.', bass: 'x..x..x.x..x..x.', kick: 'x.......x.......', hat: '..x...x...x...x.', snare: '', bell: false },
  { bpm: 110, tr: 3, chords: MINOR, pad: 0.36, cut: 1500, arp: 'x.xx.xx.x.xx.xx.', bass: 'x.x.x.x.x.x.x.x.', kick: 'x...x...x...x...', hat: '..x...x...x...xx', snare: '....x.......x...', bell: false },
  { bpm: 124, tr: 5, chords: MINOR, pad: 0.34, cut: 1200, arp: '...x..x...x..x..', bass: 'xxx.xxx.xxx.xx.x', kick: 'x..x..x.x..x..x.', hat: 'x.x.x.x.x.x.x.xx', snare: '....x.......x..x', bell: false },
  { bpm: 84, tr: 0, chords: MAJOR, pad: 0.55, cut: 2400, arp: 'x..x..x..x..x.x.', bass: 'x.......x.......', kick: 'x...............', hat: '', snare: '', bell: true }
]

const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24]

export class GameAudio {
  constructor() {
    this.ctx = null
    this.zone = 0
    this.bar = 0
    this.step = 0
    this.nextT = 0
    this.combo = 0
    this.comboT = 0
    this.dripT = 2
    this.muffled = false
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
    comp.threshold.value = -14
    comp.ratio.value = 4
    comp.connect(ctx.destination)
    this.master = g(0.8, comp)
    this.musicLP = ctx.createBiquadFilter()
    this.musicLP.type = 'lowpass'
    this.musicLP.frequency.value = 18000
    this.musicLP.connect(this.master)
    this.music = g(0.6, this.musicLP)
    this.sfx = g(0.8, this.master)
    // 混响：生成衰减噪声脉冲
    const len = ctx.sampleRate * 2.6
    const ir = ctx.createBuffer(2, len, ctx.sampleRate)
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c)
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6)
    }
    const conv = ctx.createConvolver()
    conv.buffer = ir
    conv.connect(g(0.5, this.master))
    this.rev = g(1, conv)
    this.musicRev = g(0.35, conv)
    this.music.connect(this.musicRev)
    // 琶音延迟
    const delay = ctx.createDelay(1)
    delay.delayTime.value = 0.31
    const fb = g(0.36, delay)
    delay.connect(fb)
    delay.connect(this.music)
    this.delay = delay
    // 噪声源
    const nb = this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const nd = nb.getChannelData(0)
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1
    const loop = (type, freq, q) => {
      const src = ctx.createBufferSource()
      src.buffer = nb
      src.loop = true
      const f = ctx.createBiquadFilter()
      f.type = type
      f.frequency.value = freq
      f.Q.value = q
      const gain = g(0, this.sfx)
      src.connect(f)
      f.connect(gain)
      src.start()
      return { f, gain }
    }
    this.wind = loop('bandpass', 420, 0.5)
    this.scrape = loop('bandpass', 2100, 1.2)
    this.slideLoop = loop('bandpass', 900, 0.8)
    // 机房低鸣
    const hum = ctx.createOscillator()
    hum.type = 'sawtooth'
    hum.frequency.value = 55
    const hf = ctx.createBiquadFilter()
    hf.type = 'lowpass'
    hf.frequency.value = 140
    this.hum = g(0, this.sfx)
    hum.connect(hf)
    hf.connect(this.hum)
    hum.start()
    this.setVolumes(st)
    this.nextT = ctx.currentTime + 0.2
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume()
  }

  setVolumes(st) {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    this.master.gain.setTargetAtTime(st.master, t, 0.05)
    this.music.gain.setTargetAtTime(st.music * 0.7, t, 0.05)
    this.sfx.gain.setTargetAtTime(st.sfx, t, 0.05)
  }

  // 暂停/菜单时把配乐闷住
  setMuffled(on) {
    if (!this.ctx || this.muffled === on) return
    this.muffled = on
    this.musicLP.frequency.setTargetAtTime(on ? 520 : 18000, this.ctx.currentTime, 0.18)
  }

  tone(freq, dur, o = {}) {
    const ctx = this.ctx
    if (!ctx) return
    const t = (o.when ?? ctx.currentTime) + 0.001
    const osc = ctx.createOscillator()
    osc.type = o.type || 'sine'
    osc.frequency.setValueAtTime(freq, t)
    if (o.to) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t + dur)
    if (o.detune) osc.detune.value = o.detune
    const gain = ctx.createGain()
    const v = o.vol ?? 0.2
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.linearRampToValueAtTime(v, t + (o.attack ?? 0.005))
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    let node = osc
    if (o.cut) {
      const f = ctx.createBiquadFilter()
      f.type = 'lowpass'
      f.frequency.setValueAtTime(o.cut, t)
      if (o.cutTo) f.frequency.exponentialRampToValueAtTime(o.cutTo, t + dur)
      osc.connect(f)
      node = f
    }
    node.connect(gain)
    gain.connect(o.dest || this.sfx)
    if (o.rev) gain.connect(this.rev)
    if (o.send) gain.connect(o.send)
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
    gain.gain.linearRampToValueAtTime(o.vol ?? 0.2, t + (o.attack ?? 0.004))
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(f)
    f.connect(gain)
    gain.connect(o.dest || this.sfx)
    if (o.rev) gain.connect(this.rev)
    src.start(t, Math.random() * 1.5)
    src.stop(t + dur + 0.05)
  }

  // ---------- 配乐 ----------
  schedule() {
    const ctx = this.ctx
    while (this.nextT < ctx.currentTime + 0.18) {
      if (this.nextT < ctx.currentTime - 0.3) this.nextT = ctx.currentTime + 0.05
      const sc = SCORE[this.zone]
      const t = this.nextT
      const s = this.step
      const stepDur = 60 / sc.bpm / 4
      const ch = sc.chords[this.bar % 4]
      const root = 50 + sc.tr
      const m = this.music
      if (s === 0) {
        const barDur = stepDur * 16
        for (const n of ch.notes) {
          for (const det of [-7, 7]) {
            this.tone(mtof(root + n), barDur * 1.15, { when: t, type: sc.bell ? 'triangle' : 'sawtooth', detune: det, vol: sc.pad * 0.035, attack: barDur * 0.3, cut: sc.cut, dest: m })
          }
        }
        this.tone(mtof(root + ch.bass - 24), barDur * 1.1, { when: t, vol: 0.11, attack: 0.4, dest: m })
      }
      const on = (pat) => pat && pat[s] === 'x'
      if (on(sc.arp)) {
        const n = ch.notes[(s * 3 + this.bar) % 5] + 12
        if (sc.bell) {
          this.tone(mtof(root + n), 1.4, { when: t, vol: 0.07, dest: m, send: this.delay })
          this.tone(mtof(root + n + 12), 0.7, { when: t, vol: 0.025, dest: m })
        } else {
          this.tone(mtof(root + n), 0.32, { when: t, type: this.zone === 2 ? 'sawtooth' : 'triangle', vol: 0.055, cut: 2600, cutTo: 500, dest: m, send: this.delay })
        }
      }
      if (on(sc.bass)) this.tone(mtof(root + ch.bass - 12), stepDur * 1.6, { when: t, type: 'sawtooth', vol: 0.11, cut: 520, cutTo: 120, dest: m })
      if (on(sc.kick)) this.tone(130, 0.2, { when: t, to: 42, vol: sc.bell ? 0.16 : 0.34, dest: m })
      if (on(sc.hat)) this.noise(0.04, { when: t, type: 'highpass', freq: 7500, vol: 0.05, dest: m })
      if (on(sc.snare)) {
        this.noise(0.14, { when: t, type: 'bandpass', freq: 1900, q: 0.6, vol: 0.13, dest: m, rev: true })
        this.tone(190, 0.09, { when: t, to: 120, vol: 0.08, dest: m })
      }
      this.nextT += stepDur
      this.step = (s + 1) % 16
      if (this.step === 0) {
        this.bar++
        if (this.pendingZone !== undefined) {
          this.zone = this.pendingZone
          this.pendingZone = undefined
        }
      }
    }
  }

  setZone(z, instant) {
    if (instant) {
      this.zone = z
      this.pendingZone = undefined
    } else if (z !== this.zone) this.pendingZone = z
  }

  // 每帧：推进配乐与环境声
  update(dt, s) {
    const ctx = this.ctx
    if (!ctx || ctx.state !== 'running') return
    this.schedule()
    const t = ctx.currentTime
    const h = s.h01
    const fall = Math.max(0, -s.vy - 6) / 30
    const wv = s.active ? 0.015 + h * 0.07 + Math.min(1, s.speed / 12) * 0.05 + fall * 0.2 + s.wind * 0.3 : 0.01
    this.wind.gain.gain.setTargetAtTime(wv, t, 0.15)
    this.wind.f.frequency.setTargetAtTime(320 + h * 500 + s.speed * 35 + s.wind * 500, t, 0.2)
    this.scrape.gain.gain.setTargetAtTime(s.wallrun ? 0.11 : 0, t, 0.04)
    this.slideLoop.gain.gain.setTargetAtTime(s.sliding ? 0.16 : 0, t, 0.04)
    this.hum.gain.setTargetAtTime(s.active && (s.zone === 1 || s.zone === 2) ? 0.07 : 0, t, 0.8)
    this.comboT -= dt
    if (s.active && s.zone === 0) {
      this.dripT -= dt
      if (this.dripT <= 0) {
        this.dripT = 0.8 + Math.random() * 3.5
        const f = 900 + Math.random() * 1600
        this.tone(f, 0.12, { to: f * 1.6, vol: 0.035, rev: true })
      }
    }
  }

  // ---------- 音效 ----------
  footstep(kind, zone, speed) {
    const v = 0.1 + Math.min(1, speed / 10) * 0.1
    const r = 0.85 + Math.random() * 0.3
    const f = [520, 900, 760, 600, 420][zone] * r
    this.noise(0.07, { freq: f, vol: v, q: 1.2 })
    this.tone(95 * r, 0.06, { to: 60, vol: v * 0.7 })
    if (kind === 'floor') this.noise(0.16, { type: 'highpass', freq: 2400, vol: 0.05, attack: 0.02 })
    else if (zone === 1 || zone === 2) this.tone(1300 * r, 0.04, { type: 'triangle', vol: 0.02 })
  }

  jump() {
    this.noise(0.13, { type: 'bandpass', freq: 380, to: 1100, vol: 0.12 })
    this.tone(170, 0.11, { to: 290, vol: 0.09 })
  }

  land(impact) {
    const v = Math.min(1, impact / 16)
    this.noise(0.12 + v * 0.14, { freq: 520 - v * 220, vol: 0.12 + v * 0.3 })
    this.tone(100, 0.14 + v * 0.1, { to: 44, vol: 0.12 + v * 0.3 })
  }

  slide() {
    this.noise(0.25, { type: 'bandpass', freq: 1500, to: 500, vol: 0.14 })
  }

  wallrun() {
    this.noise(0.18, { type: 'bandpass', freq: 900, to: 2400, vol: 0.12 })
  }

  walljump() {
    this.jump()
    this.tone(300, 0.12, { to: 560, type: 'triangle', vol: 0.08 })
  }

  mantle() {
    this.noise(0.09, { freq: 420, vol: 0.14 })
    this.noise(0.1, { freq: 600, vol: 0.12, when: this.ctx ? this.ctx.currentTime + 0.14 : 0 })
  }

  pad() {
    this.tone(190, 0.42, { to: 1150, vol: 0.2, rev: true })
    this.tone(95, 0.3, { to: 420, type: 'square', vol: 0.07, cut: 1400 })
    this.noise(0.3, { type: 'bandpass', freq: 600, to: 3200, vol: 0.1 })
  }

  orb() {
    if (this.comboT <= 0) this.combo = 0
    this.comboT = 2.6
    const n = PENTA[Math.min(PENTA.length - 1, this.combo++)]
    const root = 74 + SCORE[this.zone].tr
    this.tone(mtof(root + n), 0.5, { vol: 0.12, rev: true })
    this.tone(mtof(root + n + 12), 0.22, { vol: 0.05, type: 'triangle' })
  }

  checkpoint() {
    if (!this.ctx) return
    const sc = SCORE[this.zone]
    const root = 62 + sc.tr
    const t = this.ctx.currentTime
    sc.chords[0].notes.slice(0, 4).concat(24).forEach((n, i) => {
      this.tone(mtof(root + n), 1.3, { when: t + i * 0.085, vol: 0.11, rev: true })
      this.tone(mtof(root + n) * 2.01, 0.6, { when: t + i * 0.085, vol: 0.03, type: 'triangle' })
    })
    this.noise(0.9, { type: 'highpass', freq: 5200, vol: 0.035, attack: 0.3, rev: true })
  }

  zoneEnter() {
    if (!this.ctx) return
    this.tone(55, 2.2, { to: 36, vol: 0.3, attack: 0.05 })
    this.noise(2.4, { type: 'bandpass', freq: 300, to: 2400, vol: 0.07, attack: 1.2, rev: true })
  }

  death(cause) {
    if (cause === 'laser') {
      this.tone(1500, 0.28, { to: 140, type: 'sawtooth', vol: 0.2, cut: 5000 })
      this.noise(0.3, { type: 'highpass', freq: 2600, vol: 0.16 })
    } else {
      this.tone(420, 0.6, { to: 52, type: 'sawtooth', vol: 0.14, cut: 1600, cutTo: 200 })
      this.noise(0.6, { type: 'bandpass', freq: 1400, to: 200, vol: 0.14 })
    }
  }

  respawn() {
    this.tone(210, 0.4, { to: 640, vol: 0.09, attack: 0.15, rev: true })
  }

  crumble() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    for (let i = 0; i < 5; i++) this.noise(0.05, { when: t + i * 0.07 + Math.random() * 0.03, type: 'bandpass', freq: 700 + Math.random() * 900, q: 3, vol: 0.12 })
  }

  crumbleFall() {
    this.noise(0.7, { freq: 300, to: 70, vol: 0.2 })
  }

  sweeper() {
    this.tone(220, 0.3, { type: 'square', vol: 0.12, cut: 2400 })
    this.tone(331, 0.36, { type: 'square', vol: 0.09, cut: 3000 })
    this.noise(0.2, { type: 'bandpass', freq: 2600, q: 2, vol: 0.18 })
  }

  gust(state) {
    if (state === 'warn') {
      this.tone(520, 1.0, { to: 980, vol: 0.05, attack: 0.5, type: 'triangle' })
      this.noise(1.0, { type: 'bandpass', freq: 500, to: 1900, q: 2, vol: 0.07, attack: 0.7 })
    }
  }

  thunder() {
    this.noise(3.2, { freq: 260, to: 50, vol: 0.5, attack: 0.03, rev: true })
    this.noise(0.25, { type: 'bandpass', freq: 1800, vol: 0.14 })
  }

  ui(type) {
    if (type === 'hover') this.tone(1700, 0.03, { vol: 0.03, type: 'triangle' })
    else if (type === 'back') this.tone(560, 0.1, { to: 340, vol: 0.08, type: 'triangle' })
    else if (type === 'start') {
      this.tone(330, 0.9, { to: 660, vol: 0.12, attack: 0.02, rev: true })
      this.tone(495, 1.2, { to: 990, vol: 0.07, attack: 0.2, rev: true })
    } else {
      this.tone(680, 0.09, { to: 1020, vol: 0.08, type: 'triangle' })
    }
  }

  goal() {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    const root = 62
    for (const n of [0, 4, 7, 11, 14, 16, 19, 23, 26, 28]) {
      const i = [0, 4, 7, 11, 14, 16, 19, 23, 26, 28].indexOf(n)
      this.tone(mtof(root + n), 4.5, { when: t + i * 0.16, vol: 0.09, attack: 0.03, rev: true })
    }
    this.tone(mtof(38), 6, { when: t, vol: 0.25, attack: 0.6 })
    this.noise(5, { type: 'highpass', freq: 4200, vol: 0.05, attack: 2.2, rev: true })
  }
}
