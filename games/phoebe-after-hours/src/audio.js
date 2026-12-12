// A small, offline Web Audio mix. No timers or network dependency during gameplay.
// See AUDIO_CREDITS.md for the original CC0 sample sources.
const files = import.meta.glob('./audio-assets/*.ogg', { eager: true, query: '?url', import: 'default' });
const srcs = Object.entries(files).map(([path, url]) => [path.split('/').pop().split('.')[0], url]);

export function createAudio() {
  let ctx, bus, bed, noise, mood = 'play', away = false, busy = false, leftFoot = false, master = .65;
  const buffers = new Map(), latest = new Map();
  const limit = { step: .17, zombie: 1.1, shot: .07, hurt: .16, reload: .3, interact: .07, pickup: .12, ambience: 12, win: 1, lose: 1 };

  function tone(voice, start, end, t, life, volume, attack = .007) {
    const source = ctx.createOscillator();
    source.type = voice;
    source.frequency.setValueAtTime(start, t);
    source.frequency.exponentialRampToValueAtTime(Math.max(end, 1), t + life);
    envelope(source, bus, t, life, volume, attack);
  }
  function envelope(source, target, t, life, volume, attack) {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(.00001, t);
    gain.gain.linearRampToValueAtTime(volume, t + attack);
    gain.gain.exponentialRampToValueAtTime(.00001, t + life);
    source.connect(gain).connect(target);
    source.start(t); source.stop(t + life + .02);
  }
  function hiss(t, life, hz, volume, attack = .007, q = .7) {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass'; filter.frequency.value = hz; filter.Q.value = q;
    filter.connect(bus);
    envelope(source, filter, t, life, volume, attack);
  }
  function sample(key, t, rate = 1, volume = .3) {
    const data = buffers.get(key);
    if (!data) return false;
    const source = ctx.createBufferSource(), level = ctx.createGain();
    source.buffer = data; source.playbackRate.value = rate; level.gain.value = volume;
    source.connect(level).connect(bus);
    source.start(t);
    return true;
  }
  function soundBed() {
    // This is the room itself, not another music track. Distant ventilation
    // slowly ebbs; the tiny glass resonance sits below the movement cues.
    bed = ctx.createGain(); bed.gain.value = 0; bed.connect(bus);
    const room = ctx.createGain(); room.gain.value = .74; room.connect(bed);
    const swell = ctx.createOscillator(), depth = ctx.createGain();
    swell.frequency.value = .039; depth.gain.value = .22;
    swell.connect(depth).connect(room.gain); swell.start();

    // Soften the short white-noise loop with a broad low mid band and a
    // separate high cut. Avoid a static, full-spectrum hiss in headphones.
    const rain = ctx.createBufferSource(), filter = ctx.createBiquadFilter();
    rain.buffer = noise; rain.loop = true;
    filter.type = 'bandpass'; filter.frequency.value = 365; filter.Q.value = .9;
    const highCut = ctx.createBiquadFilter();
    highCut.type = 'lowpass'; highCut.frequency.value = 690; highCut.Q.value = -4;
    const drift = ctx.createOscillator(), width = ctx.createGain();
    drift.frequency.value = .053; width.gain.value = 74;
    drift.connect(width).connect(filter.frequency); drift.start();
    rain.connect(filter).connect(highCut).connect(room); rain.start();

    const glass = ctx.createOscillator(), level = ctx.createGain();
    glass.frequency.value = 73.4; level.gain.value = .033;
    glass.connect(level).connect(room); glass.start();
    setMood(mood);
  }
  function setVolume(value) {
    if (!Number.isFinite(value)) return;
    master = Math.min(1, Math.max(0, value));
    setMood(mood);
  }
  function setMood(key) {
    mood = key;
    if (!ctx || !bed) return;
    const t = ctx.currentTime;
    const paused = away || ['pause', 'inventory', 'map', 'silent'].includes(key) || document.hidden;
    const tense = key === 'tense' || key === 'boss';
    bed.gain.setTargetAtTime(paused ? 0 : tense ? .025 : .019, t, .52);
    bus.gain.setTargetAtTime(paused ? 0 : master, t, .045);
  }
  function unlock() {
    try {
      if (!ctx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        ctx = new Ctx();
        bus = ctx.createGain();
        bus.gain.value = 0;
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -16; limiter.knee.value = 6; limiter.ratio.value = 4;
        bus.connect(limiter).connect(ctx.destination);
        noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * 3.79), ctx.sampleRate);
        const a = noise.getChannelData(0);
        for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1;
        soundBed();
        document.addEventListener('visibilitychange', refresh);
        window.addEventListener('blur', blur);
        window.addEventListener('focus', focus);
        window.addEventListener('pagehide', blur);
        window.addEventListener('pageshow', focus);
      }
      if (away && !document.hidden) focus();
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      if (!busy) {
        busy = true;
        for (const [key, url] of srcs) {
          fetch(url).then(r => { if (!r.ok) throw new Error('audio'); return r.arrayBuffer(); })
            .then(b => ctx.decodeAudioData(b)).then(d => buffers.set(key, d))
            .catch(() => {}); // The procedural score also works on browsers without Vorbis.
        }
      }
    } catch { /* Audio policy or no device: game continues muted. */ }
  }
  function play(key) {
    if (!ctx || !bus || !noise || ctx.state === 'closed') return;
    const t = ctx.currentTime, j = .95 + Math.random() * .1;
    if (t - (latest.get(key) ?? -99) < (limit[key] ?? .04)) return;
    latest.set(key, t);
    switch (key) {
      case 'step':
        leftFoot = !leftFoot;
        if (!sample(leftFoot ? 'step' : 'stepb', t, j, .24)) hiss(t, .14, 760, .12);
        tone('sine', 112 * j, 70, t, .11, .07); break;
      case 'shot':
        hiss(t, .17, 1450, .67, .002); hiss(t + .055, .35, 630, .24);
        tone('triangle', 211, 39, t, .22, .36, .003);
        sample('shot', t, j, .34); break;
      case 'reload':
        if (!sample('reload', t, j, .33)) hiss(t, .23, 1380, .28);
        hiss(t + .35, .095, 2100, .3); tone('triangle', 470, 165, t + .38, .11, .095); break;
      case 'hurt':
        hiss(t, .32, 460, .56);
        tone('triangle', 193, 46, t, .53, .3);
        tone('sine', 75, 49, t + .18, .27, .13); break;
      case 'zombie':
        hiss(t, 1.05, 470, .41, .19, 3.4);
        tone('triangle', 117 * j, 80, t, .85, .095, .14);
        tone('sine', 235 * j, 151, t, .75, .066, .17); break;
      case 'knock':
        if (!sample('knock', t, .97 * j, .22)) hiss(t, .12, 1150, .23);
        tone('sine', 388, 330, t, .19, .067); break;
      case 'interact':
        if (!sample('interact', t, j, .33)) hiss(t, .14, 2200, .27);
        tone('triangle', 588, 330, t, .12, .07); break;
      case 'seat-lamp':
        hiss(t,.075,650,.035);
        tone('sine',235,184,t+.035,.17,.025); break;
      case 'pickup':
        sample('pickup', t, j, .21);
        tone('sine', 659, 660, t, .28, .14);
        tone('sine', 988, 989, t + .1, .45, .115); break;
      case 'unlock':
        sample('unlock', t, .89, .3);
        [293.66, 440, 587.33].forEach((f, i) => tone('sine', f, f, t + i * .12, .79, .13)); break;
      case 'win':
        [293.66, 440, 587.33, 659.25, 880].forEach((f, i) => tone('sine', f, f, t + i * .18, 1.85, .147)); break;
      case 'lose':
        [164.81, 155.56, 110].forEach((f, i) => tone('triangle', f, f*.94, t + i * .32, 1.35, .108)); break;
      case 'ambience':
        setMood(mood); break;
    }
  }
  function refresh() { setMood(mood); }
  function blur() { away = true; refresh(); }
  function focus() { away = false; refresh(); }
  function dispose() {
    document.removeEventListener('visibilitychange', refresh);
    window.removeEventListener('blur', blur);
    window.removeEventListener('focus', focus);
    window.removeEventListener('pagehide', blur);
    window.removeEventListener('pageshow', focus);
    if (ctx && ctx.state !== 'closed') ctx.close().catch(() => {});
    buffers.clear();
  }
  if (import.meta.hot) import.meta.hot.dispose(dispose);
  return { unlock, play, setMood, setVolume, dispose };
}
