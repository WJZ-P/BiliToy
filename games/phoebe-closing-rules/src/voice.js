// 预录语音：按 public/voice/manifest.json 懒加载 ogg(opus) 并在给定 AudioContext 上播放。
// 素材由 tools/voice/build.py 从 lines.json 生成（TTS + ffmpeg 角色处理），这里只负责「能播就播」：
// 任何一步失败（没有 manifest、解码失败、加载太慢、AudioContext 不可用）都静默返回 false，
// 调用方照常只显示字幕，游戏流程不依赖语音。
//
// 用法（接进 audio.js / main.js 时参考）：
//
//   import { VoicePlayer } from './voice.js'
//   const voice = new VoicePlayer()            // 默认读 <BASE_URL>voice/manifest.json
//   voice.load()                               // 可提前调用；play 时也会自动加载
//   voice.prefetch(['pa_time', 'pa_call'])     // 可选：进章节时预解码本章会用到的句子
//
//   // 广播：送进 sfx 总线，并给混响一点湿声
//   const h = await voice.play('pa_time', audio.ctx, audio.sfx, { volume: 0.9, send: audio.rev, sendGain: 0.25 })
//   if (!h) ui.say(lines, 'pa', true)          // 失败 → 纯字幕
//
//   // 带方位：用 audio.at(x, z) 算出 pan / 衰减后传入
//   const { pan, vol } = audio.at(x, z)
//   voice.play('ch3_zhou_1', audio.ctx, audio.sfx, { volume: vol, pan })
//
//   voice.info('pa_time')   // { file, duration, text, role, channel } 或 null，可用来对齐字幕时长
//   voice.stop('pa')        // 按通道停；voice.stop() 全停
//
// 同一通道（manifest 的 channel：pa / phone / zhou / phoebe）同一时刻只播一条：
// 默认 policy 'replace' 淡出旧的再播新的；'skip' 则通道忙时直接返回 false。

const DEFAULT_BASE = (import.meta.env?.BASE_URL ?? './') + 'voice/'

export class VoicePlayer {
  constructor({ base = DEFAULT_BASE } = {}) {
    this.base = base.endsWith('/') ? base : base + '/'
    this.manifest = null
    this.loading = null
    this.buffers = new Map() // id → Promise<AudioBuffer | null>
    this.active = new Map() // channel → { id, src, gain }
    this.ctx = null
  }

  // 读 manifest；失败返回 false 且之后不再重试（避免每句台词都打一次 404）
  load() {
    if (!this.loading) {
      this.loading = fetch(this.base + 'manifest.json')
        .then((r) => (r.ok ? r.json() : null))
        .then((m) => {
          this.manifest = m && m.lines ? m : null
          return !!this.manifest
        })
        .catch(() => false)
    }
    return this.loading
  }

  has(id) {
    return !!this.manifest?.lines[id]
  }

  info(id) {
    return this.manifest?.lines[id] || null
  }

  // 解码结果按 id 缓存；失败缓存为 null，不重复请求
  buffer(id, ctx) {
    if (this.buffers.has(id)) return this.buffers.get(id)
    const e = this.info(id)
    if (!e || !ctx) return Promise.resolve(null)
    const p = fetch(this.base + e.file)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
      // Safari 旧版只有回调式 decodeAudioData，这里两种都兼容
      .then((ab) => new Promise((resolve, reject) => {
        const ret = ctx.decodeAudioData(ab, resolve, reject)
        if (ret && ret.then) ret.then(resolve, reject)
      }))
      .catch(() => null)
    this.buffers.set(id, p)
    return p
  }

  async prefetch(ids, ctx = this.ctx) {
    if (!ctx || !(await this.load())) return
    await Promise.all(ids.filter((id) => this.has(id)).map((id) => this.buffer(id, ctx)))
  }

  // opts:
  //   volume   0..1+，默认 1
  //   pan      -1..1，StereoPanner 声像（不传则不插 panner）
  //   send     额外湿声目标节点（例如 audio.rev），sendGain 默认 0.3
  //   policy   'replace'（默认）| 'skip'
  //   maxDelay 加载+解码最多等多少毫秒，超时返回 false，避免语音比字幕晚好几秒才响；默认 1500
  //   delay    在 ctx.currentTime 之后多少秒开始，默认 0
  //   onEnd    自然播完或被停止时回调
  // 返回 Promise<false | { id, duration, stop(fade = 0.08), ended: Promise<void> }>
  async play(id, ctx, dest, opts = {}) {
    try {
      if (!ctx || !dest) return false
      this.ctx = ctx
      if (!(await this.load()) || !this.has(id)) return false
      const e = this.info(id)
      const channel = e.channel || e.role || 'default'
      const policy = opts.policy || 'replace'
      if (policy === 'skip' && this.active.has(channel)) return false

      const maxDelay = opts.maxDelay ?? 1500
      let timer
      const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve(null), maxDelay) })
      const buf = await Promise.race([this.buffer(id, ctx), timeout])
      clearTimeout(timer)
      if (!buf || ctx.state === 'closed') return false
      // 等解码期间可能有同通道的新请求已经开播；'skip' 时让位给它
      if (policy === 'skip' && this.active.has(channel)) return false
      this.stop(channel)

      const src = ctx.createBufferSource()
      src.buffer = buf
      const gain = ctx.createGain()
      gain.gain.value = opts.volume ?? 1
      src.connect(gain)
      let out = gain
      if (typeof opts.pan === 'number' && ctx.createStereoPanner) {
        const p = ctx.createStereoPanner()
        p.pan.value = Math.max(-1, Math.min(1, opts.pan))
        gain.connect(p)
        out = p
      }
      out.connect(dest)
      if (opts.send) {
        const s = ctx.createGain()
        s.gain.value = opts.sendGain ?? 0.3
        out.connect(s)
        s.connect(opts.send)
      }

      const slot = { id, src, gain }
      let resolveEnded
      const ended = new Promise((resolve) => { resolveEnded = resolve })
      src.onended = () => {
        if (this.active.get(channel) === slot) this.active.delete(channel)
        try { out.disconnect() } catch {}
        resolveEnded()
        opts.onEnd?.(id)
      }
      this.active.set(channel, slot)
      src.start(ctx.currentTime + (opts.delay || 0))
      return {
        id,
        duration: buf.duration,
        ended,
        stop: (fade = 0.08) => this.stopSlot(slot, fade)
      }
    } catch {
      return false
    }
  }

  stopSlot(slot, fade = 0.08) {
    const ctx = this.ctx
    if (!ctx) return
    try {
      const t = ctx.currentTime
      slot.gain.gain.cancelScheduledValues(t)
      slot.gain.gain.setValueAtTime(slot.gain.gain.value, t)
      slot.gain.gain.linearRampToValueAtTime(0, t + fade)
      slot.src.stop(t + fade + 0.01)
    } catch {}
  }

  // 停一个通道；不传则全部停（暂停菜单、死亡、切章时用）
  stop(channel, fade = 0.08) {
    if (channel === undefined) {
      for (const ch of [...this.active.keys()]) this.stop(ch, fade)
      return
    }
    const slot = this.active.get(channel)
    if (!slot) return
    this.active.delete(channel)
    this.stopSlot(slot, fade)
  }

  busy(channel) {
    return this.active.has(channel)
  }
}
