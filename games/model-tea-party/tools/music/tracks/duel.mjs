// duel — tense, fast "battle of wits" for two rivals solving a math problem. D minor, 140 BPM,
// 48 bars (82.3 s). Driving 16th plucks, spiccato strings, four-on-the-floor-ish drums.
// Form: A (violin vs. bell call-and-response) | A' (both) | B (harmonised long notes) |
// C ("thinking": clock ticks, sparse bell question) | A'' | B' -> back to A.
import { Song, voicing } from '../lib/song.mjs';

export const mix = {
  reverb: { room: 0.7, damp: 0.5, wet: 0.32 },
  delay: { beats: 0.75, feedback: 0.3, wet: 0.28 },
  targetLufs: -18,
  comp: { threshold: -18, ratio: 2.2 },
};

const A = ['Dm', 'Bb', 'C', 'Am', 'Dm', 'Bb', 'Gm', 'A7'];
const B = ['Gm', 'Dm', 'Bb', 'A', 'Gm', 'Dm', 'E7', 'A7'];
const C = ['Dm', 'Dm/C', 'Bbmaj7', 'A7sus4 A7', 'Dm', 'Dm/C', 'Gm/Bb', 'A7'];

const MEL_A1 = `
D5:.5 F5:.5 A5:1 G5:.5 F5:.5 E5:.5 F5:.5
D5:1.5 Bb4:.5 F5:1 D5:1
E5:.5 G5:.5 C6:1 Bb5:.5 A5:.5 G5:.5 E5:.5
A5:2 E5:1 C5:1`;
const MEL_A2 = `
F5:.5 E5:.5 D5:.5 E5:.5 F5:.5 A5:.5 D6:1
D6:.5 C6:.5 Bb5:.5 A5:.5 F5:1 D5:1
G5:.5 A5:.5 Bb5:.5 G5:.5 D6:1 Bb5:1
C#6:.5 A5:.5 E5:.5 G5:.5 A5:1 r:1`;
const MEL_B = `
Bb5:2 A5:1 G5:1
A5:2 F5:1 D5:1
D6:2 C6:1 Bb5:1
C#6:2 A5:1 E5:1
D6:1 Bb5:1 G5:1 Bb5:1
A5:1 F5:1 D5:1 F5:1
G#5:1 B5:1 D6:2
C#6:.5 D6:.5 E6:1 A5:2`;
// harmony a third-ish below (hand-written to fit the chords)
const HAR_B = `
G5:2 F5:1 D5:1
F5:2 D5:1 A4:1
F5:2 F5:1 F5:1
A5:2 E5:1 C#5:1
Bb5:1 G5:1 D5:1 G5:1
F5:1 D5:1 A4:1 D5:1
E5:1 G#5:1 B5:2
A5:.5 A5:.5 C#6:1 E5:2`;
const MEL_C = [
  'D6:.5 A5:.5 r:3', 'r:2 E6:.5 D6:.5 C6:.5 r:.5', 'D6:.5 A5:.5 r:1 F5:.5 G5:.5 A5:1', 'r:2 C#6:1 E6:1',
  'F6:.5 D6:.5 r:3', 'r:2 E6:.5 F6:.5 E6:.5 r:.5', 'D6:.5 Bb5:.5 r:1 G5:.5 A5:.5 Bb5:1', 'C#6:1 E6:1 G6:1 A6:1',
];

export function build() {
  const s = new Song({ id: 'duel', bpm: 140, bars: 48, seed: 41 });
  s.bus('violin', { level: 0, reverb: 0.25, delay: 0.1, pan: -0.15 })
    .bus('bell', { level: -1.5, reverb: 0.3, delay: 0.18, pan: 0.2 })
    .bus('pluck', { level: -8, reverb: 0.15, delay: 0.1, pan: 0.35, human: 0.002 })
    .bus('spicc', { level: -9, reverb: 0.2, pan: -0.3, human: 0.003 })
    .bus('stabs', { level: -8, reverb: 0.2, human: 0.002 })
    .bus('pad', { level: -13, reverb: 0.4 })
    .bus('bass', { level: -4, reverb: 0.02, human: 0.002 })
    .bus('kick', { level: -4.5, reverb: 0.02, human: 0.001 })
    .bus('snare', { level: -7, reverb: 0.18, human: 0.002 })
    .bus('hats', { level: -13, reverb: 0.05, pan: 0.25, human: 0.002 })
    .bus('tick', { level: -12, reverb: 0.15, pan: -0.2, human: 0.001 })
    .bus('perc', { level: -9, reverb: 0.2, human: 0.002 });

  const pA = s.prog(A, 0), pA2 = s.prog(A, 8), pB = s.prog(B, 16), pC = s.prog(C, 24), pA3 = s.prog(A, 32), pB2 = s.prog(B, 40);
  const driving = [...pA, ...pA2, ...pB, ...pA3, ...pB2];

  // leads: A = violin phrase then bell answer; A'' = both in octaves
  s.mel('violin', 'stringLead', 0, MEL_A1, { gate: 0.9, vel: 0.85 });
  s.mel('bell', 'epiano', 16, MEL_A2, { gate: 0.85, vel: 0.85 });
  s.mel('bell', 'bell', 16, MEL_A2, { kind: 'glock', gate: 0.5, vel: 0.4 });
  s.mel('violin', 'stringLead', 32, MEL_A1 + MEL_A2, { gate: 0.9, vel: 0.85 });
  s.mel('bell', 'epiano', 32, MEL_A1 + MEL_A2, { gate: 0.85, vel: 0.6, transpose: 12 });
  for (const start of [64, 160]) {
    s.mel('violin', 'stringLead', start, MEL_B, { gate: 0.97, vel: 0.85 });
    s.mel('bell', 'stringLead', start, HAR_B, { gate: 0.97, vel: 0.7, transpose: -12 });
  }
  s.mel('violin', 'stringLead', 128, MEL_A1, { gate: 0.9, vel: 0.9 });
  s.mel('bell', 'epiano', 144, MEL_A2, { gate: 0.85, vel: 0.9 });
  s.mel('violin', 'stringLead', 144, MEL_A2, { gate: 0.9, vel: 0.6, transpose: -12 });
  MEL_C.forEach((m, k) => s.mel('bell', 'bell', (24 + k) * 4, m, { kind: 'celesta', vel: 0.75, gate: 0.8 }));

  // 16th pluck ostinato, spiccato eighths, syncopated stabs
  s.arp('pluck', 'pluck', [...driving, ...pC], { lo: 62, pattern: [0, 1, 2, 1, 3, 2, 1, 2], step: 0.25, vel: 0.55, gate: 0.8, accent: 0.25, bright: 0.55, t60: 0.6 });
  s.stabs('spicc', 'spiccato', driving, [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5].map((o) => [o, o % 1 ? 0.7 : 1]), { lo: 50, vel: 0.65, dur: 0.2, every: 4, omitRoot: true });
  s.stabs('stabs', 'piano', [...pA2, ...pA3], [[0, 1], [1.5, 0.8], [3, 0.7]], { lo: 57, vel: 0.6, dur: 0.3, every: 4 });
  s.pads('pad', 'stringsPad', [...pB, ...pC, ...pB2], { lo: 55, vel: 0.6 });

  // bass: driving eighths with octave kicks; long notes in C
  s.bassPat('bass', 'bass', driving, [
    [0, 'R', 0.4, 1], [0.5, 'R', 0.3, 0.7], [1, '8', 0.3, 0.8], [1.5, 'R', 0.3, 0.7],
    [2, 'R', 0.4, 0.95], [2.5, 'R', 0.3, 0.7], [3, '8', 0.3, 0.8], [3.5, '5', 0.3, 0.75],
  ], { lo: 38, vel: 0.85, every: 4 });
  s.bassPat('bass', 'bass', pC, [[0, 'R', 1.8, 1], [2.5, 'R', 1.2, 0.7]], { lo: 36, vel: 0.75 });

  // drums
  for (const [a, b] of [[0, 16], [32, 40]]) {
    s.drums('kick', 'kick', a, b, 'x...x...x...x..x', { vel: 0.85 });
    s.drums('snare', 'snare', a, b, '....x.......x...', { vel: 0.75 });
    s.drums('hats', 'hat', a, b, 'x-o-x-o-x-o-x-o-', { vel: 0.6 });
  }
  for (const [a, b] of [[16, 24], [40, 48]]) {
    s.drums('kick', 'kick', a, b, 'x.....x...x.....', { vel: 0.85 });
    s.drums('snare', 'snare', a, b, '....x.......x..-', { vel: 0.75 });
    s.drums('hats', 'hat', a, b, 'xoxoxoxoxoxoxoxo', { vel: 0.5 });
    s.drums('perc', 'tom', a, b, '..........-..-..', { vel: 0.6, freq: 140 });
  }
  // C: thinking — kick on 1, ticking clock in eighths, a snare roll building to A''
  s.drums('kick', 'kick', 24, 31, 'x...............', { vel: 0.7 });
  s.drums('tick', 'tick', 24, 32, 'x.o.x.o.x.o.x.o.', { vel: 0.8 });
  for (let k = 0; k < 16; k++) s.hit('snare', 'snare', 31 * 4 + k * 0.25, 0.25 + 0.5 * (k / 15));
  for (const bar of [8, 16, 32, 40]) s.hit('hats', 'crash', bar * 4, 0.55);
  s.hit('hats', 'crash', 0, 0.5);
  for (const bar of [7, 15, 39, 47]) for (const b of [3, 3.25, 3.5, 3.75]) s.hit('perc', 'tom', bar * 4 + b, 0.6, { freq: 180 - (b - 3) * 80 });
  return s;
}
