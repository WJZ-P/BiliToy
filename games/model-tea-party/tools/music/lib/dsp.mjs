// Core DSP building blocks: buffers, filters, effects, loudness metering, WAV I/O.
// Everything is plain JS on Float32Array/Float64Array; no dependencies.

export const SR = 44100;
export const TAU = Math.PI * 2;

/** Deterministic PRNG (mulberry32) so every render is bit-identical. */
export function makeRng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.range = (lo, hi) => lo + (hi - lo) * next();
  next.bi = () => next() * 2 - 1;
  return next;
}

export class Stereo {
  constructor(n) {
    this.n = n;
    this.L = new Float32Array(n);
    this.R = new Float32Array(n);
  }
}

export const dbToGain = (db) => Math.pow(10, db / 20);
export const gainToDb = (g) => 20 * Math.log10(Math.max(g, 1e-12));
export const midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);

/** Equal-power pan gains, pan in [-1, 1]. */
export function panGains(pan) {
  const a = ((Math.max(-1, Math.min(1, pan)) + 1) * Math.PI) / 4;
  return [Math.cos(a), Math.sin(a)];
}

/** Add a mono signal into a stereo buffer at sample offset with pan and gain. */
export function addMono(out, start, mono, pan = 0, gain = 1) {
  const [gl, gr] = panGains(pan);
  const n = Math.min(mono.length, out.n - start);
  for (let i = Math.max(0, -start); i < n; i++) {
    const v = mono[i] * gain;
    out.L[start + i] += v * gl;
    out.R[start + i] += v * gr;
  }
}

/** Add a stereo {L,R} signal into a stereo buffer. */
export function addStereo(out, start, sig, gain = 1, pan = 0) {
  const [gl, gr] = panGains(pan);
  const kl = gl * Math.SQRT2;
  const kr = gr * Math.SQRT2;
  const n = Math.min(sig.L.length, out.n - start);
  for (let i = Math.max(0, -start); i < n; i++) {
    out.L[start + i] += sig.L[i] * gain * kl;
    out.R[start + i] += sig.R[i] * gain * kr;
  }
}

/** Topology-preserving-transform state variable filter (stable under modulation). */
export class SVF {
  constructor(fc = 1000, q = 0.707) {
    this.ic1 = 0;
    this.ic2 = 0;
    this.lp = 0;
    this.bp = 0;
    this.hp = 0;
    this.set(fc, q);
  }
  set(fc, q = this.q) {
    this.q = q;
    const g = Math.tan((Math.PI * Math.min(Math.max(fc, 10), SR * 0.45)) / SR);
    this.k = 1 / q;
    this.a1 = 1 / (1 + g * (g + this.k));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
  }
  tick(v0) {
    const v3 = v0 - this.ic2;
    const v1 = this.a1 * this.ic1 + this.a2 * v3;
    const v2 = this.ic2 + this.a2 * this.ic1 + this.a3 * v3;
    this.ic1 = 2 * v1 - this.ic1;
    this.ic2 = 2 * v2 - this.ic2;
    this.lp = v2;
    this.bp = v1;
    this.hp = v0 - this.k * v1 - v2;
    return v2;
  }
}

/** RBJ biquad. */
export class Biquad {
  constructor(b0, b1, b2, a1, a2) {
    Object.assign(this, { b0, b1, b2, a1, a2 });
    this.x1 = this.x2 = this.y1 = this.y2 = 0;
  }
  static make(type, fc, q = 0.707, gainDb = 0) {
    const w = (TAU * fc) / SR;
    const cw = Math.cos(w);
    const sw = Math.sin(w);
    const alpha = sw / (2 * q);
    const A = Math.pow(10, gainDb / 40);
    let b0, b1, b2, a0, a1, a2;
    switch (type) {
      case 'lowpass':
        b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = (1 - cw) / 2; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha; break;
      case 'highpass':
        b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = (1 + cw) / 2; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha; break;
      case 'bandpass':
        b0 = alpha; b1 = 0; b2 = -alpha; a0 = 1 + alpha; a1 = -2 * cw; a2 = 1 - alpha; break;
      case 'peak':
        b0 = 1 + alpha * A; b1 = -2 * cw; b2 = 1 - alpha * A; a0 = 1 + alpha / A; a1 = -2 * cw; a2 = 1 - alpha / A; break;
      case 'lowshelf': {
        const s = 2 * Math.sqrt(A) * alpha;
        b0 = A * (A + 1 - (A - 1) * cw + s); b1 = 2 * A * (A - 1 - (A + 1) * cw); b2 = A * (A + 1 - (A - 1) * cw - s);
        a0 = A + 1 + (A - 1) * cw + s; a1 = -2 * (A - 1 + (A + 1) * cw); a2 = A + 1 + (A - 1) * cw - s; break;
      }
      case 'highshelf': {
        const s = 2 * Math.sqrt(A) * alpha;
        b0 = A * (A + 1 + (A - 1) * cw + s); b1 = -2 * A * (A - 1 + (A + 1) * cw); b2 = A * (A + 1 + (A - 1) * cw - s);
        a0 = A + 1 - (A - 1) * cw + s; a1 = 2 * (A - 1 - (A + 1) * cw); a2 = A + 1 - (A - 1) * cw - s; break;
      }
      default: throw new Error('biquad type ' + type);
    }
    return new Biquad(b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0);
  }
  tick(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x;
    this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

/** Run a filter over a mono array in place. */
export function filterInPlace(arr, filt) {
  for (let i = 0; i < arr.length; i++) arr[i] = filt.tick(arr[i]);
  return arr;
}

// ---------------------------------------------------------------- polyBLEP saw
export function polyBlep(t, dt) {
  if (t < dt) { const x = t / dt; return x + x - x * x - 1; }
  if (t > 1 - dt) { const x = (t - 1) / dt; return x * x + x + x + 1; }
  return 0;
}

// ---------------------------------------------------------------- effects
// Every effect exposes run(inL, inR, outL, outR) and keeps internal state, so it can be
// run twice over a loop (see runPeriodic) to make its output exactly periodic.

class Comb {
  constructor(n) { this.buf = new Float64Array(n); this.i = 0; this.store = 0; }
  tick(x, fb, damp) {
    const y = this.buf[this.i];
    this.store = y * (1 - damp) + this.store * damp;
    this.buf[this.i] = x + this.store * fb;
    if (++this.i >= this.buf.length) this.i = 0;
    return y;
  }
}
class Allpass {
  constructor(n) { this.buf = new Float64Array(n); this.i = 0; }
  tick(x) {
    const b = this.buf[this.i];
    this.buf[this.i] = x + b * 0.5;
    if (++this.i >= this.buf.length) this.i = 0;
    return b - x;
  }
}

/** Freeverb-style stereo reverb. Output is wet only. */
export class Reverb {
  constructor({ room = 0.82, damp = 0.35, width = 1, predelay = 0.018, lowcut = 180, highcut = 9000 } = {}) {
    const combs = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
    const aps = [556, 441, 341, 225];
    const spread = 23;
    this.cL = combs.map((n) => new Comb(n));
    this.cR = combs.map((n) => new Comb(n + spread));
    this.aL = aps.map((n) => new Allpass(n));
    this.aR = aps.map((n) => new Allpass(n + spread));
    this.fb = room * 0.28 + 0.7;
    this.damp = damp * 0.4;
    this.w1 = width / 2 + 0.5;
    this.w2 = (1 - width) / 2;
    this.pd = new Float64Array(Math.max(1, Math.round(predelay * SR)));
    this.pdi = 0;
    this.hp = Biquad.make('highpass', lowcut, 0.6);
    this.lp = Biquad.make('lowpass', highcut, 0.6);
  }
  run(inL, inR, outL, outR) {
    for (let i = 0; i < inL.length; i++) {
      let x = (inL[i] + inR[i]) * 0.5;
      const d = this.pd[this.pdi];
      this.pd[this.pdi] = x;
      if (++this.pdi >= this.pd.length) this.pdi = 0;
      x = this.lp.tick(this.hp.tick(d)) * 0.03;
      let l = 0, r = 0;
      for (let c = 0; c < 8; c++) {
        l += this.cL[c].tick(x, this.fb, this.damp);
        r += this.cR[c].tick(x, this.fb, this.damp);
      }
      for (let a = 0; a < 4; a++) { l = this.aL[a].tick(l); r = this.aR[a].tick(r); }
      outL[i] = (l * this.w1 + r * this.w2) * 3;
      outR[i] = (r * this.w1 + l * this.w2) * 3;
    }
  }
}

/** Ping-pong delay with filtered feedback. Output is wet only. */
export class PingPong {
  constructor({ time = 0.375, feedback = 0.35, highcut = 4500, lowcut = 300 } = {}) {
    this.n = Math.max(1, Math.round(time * SR));
    this.bL = new Float64Array(this.n);
    this.bR = new Float64Array(this.n);
    this.i = 0;
    this.fb = feedback;
    this.lp = Biquad.make('lowpass', highcut, 0.6);
    this.hp = Biquad.make('highpass', lowcut, 0.6);
  }
  run(inL, inR, outL, outR) {
    for (let i = 0; i < inL.length; i++) {
      const dl = this.bL[this.i];
      const dr = this.bR[this.i];
      const x = this.hp.tick(this.lp.tick((inL[i] + inR[i]) * 0.5));
      this.bL[this.i] = x + dr * this.fb;
      this.bR[this.i] = dl * this.fb;
      if (++this.i >= this.n) this.i = 0;
      outL[i] = dl;
      outR[i] = dr;
    }
  }
}

/** Stereo-linked RMS compressor (gentle glue). */
export class Compressor {
  constructor({ threshold = -16, ratio = 2, attack = 0.01, release = 0.15, rms = 0.03, knee = 6 } = {}) {
    Object.assign(this, { threshold, ratio, knee });
    this.aAtt = Math.exp(-1 / (attack * SR));
    this.aRel = Math.exp(-1 / (release * SR));
    this.aRms = Math.exp(-1 / (rms * SR));
    this.ms = 0;
    this.gr = 0;
  }
  gainDb(levelDb) {
    const over = levelDb - this.threshold;
    const k = this.knee / 2;
    if (over <= -k) return 0;
    if (over >= k) return -over * (1 - 1 / this.ratio);
    const x = over + k;
    return (-(1 - 1 / this.ratio) * x * x) / (2 * this.knee);
  }
  run(inL, inR, outL, outR) {
    for (let i = 0; i < inL.length; i++) {
      const l = inL[i], r = inR[i];
      const p = Math.max(l * l, r * r);
      this.ms = this.aRms * this.ms + (1 - this.aRms) * p;
      const lvl = 10 * Math.log10(this.ms + 1e-12) + 3; // +3 dB: RMS of sine -> peak-ish
      const target = this.gainDb(lvl);
      const a = target < this.gr ? this.aAtt : this.aRel;
      this.gr = a * this.gr + (1 - a) * target;
      const g = Math.pow(10, this.gr / 20);
      outL[i] = l * g;
      outR[i] = r * g;
    }
  }
}

/** Simple stereo biquad chain as an effect. */
export class EQ {
  constructor(specs) {
    this.l = specs.map((s) => Biquad.make(...s));
    this.r = specs.map((s) => Biquad.make(...s));
  }
  run(inL, inR, outL, outR) {
    for (let i = 0; i < inL.length; i++) {
      let l = inL[i], r = inR[i];
      for (let k = 0; k < this.l.length; k++) { l = this.l[k].tick(l); r = this.r[k].tick(r); }
      outL[i] = l;
      outR[i] = r;
    }
  }
}

/**
 * Process a loop through a stateful effect so the output is exactly periodic:
 * run once to warm the state up with the loop's own end, then run again for real.
 */
export function runPeriodic(fx, sig, passes = 2) {
  const out = new Stereo(sig.n);
  for (let p = 0; p < passes; p++) fx.run(sig.L, sig.R, out.L, out.R);
  return out;
}

/** Run an effect on a one-shot signal (not periodic). */
export function runOnce(fx, sig) {
  const out = new Stereo(sig.n);
  fx.run(sig.L, sig.R, out.L, out.R);
  return out;
}

/** Memoryless soft limiter: linear below `knee`, tanh-shaped up to `ceiling`. */
export function softLimit(sig, ceiling = 0.89, knee = 0.7) {
  const t = knee * ceiling;
  const span = ceiling - t;
  for (const ch of [sig.L, sig.R]) {
    for (let i = 0; i < ch.length; i++) {
      const x = ch[i];
      const a = Math.abs(x);
      if (a > t) ch[i] = Math.sign(x) * (t + span * Math.tanh((a - t) / span));
    }
  }
  return sig;
}

export function scale(sig, g) {
  for (let i = 0; i < sig.n; i++) { sig.L[i] *= g; sig.R[i] *= g; }
  return sig;
}

export function peak(sig) {
  let p = 0;
  for (let i = 0; i < sig.n; i++) p = Math.max(p, Math.abs(sig.L[i]), Math.abs(sig.R[i]));
  return p;
}

// ---------------------------------------------------------------- loudness (ITU-R BS.1770-4)
function kWeightFilters() {
  // Coefficients recomputed for the actual sample rate (same derivation as libebur128).
  let f0 = 1681.974450955533, G = 3.999843853973347, Q = 0.7071752369554196;
  let K = Math.tan((Math.PI * f0) / SR);
  const Vh = Math.pow(10, G / 20);
  const Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q + K * K;
  const shelf = new Biquad(
    (Vh + (Vb * K) / Q + K * K) / a0, (2 * (K * K - Vh)) / a0, (Vh - (Vb * K) / Q + K * K) / a0,
    (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0,
  );
  f0 = 38.13547087602444; Q = 0.5003270373238773;
  K = Math.tan((Math.PI * f0) / SR);
  a0 = 1 + K / Q + K * K;
  const hp = new Biquad(1, -2, 1, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0);
  return [shelf, hp];
}

/** Integrated loudness in LUFS (gated). If periodic, filters are pre-warmed with the loop. */
export function lufs(sig, periodic = false) {
  const fl = kWeightFilters();
  const fr = kWeightFilters();
  const yl = new Float64Array(sig.n);
  const yr = new Float64Array(sig.n);
  for (let p = 0; p < (periodic ? 2 : 1); p++) {
    for (let i = 0; i < sig.n; i++) {
      yl[i] = fl[1].tick(fl[0].tick(sig.L[i]));
      yr[i] = fr[1].tick(fr[0].tick(sig.R[i]));
    }
  }
  const block = Math.round(0.4 * SR);
  const step = Math.round(0.1 * SR);
  const z = [];
  for (let s = 0; s + block <= sig.n; s += step) {
    let acc = 0;
    for (let i = s; i < s + block; i++) acc += yl[i] * yl[i] + yr[i] * yr[i];
    z.push(acc / block);
  }
  const L = (v) => -0.691 + 10 * Math.log10(v);
  const abs = z.filter((v) => L(v) > -70);
  if (!abs.length) return -Infinity;
  const relGate = L(abs.reduce((a, b) => a + b, 0) / abs.length) - 10;
  const rel = abs.filter((v) => L(v) > relGate);
  return L(rel.reduce((a, b) => a + b, 0) / rel.length);
}

// ---------------------------------------------------------------- WAV
/** Write a 32-bit float stereo WAV. */
export function wavBytes(sig) {
  const n = sig.n;
  const dataBytes = n * 8;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(3, 20); // IEEE float
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 8, 28);
  buf.writeUInt16LE(8, 32);
  buf.writeUInt16LE(32, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);
  let o = 44;
  for (let i = 0; i < n; i++) {
    buf.writeFloatLE(sig.L[i], o); o += 4;
    buf.writeFloatLE(sig.R[i], o); o += 4;
  }
  return buf;
}

/** Convert interleaved f32le PCM bytes (from ffmpeg) into a Stereo. */
export function stereoFromF32le(bytes) {
  const n = Math.floor(bytes.length / 8);
  const s = new Stereo(n);
  for (let i = 0; i < n; i++) {
    s.L[i] = bytes.readFloatLE(i * 8);
    s.R[i] = bytes.readFloatLE(i * 8 + 4);
  }
  return s;
}
