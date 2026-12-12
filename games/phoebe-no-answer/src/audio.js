// 《湿袜子 / Spin Cycle》 and 《末班 / Dead Air》. Original Web Audio score.
// No recordings, network requests, frame callbacks, or ScriptProcessor nodes.
// The radio room deliberately has no music; knocks are author-triggered only.
const HOME = [
  [45, 52, 59, 60, 64], [41, 48, 55, 57, 64],
  [48, 55, 59, 62, 64], [43, 50, 57, 60, 62],
  [45, 52, 55, 59, 64], [41, 48, 55, 60, 64],
  [38, 45, 53, 60, 64], [40, 47, 55, 59, 62]
]
const WEATHER = { base: .031, street: .078, broadcast: .013, silent: 0 }
const LIMITS = { step: .22, shot: .095, hurt: .34, pickup: .15, knocks: 1.65, radio: .55 }
const hz = midi => 440 * 2 ** ((midi - 69) / 12)

export function createAudio() {
  let ctx, output, rain, noise, weather, score, clock, suspendTimer
  let volume = .45, muted = false, paused = false, away = false, disposed = false
  let scene = 'silent', running = false, phrase = 0, next = 0, foot = 0
  const last = new Map(), fx = new Set(), events = []
  const on = (target, name, fn) => {
    if (!target?.addEventListener) return
    target.addEventListener(name, fn)
    events.push(() => target.removeEventListener(name, fn))
  }
  const audible = () => !disposed && !paused && !muted && !away && volume > 0 &&
    scene !== 'silent' && !globalThis.document?.hidden

  function ease(param, value, speed) {
    const now = ctx.currentTime
    param.cancelScheduledValues(now)
    param.setTargetAtTime(value, now, speed)
  }

  // One envelope for both synthesizer and filtered noise voices. All node
  // connections are retired on completion, even when a pause cuts a cue off.
  function voice(source, at, length, peak, attack, target, filter) {
    const gain = ctx.createGain(), end = at + length
    gain.gain.setValueAtTime(.00001, at)
    gain.gain.linearRampToValueAtTime(peak, at + attack)
    if (attack > .2) gain.gain.linearRampToValueAtTime(peak * .68, at + length * .61)
    gain.gain.exponentialRampToValueAtTime(.00001, end)
    if (filter) source.connect(filter).connect(gain)
    else source.connect(gain)
    gain.connect(target.bus)
    target.nodes.add(source)
    source.onended = () => {
      target.nodes.delete(source)
      source.disconnect()
      filter?.disconnect()
      gain.disconnect()
      if (target.retired && !target.nodes.size) target.bus.disconnect()
    }
    source.start(at)
    source.stop(end + .008)
  }

  function tone(f, dest, at, length, peak, wave = 'sine', attack = .007, group) {
    const osc = ctx.createOscillator()
    osc.type = wave
    osc.frequency.setValueAtTime(f, at)
    if (dest !== f) osc.frequency.exponentialRampToValueAtTime(dest, at + length)
    if (group) {
      // A slow, very small tape-speed wobble, scheduled entirely on the audio clock.
      const drift = f < 160 ? 4 : 7
      osc.detune.setValueAtTime(-drift, at)
      osc.detune.linearRampToValueAtTime(drift, at + length * .32)
      osc.detune.linearRampToValueAtTime(-drift * .6, at + length * .72)
      osc.detune.linearRampToValueAtTime(0, at + length)
    }
    voice(osc, at, length, peak, attack, group || { bus: output, nodes: fx })
  }
  function hush(at, length, frequency, peak) {
    const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter()
    source.buffer = noise
    filter.type = 'bandpass'
    filter.frequency.value = frequency
    filter.Q.value = .8
    voice(source, at, length, peak, .004, { bus: output, nodes: fx }, filter)
  }

  function cueBar() {
    if (!running || !score || disposed) return
    const t = Math.max(next, ctx.currentTime + .018)
    if (scene === 'base') {
      const chord = HOME[phrase % HOME.length]
      chord.forEach((midi, i) => {
        const f = hz(midi)
        tone(f, f, t + i * .046, 6.18 - i * .11, i === 0 ? .043 : .022,
          i === 1 ? 'triangle' : 'sine', .62 + i * .068, score)
      })
      // Space between the two little answering notes is part of the tune.
      if (phrase % 2 === 1) {
        const note = hz(chord[3] + 12)
        tone(note, note, t + 1.44, 1.22, .015, 'triangle', .04, score)
        tone(note * .75, note * .75, t + 3.53, 1.31, .011, 'sine', .08, score)
      }
      next = t + 5.62
    } else {
      const root = hz([38, 38, 41, 36, 38, 45, 37, 33][phrase % 8])
      tone(root, root * .986, t, 2.4, .043, 'sine', .25, score)
      if (phrase % 3 !== 1) tone(root * 2, root * 2, t + .49, 1.4, .013, 'triangle', .11, score)
      next = t + [4.8, 6.3, 5.6, 7.7][phrase % 4]
    }
    phrase++
    // One wake per phrase, no catch-up burst after a long frame or tab switch.
    clock = setTimeout(cueBar, Math.max(200, (next - ctx.currentTime - .18) * 1000))
  }

  function stopScore() {
    clearTimeout(clock)
    if (!score) return
    const old = score
    score = null
    old.retired = true
    ease(old.bus.gain, 0, .055)
    for (const src of old.nodes) src.stop(ctx.currentTime + .27)
    if (!old.nodes.size) old.bus.disconnect()
  }
  function sync() {
    if (disposed || !ctx || ctx.state === 'closed') return
    const wasRunning = running
    running = audible()
    clearTimeout(suspendTimer)
    ease(output.gain, running ? volume : 0, .014)
    if (!running) {
      stopScore()
      for (const src of fx) src.stop(ctx.currentTime + .066)
      last.clear()
      suspendTimer = setTimeout(() => {
        if (!disposed && !audible() && ctx.state === 'running') ctx.suspend().catch(() => {})
      }, 100)
      return
    }
    if (!wasRunning || ctx.state === 'suspended') ctx.resume().catch(() => {})
    ease(weather.gain, WEATHER[scene], .29)
    if (score?.scene !== scene) {
      stopScore()
      if (scene !== 'street' && scene !== 'base') return
      const bus = ctx.createGain()
      bus.connect(output)
      score = { scene, bus, nodes: new Set() }
      next = ctx.currentTime + .035
      cueBar()
    }
  }

  function unlock() {
    if (disposed) return false
    if (ctx) {
      if (ctx.state === 'suspended' && audible()) ctx.resume().catch(() => {})
      return true
    }
    const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext
    if (!Ctx) return false
    try {
      ctx = new Ctx()
      output = ctx.createGain()
      output.gain.value = 0
      output.connect(ctx.destination)
      // Shared short noise loop. A seeded source never touches gameplay RNG.
      noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 3.17), ctx.sampleRate)
      const data = noise.getChannelData(0)
      let seed = 0x50484f45
      for (let i = 0; i < data.length; ++i) {
        seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5
        data[i] = seed / 2147483648
      }
      rain = ctx.createBufferSource()
      rain.buffer = noise
      rain.loop = true
      const glass = ctx.createBiquadFilter()
      glass.type = 'bandpass'; glass.frequency.value = 680; glass.Q.value = .72
      weather = ctx.createGain(); weather.gain.value = 0
      rain.connect(glass).connect(weather).connect(output)
      rain.start()
      on(globalThis.document, 'visibilitychange', sync)
      on(globalThis.window, 'blur', () => { away = true; sync() })
      on(globalThis.window, 'focus', () => { away = false; sync() })
      on(globalThis.window, 'pagehide', () => { away = true; sync() })
      on(globalThis.window, 'pageshow', () => { away = false; sync() })
      sync()
      return true
    } catch {
      // A denied audio device must not block play or the text version of a cue.
      dispose()
      return false
    }
  }

  function play(key) {
    if (!ctx || !running || disposed || ctx.state === 'closed' || fx.size >= 22) return
    const t = ctx.currentTime + .006
    if (t - (last.get(key) ?? -100) < (LIMITS[key] ?? .08)) return
    last.set(key, t)
    switch (key) {
      // Completion IDs only. Every delayed voice belongs to fx, so pausing,
      // muting or hiding the page also cancels any as-yet unheard second beat.
      case 'bus-step9': // Stop-request chime, sagging as the battery comes out.
        tone(622, 603, t, .46, .048)
        tone(1244, 1206, t, .19, .009)
        break
      case 'block-step7': // The relay clicks; one extra floor answers below.
        hush(t, .06, 760, .055)
        tone(142, 83, t + .48, .27, .055)
        break
      case 'radio-step8': // Tape latch, half a second of air, a single clock tick.
        hush(t, .05, 520, .057)
        tone(1030, 1030, t + .57, .045, .045, 'triangle', .003)
        break
      case 'knocks':
      case 'knock':
        for (const delay of key === 'knocks' ? [.12, .44, .99] : [0]) {
          const at = t + delay
          hush(at, .08, 560, .11)
          tone(168, 96, at, .24, .155)
          tone(364, 302, at + .008, .13, .04, 'triangle')
        }
        break
      case 'radio':
        hush(t, .35, 1120, .11)
        tone(525, 472, t + .075, .23, .034, 'triangle')
        hush(t + .31, .08, 820, .062)
        break
      case 'step':
        hush(t, .15, ++foot % 2 ? 415 : 540, .09)
        break
      case 'door':
        tone(180, 65, t, .28, .12)
        hush(t + .05, .23, 490, .12)
        break
      case 'shot':
        tone(260, 72, t, .15, .12, 'triangle')
        hush(t, .09, 930, .22)
        break
      case 'reload':
        hush(t, .11, 820, .12)
        tone(324, 190, t + .16, .09, .078, 'triangle')
        break
      case 'hurt':
        tone(188, 83, t, .34, .14, 'triangle')
        tone(121, 66, t + .04, .31, .074)
        break
      case 'pickup':
      case 'confirm':
        tone(440, 440, t, .24, .061, 'triangle')
        tone(key === 'pickup' ? 660 : 550, key === 'pickup' ? 660 : 550, t + .09, .37, .055)
        break
      case 'cancel': tone(330, 219, t, .17, .053, 'triangle'); break
      case 'interact': tone(385, 326, t, .125, .068, 'triangle'); break
    }
  }

  function setScene(value) {
    const newScene = Object.hasOwn(WEATHER, value) ? value : 'silent'
    if (scene === newScene) return
    scene = newScene; phrase = 0; sync()
  }
  function setVolume(value) {
    if (!Number.isFinite(value)) return
    const v = Math.max(0, Math.min(1, value))
    if (volume !== v) { volume = v; sync() }
  }
  function setMuted(value) {
    if (muted !== !!value) { muted = !!value; sync() }
  }
  function setPaused(value) {
    if (paused !== !!value) { paused = !!value; sync() }
  }
  function dispose() {
    if (disposed) return
    disposed = true; running = false
    clearTimeout(suspendTimer); clearTimeout(clock)
    for (const off of events) off()
    if (ctx && ctx.state !== 'closed') ctx.close().catch(() => {})
    last.clear(); fx.clear()
    score = noise = weather = rain = output = null
  }
  return { unlock, setScene, setVolume, setMuted, setPaused, play, dispose }
}
