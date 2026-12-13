// daily — bright, bouncy school-life track. D major, 120 BPM, 36 bars (72 s).
// Form: A (flute) | A' (flute + glock) | B (e-piano/strings lead) | A'' (flute + marimba) | groove (4 bars, marimba hook)
import { Song } from '../lib/song.mjs';

export const mix = {
  reverb: { room: 0.72, damp: 0.5, wet: 0.38 },
  delay: { beats: 0.75, feedback: 0.28, wet: 0.35 },
  targetLufs: -18,
};

const A = ['Dmaj7', 'F#m7', 'Gmaj7', 'A7sus4 A7', 'Bm7', 'Em7 A7', 'Dmaj7 Bm7', 'Em7 A7'];
const B = ['Gmaj7', 'A', 'F#m7', 'Bm7', 'Em7', 'F#7', 'Gmaj7', 'A7sus4 A7'];
const G = ['Dmaj7', 'Bm7', 'Gmaj7', 'A7sus4 A7'];

const MEL_A = `
F#5:.5 A5:.5 D6:1 C#6:.5 A5:.5 F#5:1
E5:.5 F#5:.5 A5:.5 C#6:1 A5:.5 E5:1
D5:.5 G5:.5 B5:1 A5:.5 G5:.5 F#5:1
E5:1 D5:.5 E5:.5 C#5:1 r:1
F#5:.5 B5:.5 D6:1 C#6:.5 B5:.5 F#5:1
G5:.5 F#5:.5 E5:1 C#5:.5 E5:.5 A5:1
F#5:1 A5:.5 F#5:.5 D5:1 B4:1`;
const END_A1 = 'E5:.5 F#5:.5 G5:.5 E5:.5 C#5:1 r:1';
const END_A2 = 'E5:.5 F#5:.5 G5:.5 A5:.5 B5:.5 A5:.5 G5:.5 E5:.5';
const MEL_B = `
B5:1.5 A5:.5 G5:1 D5:1
C#6:1.5 B5:.5 A5:1 E5:1
F#5:.5 A5:.5 C#6:1 B5:.5 A5:.5 E5:1
F#5:1 D5:1 B4:1 D5:1
G5:1.5 F#5:.5 E5:1 B4:1
A#4:1 C#5:1 E5:1 F#5:1
B5:1.5 A5:.5 G5:1 F#5:1
E5:1 D5:1 C#5:.5 D5:.5 E5:1`;
// marimba hook for the groove bars (one bar, played on each chord)
const HOOK = [
  'A5:.5 F#5:.5 r:.5 D5:.5 E5:.5 F#5:.5 A5:.5 r:.5',
  'B5:.5 F#5:.5 r:.5 D5:.5 F#5:.5 B5:.5 A5:.5 r:.5',
  'B5:.5 G5:.5 r:.5 D5:.5 F#5:.5 G5:.5 B5:.5 r:.5',
  'A5:.5 E5:.5 r:.5 D5:.5 C#5:.5 E5:.5 G5:.5 E5:.5',
];

export function build() {
  const s = new Song({ id: 'daily', bpm: 120, bars: 36, seed: 21 });
  s.bus('lead', { level: 0, reverb: 0.22, delay: 0.14, pan: 0.05 })
    .bus('glock', { level: -6, reverb: 0.3, delay: 0.2, pan: 0.3 })
    .bus('blead', { level: -0.5, reverb: 0.28, delay: 0.12, pan: -0.05 })
    .bus('keys', { level: -8, reverb: 0.18, pan: -0.25 })
    .bus('marimba', { level: -7, reverb: 0.2, pan: 0.35, human: 0.004 })
    .bus('pad', { level: -12, reverb: 0.4 })
    .bus('bass', { level: -4.5, reverb: 0.03, human: 0.003 })
    .bus('kick', { level: -5, reverb: 0.03, human: 0.001 })
    .bus('snare', { level: -7.5, reverb: 0.2, human: 0.002 })
    .bus('hats', { level: -12, reverb: 0.08, pan: 0.2, human: 0.003 })
    .bus('shaker', { level: -16, reverb: 0.1, pan: -0.35, human: 0.004 });

  const pA = s.prog(A, 0);
  const pA2 = s.prog(A, 8);
  const pB = s.prog(B, 16);
  const pA3 = s.prog(A, 24);
  const pG = s.prog(G, 32);
  const all = [...pA, ...pA2, ...pB, ...pA3, ...pG];

  // melodies
  s.mel('lead', 'flute', 0, MEL_A + ' ' + END_A1, { gate: 0.85, vel: 0.8 });
  s.mel('lead', 'flute', 32, MEL_A + ' ' + END_A2, { gate: 0.85, vel: 0.82 });
  s.mel('glock', 'bell', 32, MEL_A + ' ' + END_A2, { kind: 'glock', vel: 0.55, gate: 0.5 });
  s.mel('blead', 'epiano', 64, MEL_B, { gate: 0.95, vel: 0.75 });
  s.mel('blead', 'stringLead', 64, MEL_B, { gate: 0.95, vel: 0.45, transpose: -12 });
  s.mel('lead', 'flute', 96, MEL_A + ' ' + END_A1, { gate: 0.85, vel: 0.82 });
  s.mel('marimba', 'marimba', 96, MEL_A + ' ' + END_A1, { vel: 0.5, transpose: -12, gate: 0.6 });
  HOOK.forEach((h, k) => s.mel('marimba', 'marimba', (32 + k) * 4, h, { vel: 0.75, gate: 0.6 }));
  s.mel('glock', 'bell', 140, 'D6:.5 F#6:.5 A6:.5 C#7:.5', { kind: 'glock', vel: 0.5 });

  // offbeat e-piano chords everywhere; marimba arps under A' and A''
  s.stabs('keys', 'epiano', all, [[0.5, 0.9], [1.5, 0.75], [2.5, 0.9], [3.5, 0.75]], { lo: 60, dur: 0.35, vel: 0.5, every: 4, omitRoot: true });
  s.arp('marimba', 'marimba', [...pA2, ...pA3], { lo: 62, pattern: [0, 2, 1, 3, 2, 4, 3, 1], step: 0.5, vel: 0.42, gate: 0.6 });
  s.pads('pad', 'stringsPad', pB, { lo: 57, vel: 0.55, omitRoot: true });

  // bouncy octave bass
  s.bassPat('bass', 'bass', all, [
    [0, 'R', 0.45, 1], [1, '8', 0.3, 0.7], [1.5, 'R', 0.4, 0.85], [2, '5', 0.45, 0.9], [3, '8', 0.3, 0.7], [3.5, 'A', 0.4, 0.8],
  ], { lo: 38, vel: 0.85, every: 4 });

  // drums
  for (const [from, to] of [[0, 8], [8, 16], [24, 32]]) {
    s.drums('kick', 'kick', from, to, 'x...x.....x.x...', { vel: 0.85 });
    s.drums('snare', 'clap', from, to, '....x.......x...', { vel: 0.7 });
    s.drums('snare', 'snare', from, to, '....o.......o...', { vel: 0.5 });
    s.drums('hats', 'hat', from, to, 'x-o-x-o-x-o-x-oo', { vel: 0.6 });
    s.drums('shaker', 'shaker', from, to, '-o-o-o-o-o-o-o-o', { vel: 0.6 });
  }
  // B: half-time, lighter
  s.drums('kick', 'kick', 16, 24, 'x.........x.....', { vel: 0.8 });
  s.drums('snare', 'snare', 16, 24, '........o.......', { vel: 0.55 });
  s.drums('hats', 'hat', 16, 24, 'x.o.x.o.x.o.x.o.', { vel: 0.5 });
  s.drums('shaker', 'shaker', 16, 24, '-o-o-o-o-o-o-o-o', { vel: 0.7 });
  // groove bars
  s.drums('kick', 'kick', 32, 36, 'x..x..x...x.....', { vel: 0.85 });
  s.drums('snare', 'clap', 32, 36, '....x.......x...', { vel: 0.7 });
  s.drums('hats', 'hat', 32, 36, 'xox-xox-xox-xox-', { vel: 0.55 });
  // fills at section ends
  for (const bar of [7, 15, 23, 31, 35]) {
    for (const [b, v] of [[3, 0.5], [3.25, 0.55], [3.5, 0.65], [3.75, 0.75]]) s.hit('snare', 'snare', bar * 4 + b, v);
  }
  for (const bar of [8, 16, 24, 32]) s.hit('hats', 'crash', bar * 4, 0.5);
  s.hit('hats', 'crash', 0, 0.45);
  return s;
}
