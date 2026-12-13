// Audio on the Web Audio API.
// BGM: decoded to an AudioBuffer and looped with AudioBufferSourceNode.loop (the files
// are sample-exact seamless loops; <audio loop> leaves a gap in some browsers), with
// GainNode crossfades. SFX: one-shot buffer sources, each scaled by its registry gain.
// The AudioContext is created on the first user gesture (autoplay policy); a BGM
// requested before that starts then. Missing files and decode errors are ignored.

import { SFX, SFX_DEFAULT_GAIN, bgmPath, sfxPath } from '../assets.js'
import { hasFile } from './media.js'

const FADE_S = 0.9

export class AudioManager {
  constructor() {
    this.ctx = null
    this.bgmVolume = 0.7
    this.sfxVolume = 0.8
    this.current = null // { id, src, gain }
    this.wanted = null // BGM id that should be playing
    this.token = 0 // invalidates in-flight BGM loads
    this.buffers = new Map() // path -> Promise<AudioBuffer|null>
    const unlock = () => this.unlock()
    for (const ev of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(ev, unlock, { capture: true, passive: true })
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {})
      return
    }
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    try {
      this.ctx = new AC()
    } catch {
      return
    }
    this.ctx.resume?.().catch(() => {})
    if (this.wanted) this.playBgm(this.wanted, true)
    // Warm the SFX cache so the first play of each sound is not late.
    for (const id of Object.keys(SFX)) if (hasFile(sfxPath(id))) this.load(sfxPath(id))
  }

  load(path) {
    let p = this.buffers.get(path)
    if (!p) {
      p = fetch(path)
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .then((data) => (data ? this.ctx.decodeAudioData(data) : null))
        .catch(() => null)
      this.buffers.set(path, p)
    }
    return p
  }

  setVolumes(bgm, sfx) {
    this.bgmVolume = bgm
    this.sfxVolume = sfx
    const g = this.current?.gain
    if (g && this.ctx) {
      const now = this.ctx.currentTime
      g.gain.cancelScheduledValues(now)
      g.gain.setTargetAtTime(bgm, now, 0.05)
    }
  }

  fadeOut(track) {
    if (!track?.src || !this.ctx) return
    const now = this.ctx.currentTime
    const g = track.gain.gain
    g.cancelScheduledValues(now)
    g.setValueAtTime(g.value, now)
    g.linearRampToValueAtTime(0, now + FADE_S)
    try {
      track.src.stop(now + FADE_S + 0.05)
    } catch {
      /* already stopped */
    }
  }

  async playBgm(id, force = false) {
    if (!id) return this.stopBgm()
    if (!force && this.wanted === id) return
    this.wanted = id
    const token = ++this.token
    this.fadeOut(this.current)
    this.current = null
    const path = bgmPath(id)
    if (!hasFile(path) || !this.ctx) return
    const buffer = await this.load(path)
    if (!buffer || token !== this.token) return
    const ctx = this.ctx
    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.loop = true
    const gain = ctx.createGain()
    const now = ctx.currentTime
    gain.gain.setValueAtTime(0, now)
    gain.gain.linearRampToValueAtTime(this.bgmVolume, now + FADE_S)
    src.connect(gain).connect(ctx.destination)
    src.start()
    this.current = { id, src, gain }
  }

  stopBgm() {
    this.wanted = null
    this.token++
    this.fadeOut(this.current)
    this.current = null
  }

  // Brings the BGM in line with a restored save (no-op when already right).
  sync(id) {
    if (this.wanted === (id ?? null)) return
    if (id) this.playBgm(id)
    else this.stopBgm()
  }

  sfx(id) {
    const path = sfxPath(id)
    const ctx = this.ctx
    if (!ctx || ctx.state !== 'running' || this.sfxVolume <= 0 || !hasFile(path)) return
    const level = this.sfxVolume * (SFX[id]?.gain ?? SFX_DEFAULT_GAIN)
    this.load(path).then((buffer) => {
      if (!buffer) return
      const src = ctx.createBufferSource()
      src.buffer = buffer
      const gain = ctx.createGain()
      gain.gain.value = level
      src.connect(gain).connect(ctx.destination)
      src.start()
    })
  }
}
