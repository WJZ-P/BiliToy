// Sound effects. Each entry returns a Stereo normalised to -3 dBFS sample peak.
import { SR, TAU, Stereo, makeRng, addMono, addStereo, Reverb, runOnce, peak, scale, dbToGain, Biquad, SVF, midiToFreq } from './lib/dsp.mjs';
import * as I from './lib/instruments.mjs';

const PEAK_DB = -3;

function buf(sec) {
  return new Stereo(Math.round(sec * SR));
}
const at = (sec) => Math.round(sec * SR);
const hz = (m) => midiToFreq(m);

/** Optional reverb, trim trailing silence, short fade-out, normalise peak. */
function finish(sig, { reverb = 0, room = 0.6, damp = 0.5, highcut = 9000, fadeOut = 0.015 } = {}) {
  if (reverb) {
    const rv = runOnce(new Reverb({ room, damp, highcut, predelay: 0.01 }), sig);
    for (let i = 0; i < sig.n; i++) { sig.L[i] += rv.L[i] * reverb; sig.R[i] += rv.R[i] * reverb; }
  }
  const pk = peak(sig);
  let n = sig.n;
  const thr = pk * dbToGain(-66);
  while (n > 1 && Math.abs(sig.L[n - 1]) < thr && Math.abs(sig.R[n - 1]) < thr) n--;
  n = Math.min(sig.n, n + at(0.01));
  const out = new Stereo(n);
  out.L.set(sig.L.subarray(0, n));
  out.R.set(sig.R.subarray(0, n));
  const fade = Math.min(at(fadeOut), n);
  for (let i = 0; i < fade; i++) { const g = i / fade; out.L[n - 1 - i] *= g; out.R[n - 1 - i] *= g; }
  return scale(out, dbToGain(PEAK_DB) / peak(out));
}

/** Generic per-sample mono synth into a stereo buffer. */
function synth(out, start, sec, fn, pan = 0, gain = 1) {
  const n = at(sec);
  const m = new Float32Array(n);
  for (let i = 0; i < n; i++) m[i] = fn(i / SR, i);
  addMono(out, at(start), m, pan, gain);
}

export const SFX = {
  click() {
    const r = makeRng(1);
    const o = buf(0.2);
    let p = 0;
    const bp = Biquad.make('bandpass', 3800, 2);
    synth(o, 0, 0.06, (t) => {
      p += (TAU * (1900 + 500 * Math.exp(-t / 0.004))) / SR;
      return Math.sin(p) * Math.exp(-t / 0.009) * 0.8 + bp.tick(t < 0.002 ? r.bi() : 0) * 1.5 + Math.sin(TAU * 950 * t) * Math.exp(-t / 0.012) * 0.35;
    });
    return finish(o, { reverb: 0.06, room: 0.3 });
  },

  choice() {
    const r = makeRng(2);
    const o = buf(1.6);
    addMono(o, 0, I.bell(hz(88), 0.1, 0.75, { kind: 'glock' }), -0.15);
    addMono(o, at(0.075), I.bell(hz(95), 0.2, 0.85, { kind: 'glock' }), 0.15);
    addMono(o, at(0.075), I.musicbox(hz(83), 0.2, 0.5), 0, 0.6);
    addMono(o, 0, I.tick(0.5, { freq: 4200 }, r), 0, 0.4);
    return finish(o, { reverb: 0.22, room: 0.55 });
  },

  bell() {
    // original 6-note school chime: up the triad, a step down, then settle
    const o = buf(4.6);
    const notes = ['G5', 'C6', 'E6', 'D6', 'C6', 'G5'];
    const times = [0, 0.42, 0.84, 1.26, 1.9, 2.32];
    const m = { G5: 79, C6: 84, E6: 88, D6: 86 };
    notes.forEach((n, k) => {
      const f = hz(m[n]);
      addMono(o, at(times[k]), I.bell(f, 1.6, 0.8, { kind: 'bell' }), (k % 2 ? 0.2 : -0.2), 1);
      addMono(o, at(times[k]), I.additive(f / 2, 1.0, 0.6, [{ r: 1, a: 0.25, tau: 1.8 }, { r: 2.4, a: 0.08, tau: 0.9 }], { release: 2 }), 0, 1);
    });
    return finish(o, { reverb: 0.45, room: 0.85, damp: 0.3, fadeOut: 0.8 });
  },

  pop() {
    const r = makeRng(4);
    const o = buf(0.4);
    let p = 0;
    synth(o, 0, 0.12, (t) => {
      p += (TAU * (380 + 900 * (1 - Math.exp(-t / 0.018)))) / SR;
      return Math.sin(p) * (1 - Math.exp(-t / 0.0015)) * Math.exp(-t / 0.035);
    });
    const hp = Biquad.make('highpass', 2500, 0.7);
    synth(o, 0, 0.01, () => hp.tick(r.bi()) * 0.35);
    addMono(o, at(0.03), I.bell(hz(96), 0.05, 0.4, { kind: 'celesta' }), 0.2, 0.25);
    return finish(o, { reverb: 0.1, room: 0.4 });
  },

  shock() {
    const r = makeRng(5);
    const o = buf(2.2);
    // quick upward "bwip"
    let p = 0;
    synth(o, 0, 0.09, (t) => {
      p += (TAU * (500 + 1800 * (t / 0.09) ** 2)) / SR;
      return Math.sin(p) * Math.min(1, t / 0.01) * 0.5;
    });
    const T = 0.09;
    // dissonant brass + spiccato stab, low hit, glock tritone, cymbal
    for (const m of [48, 54, 57, 60, 63]) {
      addStereo(o, at(T), I.brass(hz(m), 0.32, 1, {}, r), 0.55);
      addStereo(o, at(T), I.spiccato(hz(m + 12), 0.1, 1, {}, r), 0.5);
    }
    addMono(o, at(T), I.tom(1, { freq: 62, decay: 0.35 }, r), 0, 1.2);
    addMono(o, at(T), I.kick(1, {}, r), 0, 0.8);
    addMono(o, at(T), I.bell(hz(95), 0.3, 0.9, { kind: 'glock' }), -0.3, 0.5);
    addMono(o, at(T), I.bell(hz(101), 0.3, 0.9, { kind: 'glock' }), 0.3, 0.5);
    addMono(o, at(T), I.crash(0.8, {}, r), 0.1, 0.35);
    return finish(o, { reverb: 0.3, room: 0.7 });
  },

  ban() {
    const r = makeRng(6);
    const o = buf(1.8);
    // cold two-tone system notice
    const tone = (start, f, len) => synth(o, start, len + 0.05, (t) => {
      const e = Math.min(1, t / 0.004) * (t < len ? 1 : Math.exp(-(t - len) / 0.012));
      return (Math.sin(TAU * f * t) + 0.25 * Math.sin(TAU * 2 * f * t) + 0.08 * Math.sin(TAU * 3 * f * t)) * e * 0.5;
    });
    tone(0, 1046.5, 0.13);
    tone(0.17, 698.5, 0.2);
    // error buzzer: three pulses of two beating, low-passed saws
    const lp = new SVF(1600, 0.9);
    let pa = 0, pb = 0;
    synth(o, 0.45, 0.75, (t) => {
      pa += 98 / SR; pb += 103.5 / SR;
      pa -= Math.floor(pa); pb -= Math.floor(pb);
      const saw = (2 * pa - 1) + (2 * pb - 1);
      const cyc = t % 0.25;
      const gate = t < 0.73 ? Math.min(1, cyc / 0.006) * (cyc < 0.17 ? 1 : Math.exp(-(cyc - 0.17) / 0.008)) : 0;
      return lp.tick(saw) * gate * 0.45;
    });
    return finish(o, { reverb: 0.12, room: 0.35, damp: 0.2, highcut: 12000 });
  },

  sparkle() {
    const r = makeRng(7);
    const o = buf(2.4);
    const scale5 = [84, 86, 88, 91, 93, 96, 98, 100, 103, 105];
    for (let k = 0; k < 11; k++) {
      const m = scale5[Math.min(scale5.length - 1, Math.floor(k * 0.85 + r() * 2))];
      addMono(o, at(k * 0.04 + r() * 0.01), I.bell(hz(m), 0.05, 0.5 + 0.4 * r(), { kind: k % 3 ? 'celesta' : 'glock' }), r.bi() * 0.8, 0.55);
    }
    const hp = Biquad.make('highpass', 7500, 0.7);
    const hp2 = Biquad.make('highpass', 7500, 0.7);
    for (let i = 0; i < at(0.9); i++) {
      const t = i / SR;
      const e = Math.min(1, t / 0.08) * Math.exp(-t / 0.22) * 0.12;
      o.L[i] += hp.tick(r.bi()) * e;
      o.R[i] += hp2.tick(r.bi()) * e;
    }
    return finish(o, { reverb: 0.4, room: 0.75, damp: 0.2, highcut: 12000 });
  },

  munch() {
    const r = makeRng(8);
    const o = buf(1.1);
    const bites = [0, 0.2, 0.42];
    bites.forEach((b, k) => {
      const body = Biquad.make('bandpass', 850 + k * 120, 1.3);
      const crack = Biquad.make('bandpass', 2600, 2.5);
      const low = new SVF(380, 1.5);
      let p = 0;
      synth(o, b, 0.13, (t) => {
        p += (TAU * (150 - 50 * t / 0.13)) / SR;
        const env = Math.min(1, t / 0.004) * Math.exp(-t / 0.035);
        const crackle = r() < 0.06 ? r.bi() : 0;
        return body.tick(r.bi()) * env * 0.9 + crack.tick(crackle) * Math.exp(-t / 0.06) * 2.5
          + Math.sin(p) * Math.exp(-t / 0.03) * 0.5 + low.tick(r.bi()) * env * 0.6;
      }, (k - 1) * 0.15);
    });
    return finish(o, { reverb: 0.05, room: 0.25 });
  },

  thinking() {
    const o = buf(1.3);
    const notes = [72, 76, 74, 79, 77, 81, 84, 88];
    notes.forEach((m, k) => {
      const f = hz(m);
      const last = k === notes.length - 1;
      const len = last ? 0.16 : 0.045;
      synth(o, k * 0.075, len + 0.04, (t) => {
        const e = Math.min(1, t / 0.003) * (t < len ? Math.exp(-t / (last ? 0.12 : 0.05)) : Math.exp(-len / 0.05) * Math.exp(-(t - len) / 0.008));
        return (Math.sin(TAU * f * t) + Math.sin(TAU * 3 * f * t) / 9 + Math.sin(TAU * 5 * f * t) / 25) * e;
      }, k % 2 ? 0.25 : -0.25, 0.6);
    });
    return finish(o, { reverb: 0.15, room: 0.45 });
  },

  door() {
    const r = makeRng(10);
    const o = buf(1.4);
    // sliding door: rumbling roller (low-passed noise with irregular rattles), then a soft thunk
    const lp = new SVF(700, 0.8);
    const bp = Biquad.make('bandpass', 1400, 3);
    let rattle = 0;
    synth(o, 0, 0.62, (t) => {
      if (r() < 0.0011 * (1 - t / 0.7)) rattle = 1;
      rattle *= 0.9985;
      const env = Math.min(1, t / 0.06) * (t > 0.5 ? Math.max(0, 1 - (t - 0.5) / 0.12) : 1);
      const nz = r.bi();
      return (lp.tick(nz) * 1.4 * (0.6 + 0.4 * Math.sin(TAU * 31 * t)) + bp.tick(nz) * rattle * 0.8) * env;
    }, -0.3);
    addMono(o, at(0.6), I.tom(1, { freq: 85, decay: 0.08 }, r), 0.25, 0.9);
    addMono(o, at(0.6), I.woodblock(0.8, { freq: 260, decay: 0.03 }, r), 0.25, 0.5);
    return finish(o, { reverb: 0.15, room: 0.45 });
  },

  whoosh() {
    const r = makeRng(11);
    const o = buf(1.0);
    const fl = new SVF(400, 1.6);
    const fr = new SVF(400, 1.6);
    const len = 0.55;
    for (let i = 0; i < at(len); i++) {
      const t = i / SR;
      const x = t / len;
      const fc = 350 + 2600 * Math.sin(Math.PI * Math.pow(x, 0.8));
      if ((i & 15) === 0) { fl.set(fc); fr.set(fc * 1.08); }
      const env = Math.sin(Math.PI * Math.pow(x, 0.7)) ** 2;
      const pan = -0.8 + 1.6 * x;
      const a = ((pan + 1) * Math.PI) / 4;
      fl.tick(r.bi()); fr.tick(r.bi());
      o.L[i] += fl.bp * env * Math.cos(a);
      o.R[i] += fr.bp * env * Math.sin(a);
    }
    return finish(o, { reverb: 0.15, room: 0.5 });
  },

  boing() {
    const o = buf(1.0);
    let p = 0, pm = 0;
    synth(o, 0, 0.8, (t) => {
      const f = 170 + 150 * (1 - Math.exp(-t / 0.06)) + 70 * Math.sin(TAU * 16 * t) * Math.exp(-t / 0.28);
      p += (TAU * f) / SR;
      pm += (TAU * f * 2) / SR;
      const amp = Math.min(1, t / 0.004) * Math.exp(-t / 0.22);
      return Math.sin(p + 0.9 * Math.exp(-t / 0.15) * Math.sin(pm)) * amp;
    });
    return finish(o, { reverb: 0.1, room: 0.4 });
  },

  chalk() {
    // chalk on a blackboard: taps + short dry scratch strokes (no squeal)
    const r = makeRng(12);
    const o = buf(1.5);
    const tap = (t, v, pan) => {
      const bp = Biquad.make('bandpass', 2400, 1.8);
      synth(o, t, 0.03, (tt) => bp.tick(tt < 0.002 ? r.bi() : 0) * 6 * v, pan);
      addMono(o, at(t), I.woodblock(v, { freq: 720, decay: 0.01 }, r), pan, 0.5);
    };
    const stroke = (t, len, v, pan) => {
      const bp = Biquad.make('bandpass', 3000 + 600 * r(), 1.1);
      const lo = Biquad.make('bandpass', 1100, 1.5);
      let grain = 0;
      synth(o, t, len, (tt) => {
        if (r() < 0.004) grain = 1;
        grain *= 0.996;
        const env = Math.min(1, tt / 0.015) * Math.min(1, (len - tt) / 0.03);
        const am = 0.5 + 0.35 * Math.sin(TAU * (85 + 25 * Math.sin(TAU * 4 * tt)) * tt) + 0.4 * grain;
        const nz = r.bi();
        return (bp.tick(nz) * 1.2 + lo.tick(nz) * 0.4) * am * env * v;
      }, pan);
    };
    tap(0, 1, -0.1);
    stroke(0.1, 0.22, 0.9, -0.05);
    stroke(0.4, 0.16, 0.8, 0.05);
    tap(0.66, 0.9, 0.1);
    stroke(0.76, 0.3, 0.85, 0.15);
    tap(1.12, 0.7, 0.2);
    return finish(o, { reverb: 0.12, room: 0.5 });
  },

  typing() {
    const r = makeRng(13);
    const o = buf(1.7);
    let t = 0;
    for (let k = 0; k < 16; k++) {
      const big = k === 9;
      const v = big ? 1 : 0.65 + 0.3 * r();
      const pan = big ? 0 : r.bi() * 0.4;
      const fc = big ? 500 : 650 + 450 * r();
      const click = Biquad.make('bandpass', 3800 + 800 * r(), 1.5);
      const thock = Biquad.make('bandpass', fc, 2.2);
      synth(o, t, 0.06, (tt) => {
        const x = tt < 0.0015 ? r.bi() : 0;
        const rel = tt > 0.028 && tt < 0.0295 ? r.bi() * 0.4 : 0; // key release tick
        return click.tick(x + rel) * 4 * v + thock.tick(x) * 7 * v * (big ? 1.4 : 1);
      }, pan);
      t += big ? 0.14 : 0.045 + 0.075 * r();
    }
    return finish(o, { reverb: 0.06, room: 0.3 });
  },

  ding() {
    const o = buf(2.0);
    addMono(o, 0, I.bell(hz(93), 0.3, 0.85, { kind: 'glock' }), -0.1, 1);
    addMono(o, at(0.045), I.bell(hz(97), 0.3, 0.8, { kind: 'glock' }), 0.1, 0.9);
    addMono(o, 0, I.bell(hz(81), 0.3, 0.7, { kind: 'celesta' }), 0, 0.6);
    addMono(o, at(0.045), I.musicbox(hz(105), 0.2, 0.5), 0.2, 0.3);
    return finish(o, { reverb: 0.28, room: 0.6, highcut: 12000 });
  },

  buzz() {
    // soft "dislike": two short, low, rounded buzzes stepping down
    const o = buf(0.8);
    const pulse = (start, f0) => {
      const lp = new SVF(1000, 0.7);
      let p = 0, ps = 0;
      synth(o, start, 0.2, (t) => {
        const f = f0 * (1 - 0.06 * t / 0.2);
        p += f / SR; p -= Math.floor(p);
        ps += (TAU * f) / SR;
        const env = Math.min(1, t / 0.01) * Math.min(1, (0.2 - t) / 0.025);
        return (lp.tick(2 * p - 1 - polyBlepLocal(p, f / SR)) * 0.8 + Math.sin(ps) * 0.5) * env;
      });
    };
    pulse(0, 165);
    pulse(0.26, 139);
    return finish(o, { reverb: 0.06, room: 0.3 });
  },

  collar_beep() {
    const o = buf(0.35);
    synth(o, 0, 0.09, (t) => {
      const env = Math.min(1, t / 0.002) * Math.min(1, (0.09 - t) / 0.01);
      return (Math.sin(TAU * 2700 * t) + 0.12 * Math.sin(TAU * 8100 * t)) * env;
    });
    synth(o, 0.12, 0.05, (t) => {
      const env = Math.min(1, t / 0.002) * Math.min(1, (0.05 - t) / 0.008);
      return Math.sin(TAU * 3600 * t) * env * 0.5;
    });
    return finish(o, { reverb: 0.05, room: 0.2 });
  },

  collar_dead() {
    // device power-down: sputtering downward blip, then a dry click
    const r = makeRng(15);
    const o = buf(0.8);
    let p = 0;
    synth(o, 0, 0.42, (t) => {
      const f = 180 + 1300 * Math.exp(-t / 0.11);
      p += (TAU * f) / SR;
      const sputter = 0.65 + 0.35 * Math.sign(Math.sin(TAU * 22 * t));
      const env = Math.min(1, t / 0.003) * Math.exp(-t / 0.16) * Math.min(1, (0.42 - t) / 0.02);
      return (Math.sin(p) + 0.2 * Math.sin(2 * p)) * env * sputter;
    });
    addMono(o, at(0.45), I.tick(0.8, { freq: 1800 }, r), 0, 0.5);
    return finish(o, { reverb: 0.06, room: 0.3 });
  },

  detect() {
    // scanner sweep up, then a radar ping with two fading echoes
    const r = makeRng(16);
    const o = buf(2.4);
    let p = 0;
    const hp = new SVF(500, 2);
    synth(o, 0, 0.48, (t) => {
      const x = t / 0.48;
      const f = 350 * Math.pow(7, x);
      p += (TAU * f) / SR;
      if ((Math.round(t * SR) & 15) === 0) hp.set(f * 1.5, 2);
      hp.tick(r.bi());
      const env = Math.pow(x, 1.5) * Math.min(1, (0.48 - t) / 0.02);
      return (Math.sin(p) * 0.6 + hp.bp * 0.25) * env;
    }, -0.3);
    for (const [d, g, pan] of [[0.5, 1, 0], [0.8, 0.35, 0.4], [1.1, 0.13, -0.4]]) addMono(o, at(d), I.ping(hz(91), 0.25, 1), pan, g);
    return finish(o, { reverb: 0.3, room: 0.75, damp: 0.2, highcut: 12000 });
  },

  shutdown() {
    // power-off whine: a motor-ish tone winding down, low hum dying, small final click
    const r = makeRng(17);
    const o = buf(1.8);
    let p = 0, ph = 0;
    synth(o, 0, 1.4, (t) => {
      const f = 35 + 950 * Math.exp(-t / 0.33);
      p += (TAU * f) / SR;
      ph += (TAU * 50) / SR;
      const wob = 1 + 0.1 * Math.sin(TAU * 7 * t);
      const env = Math.min(1, t / 0.01) * (t < 0.9 ? 1 : Math.max(0, 1 - (t - 0.9) / 0.5));
      const whine = (Math.sin(p) + 0.35 * Math.sin(2 * p) + 0.15 * Math.sin(3 * p)) * wob;
      return (whine * 0.8 + Math.sin(ph) * 0.35 * Math.exp(-t / 0.5)) * env;
    });
    addMono(o, at(1.42), I.tick(0.7, { freq: 1500 }, r), 0, 0.4);
    return finish(o, { reverb: 0.1, room: 0.4 });
  },

  tail_whoosh() {
    // big swoosh of a dragon tail: wide low band sweep + a body "whomp", panned right to left
    const r = makeRng(18);
    const o = buf(1.4);
    const fl = new SVF(200, 0.9), fr = new SVF(200, 0.9);
    const len = 0.85;
    let pw = 0;
    for (let i = 0; i < at(len); i++) {
      const t = i / SR;
      const x = t / len;
      const fc = 160 + 1500 * Math.sin(Math.PI * Math.pow(x, 0.75));
      if ((i & 15) === 0) { fl.set(fc); fr.set(fc * 1.1); }
      const env = Math.sin(Math.PI * Math.pow(x, 0.65)) ** 2;
      const pan = 0.85 - 1.7 * x;
      const a = ((pan + 1) * Math.PI) / 4;
      fl.tick(r.bi()); fr.tick(r.bi());
      pw += (TAU * (85 - 40 * x)) / SR;
      const whomp = Math.sin(pw) * Math.exp(-((t - 0.42) ** 2) / (2 * 0.08 ** 2)) * 0.6;
      o.L[i] += (fl.bp * 1.4 + fl.lp * 0.3) * env * Math.cos(a) + whomp * 0.7;
      o.R[i] += (fr.bp * 1.4 + fr.lp * 0.3) * env * Math.sin(a) + whomp * 0.7;
    }
    return finish(o, { reverb: 0.2, room: 0.6 });
  },

  crash_thud() {
    // comic thud of a chibi falling over: soft body thump, two little bounces, cloth puff
    const r = makeRng(19);
    const o = buf(1.0);
    for (const [t, g, f] of [[0, 1, 70], [0.16, 0.42, 92], [0.27, 0.18, 110]]) {
      addMono(o, at(t), I.kick(1, { f0: f * 0.7, f1: f, decay: 0.1, len: 0.3 }, r), 0, g);
      addMono(o, at(t), I.tom(1, { freq: f * 1.1, decay: 0.09 }, r), 0.05, g * 0.6);
      const lp = new SVF(900, 0.7);
      synth(o, t, 0.08, (tt) => lp.tick(r.bi()) * Math.exp(-tt / 0.018) * 0.7 * g, 0);
    }
    return finish(o, { reverb: 0.08, room: 0.35 });
  },

  bowl() {
    // porcelain rice bowls clinking: inharmonic high partials, three light contacts
    const r = makeRng(20);
    const o = buf(1.4);
    const clink = (t, f, v, pan) => {
      const s = I.additive(f, 0.01, v, [
        { r: 1, a: 1, tau: 0.45 }, { r: 2.32, a: 0.55, tau: 0.28 }, { r: 4.25, a: 0.3, tau: 0.15 }, { r: 6.63, a: 0.15, tau: 0.08 },
      ], { attack: 0.0004, release: 1.0, maxLen: 1.2 });
      addMono(o, at(t), s, pan, v);
      const bp = Biquad.make('bandpass', 6000, 1);
      synth(o, t, 0.01, (tt) => bp.tick(tt < 0.001 ? r.bi() : 0) * 2 * v, pan);
    };
    clink(0, 1960, 1, -0.2);
    clink(0.005, 2470, 0.6, 0.2);
    clink(0.17, 2150, 0.75, 0.1);
    clink(0.26, 1960, 0.35, -0.2);
    return finish(o, { reverb: 0.15, room: 0.45, highcut: 12000 });
  },

  page() {
    // book page turn: fluttering paper rustle with a soft flap at the end
    const r = makeRng(21);
    const o = buf(0.8);
    const bpL = Biquad.make('bandpass', 2600, 0.6), bpR = Biquad.make('bandpass', 2900, 0.6);
    const hpL = Biquad.make('highpass', 700, 0.7), hpR = Biquad.make('highpass', 700, 0.7);
    const len = 0.42;
    let flutter = 0;
    for (let i = 0; i < at(len); i++) {
      const t = i / SR;
      const x = t / len;
      flutter += 0.004 * (r() - flutter);
      const env = Math.sin(Math.PI * Math.pow(x, 0.6)) ** 1.5 * (0.45 + 1.6 * flutter);
      const pan = -0.4 + 0.8 * x;
      const a = ((pan + 1) * Math.PI) / 4;
      o.L[i] += hpL.tick(bpL.tick(r.bi())) * env * Math.cos(a) * 1.4;
      o.R[i] += hpR.tick(bpR.tick(r.bi())) * env * Math.sin(a) * 1.4;
    }
    const lp = new SVF(650, 0.8);
    synth(o, 0.38, 0.06, (tt) => lp.tick(r.bi()) * Math.exp(-tt / 0.015) * 0.9, 0.3);
    return finish(o, { reverb: 0.08, room: 0.3 });
  },

  applause() {
    // ~4 s of a small crowd clapping: 40 independent clappers + a soft crowd bed
    const r = makeRng(22);
    const total = 4.2;
    const o = buf(total + 0.4);
    const level = (t) => Math.min(1, t / 0.35) * (t > 2.7 ? Math.max(0, 1 - (t - 2.7) / 1.5) ** 1.5 : 1);
    for (let c = 0; c < 40; c++) {
      const rate = 3.3 + 2.4 * r();
      const pan = r.bi() * 0.9;
      const fc = 900 + 1700 * r();
      const g = 0.4 + 0.6 * r();
      let t = r() * 0.3;
      while (t < total) {
        const bp = Biquad.make('bandpass', fc * (1 + 0.08 * r.bi()), 1.3);
        const v = g * level(t) * (0.8 + 0.4 * r());
        if (v > 0.01) synth(o, t, 0.04, (tt) => bp.tick(r.bi()) * Math.exp(-tt / 0.0065) * v, pan);
        t += (1 / rate) * (1 + 0.15 * r.bi());
      }
    }
    const lpL = new SVF(1800, 0.6), lpR = new SVF(1800, 0.6);
    for (let i = 0; i < at(total); i++) {
      const lv = level(i / SR) * 0.25;
      o.L[i] += lpL.tick(r.bi()) * lv;
      o.R[i] += lpR.tick(r.bi()) * lv;
    }
    return finish(o, { reverb: 0.25, room: 0.7, fadeOut: 0.3 });
  },

  drumroll() {
    // ~2 s snare roll crescendo, then a crash + kick hit ringing out (~3.4 s total)
    const r = makeRng(23);
    const o = buf(3.6);
    const rollEnd = 2.0;
    const rate = 26;
    for (let k = 0; k < rollEnd * rate; k++) {
      const t = k / rate + r.bi() * 0.003;
      const x = t / rollEnd;
      const v = (0.22 + 0.7 * x * x) * (k % 2 ? 0.9 : 1);
      addMono(o, at(Math.max(0, t)), I.snare(v, { decay: 0.07 }, r), k % 2 ? 0.08 : -0.08, 1);
    }
    const H = rollEnd + 0.04;
    addMono(o, at(H), I.snare(1.1, { decay: 0.14 }, r), 0, 1);
    addMono(o, at(H), I.kick(1, {}, r), 0, 1.1);
    addMono(o, at(H), I.crash(1, {}, r), 0.15, 1.3);
    addMono(o, at(H), I.crash(0.8, {}, makeRng(99)), -0.25, 0.8);
    return finish(o, { reverb: 0.2, room: 0.65, fadeOut: 0.6 });
  },
};

SFX.error = SFX.ban;

/**
 * Seamless ~8 s rain ambience. Everything is generated on a circular timeline (filters are
 * pre-warmed with the loop's own end, drops that ring past the end wrap to the start).
 */
SFX.rain = function rain() {
  const r = makeRng(24);
  const N = at(8);
  const out = new Stereo(N);
  // bed: two filtered noise streams, filters run twice over the same noise so the state wraps
  for (const ch of [out.L, out.R]) {
    const noise = new Float32Array(N);
    for (let i = 0; i < N; i++) noise[i] = r.bi();
    const hp = Biquad.make('highpass', 350, 0.6);
    const lp = Biquad.make('lowpass', 5200, 0.6);
    const pk = Biquad.make('peak', 1800, 0.8, 3);
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < N; i++) {
        const v = pk.tick(lp.tick(hp.tick(noise[i])));
        if (pass === 1) ch[i] = v * 0.35 * (1 + 0.12 * Math.sin((TAU * 3 * i) / N) + 0.08 * Math.sin((TAU * 5 * i) / N + 1));
      }
    }
  }
  // drops: short rising sine chirps, a few heavier "plips" from the eaves
  const tail = at(0.2);
  const drops = new Stereo(N + tail);
  for (let k = 0; k < 900; k++) {
    const heavy = r() < 0.06;
    const f0 = heavy ? 700 + 900 * r() : 2000 + 4000 * r();
    const dur = heavy ? 0.06 : 0.012 + 0.012 * r();
    const g = (heavy ? 0.5 : 0.12) * (0.3 + 0.7 * r());
    const n = at(dur);
    const m = new Float32Array(n);
    let p = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SR;
      p += (TAU * f0 * (1 + 0.8 * (t / dur))) / SR;
      m[i] = Math.sin(p) * Math.exp(-t / (dur / 4)) * Math.min(1, t / 0.0006) * g;
    }
    addMono(drops, Math.floor(r() * N), m, r.bi() * 0.9, 1);
  }
  for (let i = 0; i < drops.n; i++) { out.L[i % N] += drops.L[i]; out.R[i % N] += drops.R[i]; }
  return scale(out, dbToGain(PEAK_DB) / peak(out));
};
SFX.rain.loop = true;

function polyBlepLocal(t, dt) {
  if (t < dt) { const x = t / dt; return x + x - x * x - 1; }
  if (t > 1 - dt) { const x = (t - 1) / dt; return x * x + x + x + 1; }
  return 0;
}
