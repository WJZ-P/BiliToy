// Instrument voices. Each voice renders one note and returns either a mono Float32Array
// or a stereo { L, R } pair. Signature: (freq, durSec, vel, opts, rnd).
// `dur` is the held time; voices add their own release/decay tail after it.

import { SR, TAU, SVF, Biquad, polyBlep, filterInPlace } from './dsp.mjs';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** Attack + release shaping applied in place. release = time to ~-60 dB after note-off. */
function shape(out, dur, attack, release) {
  const relStart = Math.round(dur * SR);
  const tcR = Math.max(release, 0.005) / 6.9;
  const aN = Math.max(1, attack * SR);
  for (let i = 0; i < out.length; i++) {
    let g = i < aN * 6 ? 1 - Math.exp(-i / aN) : 1;
    if (i > relStart) g *= Math.exp(-(i - relStart) / SR / tcR);
    out[i] *= g;
  }
  return out;
}

/** Trim trailing near-silence to keep buffers small. */
function trim(arr, thresh = 2e-5) {
  let n = arr.length;
  while (n > 1 && Math.abs(arr[n - 1]) < thresh) n--;
  return n === arr.length ? arr : arr.subarray(0, n);
}

/**
 * Additive voice with exponentially decaying partials (phasor recurrence, cheap).
 * partials: [{ r: ratio, a: amp, tau: decay s, tau2?: slow decay s, mix?: fast share }]
 */
export function additive(f, dur, vel, partials, { attack = 0.002, release = 0.15, maxLen = 7, detune = 0 } = {}) {
  const nyq = SR * 0.45;
  const ps = [];
  for (const p of partials) {
    if (p.r * f >= nyq || p.a <= 0) continue;
    ps.push(p);
    if (detune) ps.push({ ...p, r: p.r * (1 + detune), a: p.a, phase: 1.3 });
  }
  if (!ps.length) return new Float32Array(1);
  const longest = Math.max(...ps.map((p) => Math.max(p.tau, p.tau2 || 0)));
  const len = Math.min(dur + release, longest * 7, maxLen, Math.max(dur + release, 0.05));
  const n = Math.ceil(Math.max(len, 0.02) * SR);
  const out = new Float32Array(n);
  const norm = detune ? 0.5 : 1;
  for (const p of ps) {
    const w = (TAU * f * p.r) / SR;
    const c = Math.cos(w), s = Math.sin(w);
    let x = Math.cos(p.phase || 0), y = Math.sin(p.phase || 0);
    const mix = p.tau2 ? (p.mix ?? 0.5) : 1;
    let e1 = p.a * mix * norm, e2 = p.tau2 ? p.a * (1 - mix) * norm : 0;
    const d1 = Math.exp(-1 / (p.tau * SR));
    const d2 = p.tau2 ? Math.exp(-1 / (p.tau2 * SR)) : 0;
    for (let i = 0; i < n; i++) {
      out[i] += (e1 + e2) * y;
      e1 *= d1; e2 *= d2;
      const nx = x * c - y * s;
      y = x * s + y * c;
      x = nx;
      if (e1 + e2 < 1e-6) break;
    }
  }
  return trim(shape(out, dur, attack, release));
}

// ---------------------------------------------------------------- keyboards / mallets

export function piano(f, dur, vel, o = {}, rnd) {
  const B = 0.00035;
  const tau0 = clamp(4.2 * Math.pow(130 / f, 0.7), 0.5, 7);
  const bright = 0.42 + 0.35 * vel + (o.bright || 0);
  const parts = [];
  for (let k = 1; k <= 14; k++) {
    const tau = tau0 / (1 + 0.45 * (k - 1));
    parts.push({ r: k * Math.sqrt(1 + B * k * k), a: Math.pow(bright, k - 1) / Math.pow(k, 0.6), tau: tau * 0.22, tau2: tau, mix: 0.45 });
  }
  const out = additive(f, dur, vel, parts, { attack: 0.0015, release: o.release ?? 0.35, detune: 0.0009, maxLen: 6 });
  // hammer: tiny filtered noise burst
  const hp = new SVF(f * 4 + 600, 0.9);
  const hn = Math.min(out.length, Math.round(0.012 * SR));
  for (let i = 0; i < hn; i++) {
    hp.tick(rnd.bi());
    out[i] += hp.bp * 0.08 * vel * Math.exp(-i / (0.003 * SR)) * (1 - Math.exp(-i / (0.0006 * SR)));
  }
  return scaleArr(out, 0.55 * vel);
}

export function epiano(f, dur, vel, o = {}) {
  const rel = o.release ?? 0.25;
  const tau = clamp(1.8 * Math.pow(261.6 / f, 0.5), 0.4, 4);
  const len = Math.min(dur + rel, tau * 6, 6);
  const n = Math.ceil(len * SR);
  const out = new Float32Array(n);
  const w = (TAU * f) / SR;
  const tine = f * 13.7 < SR * 0.45;
  const idx0 = 0.4 + 1.6 * vel;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const I = idx0 * Math.exp(-t / 0.35) + 0.25;
    const ph = w * i;
    let y = Math.sin(ph + I * Math.sin(ph)) * Math.exp(-t / tau);
    if (tine) y += 0.12 * vel * Math.exp(-t / 0.02) * Math.sin(ph * 13.7);
    out[i] = y;
  }
  return trim(scaleArr(shape(out, dur, 0.002, rel), 0.5 * vel));
}

/** FM bell / celesta. kind: 'bell' (tubular-ish), 'celesta', 'glock'. */
export function bell(f, dur, vel, o = {}) {
  const kind = o.kind || 'bell';
  const cfg = {
    bell: { ratio: 3.5, idx: 3.2, idxTau: 0.6, tau: 2.6, rel: 1.5, len: 6 },
    celesta: { ratio: 4.0, idx: 1.4, idxTau: 0.12, tau: 0.9, rel: 0.6, len: 3 },
    glock: { ratio: 2.76, idx: 1.1, idxTau: 0.25, tau: 1.3, rel: 0.9, len: 4 },
  }[kind];
  const len = Math.min(cfg.len, Math.max(dur + cfg.rel, cfg.tau * 2.5));
  const n = Math.ceil(len * SR);
  const out = new Float32Array(n);
  const w = (TAU * f) / SR;
  const okMod = f * cfg.ratio < SR * 0.45;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const I = okMod ? cfg.idx * vel * Math.exp(-t / cfg.idxTau) : 0;
    out[i] = Math.sin(w * i + I * Math.sin(w * cfg.ratio * i)) * Math.exp(-t / cfg.tau);
  }
  return trim(scaleArr(shape(out, Math.max(dur, cfg.tau * 2), 0.001, cfg.rel), 0.45 * vel));
}

export function marimba(f, dur, vel, o = {}) {
  const tau = clamp(0.9 * Math.pow(261.6 / f, 0.6), 0.15, 1.6);
  const out = additive(f, dur, vel, [
    { r: 1, a: 1, tau },
    { r: 3.93, a: 0.35 * vel, tau: tau * 0.18 },
    { r: 9.2, a: 0.12 * vel, tau: tau * 0.06 },
  ], { attack: 0.001, release: tau * 2, maxLen: 2.5 });
  return scaleArr(out, 0.6 * vel);
}

/** Music-box / toy-piano sparkle. */
export function musicbox(f, dur, vel) {
  const out = additive(f, dur, vel, [
    { r: 1, a: 1, tau: 1.1 },
    { r: 2, a: 0.08, tau: 0.5 },
    { r: 5.4, a: 0.18 * vel, tau: 0.08 },
    { r: 8.9, a: 0.05, tau: 0.03 },
  ], { attack: 0.001, release: 1.5, maxLen: 3 });
  return scaleArr(out, 0.45 * vel);
}

// ---------------------------------------------------------------- plucked (Karplus-Strong)

export function pluck(f, dur, vel, o = {}, rnd) {
  const t60 = o.t60 ?? clamp(2.5 * Math.pow(220 / f, 0.5), 0.4, 5);
  const relT60 = o.relT60 ?? 0.12;
  const bright = clamp((o.bright ?? 0.5) * (0.6 + 0.6 * vel), 0.05, 0.98);
  const len = Math.min(dur + relT60 + 0.05, t60 * 1.2, 6);
  const n = Math.ceil(len * SR);
  const y = new Float64Array(n);
  const period = SR / f;
  const d = period - 0.5; // averaging loop filter adds half a sample
  const fbHold = Math.pow(10, -3 / (t60 * f));
  const fbRel = Math.pow(10, -3 / (relT60 * f));
  const holdN = Math.round(dur * SR);
  // excitation: lowpassed noise burst, one period long, with pluck-position comb
  const exN = Math.ceil(period);
  const lp = new SVF(200 + bright * bright * 9000, 0.6);
  const ex = new Float64Array(exN);
  for (let i = 0; i < exN; i++) ex[i] = lp.tick(rnd.bi());
  let mean = 0;
  for (let i = 0; i < exN; i++) mean += ex[i];
  mean /= exN;
  const pos = Math.max(1, Math.round(exN * (o.pos ?? 0.18)));
  for (let i = 0; i < n; i++) {
    let x = 0;
    if (i < exN) x = ex[i] - mean - (i >= pos ? ex[i - pos] - mean : 0) * 0.6;
    const rp = i - d;
    let fb = 0;
    if (rp >= 1) {
      const i0 = Math.floor(rp);
      const fr = rp - i0;
      const a = y[i0] * (1 - fr) + (i0 + 1 < i ? y[i0 + 1] : 0) * fr;
      const b = y[i0 - 1] * (1 - fr) + y[i0] * fr;
      fb = 0.5 * (a + b) * (i < holdN ? fbHold : fbRel);
    }
    y[i] = x + fb;
  }
  const out = new Float32Array(n);
  let body = null;
  if (o.body) body = Biquad.make('peak', o.body, 1.2, 5);
  const tone = new SVF(o.lowpass ?? 7000, 0.7);
  for (let i = 0; i < n; i++) {
    let v = y[i];
    if (body) v = body.tick(v);
    out[i] = tone.tick(v);
  }
  // short fade at the very end to avoid truncation clicks
  const fade = Math.min(n, 256);
  for (let i = 0; i < fade; i++) out[n - 1 - i] *= i / fade;
  return trim(scaleArr(out, (o.gain ?? 1.6) * vel));
}

export function pizz(f, dur, vel, o = {}, rnd) {
  return pluck(f, Math.min(dur, 0.25), vel, { t60: clamp(0.9 * Math.pow(220 / f, 0.3), 0.25, 1.4), relT60: 0.2, bright: 0.38, body: 420, lowpass: 3800, pos: 0.12, gain: 2.0, ...o }, rnd);
}

export function harp(f, dur, vel, o = {}, rnd) {
  return pluck(f, dur + 1.5, vel, { t60: clamp(3.2 * Math.pow(220 / f, 0.4), 0.8, 5), relT60: 1.0, bright: 0.45, lowpass: 6000, pos: 0.45, gain: 1.4, ...o }, rnd);
}

// ---------------------------------------------------------------- saw-stack (strings, pads, brass)

/**
 * Detuned polyBLEP saw ensemble through a resonant lowpass. Returns stereo.
 * env: attack/decay/sustain/release (s). cutoff(tEnv, t) -> Hz.
 */
export function sawStack(f, dur, vel, o, rnd) {
  const {
    voices = 3, detune = 8, spread = 0.6, attack = 0.05, decay = 0.3, sustain = 1, release = 0.3,
    q = 0.7, vibRate = 5, vibDepth = 0, vibDelay = 0.3, scoop = 0, cutoff, gain = 0.3,
  } = o;
  const len = dur + release;
  const n = Math.ceil(len * SR);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const fl = new SVF(1000, q);
  const fr = new SVF(1000, q);
  const phases = [];
  const ratios = [];
  const pans = [];
  for (let v = 0; v < voices; v++) {
    const c = voices === 1 ? 0 : (v / (voices - 1)) * 2 - 1;
    ratios.push(Math.pow(2, (c * detune + rnd.bi() * 1.5) / 1200));
    phases.push(rnd());
    const a = ((c * spread + 1) * Math.PI) / 4;
    pans.push([Math.cos(a), Math.sin(a)]);
  }
  const relStart = dur;
  const tcR = release / 6.9;
  const vibPh = rnd() * TAU;
  let envAtRel = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    // ADSR (smooth exponential segments)
    let e;
    if (t < relStart) {
      const a = attack > 0 ? Math.min(1, t / attack) : 1;
      const atk = a * a * (3 - 2 * a);
      const dec = sustain + (1 - sustain) * Math.exp(-Math.max(0, t - attack) / Math.max(decay, 1e-3));
      e = atk * dec;
      envAtRel = e;
    } else {
      e = envAtRel * Math.exp(-(t - relStart) / tcR);
    }
    if ((i & 15) === 0) {
      const fc = cutoff ? cutoff(e, t) : f * 6;
      fl.set(fc); fr.set(fc);
    }
    const vib = vibDepth ? 1 + vibDepth * Math.min(1, Math.max(0, (t - vibDelay) / 0.4)) * Math.sin(TAU * vibRate * t + vibPh) : 1;
    const sc = scoop ? Math.pow(2, (-scoop * Math.exp(-t / 0.04)) / 12) : 1;
    let l = 0, r = 0;
    for (let v = 0; v < voices; v++) {
      const dt = (f * ratios[v] * vib * sc) / SR;
      let p = phases[v] + dt;
      if (p >= 1) p -= 1;
      phases[v] = p;
      const s = 2 * p - 1 - polyBlep(p, dt);
      l += s * pans[v][0];
      r += s * pans[v][1];
    }
    L[i] = fl.tick(l) * e;
    R[i] = fr.tick(r) * e;
  }
  const g = (gain * vel) / Math.sqrt(voices);
  for (let i = 0; i < n; i++) { L[i] *= g; R[i] *= g; }
  return { L, R };
}

export function stringsPad(f, dur, vel, o = {}, rnd) {
  return sawStack(f, dur, vel, {
    voices: 5, detune: 11, spread: 0.9, attack: o.attack ?? 0.7, decay: 1, sustain: 1, release: o.release ?? 1.4,
    vibRate: 4.6, vibDepth: 0.0018, vibDelay: 0.2,
    cutoff: () => Math.min(f * 3.2 + 900, 5200) * (0.7 + 0.3 * vel), q: 0.6, gain: 0.32,
  }, rnd);
}

export function softPad(f, dur, vel, o = {}, rnd) {
  // airier, darker pad (for tender/suspicion beds)
  return sawStack(f, dur, vel, {
    voices: 4, detune: 7, spread: 1, attack: o.attack ?? 1.2, decay: 1, sustain: 1, release: o.release ?? 2,
    vibRate: 0.35, vibDepth: 0.002, vibDelay: 0,
    cutoff: () => Math.min(f * 2 + 500, 2600), q: 0.55, gain: 0.32,
  }, rnd);
}

export function stringLead(f, dur, vel, o = {}, rnd) {
  return sawStack(f, dur, vel, {
    voices: 3, detune: 6, spread: 0.35, attack: o.attack ?? 0.09, decay: 0.4, sustain: 0.85, release: o.release ?? 0.35,
    vibRate: 5.4, vibDepth: 0.0035, vibDelay: 0.22, scoop: 0.15,
    cutoff: (e) => Math.min(f * 4 + 1200, 6500) * (0.6 + 0.4 * e), q: 0.8, gain: 0.34,
  }, rnd);
}

export function spiccato(f, dur, vel, o = {}, rnd) {
  return sawStack(f, Math.min(dur, 0.12), vel, {
    voices: 4, detune: 9, spread: 0.8, attack: 0.008, decay: 0.08, sustain: 0.5, release: 0.12,
    cutoff: (e) => Math.min(f * 3 + 900, 5000) * (0.5 + 0.5 * e), q: 0.7, gain: 0.4,
  }, rnd);
}

export function brass(f, dur, vel, o = {}, rnd) {
  return sawStack(f, dur, vel, {
    voices: 3, detune: 7, spread: 0.5, attack: 0.025, decay: 0.25, sustain: 0.8, release: o.release ?? 0.16,
    vibRate: 5.2, vibDepth: 0.002, vibDelay: 0.35, scoop: 0.35,
    cutoff: (e, t) => f * (1.4 + 5.5 * vel * (Math.exp(-t / 0.22) * 0.6 + 0.4) * Math.min(1, t / 0.03 + 0.15)) + 300,
    q: 1.1, gain: 0.38,
  }, rnd);
}

/** Cold, glassy sine pad: detuned sine pair per side + faint octave, slow swell. Stereo. */
export function coldPad(f, dur, vel, o = {}, rnd) {
  const attack = o.attack ?? 0.9, release = o.release ?? 1.6;
  const n = Math.ceil((dur + release) * SR);
  const L = new Float32Array(n), R = new Float32Array(n);
  const dl = Math.pow(2, -5 / 1200), dr = Math.pow(2, 5 / 1200);
  const ph0 = rnd() * TAU;
  const tcR = release / 6.9;
  let held = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let e;
    if (t < dur) { const a = Math.min(1, t / attack); e = a * a * (3 - 2 * a); held = e; } else e = held * Math.exp(-(t - dur) / tcR);
    const trem = 1 + 0.12 * Math.sin(TAU * 0.4 * t + ph0);
    const w = TAU * f * t;
    L[i] = (Math.sin(w * dl) + 0.18 * Math.sin(2 * w * dr) + 0.05 * Math.sin(3 * w)) * e * trem;
    R[i] = (Math.sin(w * dr + 0.7) + 0.18 * Math.sin(2 * w * dl + 1.1) + 0.05 * Math.sin(3 * w + 0.3)) * e * trem;
  }
  const g = 0.22 * vel;
  for (let i = 0; i < n; i++) { L[i] *= g; R[i] *= g; }
  return { L, R };
}

/** Pure sine "monitor ping" with a slight downward glide. */
export function ping(f, dur, vel) {
  const tau = 0.55;
  const n = Math.ceil(Math.max(dur + 0.6, tau * 6) * SR);
  const out = new Float32Array(n);
  let p = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    p += (TAU * f * (1 + 0.004 * Math.exp(-t / 0.05))) / SR;
    out[i] = (Math.sin(p) + 0.06 * Math.sin(3 * p)) * Math.exp(-t / tau) * (1 - Math.exp(-t / 0.002));
  }
  return trim(scaleArr(shape(out, dur + 0.4, 0.002, 0.6), 0.45 * vel));
}

// ---------------------------------------------------------------- wavetable winds / bass

const tableCache = new Map();
function table(key, f, ampFn) {
  const midiQ = Math.round(12 * Math.log2(f / 440) + 69);
  const k = key + ':' + midiQ;
  if (tableCache.has(k)) return tableCache.get(k);
  const N = 2048;
  const t = new Float32Array(N + 1);
  const maxH = Math.floor((SR * 0.42) / f);
  let pk = 0;
  for (let h = 1; h <= Math.min(maxH, 80); h++) {
    const a = ampFn(h, h * f);
    if (Math.abs(a) < 1e-4) continue;
    for (let i = 0; i < N; i++) t[i] += a * Math.sin((TAU * h * i) / N);
  }
  for (let i = 0; i < N; i++) pk = Math.max(pk, Math.abs(t[i]));
  for (let i = 0; i < N; i++) t[i] /= pk || 1;
  t[N] = t[0];
  tableCache.set(k, t);
  return t;
}

const gauss = (x, mu, sd) => Math.exp(-0.5 * ((x - mu) / sd) ** 2);

const SPECTRA = {
  flute: (h) => [1, 0.42, 0.16, 0.09, 0.05, 0.03, 0.015][h - 1] || 0,
  clarinet: (h) => (h % 2 ? 1 / h : 0.04 / h) * (h > 9 ? 0.5 : 1),
  bassoon: (h, hz) => (0.25 / Math.pow(h, 0.4) + gauss(hz, 470, 160) + 0.45 * gauss(hz, 1150, 260) + 0.1 * gauss(hz, 2400, 500)) * (hz > 4000 ? 0.2 : 1),
  tuba: (h, hz) => Math.exp(-(h - 1) * 0.5) * (1 + 0.6 * gauss(hz, 300, 120)) * (hz > 2500 ? 0.1 : 1),
  ocarina: (h) => [1, 0.12, 0.05, 0.02][h - 1] || 0,
};

/** Sustained wind voice from a spectral-envelope wavetable. */
export function wind(f, dur, vel, o = {}, rnd) {
  const spec = o.spec || 'flute';
  const tbl = table(spec, f, SPECTRA[spec]);
  const attack = o.attack ?? 0.05;
  const release = o.release ?? 0.12;
  const n = Math.ceil((dur + release) * SR);
  const out = new Float32Array(n);
  const vibRate = o.vibRate ?? 5.2;
  const vibDepth = o.vibDepth ?? 0.004;
  const vibDelay = o.vibDelay ?? 0.25;
  const breath = o.breath ?? 0;
  const bn = new SVF(Math.min(f * 2.5, 8000), 1.5);
  const tone = new SVF(o.lowpass ?? Math.min(f * (3 + 6 * vel), 9000), 0.7);
  const decayTau = o.decayTau || 0;
  let ph = rnd ? rnd() : 0;
  const N = 2048;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const vib = 1 + vibDepth * Math.min(1, Math.max(0, (t - vibDelay) / 0.3)) * Math.sin(TAU * vibRate * t);
    const sc = o.scoop ? Math.pow(2, (-o.scoop * Math.exp(-t / 0.03)) / 12) : 1;
    ph += (f * vib * sc) / SR;
    ph -= Math.floor(ph);
    const x = ph * N;
    const i0 = x | 0;
    let v = tbl[i0] + (tbl[i0 + 1] - tbl[i0]) * (x - i0);
    if (breath) { bn.tick(rnd.bi()); v += bn.bp * breath * (0.5 + Math.exp(-t / 0.06)); }
    if (decayTau) v *= Math.exp(-t / decayTau);
    out[i] = tone.tick(v);
  }
  return scaleArr(shape(out, dur, attack, release), (o.gain ?? 0.5) * vel);
}

export const flute = (f, d, v, o = {}, r) => wind(f, d, v, { spec: 'flute', breath: 0.12, vibDepth: 0.0045, attack: 0.045, ...o }, r);
export const clarinet = (f, d, v, o = {}, r) => wind(f, d, v, { spec: 'clarinet', vibDepth: 0.002, attack: 0.03, lowpass: Math.min(f * 7, 6000), ...o }, r);
export const bassoon = (f, d, v, o = {}, r) => wind(f, d, v, { spec: 'bassoon', vibDepth: 0.003, vibRate: 5, attack: 0.022, release: 0.08, breath: 0.05, lowpass: 3500, gain: 0.6, ...o }, r);
export const tuba = (f, d, v, o = {}, r) => wind(f, d, v, { spec: 'tuba', vibDepth: 0.002, attack: 0.035, release: 0.1, lowpass: 1600, scoop: 0.3, gain: 0.75, ...o }, r);
export const ocarina = (f, d, v, o = {}, r) => wind(f, d, v, { spec: 'ocarina', breath: 0.08, vibDepth: 0.005, attack: 0.04, ...o }, r);

/** Round finger bass (additive with plucky decay + sustained body). */
export function bass(f, dur, vel, o = {}) {
  const parts = [];
  for (let k = 1; k <= 10; k++) {
    parts.push({ r: k, a: 1 / Math.pow(k, 1.7) * (k === 1 ? 1 : 0.9 + 0.4 * vel), tau: 0.06 + 0.5 / k, tau2: 1.4 / Math.sqrt(k), mix: k === 1 ? 0.2 : 0.6 });
  }
  const out = additive(f, dur, vel, parts, { attack: 0.004, release: o.release ?? 0.07, maxLen: 4 });
  return scaleArr(out, 0.7 * vel);
}

/** Warm sub-ish bass for ballads. */
export function softBass(f, dur, vel, o = {}) {
  const out = additive(f, dur, vel, [
    { r: 1, a: 1, tau: 3 }, { r: 2, a: 0.25, tau: 1.2 }, { r: 3, a: 0.08, tau: 0.6 },
  ], { attack: 0.02, release: o.release ?? 0.3, maxLen: 6 });
  return scaleArr(out, 0.7 * vel);
}

// ---------------------------------------------------------------- drums & percussion (mono)

function noiseArr(n, rnd) {
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) a[i] = rnd.bi();
  return a;
}

export function kick(vel, o = {}, rnd) {
  const n = Math.round((o.len ?? 0.42) * SR);
  const out = new Float32Array(n);
  let ph = 0;
  const f0 = o.f0 ?? 50, f1 = o.f1 ?? 105;
  const lp = new SVF(3000, 0.7);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const f = f0 + f1 * Math.exp(-t / 0.032) + 18 * Math.exp(-t / 0.2);
    ph += (TAU * f) / SR;
    const amp = Math.exp(-t / (o.decay ?? 0.2)) * (1 - Math.exp(-t / 0.0012));
    const click = lp.tick(rnd.bi()) * Math.exp(-t / 0.0025) * 0.35;
    out[i] = Math.tanh(1.6 * (Math.sin(ph) * amp + click)) / Math.tanh(1.6);
  }
  return fadeTail(scaleArr(out, 0.9 * vel));
}

export function snare(vel, o = {}, rnd) {
  const n = Math.round(0.3 * SR);
  const out = new Float32Array(n);
  const hp = Biquad.make('highpass', 1400, 0.7);
  const lp = Biquad.make('lowpass', o.bright ?? 8500, 0.7);
  let p1 = 0, p2 = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    p1 += (TAU * (190 + 40 * Math.exp(-t / 0.01))) / SR;
    p2 += (TAU * 330) / SR;
    const tone = (Math.sin(p1) * 0.7 + Math.sin(p2) * 0.3) * Math.exp(-t / 0.045);
    const nz = lp.tick(hp.tick(rnd.bi())) * Math.exp(-t / (o.decay ?? 0.11));
    out[i] = (tone * 0.5 + nz * 0.9) * (1 - Math.exp(-t / 0.0008));
  }
  return fadeTail(scaleArr(out, 0.8 * vel));
}

export function clap(vel, o = {}, rnd) {
  const n = Math.round(0.35 * SR);
  const out = new Float32Array(n);
  const bp = Biquad.make('bandpass', 1200, 0.9);
  const bursts = [0, 0.010, 0.021];
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let e = 0;
    for (const b of bursts) if (t >= b) e = Math.max(e, Math.exp(-(t - b) / 0.0045));
    if (t >= 0.03) e = Math.max(e, 0.8 * Math.exp(-(t - 0.03) / 0.085));
    out[i] = bp.tick(rnd.bi()) * e * 2.2;
  }
  return fadeTail(scaleArr(out, 0.8 * vel));
}

/** Metallic hat: six detuned square-ish partials + noise, highpassed. */
export function hat(vel, o = {}, rnd) {
  const decay = o.open ? 0.22 : (o.decay ?? 0.032);
  const n = Math.round((decay * 6 + 0.01) * SR);
  const out = new Float32Array(n);
  const freqs = [205.3, 304.4, 369.6, 522.7, 540, 800].map((x) => x * (o.pitch ?? 1.7));
  const ph = freqs.map(() => rnd());
  const hp = Biquad.make('highpass', 7200, 0.8);
  const hp2 = Biquad.make('highpass', 6000, 0.7);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let m = 0;
    for (let k = 0; k < 6; k++) {
      ph[k] += freqs[k] / SR;
      ph[k] -= Math.floor(ph[k]);
      m += ph[k] < 0.5 ? 1 : -1;
    }
    const v = hp2.tick(hp.tick(m * 0.12 + rnd.bi() * 0.6));
    out[i] = v * Math.exp(-t / decay) * (1 - Math.exp(-t / 0.0005));
  }
  return fadeTail(scaleArr(out, 0.55 * vel));
}

export function shaker(vel, o = {}, rnd) {
  const n = Math.round(0.12 * SR);
  const out = new Float32Array(n);
  const bp = Biquad.make('bandpass', o.freq ?? 6000, 1.1);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const e = Math.min(1, t / 0.012) * Math.exp(-Math.max(0, t - 0.012) / 0.035);
    out[i] = bp.tick(rnd.bi()) * e * 1.6;
  }
  return fadeTail(scaleArr(out, 0.5 * vel));
}

export function tambourine(vel, o = {}, rnd) {
  const a = shaker(vel, { freq: 7500 }, rnd);
  const b = hat(vel, { decay: 0.07, pitch: 2.4 }, rnd);
  const n = Math.max(a.length, b.length);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = (a[i] || 0) * 0.8 + (b[i] || 0) * 0.6;
  return out;
}

export function crash(vel, o = {}, rnd) {
  const n = Math.round(2.4 * SR);
  const out = new Float32Array(n);
  const freqs = [263, 400, 421, 474, 587, 845, 1123, 1530].map((x) => x * 1.9);
  const ph = freqs.map(() => rnd());
  const hp = Biquad.make('highpass', 3500, 0.7);
  const lp = Biquad.make('lowpass', 11000, 0.7);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let m = 0;
    for (let k = 0; k < freqs.length; k++) {
      ph[k] += freqs[k] / SR;
      ph[k] -= Math.floor(ph[k]);
      m += Math.sin(TAU * ph[k] + 2.5 * Math.sin(TAU * ph[(k + 3) % freqs.length]));
    }
    const v = lp.tick(hp.tick(m * 0.08 + rnd.bi() * 0.5));
    out[i] = v * (0.6 * Math.exp(-t / 0.12) + 0.4 * Math.exp(-t / 0.75)) * (1 - Math.exp(-t / 0.001));
  }
  return fadeTail(scaleArr(out, 0.6 * vel));
}

export function woodblock(vel, o = {}, rnd) {
  const f = o.freq ?? 1100;
  const n = Math.round(0.12 * SR);
  const out = new Float32Array(n);
  let p = 0;
  const bp = Biquad.make('bandpass', f * 1.5, 3);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    p += (TAU * f * (1 + 0.15 * Math.exp(-t / 0.004))) / SR;
    out[i] = (Math.sin(p) * Math.exp(-t / (o.decay ?? 0.028)) + bp.tick(rnd.bi()) * 0.4 * Math.exp(-t / 0.004));
  }
  return fadeTail(scaleArr(out, 0.6 * vel));
}

/** Clock tick: tiny resonant click. */
export function tick(vel, o = {}, rnd) {
  const n = Math.round(0.05 * SR);
  const out = new Float32Array(n);
  const r1 = Biquad.make('bandpass', o.freq ?? 3200, 6);
  const r2 = Biquad.make('bandpass', (o.freq ?? 3200) * 1.62, 8);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const x = i < 40 ? rnd.bi() : 0;
    out[i] = (r1.tick(x) + r2.tick(x) * 0.6) * 4 * Math.exp(-t / 0.012);
  }
  return fadeTail(scaleArr(out, 0.6 * vel));
}

export function snap(vel, o = {}, rnd) {
  const n = Math.round(0.1 * SR);
  const out = new Float32Array(n);
  const bp = Biquad.make('bandpass', 2300, 1.6);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    out[i] = bp.tick(rnd.bi()) * 2.5 * Math.exp(-t / 0.018) * (1 - Math.exp(-t / 0.0007));
  }
  return fadeTail(scaleArr(out, 0.7 * vel));
}

export function tom(vel, o = {}, rnd) {
  const f = o.freq ?? 110;
  const n = Math.round(0.6 * SR);
  const out = new Float32Array(n);
  let p = 0;
  const lp = new SVF(1800, 0.7);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    p += (TAU * f * (1 + 0.5 * Math.exp(-t / 0.03))) / SR;
    out[i] = Math.sin(p) * Math.exp(-t / (o.decay ?? 0.25)) + lp.tick(rnd.bi()) * 0.25 * Math.exp(-t / 0.02);
  }
  return fadeTail(scaleArr(out, 0.75 * vel));
}

export function triangleInst(vel, o = {}) {
  const f = o.freq ?? 2900;
  return scaleArr(additive(f, 0.02, vel, [
    { r: 1, a: 1, tau: 0.9 }, { r: 2.76, a: 0.5, tau: 0.6 }, { r: 5.4, a: 0.25, tau: 0.3 },
  ], { attack: 0.0005, release: 1.5, maxLen: 2.5 }), 0.25 * vel);
}

// ---------------------------------------------------------------- utils

export function scaleArr(a, g) {
  for (let i = 0; i < a.length; i++) a[i] *= g;
  return a;
}

function fadeTail(a, n = 256) {
  const m = Math.min(n, a.length);
  for (let i = 0; i < m; i++) a[a.length - 1 - i] *= i / m;
  return a;
}

export const DRUMS = { kick, snare, clap, hat, shaker, tambourine, crash, woodblock, tick, snap, tom, triangle: triangleInst };
export const TONAL = { coldPad, ping, piano, epiano, bell, marimba, musicbox, pluck, pizz, harp, stringsPad, softPad, stringLead, spiccato, brass, flute, clarinet, bassoon, tuba, ocarina, bass, softBass };
export { noiseArr, filterInPlace };
