// tender — warm emotional track for endings and heartfelt scenes. Eb major, 70 BPM,
// 24 bars (82.3 s). Piano lead, soft strings, cello-like counter line, light bells.
// Form: A (piano) | B (piano + violin swell) | A' (piano + cello octave below + harp) -> A.
import { Song } from '../lib/song.mjs';

export const mix = {
  reverb: { room: 0.9, damp: 0.5, wet: 0.55, predelay: 0.03 },
  delay: { beats: 1, feedback: 0.25, wet: 0.25 },
  targetLufs: -18,
  eq: [['highpass', 32, 0.7], ['peak', 300, 0.8, -1], ['highshelf', 7000, 0.7, 3]], // a little air on top
};

const A = ['Ebmaj7', 'Bb/D', 'Cm7', 'Abmaj7', 'Fm7', 'Gm7', 'Abmaj7', 'Bbsus4 Bb'];
const B = ['Abmaj7', 'Bb/Ab', 'Gm7', 'Cm7', 'Fm7', 'Gm7 C7', 'Fm7', 'Bb7sus4 Bb7'];

const MEL_A = `
G5:1.5 F5:.5 Eb5:1 Bb4:1
D5:1.5 Eb5:.5 F5:2
G5:1 Bb5:1 G5:1 Eb5:1
C6:1.5 Bb5:.5 G5:2
Ab5:1 G5:.5 F5:.5 Eb5:1 C5:1
D5:1.5 Eb5:.5 F5:1 Bb5:1
C6:1.5 Bb5:.5 Ab5:1 Eb5:1
Eb5:1 F5:1 D5:2`;
const MEL_B = `
Eb5:.5 Ab5:.5 C6:2 Bb5:1
D6:1.5 C6:.5 Bb5:2
G5:1 Bb5:1 D6:1.5 C6:.5
Bb5:1.5 G5:.5 Eb5:2
Ab5:1 C6:1 Eb6:2
D6:1.5 Bb5:.5 G5:1 E5:1
F5:1.5 G5:.5 Ab5:1 C6:1
Bb5:1.5 Ab5:.5 F5:1 D5:1`;
// cello counter-line for A' (long notes, mostly chord thirds/sevenths)
const CELLO = `
G3:2 Bb3:2
F3:4
Eb3:2 G3:2
C4:2 G3:2
Ab3:2 C4:2
Bb3:2 F3:2
Eb3:2 C3:2
Eb3:2 D3:2`;

export function build() {
  const s = new Song({ id: 'tender', bpm: 70, bars: 24, seed: 61 });
  s.bus('piano', { level: 0, reverb: 0.35, delay: 0.06, pan: 0.05 })
    .bus('lh', { level: -6, reverb: 0.32, pan: -0.12 })
    .bus('violin', { level: -3.5, reverb: 0.45, delay: 0.06, pan: 0.2 })
    .bus('cello', { level: -5, reverb: 0.4, pan: -0.25 })
    .bus('pad', { level: -9, reverb: 0.5 })
    .bus('bass', { level: -10, reverb: 0.1, human: 0.003 })
    .bus('bell', { level: -12, reverb: 0.55, delay: 0.3, pan: 0.35 })
    .bus('harp', { level: -11, reverb: 0.45, pan: -0.35, human: 0.003 });

  const pA = s.prog(A, 0), pB = s.prog(B, 8), pA2 = s.prog(A, 16);
  const all = [...pA, ...pB, ...pA2];

  s.mel('piano', 'piano', 0, MEL_A, { gate: 1.05, vel: 0.68 });
  s.mel('piano', 'piano', 32, MEL_B, { gate: 1.05, vel: 0.72 });
  s.mel('violin', 'stringLead', 32, MEL_B, { gate: 1.0, vel: 0.55, attack: 0.25 });
  s.mel('piano', 'piano', 64, MEL_A, { gate: 1.05, vel: 0.7 });
  s.mel('cello', 'stringLead', 64, CELLO, { gate: 1.0, vel: 0.6, attack: 0.35, release: 0.6 });

  s.arp('lh', 'piano', all, { lo: 51, pattern: [0, 2, 3, 4, 5, 4, 3, 2], step: 0.5, gate: 1.8, vel: 0.36, accent: 0.1, bassNote: true, release: 0.6 });
  s.pads('pad', 'softPad', pA, { lo: 55, vel: 0.45, omitRoot: true });
  s.pads('pad', 'stringsPad', pB, { lo: 55, vel: 0.62, omitRoot: true, attack: 1.0 });
  s.pads('pad', 'softPad', pA2, { lo: 55, vel: 0.55, omitRoot: true });
  s.bassPat('bass', 'softBass', [...pB, ...pA2], [[0, 'R', 3.7, 1]], { lo: 36, vel: 0.6 });

  // harp ripples on beat 3 of each A' bar, bells on section downbeats
  s.arp('harp', 'harp', pA2, { lo: 63, pattern: [-1, -1, -1, -1, 0, 1, 2, 3], step: 0.25, vel: 0.45, gate: 1 });
  for (const [b, n] of [[0, 'Bb6'], [32, 'C7'], [64, 'G6'], [94, 'F6']]) s.note('bell', 'bell', b, 1, n, 0.4, { kind: 'celesta' });
  return s;
}
