// Offline, local-only score. Clip provenance & transformations: MUSIC_CREDITS.md.
// This is independent of the procedural rain, UI and action effects in audio.js.
const assets = import.meta.glob('./music-assets/*.ogg', {eager:true, query:'?url', import:'default'});
const files = Object.fromEntries(Object.entries(assets).map(([path, url]) => [path.split('/').pop().split('.')[0], url]));

export const musicCredits = [
  '原创探索乐  /  暗流 · Undertow',
  '以下两首来自 Kevin MacLeod（incompetech.com）',
  'Comfortable Mystery  ·  USUAN1100287',
  'Unease  ·  USUAN1100030',
  '',
  '节选、调节响度、循环交叉淡化、滤波并转为 Ogg Vorbis。',
  'Creative Commons Attribution 4.0 (CC BY 4.0)',
  'https://creativecommons.org/licenses/by/4.0/',
  'https://incompetech.com/music/royalty-free/'
].join('\n');

const scenes = {
  play:      ['undertow', .24],
  safe:      ['haven', .18],
  encounter: ['unease', .15],
  win:       ['haven', .23],
  lose:      null,
  pause:     null
};

export function createMusic() {
  let ctx, output, active, timer, loaded = false, disposed = false;
  let current = 'pause', master = .65, musicVolume = .35, away = false;
  // Prefetch the small compressed clips, but don't decode the whole score
  // alongside the first 3D frame. Only the requested mood consumes PCM.
  const encoded = new Map(), buffers = new Map(), positions = new Map();
  let decoding = false;
  const ramp = (param, value, seconds) => {
    const t = ctx.currentTime;
    if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(t);
    else { const start = param.value; param.cancelScheduledValues(t); param.setValueAtTime(start,t); }
    param.linearRampToValueAtTime(value, t + seconds);
  };
  const muted = () => away || document.hidden || !scenes[current] || master === 0 || musicVolume === 0;

  function retire(voice, fade) {
    // After a shop/CG interruption, continue past the fading tail instead
    // of replaying the same first few seconds of the exploration motif.
    const offset = (ctx.currentTime - voice.origin + fade) % voice.source.buffer.duration;
    positions.set(voice.name, offset);
    ramp(voice.gain.gain, 0, fade);
    voice.source.onended = () => {
      voice.source.disconnect(); voice.colour.disconnect(); voice.gain.disconnect();
    };
    voice.source.stop(ctx.currentTime + fade + .03);
  }

  function sync() {
    if (!ctx || disposed || ctx.state === 'closed') return;
    clearTimeout(timer);
    if (muted()) {
      // Retain the playhead through inventory/pause. A late decode cannot unmute it.
      ramp(output.gain, 0, .105);
      timer = setTimeout(() => {
        if (muted() && !disposed && ctx.state === 'running') ctx.suspend().catch(() => {});
      }, 175);
      return;
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    const [name, amount] = scenes[current];
    ramp(output.gain, master * musicVolume, .24);
    if (active?.name === name) {
      if (active.amount !== amount) {
        ramp(active.gain.gain, amount, .55);
        active.amount = amount;
      }
      return;
    }
    if (!buffers.has(name)) {
      if (!decoding && encoded.has(name)) void decode(name);
      if (active) { retire(active, .55); active = null; }
      return;
    }
    const fade = current === 'encounter' ? 1.8 : 2.4;
    if (active) retire(active, fade);
    const source = ctx.createBufferSource(), gain = ctx.createGain();
    source.buffer = buffers.get(name);
    source.loop = true;
    gain.gain.value = 0;
    // Roll away the brittle edge of cues, especially the encounter strings.
    const colour = ctx.createBiquadFilter();
    colour.type = 'lowpass';
    colour.frequency.value = name === 'unease' ? 1250 : 1900;
    colour.Q.value = -3;
    source.connect(colour).connect(gain).connect(output);
    const offset = positions.get(name) ?? 0;
    const origin = ctx.currentTime - offset;
    source.start(0, offset);
    active = {name, source, colour, gain, amount, origin};
    ramp(gain.gain, amount, fade);
  }

  async function prefetch(name, url) {
    try {
      const response = await fetch(url);
      if (!response.ok || disposed) return;
      const data = await response.arrayBuffer();
      if (disposed) return;
      encoded.set(name, data);
      if (!muted() && scenes[current]?.[0] === name) sync();
    } catch { /* A missing file leaves the base soundscape intact. */ }
  }

  async function decode(name) {
    // decodeAudioData consumes its buffer. Remove it before awaiting and
    // serialize requests so rapid gate/menu transitions cannot start a batch.
    const data = encoded.get(name);
    encoded.delete(name);
    decoding = true;
    try {
      const pcm = await ctx.decodeAudioData(data);
      if (!disposed) buffers.set(name, pcm);
    } catch { /* Unsupported format/device: retain procedural ambience. */ }
    finally {
      decoding = false;
      // Only the latest mood may start. A late decode cannot unmute a menu.
      if (!disposed && !muted()) sync();
    }
  }

  function unlock() {
    if (disposed) return;
    try {
      if (!ctx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        try { ctx = new Ctx({sampleRate:32000}); } catch { ctx = new Ctx(); }
        output = ctx.createGain(); output.gain.value = 0;
        output.connect(ctx.destination);
        document.addEventListener('visibilitychange', sync);
        window.addEventListener('blur', blur);
        window.addEventListener('focus', focus);
        window.addEventListener('pagehide', blur);
        window.addEventListener('pageshow', focus);
      }
      if (!document.hidden) away = false;
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
      if (!loaded) {
        loaded = true;
        for (const [name, url] of Object.entries(files)) void prefetch(name,url);
      }
      sync();
    } catch { /* Audio disabled by device policy; the game remains playable. */ }
  }
  function blur() { away = true; sync(); }
  function focus() { away = false; sync(); }
  function setMood(mood) {
    const next = Object.hasOwn(scenes,mood) ? mood : 'pause';
    if (next === current) return;
    current = next;
    sync();
  }
  function setVolume(value) {
    if (!Number.isFinite(value)) return;
    const next = Math.max(0, Math.min(1,value));
    if (next === master) return;
    master = next;
    sync();
  }
  function setMusicVolume(value) {
    if (!Number.isFinite(value)) return;
    const next = Math.max(0, Math.min(1,value));
    if (next === musicVolume) return;
    musicVolume = next;
    sync();
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', sync);
    window.removeEventListener('blur', blur);
    window.removeEventListener('focus', focus);
    window.removeEventListener('pagehide', blur);
    window.removeEventListener('pageshow', focus);
    positions.clear();
    encoded.clear();
    buffers.clear();
    ctx?.close().catch(() => {});
  }
  if (import.meta.hot) import.meta.hot.dispose(dispose);
  return {unlock,setMood,setVolume,setMusicVolume,dispose};
}
