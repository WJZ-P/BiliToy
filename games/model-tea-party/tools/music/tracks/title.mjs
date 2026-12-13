// title — gentle, elegant, slightly dreamy main theme. F major, 80 BPM, 24 bars (72 s).
// Form: A (piano) | B (violin lead, piano doubling) | A' (piano + celesta), last bar turns back to A.
import { Song, voicing } from '../lib/song.mjs';

export const mix = {
  reverb: { room: 0.88, damp: 0.45, wet: 0.55, predelay: 0.025 },
  delay: { beats: 0.75, feedback: 0.3, wet: 0.4 },
  targetLufs: -18,
  eq: [['highpass', 32, 0.7], ['peak', 300, 0.8, -1], ['highshelf', 7000, 0.7, 3]], // a little air on top
};

const A = ['Fmaj7', 'Em7 A7', 'Dm9', 'Cm7 F7', 'Bbmaj7', 'Am7', 'Gm7', 'Csus4 C7'];
const B = ['Bbmaj7', 'C/Bb', 'Am7', 'Dm7', 'Gm7', 'C7/E', 'Fmaj7/A', 'Bbmaj7 Csus4'];
const A2 = ['Fmaj7', 'Em7 A7', 'Dm9', 'Cm7 F7', 'Bbmaj7', 'Am7', 'Gm7', 'Gm7/C C7'];

const MEL_A = `
E5:1.5 F5:.5 G5:1 A5:1
G5:1.5 E5:.5 C#5:1 E5:1
F5:1 E5:.5 D5:.5 E5:1 A4:1
G4:1.5 Bb4:.5 Eb5:1 A4:1
D5:1.5 F5:.5 A5:1 C6:1
G5:1.5 E5:.5 C5:1 E5:1`;
const MEL_A_END1 = `
F5:1 D5:.5 Bb4:.5 D5:1 F5:1
F5:1.5 G5:.5 E5:2`;
const MEL_A_END2 = `
F5:1 D5:.5 Bb4:.5 C5:1 D5:1
F5:1.5 D5:.5 E5:1 C5:1`;
const MEL_B = `
F5:.5 A5:.5 D6:2 C6:1
C6:1.5 Bb5:.5 G5:2
A5:.5 G5:.5 E5:2 C5:1
D5:1 F5:1 A5:1.5 G5:.5
Bb5:1.5 A5:.5 G5:1 D5:1
E5:1 G5:1 C6:1.5 Bb5:.5
A5:2 G5:1 F5:1
F5:1.5 E5:.5 F5:1 G5:1`;

export function build() {
  const s = new Song({ id: 'title', bpm: 80, bars: 24, seed: 11 });
  s.bus('melody', { level: 0, reverb: 0.32, delay: 0.1, pan: 0.05 })
    .bus('violin', { level: -0.5, reverb: 0.4, delay: 0.08, pan: 0.12 })
    .bus('lh', { level: -5.5, reverb: 0.28, pan: -0.15 })
    .bus('pad', { level: -9, reverb: 0.45 })
    .bus('celesta', { level: -9, reverb: 0.5, delay: 0.3, pan: 0.3 })
    .bus('bass', { level: -10, reverb: 0.08, human: 0.003 })
    .bus('harp', { level: -11, reverb: 0.45, pan: -0.35, human: 0.002 });

  const pA = s.prog(A, 0);
  const pB = s.prog(B, 8);
  const pA2 = s.prog(A2, 16);
  const all = [...pA, ...pB, ...pA2];

  // melody
  const pianoMel = { gate: 1.05, vel: 0.72 };
  s.mel('melody', 'piano', 0, MEL_A + MEL_A_END1, pianoMel);
  s.mel('violin', 'stringLead', 32, MEL_B, { gate: 0.98, vel: 0.7 });
  s.mel('melody', 'piano', 32, MEL_B, { gate: 1.0, vel: 0.42 });
  s.mel('melody', 'piano', 64, MEL_A + MEL_A_END2, pianoMel);
  s.mel('celesta', 'bell', 64, MEL_A + MEL_A_END2, { kind: 'celesta', transpose: 12, vel: 0.5, gate: 0.8 });

  // left hand: broken chords in eighths
  s.arp('lh', 'piano', all, { lo: 53, pattern: [0, 2, 3, 4, 5, 4, 3, 2], step: 0.5, gate: 1.6, vel: 0.42, accent: 0.12, bassNote: true, release: 0.5 });

  // pads: lighter in A, fuller in B
  s.pads('pad', 'stringsPad', pA, { lo: 57, vel: 0.38, omitRoot: true });
  s.pads('pad', 'stringsPad', pB, { lo: 55, vel: 0.62, omitRoot: true });
  s.pads('pad', 'stringsPad', pA2, { lo: 57, vel: 0.5, omitRoot: true });

  // soft bass from B onwards
  s.bassPat('bass', 'softBass', [...pB, ...pA2], [[0, 'R', 3.6, 1]], { lo: 36, vel: 0.6 });

  // harp glissandi into each section and a few sparkles
  const gliss = (bar, chordSpan, beats = 1, lo = 60) => {
    const tones = voicing(chordSpan.chord, lo);
    const notes = [...tones, ...tones.map((x) => x + 12), ...tones.map((x) => x + 24)];
    const step = beats / notes.length;
    notes.forEach((m, k) => s.note('harp', 'harp', bar * 4 - beats + k * step, 0.5, m, 0.45 + 0.4 * (k / notes.length)));
  };
  gliss(8, pA[pA.length - 1]);
  gliss(16, pB[pB.length - 1]);
  gliss(24, pA2[pA2.length - 1]);
  for (const bar of [9, 11, 13]) s.note('celesta', 'bell', bar * 4 + 2.5, 1, ['A6', 'C7'][bar % 2], 0.35, { kind: 'celesta' });
  return s;
}
