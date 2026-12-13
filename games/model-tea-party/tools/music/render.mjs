// Render all BGM loops and SFX to public/audio/{bgm,sfx}/*.ogg and verify them.
//
//   node tools/music/render.mjs            # everything
//   node tools/music/render.mjs title duel # selected BGM/SFX ids
//   node tools/music/render.mjs bgm        # all BGM   (or: sfx)
//   node tools/music/render.mjs --check    # only re-run the checks on existing .ogg files
//
// Requires ffmpeg/ffprobe on PATH (libvorbis encoder).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { SR, Stereo, wavBytes, stereoFromF32le } from './lib/dsp.mjs';
import { SFX } from './sfx.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GAME = path.resolve(HERE, '../..');
const BGM_DIR = path.join(GAME, 'public/audio/bgm');
const SFX_DIR = path.join(GAME, 'public/audio/sfx');
const BUILD = path.join(HERE, 'build');
const PREVIEW = path.join(HERE, 'preview');
const BGM = ['title', 'daily', 'dazed', 'duel', 'alert', 'tender', 'festival'];

for (const d of [BGM_DIR, SFX_DIR, BUILD, PREVIEW]) fs.mkdirSync(d, { recursive: true });

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { maxBuffer: 1 << 30, ...opts });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} failed:\n${r.stderr?.toString()}`);
  return r;
}

function encode(wav, ogg) {
  run('ffmpeg', ['-y', '-v', 'error', '-i', wav, '-c:a', 'libvorbis', '-q:a', '4', ogg]);
}

function decode(file) {
  const r = run('ffmpeg', ['-v', 'error', '-i', file, '-f', 'f32le', '-ac', '2', '-ar', String(SR), '-']);
  return stereoFromF32le(r.stdout);
}

function probeDuration(file) {
  const r = run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]);
  return Number(r.stdout.toString().trim());
}

function ebur128(file) {
  const r = spawnSync('ffmpeg', ['-nostats', '-i', file, '-af', 'ebur128=peak=true+sample:framelog=quiet', '-f', 'null', '-'], { maxBuffer: 1 << 26 });
  const s = r.stderr.toString();
  const sum = s.slice(s.lastIndexOf('Summary:'));
  const num = (re) => { const m = re.exec(sum); return m ? Number(m[1]) : NaN; };
  return {
    I: num(/I:\s+(-?[\d.]+|-inf) LUFS/),
    LRA: num(/LRA:\s+(-?[\d.]+) LU/),
    truePeak: num(/True peak:\s+Peak:\s+(-?[\d.]+|-inf) dBFS/),
    samplePeak: num(/Sample peak:\s+Peak:\s+(-?[\d.]+|-inf) dBFS/),
  };
}

function wav16(sig) {
  const n = sig.n;
  const buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 4, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 4, 40);
  const c = (x) => Math.max(-32768, Math.min(32767, Math.round(x * 32767)));
  for (let i = 0; i < n; i++) { buf.writeInt16LE(c(sig.L[i]), 44 + i * 4); buf.writeInt16LE(c(sig.R[i]), 46 + i * 4); }
  return buf;
}

/**
 * Seam check on the decoded file: compare the jump across the loop point (last sample -> first
 * sample) with the distribution of ordinary sample-to-sample jumps inside the track.
 */
function seamCheck(id, dec, expectedN) {
  const n = dec.n;
  const d1 = [];
  const d2 = [];
  for (const ch of [dec.L, dec.R]) {
    for (let i = 1; i < n - 1; i += 3) {
      d1.push(Math.abs(ch[i + 1] - ch[i]));
      d2.push(Math.abs(ch[i + 1] - 2 * ch[i] + ch[i - 1]));
    }
  }
  d1.sort((a, b) => a - b);
  d2.sort((a, b) => a - b);
  const pct = (arr, q) => arr[Math.min(arr.length - 1, Math.floor(arr.length * q))];
  const rank = (arr, v) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] < v) lo = m + 1; else hi = m; } return lo / arr.length; };
  const res = { samples: n, expected: expectedN, channels: [] };
  for (const [name, ch] of [['L', dec.L], ['R', dec.R]]) {
    const j1 = Math.abs(ch[0] - ch[n - 1]);
    const j2 = Math.abs(ch[0] - 2 * ch[n - 1] + ch[n - 2]);
    const j2b = Math.abs(ch[1] - 2 * ch[0] + ch[n - 1]);
    // local context: largest ordinary jump / curvature within +-10 ms of the seam (seam pair excluded)
    const at = (i) => ch[((i % n) + n) % n];
    let lj = 0, lc = 0;
    for (let i = -441; i <= 441; i++) {
      if (i === -1 || i === 0) continue;
      lj = Math.max(lj, Math.abs(at(i + 1) - at(i)));
      lc = Math.max(lc, Math.abs(at(i + 1) - 2 * at(i) + at(i - 1)));
    }
    res.channels.push({ ch: name, last: ch[n - 1], first: ch[0], jump: j1, jumpPct: rank(d1, j1), curv: Math.max(j2, j2b), curvPct: rank(d2, Math.max(j2, j2b)), localJump: lj, localCurv: lc });
  }
  res.p999Jump = pct(d1, 0.999);
  res.maxJump = d1[d1.length - 1];
  res.p999Curv = pct(d2, 0.999);
  // preview: last 4 s + first 4 s
  const k = Math.min(4 * SR, Math.floor(n / 2));
  const pv = new Stereo(2 * k);
  pv.L.set(dec.L.subarray(n - k), 0); pv.R.set(dec.R.subarray(n - k), 0);
  pv.L.set(dec.L.subarray(0, k), k); pv.R.set(dec.R.subarray(0, k), k);
  fs.writeFileSync(path.join(PREVIEW, `${id}_seam.wav`), wav16(pv));
  return res;
}

function sizeKB(f) { return fs.statSync(f).size / 1024; }

async function doBgm(id, checkOnly) {
  const ogg = path.join(BGM_DIR, `${id}.ogg`);
  let expectedN = null;
  let src = null;
  if (!checkOnly) {
    const t0 = Date.now();
    const mod = await import(`./tracks/${id}.mjs`);
    const song = mod.build();
    const r = song.render(mod.mix || {});
    expectedN = song.loopN;
    src = r.sig;
    var barN = song.loopN / song.bars;
    const wav = path.join(BUILD, `${id}.wav`);
    fs.writeFileSync(wav, wavBytes(r.sig));
    encode(wav, ogg);
    fs.unlinkSync(wav); // intermediate float WAV is large; the .ogg is the artifact
    console.log(`[${id}] rendered ${(song.loopN / SR).toFixed(2)} s (${song.bars} bars @ ${song.bpm} BPM) in ${((Date.now() - t0) / 1000).toFixed(1)} s; internal LUFS ${r.lufs.toFixed(2)}, peak ${(20 * Math.log10(r.peak)).toFixed(2)} dBFS`);
    for (const s of r.stats) console.log(`    bus ${s.bus.padEnd(10)} raw ${s.rawLufs.toFixed(1).padStart(6)} LUFS  gain ${s.gainDb.toFixed(1).padStart(6)} dB`);
  }
  const dec = decode(ogg);
  const seam = seamCheck(id, dec, expectedN);
  if (src && src.n === dec.n) {
    const rms = (a, b) => { let e = 0, k = 0; for (let i = a; i < b; i++) { e += (dec.L[i] - src.L[i]) ** 2 + (dec.R[i] - src.R[i]) ** 2; k += 2; } return Math.sqrt(e / k); };
    const W = 4096, m = dec.n >> 1;
    seam.codecErr = { head: rms(0, W), mid: rms(m, m + W), tail: rms(dec.n - W, dec.n) };
    // high-frequency energy (RMS of 2nd difference, +-32 samples) at the seam vs at every other bar line
    const hf = (c) => { let e = 0; for (const ch of [dec.L, dec.R]) for (let i = c - 32; i < c + 32; i++) { const at = (k) => ch[((k % dec.n) + dec.n) % dec.n]; const d = at(i + 1) - 2 * at(i) + at(i - 1); e += d * d; } return Math.sqrt(e / 128); };
    const bars = [];
    for (let k = 1; k * barN < dec.n - 1; k++) bars.push(hf(Math.round(k * barN)));
    bars.sort((x, y) => x - y);
    seam.barHf = { seam: hf(0), median: bars[bars.length >> 1], max: bars[bars.length - 1] };
  }
  const loud = ebur128(ogg);
  return { id, kind: 'bgm', file: path.relative(GAME, ogg), duration: probeDuration(ogg), kb: sizeKB(ogg), ...loud, seam };
}

async function doSfx(id, checkOnly) {
  const ogg = path.join(SFX_DIR, `${id}.ogg`);
  if (!checkOnly) {
    const sig = SFX[id]();
    const wav = path.join(BUILD, `sfx_${id}.wav`);
    fs.writeFileSync(wav, wavBytes(sig));
    encode(wav, ogg);
    fs.unlinkSync(wav); // intermediate float WAV is large; the .ogg is the artifact
  }
  const dec = decode(ogg);
  let pk = 0;
  for (let i = 0; i < dec.n; i++) pk = Math.max(pk, Math.abs(dec.L[i]), Math.abs(dec.R[i]));
  const seam = SFX[id].loop ? seamCheck('sfx_' + id, dec, null) : null;
  return { id, kind: 'sfx', file: path.relative(GAME, ogg), duration: probeDuration(ogg), kb: sizeKB(ogg), decodedPeak: 20 * Math.log10(pk), ...ebur128(ogg), seam };
}

const argv = process.argv.slice(2);
const checkOnly = argv.includes('--check');
let ids = argv.filter((a) => !a.startsWith('--'));
if (!ids.length) ids = [...BGM, ...Object.keys(SFX)];
ids = ids.flatMap((x) => (x === 'bgm' ? BGM : x === 'sfx' ? Object.keys(SFX) : [x]));

const results = [];
for (const id of ids) {
  if (BGM.includes(id)) results.push(await doBgm(id, checkOnly));
  else if (SFX[id]) results.push(await doSfx(id, checkOnly));
  else throw new Error('unknown id ' + id);
}

console.log('\n=== report ===');
for (const r of results) {
  if (r.kind === 'bgm') {
    const s = r.seam;
    console.log(`${r.file.padEnd(28)} ${r.duration.toFixed(3).padStart(8)} s ${r.kb.toFixed(0).padStart(6)} KB  I ${r.I} LUFS  LRA ${r.LRA} LU  TP ${r.truePeak} dBTP  SP ${r.samplePeak} dBFS`);
    console.log(`    decoded samples ${s.samples}${s.expected ? ` (expected ${s.expected})` : ''}; ordinary jump p99.9 ${s.p999Jump.toFixed(4)} max ${s.maxJump.toFixed(4)}; curvature p99.9 ${s.p999Curv.toFixed(4)}`);
    if (s.codecErr) console.log(`    codec error vs source (RMS): head ${s.codecErr.head.toExponential(2)} mid ${s.codecErr.mid.toExponential(2)} tail ${s.codecErr.tail.toExponential(2)}`);
    if (s.barHf) console.log(`    HF energy at seam ${s.barHf.seam.toFixed(4)} vs other bar lines median ${s.barHf.median.toFixed(4)} max ${s.barHf.max.toFixed(4)}`);
    for (const c of s.channels) console.log(`    seam ${c.ch}: ${c.last.toFixed(4)} -> ${c.first.toFixed(4)}  jump ${c.jump.toFixed(4)} (pct ${(c.jumpPct * 100).toFixed(1)})  curvature ${c.curv.toFixed(4)} (pct ${(c.curvPct * 100).toFixed(1)}); local +-10ms max jump ${c.localJump.toFixed(4)} curvature ${c.localCurv.toFixed(4)} -> seam/local ${(c.jump / c.localJump).toFixed(2)} / ${(c.curv / c.localCurv).toFixed(2)}`);
  } else {
    console.log(`${r.file.padEnd(28)} ${r.duration.toFixed(3).padStart(8)} s ${r.kb.toFixed(1).padStart(6)} KB  decoded peak ${r.decodedPeak.toFixed(2)} dBFS  SP ${r.samplePeak} TP ${r.truePeak}  I ${r.I} LUFS`);
    if (r.seam) for (const c of r.seam.channels) console.log(`    loop seam ${c.ch}: samples ${r.seam.samples} jump ${c.jump.toFixed(4)} curvature ${c.curv.toFixed(4)}; local +-10ms max ${c.localJump.toFixed(4)} / ${c.localCurv.toFixed(4)} -> ratio ${(c.jump / c.localJump).toFixed(2)} / ${(c.curv / c.localCurv).toFixed(2)}`);
  }
}
let total = 0;
for (const d of [BGM_DIR, SFX_DIR]) for (const f of fs.readdirSync(d)) total += fs.statSync(path.join(d, f)).size;
console.log(`total public/audio size: ${(total / 1024 / 1024).toFixed(2)} MB`);
fs.writeFileSync(path.join(BUILD, 'report.json'), JSON.stringify(results, null, 2));
