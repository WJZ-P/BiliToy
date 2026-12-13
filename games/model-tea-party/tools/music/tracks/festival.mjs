// festival — celebratory finale for the school festival. G major, 128 BPM, 40 bars (75 s).
// Flute + glock leads, brass stabs, funky octave bass, four-on-the-floor with claps/tambourine.
// Form: A (verse) | B (chorus) | A' | B' (bigger) | C (brass break) -> back to A.
import { Song } from '../lib/song.mjs';

export const mix = {
  reverb: { room: 0.7, damp: 0.45, wet: 0.35 },
  delay: { beats: 0.75, feedback: 0.3, wet: 0.3 },
  targetLufs: -18,
  comp: { threshold: -18, ratio: 2.3 },
};

const A = ['Gmaj7', 'D/F#', 'Em7', 'Bm7', 'Cmaj7', 'Bm7', 'Am7', 'D7sus4 D'];
const B = ['C', 'D', 'Bm7', 'Em7', 'Am7', 'D', 'Gmaj7 Em7', 'Cmaj7 D7'];
const C = ['Em7', 'Em7', 'Cmaj7', 'D', 'Em7', 'Em7', 'Cmaj7', 'D7sus4 D7'];

const MEL_A = `
D5:.5 G5:.5 B5:.5 D6:.5 r:.5 B5:.5 D6:1
A5:.5 B5:.5 A5:.5 F#5:.5 D5:1 r:1
E5:.5 G5:.5 B5:.5 E6:.5 D6:1 B5:1
F#5:1 A5:.5 B5:.5 D6:1 r:1
E6:1 D6:.5 B5:.5 G5:1 E5:1
F#5:.5 G5:.5 A5:.5 B5:.5 D6:1 B5:1
C6:1 B5:.5 A5:.5 E5:1 G5:1
G5:1 A5:1 F#5:1 A5:1`;
const MEL_B = `
E6:1.5 D6:.5 C6:1 G5:1
F#5:1.5 G5:.5 A5:1 D6:1
D6:1.5 B5:.5 A5:1 F#5:1
G5:1 B5:1 E6:2
E6:1.5 D6:.5 C6:1 A5:1
F#5:1 A5:1 D6:1 F#6:1
D6:1.5 B5:.5 G5:1 B5:1
C6:1 E6:1 D6:1 C6:.5 A5:.5`;
const BRASS_RIFF = [
  'E5:.5 r:.5 E5:.5 G5:.5 r:.5 A5:.5 B5:1',
  'D6:.5 B5:.5 r:.5 A5:.5 G5:.5 E5:.5 r:1',
  'E5:.5 r:.5 E5:.5 G5:.5 r:.5 A5:.5 C6:1',
  'D6:.5 C6:.5 r:.5 B5:.5 A5:1 F#5:1',
];
const FLUTE_FILL = [
  'r:2 B5:.25 D6:.25 E6:.25 G6:.25 E6:1', 'r:4', 'r:2 C6:.25 E6:.25 G6:.25 A6:.25 G6:1', 'r:2 F#6:.5 E6:.5 D6:.5 A5:.5',
];

export function build() {
  const s = new Song({ id: 'festival', bpm: 128, bars: 40, seed: 71 });
  s.bus('flute', { level: 0, reverb: 0.22, delay: 0.12, pan: 0.05 })
    .bus('glock', { level: -5, reverb: 0.3, delay: 0.2, pan: 0.3 })
    .bus('brass', { level: -2, reverb: 0.22, pan: -0.1, human: 0.003 })
    .bus('keys', { level: -9, reverb: 0.2, pan: -0.25 })
    .bus('pluck', { level: -10, reverb: 0.15, delay: 0.15, pan: 0.35, human: 0.002 })
    .bus('pad', { level: -12, reverb: 0.4 })
    .bus('bass', { level: -4, reverb: 0.02, human: 0.002 })
    .bus('kick', { level: -4, reverb: 0.02, human: 0.001 })
    .bus('clap', { level: -7, reverb: 0.22, human: 0.002 })
    .bus('hats', { level: -12, reverb: 0.06, pan: 0.2, human: 0.002 })
    .bus('tamb', { level: -14, reverb: 0.1, pan: -0.3, human: 0.003 })
    .bus('cym', { level: -13, reverb: 0.2 });

  const pA = s.prog(A, 0), pB = s.prog(B, 8), pA2 = s.prog(A, 16), pB2 = s.prog(B, 24), pC = s.prog(C, 32);
  const all = [...pA, ...pB, ...pA2, ...pB2, ...pC];

  // leads
  s.mel('flute', 'flute', 0, MEL_A, { gate: 0.85, vel: 0.8 });
  s.mel('flute', 'flute', 32, MEL_B, { gate: 0.9, vel: 0.85 });
  s.mel('glock', 'bell', 32, MEL_B, { kind: 'glock', gate: 0.5, vel: 0.5 });
  s.mel('flute', 'flute', 64, MEL_A, { gate: 0.85, vel: 0.82 });
  s.mel('glock', 'bell', 64, MEL_A, { kind: 'glock', gate: 0.5, vel: 0.45 });
  s.mel('flute', 'flute', 96, MEL_B, { gate: 0.9, vel: 0.88 });
  s.mel('brass', 'brass', 96, MEL_B, { gate: 0.9, vel: 0.6, transpose: -12 });
  s.mel('glock', 'bell', 96, MEL_B, { kind: 'glock', gate: 0.5, vel: 0.55 });
  BRASS_RIFF.forEach((r, k) => {
    s.mel('brass', 'brass', (32 + k) * 4, r, { gate: 0.8, vel: 0.85 });
    s.mel('brass', 'brass', (36 + k) * 4, r, { gate: 0.8, vel: 0.9 });
    s.mel('brass', 'brass', (36 + k) * 4, r, { gate: 0.8, vel: 0.6, transpose: -12 });
  });
  FLUTE_FILL.forEach((f, k) => s.mel('flute', 'flute', (36 + k) * 4, f, { gate: 0.85, vel: 0.7 }));

  // brass stabs in choruses, e-piano offbeats, plucked 16ths
  s.stabs('brass', 'brass', [...pB, ...pB2], [[0, 0.9], [1.5, 0.75], [3, 0.8]], { lo: 55, dur: 0.3, vel: 0.65, every: 4 });
  s.stabs('brass', 'brass', pC, [[0, 1], [0.75, 0.8], [2.5, 0.85]], { lo: 55, dur: 0.25, vel: 0.7, every: 4 });
  s.stabs('keys', 'epiano', all, [[0.5, 0.8], [1.5, 0.7], [2.5, 0.8], [3.5, 0.7]], { lo: 60, dur: 0.3, vel: 0.5, every: 4, omitRoot: true });
  s.arp('pluck', 'pluck', [...pA2, ...pB2], { lo: 67, pattern: [0, 2, 1, 3, 2, 4, 3, 1], step: 0.25, vel: 0.45, gate: 0.7, bright: 0.6, t60: 0.5 });
  s.pads('pad', 'stringsPad', [...pB, ...pB2], { lo: 55, vel: 0.6, omitRoot: true });

  // funky octave bass
  s.bassPat('bass', 'bass', all, [
    [0, 'R', 0.35, 1], [0.5, '8', 0.2, 0.65], [0.75, 'R', 0.2, 0.6], [1.5, '8', 0.3, 0.8],
    [2, 'R', 0.35, 0.95], [2.75, '5', 0.25, 0.7], [3, '8', 0.25, 0.75], [3.5, 'A', 0.3, 0.8],
  ], { lo: 38, vel: 0.85, every: 4 });

  // drums: four on the floor, claps 2 & 4, open hats on offbeats, tambourine 16ths in choruses
  s.drums('kick', 'kick', 0, 40, 'x...x...x...x...', { vel: 0.88 });
  s.drums('clap', 'clap', 0, 40, '....x.......x...', { vel: 0.75 });
  s.drums('clap', 'snare', 0, 40, '....o.......o...', { vel: 0.5 });
  s.drums('hats', 'hat', 0, 40, 'x.o.x.o.x.o.x.o.', { vel: 0.4 });
  s.drums('hats', 'hat', 0, 40, '..x...x...x...x.', { vel: 0.5, open: true });
  for (const [a, b] of [[8, 16], [24, 40]]) s.drums('tamb', 'tambourine', a, b, '-o-x-o-x-o-x-o-x', { vel: 0.6 });
  for (const bar of [0, 8, 16, 24, 32, 36]) s.hit('cym', 'crash', bar * 4, 0.7);
  for (const bar of [7, 15, 23, 31, 39]) for (const [b, v] of [[3, 0.5], [3.25, 0.6], [3.5, 0.7], [3.75, 0.85]]) s.hit('clap', 'snare', bar * 4 + b, v);
  return s;
}
