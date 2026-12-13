// dazed — silly, bumbling theme for the chibi whale girl (DeepSeek) who loves white rice.
// Bb major, 100 BPM, 32 bars (76.8 s). Bassoon melody over tuba oom-pah and pizzicato.
// Form: A (bassoon) | A' (bassoon + xylophone) | B (pizzicato "rice" tune in Eb, ends in a
// "server busy" freeze: clock ticks + a lost bassoon note) | A'' (full) leading back to A.
import { Song } from '../lib/song.mjs';

export const mix = {
  reverb: { room: 0.6, damp: 0.5, wet: 0.3 },
  delay: { beats: 0.5, feedback: 0.2, wet: 0.2 },
  targetLufs: -18,
  eq: [['highpass', 32, 0.7], ['peak', 300, 0.8, -1], ['highshelf', 7000, 0.7, 3]], // a little air on top
};

const A = ['Bb', 'F7', 'Bb', 'Eb Edim7', 'Bb/F', 'G7', 'Cm7 F7', 'Bb F7'];
const B = ['Eb', 'Eb', 'Bb/D', 'Bb', 'Cm', 'F7', 'Bb', 'F7'];

const MEL_A = `
Bb2:1 D3:1 F3:.5 F#3:.5 G3:1
A3:.5 G3:.5 F3:.5 Eb3:.5 C3:1 r:1
D3:.5 Eb3:.5 E3:.5 F3:.5 D4:1 Bb3:1
G3:1 Bb3:1 Db4:1 Bb3:1
D4:1.5 C4:.5 Bb3:1 F3:1
B3:.5 C4:.5 D4:.5 B3:.5 G3:1 r:1
Eb3:.5 G3:.5 C4:1 A3:.5 F3:.5 Eb3:1
D3:1 Bb2:1 C3:.5 r:.5 F2:1`;
const MEL_B = `
G4:.5 G4:.5 Bb4:.5 G4:.5 Eb5:1 r:1
C5:.5 Bb4:.5 G4:.5 F4:.5 Eb4:1 r:1
F4:.5 F4:.5 Bb4:.5 F4:.5 D5:1 r:1
Eb5:.5 D5:.5 C5:.5 Bb4:.5 F4:1 r:1
G4:.5 C5:.5 Eb5:.5 C5:.5 G5:1 F5:.5 Eb5:.5
C5:.5 A4:.5 F4:.5 A4:.5 C5:1 Eb5:1
D5:1.5 r:2.5`;
// bassoon answers in B (beat offsets inside the bar)
const ANSWERS = ['Eb3:.5 Bb2:.5', 'G2:.5 Eb2:.5', 'Bb2:.5 F2:.5', 'D3:.5 Bb2:.5', 'C3:.5 G2:.5', 'F2:.5 A2:.5'];

export function build() {
  const s = new Song({ id: 'dazed', bpm: 100, bars: 32, seed: 31 });
  s.bus('bassoon', { level: 0, reverb: 0.18, pan: -0.05 })
    .bus('xylo', { level: -5, reverb: 0.2, pan: 0.3 })
    .bus('pizzmel', { level: -1, reverb: 0.25, pan: 0.15 })
    .bus('tuba', { level: -4, reverb: 0.1, human: 0.004 })
    .bus('pizz', { level: -8, reverb: 0.22, pan: 0.25 })
    .bus('clar', { level: -9, reverb: 0.25, pan: -0.3 })
    .bus('wood', { level: -13, reverb: 0.15, pan: -0.4 })
    .bus('perc', { level: -11, reverb: 0.15 })
    .bus('fx', { level: -7, reverb: 0.35, pan: 0.2 });

  const pA = s.prog(A, 0);
  const pA2 = s.prog(A, 8);
  const pB = s.prog(B, 16);
  const pA3 = s.prog(A, 24);
  const pBmain = pB.slice(0, 7);
  const accomp = [...pA, ...pA2, ...pBmain, ...pA3];

  // bassoon melody (staccato, waddling)
  const bsn = { gate: 0.55, vel: 0.85 };
  s.mel('bassoon', 'bassoon', 0, MEL_A, bsn);
  s.mel('bassoon', 'bassoon', 32, MEL_A, bsn);
  s.mel('xylo', 'marimba', 32, MEL_A, { transpose: 24, vel: 0.6, gate: 0.5 });
  s.mel('bassoon', 'bassoon', 96, MEL_A, bsn);
  s.mel('clar', 'clarinet', 96, MEL_A, { transpose: 12, vel: 0.55, gate: 0.5 });

  // B: pizzicato rice tune with bassoon answers
  s.mel('pizzmel', 'pizz', 64, MEL_B, { vel: 0.9, gate: 0.9 });
  s.mel('pizzmel', 'bell', 64, MEL_B, { kind: 'celesta', vel: 0.35, gate: 0.5, transpose: 12 });
  ANSWERS.forEach((a, k) => s.mel('bassoon', 'bassoon', (16 + k) * 4 + 3, a, { gate: 0.5, vel: 0.75 }));

  // oom-pah: tuba on 1 & 3, pizz chords on 2 & 4
  s.bassPat('tuba', 'tuba', accomp, [[0, 'R', 0.6, 1], [2, '-5', 0.6, 0.85]], { lo: 38, vel: 0.85, every: 4 });
  s.stabs('pizz', 'pizz', accomp, [1, 3], { lo: 58, dur: 0.2, vel: 0.6, every: 4, omitRoot: true });
  for (const [a, b] of [[0, 23], [24, 32]]) s.drums('wood', 'woodblock', a, b, '..x...x...x...x.', { vel: 0.45, freq: 1250 });
  s.drums('perc', 'snare', 0, 15, '....-.......-...', { vel: 0.45, bright: 4000, decay: 0.07 });
  s.drums('perc', 'snare', 24, 31, '....-.......-...', { vel: 0.45, bright: 4000, decay: 0.07 });
  s.drums('perc', 'kick', 24, 31, 'x.......x.......', { vel: 0.5, decay: 0.12 });

  // bar 23: "server busy" freeze — the band stops, clock ticks, one lost bassoon note.
  for (let k = 0; k < 8; k++) s.hit('wood', 'tick', 23 * 4 + k * 0.5, k % 2 ? 0.6 : 0.85, { freq: k % 2 ? 2600 : 3300 });
  s.note('bassoon', 'bassoon', 23 * 4 + 0.5, 1.6, 'F2', 0.8, { vibDepth: 0.012, vibRate: 3 });
  s.note('bassoon', 'bassoon', 23 * 4 + 2.5, 0.25, 'E2', 0.6);
  s.note('bassoon', 'bassoon', 23 * 4 + 3, 0.25, 'F2', 0.7);
  s.note('pizz', 'pizz', 23 * 4 + 3.5, 0.2, ['F3', 'A3', 'C4', 'Eb4'], 0.7);

  // comic accents: xylophone run up into A', slide-ish tuba glissando into A''
  s.mel('xylo', 'marimba', 7 * 4 + 2, 'F5:.25 G5:.25 A5:.25 C6:.25 Eb6:.5 r:.5', { vel: 0.7 });
  s.mel('fx', 'bell', 15 * 4 + 3, 'Bb6:.5 F6:.5', { kind: 'glock', vel: 0.6 });
  s.mel('tuba', 'tuba', 31 * 4 + 2, 'C2:.5 D2:.5 E2:.5 F2:.5', { vel: 0.7, gate: 0.7 });
  return s;
}
