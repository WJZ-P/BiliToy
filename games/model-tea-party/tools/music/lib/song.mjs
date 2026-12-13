// Sequencer: places notes on busses, folds the tail of the loop back onto its start so the
// render is exactly periodic, applies sends/effects periodically and masters to a target LUFS.

import {
  SR, Stereo, makeRng, midiToFreq, addMono, addStereo, dbToGain, gainToDb,
  Reverb, PingPong, Compressor, EQ, runPeriodic, softLimit, scale, peak, lufs,
} from './dsp.mjs';
import { TONAL, DRUMS } from './instruments.mjs';

const PC = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };

export function noteToMidi(n) {
  if (typeof n === 'number') return n;
  const m = /^([A-G](?:#|b)?)(-?\d)$/.exec(n);
  if (!m) throw new Error('bad note ' + n);
  return PC[m[1]] + 12 * (Number(m[2]) + 1);
}

const QUAL = {
  '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10],
  m9: [0, 3, 7, 10, 14], maj9: [0, 4, 7, 11, 14], 9: [0, 4, 7, 10, 14], sus2: [0, 2, 7], sus4: [0, 5, 7],
  '7sus4': [0, 5, 7, 10], add9: [0, 4, 7, 14], 6: [0, 4, 7, 9], m6: [0, 3, 7, 9], dim: [0, 3, 6],
  dim7: [0, 3, 6, 9], aug: [0, 4, 8], m7b5: [0, 3, 6, 10], '7b9': [0, 4, 7, 10, 13], mmaj7: [0, 3, 7, 11],
  '6/9': [0, 4, 7, 9, 14], madd9: [0, 3, 7, 14],
};

export function parseChord(sym) {
  const m = /^([A-G](?:#|b)?)(.*?)(?:\/([A-G](?:#|b)?))?$/.exec(sym);
  if (!m || !(m[2] in QUAL)) throw new Error('bad chord ' + sym);
  const root = PC[m[1]];
  const iv = QUAL[m[2]];
  return { sym, root, iv, pcs: iv.map((x) => (root + x) % 12), bass: m[3] ? PC[m[3]] : root };
}

/** Lowest midi >= lo with the given pitch class. */
export const atOrAbove = (pc, lo) => lo + ((pc - lo) % 12 + 12) % 12;

/** Close voicing of the chord starting at `lo` (one note per chord tone). */
export function voicing(ch, lo, { omitRoot = false, omitFifth = false } = {}) {
  const out = [];
  ch.iv.forEach((iv, k) => {
    if (omitRoot && k === 0 && ch.iv.length > 3) return;
    if (omitFifth && iv === 7 && ch.iv.length > 3) return;
    out.push(atOrAbove((ch.root + iv) % 12, lo));
  });
  return [...new Set(out)].sort((a, b) => a - b);
}

export class Song {
  constructor({ id, bpm, bars, beatsPerBar = 4, seed = 7, tail = 8 }) {
    Object.assign(this, { id, bpm, bars, beatsPerBar });
    this.spb = 60 / bpm;
    this.loopN = Math.round(bars * beatsPerBar * this.spb * SR);
    this.tailN = Math.round(tail * SR);
    this.busses = new Map();
    this.rnd = makeRng(seed);
    this.totalBeats = bars * beatsPerBar;
  }

  /** level: target loudness of this bus relative to the others (dB). */
  bus(name, { level = -12, reverb = 0.15, delay = 0, pan = 0, human = 0.006, eq = null } = {}) {
    this.busses.set(name, { name, level, reverb, delay, pan, human, eq, buf: new Stereo(this.loopN + this.tailN), used: false });
    return this;
  }

  beatToSample(beat) {
    return Math.round(beat * this.spb * SR);
  }

  _place(busName, sig, beat, gain, pan) {
    const bus = this.busses.get(busName);
    if (!bus) throw new Error('no bus ' + busName);
    bus.used = true;
    const jitter = bus.human ? this.rnd.bi() * bus.human : 0;
    let start = this.beatToSample(beat) + Math.round(jitter * SR);
    start = ((start % this.loopN) + this.loopN) % this.loopN;
    if (sig instanceof Float32Array) addMono(bus.buf, start, sig, pan ?? bus.pan, gain);
    else addStereo(bus.buf, start, sig, gain, pan ?? bus.pan);
  }

  /** Play one note (or several, if pitch is an array). */
  note(busName, inst, beat, durBeats, pitch, vel = 0.8, opts = {}) {
    const fn = typeof inst === 'function' ? inst : TONAL[inst];
    if (!fn) throw new Error('no instrument ' + inst);
    const pitches = Array.isArray(pitch) ? pitch : [pitch];
    for (const p of pitches) {
      const midi = noteToMidi(p) + (opts.transpose || 0);
      const v = Math.max(0.05, Math.min(1, vel * (1 + this.rnd.bi() * (opts.velJitter ?? 0.06))));
      const sig = fn(midiToFreq(midi), durBeats * this.spb, v, opts, this.rnd);
      this._place(busName, sig, beat, opts.gain ?? 1, opts.pan);
    }
  }

  hit(busName, drum, beat, vel = 0.8, opts = {}) {
    const fn = typeof drum === 'function' ? drum : DRUMS[drum];
    if (!fn) throw new Error('no drum ' + drum);
    const v = vel * (1 + this.rnd.bi() * (opts.velJitter ?? 0.05));
    this._place(busName, fn(v, opts, this.rnd), beat, opts.gain ?? 1, opts.pan);
  }

  /**
   * Melody string: "E5:1 D5:.5 r:.5 C5+E5:2:0.9". Tokens are NOTE:BEATS[:VEL]; r is a rest;
   * '+' stacks notes. Returns the beat after the last token.
   */
  mel(busName, inst, start, str, opts = {}) {
    const gate = opts.gate ?? 0.92;
    let b = start;
    for (const tok of str.trim().split(/\s+/)) {
      const [n, d, v] = tok.split(':');
      const dur = eval_(d);
      if (n !== 'r') {
        const ps = n.split('+');
        this.note(busName, inst, b, dur * gate, ps, v ? Number(v) : opts.vel ?? 0.8, opts);
      }
      b += dur;
    }
    return b;
  }

  /** Progression: array of bar strings, chords in one bar separated by spaces (split evenly). */
  prog(bars, startBar = 0) {
    const spans = [];
    bars.forEach((bar, i) => {
      const syms = bar.trim().split(/\s+/);
      const each = this.beatsPerBar / syms.length;
      syms.forEach((s, k) => {
        spans.push({ chord: parseChord(s), start: (startBar + i) * this.beatsPerBar + k * each, dur: each });
      });
    });
    spans.forEach((s, i) => { s.next = spans[i + 1]?.chord ?? spans[0].chord; });
    return spans;
  }

  pads(busName, inst, spans, { lo = 55, vel = 0.5, omitRoot = false, overlap = 0.05, ...opts } = {}) {
    for (const s of spans) this.note(busName, inst, s.start, s.dur + overlap, voicing(s.chord, lo, { omitRoot }), vel, opts);
  }

  /** Arpeggio over a 2-octave voicing. pattern: indices; step in beats. */
  arp(busName, inst, spans, { lo = 60, pattern = [0, 1, 2, 3], step = 0.5, gate = 0.9, vel = 0.6, accent = 0.15, octaves = 2, bassNote = false, ...opts } = {}) {
    for (const s of spans) {
      let tones = voicing(s.chord, lo);
      const base = tones.slice();
      for (let o = 1; o < octaves; o++) tones = tones.concat(base.map((x) => x + 12 * o));
      if (bassNote) tones = [atOrAbove(s.chord.bass, lo - 12), ...tones];
      let k = 0;
      for (let t = 0; t < s.dur - 1e-6; t += step, k++) {
        const idx = pattern[k % pattern.length];
        if (idx == null || idx < 0) continue;
        const onBeat = Math.abs((s.start + t) % 1) < 1e-6;
        this.note(busName, inst, s.start + t, step * gate, tones[idx % tones.length], vel * (onBeat ? 1 + accent : 1 - accent / 2), opts);
      }
    }
  }

  /**
   * Bass pattern. pat: [[offsetBeats, degree, durBeats, velMul]], repeating every `every` beats.
   * degree: R root, 8 octave, 5 fifth, -5 fifth below, 3 third, 7 seventh, A chromatic approach to next root.
   */
  bassPat(busName, inst, spans, pat, { lo = 33, vel = 0.8, every = null, ...opts } = {}) {
    for (const s of spans) {
      const root = atOrAbove(s.chord.bass, lo);
      const r0 = atOrAbove(s.chord.root, lo);
      const third = s.chord.iv[1] ?? 4;
      const sev = s.chord.iv[3] ?? 10;
      const nextRoot = atOrAbove(s.next.bass, lo);
      const per = every ?? s.dur;
      for (let base = 0; base < s.dur - 1e-6; base += per) {
        for (const [off, deg, d, vm = 1] of pat) {
          if (base + off >= s.dur - 1e-6) continue;
          let m;
          switch (String(deg)) {
            case 'R': m = root; break;
            case '8': m = root + 12; break;
            case '5': m = r0 + 7; break;
            case '-5': m = r0 - 5; break;
            case '3': m = r0 + third; break;
            case '7': m = r0 + sev; break;
            case 'A': m = nextRoot - 1 < root - 6 ? nextRoot + 11 : nextRoot - 1; break;
            default: m = root + Number(deg);
          }
          this.note(busName, inst, s.start + base + off, d, m, vel * vm, opts);
        }
      }
    }
  }

  /** Chord stabs at offsets (beats) within each span. */
  stabs(busName, inst, spans, offsets, { lo = 60, dur = 0.4, vel = 0.6, every = null, omitRoot = false, ...opts } = {}) {
    for (const s of spans) {
      const v = voicing(s.chord, lo, { omitRoot });
      const per = every ?? s.dur;
      for (let base = 0; base < s.dur - 1e-6; base += per) {
        for (const o of offsets) {
          const [off, vm = 1] = Array.isArray(o) ? o : [o];
          if (base + off < s.dur - 1e-6) this.note(busName, inst, s.start + base + off, dur, v, vel * vm, opts);
        }
      }
    }
  }

  /** Drum grid: pattern string per bar ('x' 1, 'o' .7, '-' .45, '.' rest), applied to bars [from, to). */
  drums(busName, drum, from, to, pattern, { vel = 0.8, ...opts } = {}) {
    const steps = pattern.replace(/\s+/g, '');
    const stepBeats = this.beatsPerBar / steps.length;
    const V = { x: 1, X: 1.15, o: 0.7, '-': 0.45, ',': 0.3 };
    for (let bar = from; bar < to; bar++) {
      for (let k = 0; k < steps.length; k++) {
        const c = steps[k];
        if (c === '.') continue;
        this.hit(busName, drum, bar * this.beatsPerBar + k * stepBeats, vel * (V[c] ?? 1), opts);
      }
    }
  }

  // ------------------------------------------------------------------ mixdown

  render({ reverb = {}, delay = null, targetLufs = -18, comp = {}, ceiling = 0.8, eq = null } = {}) {
    const N = this.loopN;
    const fold = (buf) => {
      const out = new Stereo(N);
      for (let i = 0; i < buf.n; i++) {
        const j = i % N;
        out.L[j] += buf.L[i];
        out.R[j] += buf.R[i];
      }
      return out;
    };
    const REF = -20;
    const mix = new Stereo(N);
    const rvIn = new Stereo(N);
    const dlIn = new Stereo(N);
    const stats = [];
    for (const bus of this.busses.values()) {
      if (!bus.used) continue;
      let sig = fold(bus.buf);
      if (bus.eq) sig = runPeriodic(new EQ(bus.eq), sig);
      const l = lufs(sig, true);
      const g = dbToGain(REF + bus.level - l);
      stats.push({ bus: bus.name, rawLufs: l, gainDb: gainToDb(g) });
      for (let i = 0; i < N; i++) {
        const a = sig.L[i] * g, b = sig.R[i] * g;
        mix.L[i] += a; mix.R[i] += b;
        rvIn.L[i] += a * bus.reverb; rvIn.R[i] += b * bus.reverb;
        dlIn.L[i] += a * bus.delay; dlIn.R[i] += b * bus.delay;
      }
      bus.buf = null;
    }
    if (delay) {
      const d = runPeriodic(new PingPong({ time: delay.beats * this.spb, feedback: delay.feedback ?? 0.35, highcut: delay.highcut ?? 4500 }), dlIn, 3);
      const dw = delay.wet ?? 0.5;
      for (let i = 0; i < N; i++) {
        mix.L[i] += d.L[i] * dw; mix.R[i] += d.R[i] * dw;
        rvIn.L[i] += d.L[i] * dw * 0.5; rvIn.R[i] += d.R[i] * dw * 0.5;
      }
    }
    const rv = runPeriodic(new Reverb(reverb), rvIn, 2);
    const rw = reverb.wet ?? 0.5;
    for (let i = 0; i < N; i++) { mix.L[i] += rv.L[i] * rw; mix.R[i] += rv.R[i] * rw; }

    let out = runPeriodic(new EQ(eq ?? [['highpass', 32, 0.7], ['peak', 300, 0.8, -1]]), mix);
    // pre-normalise, glue-compress, then iterate gain + soft limit onto the target loudness
    scale(out, dbToGain(targetLufs + 2 - lufs(out, true)));
    out = runPeriodic(new Compressor({ threshold: comp.threshold ?? -17, ratio: comp.ratio ?? 2, attack: 0.012, release: 0.18 }), out);
    const pre = new Stereo(N);
    pre.L.set(out.L); pre.R.set(out.R);
    let g = dbToGain(targetLufs - lufs(out, true));
    let final;
    for (let it = 0; it < 4; it++) {
      final = new Stereo(N);
      for (let i = 0; i < N; i++) { final.L[i] = pre.L[i] * g; final.R[i] = pre.R[i] * g; }
      softLimit(final, ceiling);
      const err = targetLufs - lufs(final, true);
      if (Math.abs(err) < 0.05) break;
      g *= dbToGain(err);
    }
    return { sig: final, stats, lufs: lufs(final, true), peak: peak(final) };
  }
}

function eval_(d) {
  if (d.includes('/')) { const [a, b] = d.split('/'); return Number(a) / Number(b); }
  return Number(d);
}
