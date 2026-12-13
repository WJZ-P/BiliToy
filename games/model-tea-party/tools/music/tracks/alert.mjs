// alert — cold, quiet tension for "she almost found out" / customer-service-template mode.
// A minor, 90 BPM, 24 bars (64 s). Glassy sine pad, heartbeat pulse, clock ticks, sneaky
// pizzicato walk and a low clarinet motif; B section switches to cold monitor pings.
// Form: A (sneaky) | B (cold pings, faster heartbeat) | A' (sneaky + pings) -> back to A.
import { Song } from '../lib/song.mjs';

export const mix = {
  reverb: { room: 0.85, damp: 0.25, wet: 0.45, highcut: 11000 },
  delay: { beats: 0.75, feedback: 0.42, wet: 0.4, highcut: 7000 },
  targetLufs: -18,
};

const A = ['Am', 'Am', 'Dm/F', 'E7', 'Am', 'Am', 'F7', 'E7'];
const B = ['Dm', 'Dm', 'Am', 'Am', 'Bb7', 'Bb7', 'E7sus4', 'E7'];

const MOTIF = `
r:1 E3:.5 r:.5 A3:.5 r:.5 C4:.5 B3:.5
A3:.5 r:1.5 r:1 G#3:.5 A3:.5
r:1 F3:.5 r:.5 A3:.5 r:.5 D4:.5 C#4:.5
D4:.5 r:.5 B3:.5 G#3:.5 E3:1 r:1
r:1 E3:.5 r:.5 A3:.5 r:.5 C4:.5 B3:.5
A3:.5 r:.5 C4:.5 D#4:.5 E4:1 r:1
Eb4:.5 r:.5 C4:.5 A3:.5 F3:1 r:1
G#3:.5 B3:.5 D4:.5 F4:.5 E4:1 r:1`;
const PINGS = `
A5:1 r:1 F5:.5 E5:.5 D5:1
r:2 C#5:1 D5:1
E5:1 r:1 C5:.5 B4:.5 A4:1
r:2 G#4:1 A4:1
D5:1 r:.5 F5:.5 Ab5:1 r:1
F5:.5 D5:.5 Bb4:1 r:2
A4:1 B4:1 D5:1 r:1
G#4:1 r:1 B4:.5 r:.5 D5:1`;

export function build() {
  const s = new Song({ id: 'alert', bpm: 90, bars: 24, seed: 51 });
  s.bus('clar', { level: 0, reverb: 0.25, delay: 0.08, pan: -0.1 })
    .bus('ping', { level: -1, reverb: 0.4, delay: 0.35, pan: 0.15, human: 0 })
    .bus('pizz', { level: -3, reverb: 0.2, pan: 0.2, human: 0.004 })
    .bus('cold', { level: -8, reverb: 0.5 })
    .bus('drone', { level: -10, reverb: 0.2 })
    .bus('heart', { level: -7, reverb: 0.06, human: 0 })
    .bus('tick', { level: -12, reverb: 0.2, pan: -0.3, human: 0 })
    .bus('scan', { level: -13, reverb: 0.5, delay: 0.5, pan: 0.4, human: 0 });

  const pA = s.prog(A, 0), pB = s.prog(B, 8), pA2 = s.prog(A, 16);
  const all = [...pA, ...pB, ...pA2];

  s.mel('clar', 'clarinet', 0, MOTIF, { gate: 0.55, vel: 0.75 });
  s.mel('clar', 'clarinet', 64, MOTIF, { gate: 0.55, vel: 0.75 });
  s.mel('ping', 'ping', 32, PINGS, { transpose: 12, vel: 0.75 });
  // A': a few cold pings answer the motif
  for (const [bar, n] of [[16, 'E6'], [18, 'D6'], [20, 'C6'], [22, 'B5']]) s.note('ping', 'ping', bar * 4 + 3.5, 0.5, n, 0.55);

  // sneaky pizzicato walk
  s.bassPat('pizz', 'pizz', all, [[0, 'R', 0.3, 1], [1.5, '-5', 0.3, 0.7], [2, 'R', 0.3, 0.85], [3, '3', 0.3, 0.75], [3.5, 'A', 0.3, 0.7]], { lo: 40, vel: 0.8, every: 4 });

  // cold sine pad (dimmer in A, colder/higher in B), low drone pedal
  s.pads('cold', 'coldPad', pA, { lo: 64, vel: 0.5 });
  s.pads('cold', 'coldPad', pB, { lo: 69, vel: 0.7 });
  s.pads('cold', 'coldPad', pA2, { lo: 64, vel: 0.6 });
  for (let bar = 0; bar < 24; bar += 4) s.note('drone', 'softPad', bar * 4, 16, bar >= 8 && bar < 16 ? ['D2', 'A2'] : ['A1', 'E2'], 0.6, { attack: 2, release: 2 });

  // heartbeat: lub-dub every 2 beats in A, every beat in B
  const beat = (b, v) => {
    s.hit('heart', 'kick', b, v, { f0: 42, f1: 30, decay: 0.14 });
    s.hit('heart', 'kick', b + 0.3, v * 0.7, { f0: 40, f1: 25, decay: 0.12 });
  };
  for (let b = 0; b < 96; b += (b >= 32 && b < 64 ? 1 : 2)) beat(b, b >= 32 && b < 64 ? 0.8 : 0.65);

  // clock ticks (tick-tock) and a radar-ish scan every two bars
  s.drums('tick', 'tick', 0, 24, 'x.o.x.o.x.o.x.o.', { vel: 0.7 });
  for (let bar = 1; bar < 24; bar += 2) s.note('scan', 'ping', bar * 4 + 2, 0.2, 'A6', 0.35);
  return s;
}
