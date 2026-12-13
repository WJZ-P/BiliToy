#!/usr/bin/env node
// 预告片合成：build/frames 的逐帧截图 + 游戏自己的 BGM/音效 → trailer.mp4；build/cover.png → cover.jpg。
//   node trailer/compose.mjs           混音 + 响度 + 编码 + 封面 + 抽检帧
//   node trailer/compose.mjs --audio   只重做混音（build/mix.wav、build/master.wav）
// 先跑 node trailer/capture.mjs。时间线和声音提示点都在 shots.mjs。
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { FPS, TOTAL, MUSIC, SFX, SHOTS, typingCues } from './shots.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..')
const BUILD = join(HERE, 'build')
const AUDIO = join(ROOT, 'public', 'audio')
const TARGET_I = -14
const TARGET_TP = -3
mkdirSync(BUILD, { recursive: true })

function ff(args) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-y', ...args], { cwd: BUILD, encoding: 'utf8', maxBuffer: 1 << 28 })
  if (r.status !== 0) throw new Error('ffmpeg 失败：\n' + String(r.stderr).slice(-3000))
  return r.stderr
}
const db = (g) => Math.pow(10, g / 20).toFixed(4)

// ---------------------------------------------------------------- 混音
function mix() {
  const inputs = []
  const chains = []
  const add = (file, { at, from = 0, len, gain = 0, fadeIn = 0, fadeOut = 0.02 }) => {
    const i = inputs.length / 2
    inputs.push('-i', file)
    const f = [`atrim=start=${from.toFixed(4)}${len ? `:end=${(from + len).toFixed(4)}` : ''}`, 'asetpts=PTS-STARTPTS', 'aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo', `volume=${db(gain)}`]
    if (fadeIn > 0) f.push(`afade=t=in:st=0:d=${fadeIn}`)
    if (len && fadeOut > 0) f.push(`afade=t=out:st=${Math.max(0, len - fadeOut).toFixed(4)}:d=${fadeOut}`)
    const ms = Math.round(at * 1000)
    f.push(`adelay=${ms}|${ms}`)
    chains.push(`[${i}:a]${f.join(',')}[a${i}]`)
  }
  for (const m of MUSIC) add(join(AUDIO, 'bgm', m.id + '.ogg'), { at: m.at, from: m.from, len: m.to - m.at, gain: m.gain - 3, fadeIn: m.fadeIn, fadeOut: m.fadeOut })
  for (const s of SFX) add(join(AUDIO, 'sfx', s.id + '.ogg'), { at: s.at, len: s.len, gain: s.gain, fadeOut: s.len ? 0.25 : 0 })
  // 打字声：typing.ogg 一段 1.67 s，长句就接着铺
  for (const c of typingCues()) {
    for (let t = 0; t < c.len - 0.05; t += 1.6) {
      const len = Math.min(1.6, c.len - t)
      add(join(AUDIO, 'sfx', 'typing.ogg'), { at: c.at + t, len, gain: c.fast ? -9 : -13, fadeOut: 0.06 })
    }
  }
  const n = inputs.length / 2
  const graph = chains.join(';') + ';' + Array.from({ length: n }, (_, i) => `[a${i}]`).join('') + `amix=inputs=${n}:normalize=0:dropout_transition=0,apad,atrim=end=${TOTAL.toFixed(3)},alimiter=limit=0.42:attack=3:release=60:level=0:asc=1[out]`
  ff([...inputs, '-filter_complex', graph, '-map', '[out]', '-ar', '48000', '-ac', '2', '-c:a', 'pcm_f32le', 'mix.wav'])
  console.log(`[mix] ${n} 条音轨 → build/mix.wav`)

  // 两遍 loudnorm：先测，再按测量值线性归一（必要时 loudnorm 自带真峰值限制）
  const m1 = ff(['-i', 'mix.wav', '-af', `loudnorm=I=${TARGET_I}:TP=${TARGET_TP}:LRA=11:print_format=json`, '-f', 'null', '-'])
  const j = JSON.parse(m1.slice(m1.lastIndexOf('{'), m1.lastIndexOf('}') + 1))
  console.log(`[mix] 原始：I ${j.input_i} LUFS, TP ${j.input_tp} dBTP, LRA ${j.input_lra}`)
  ff(['-i', 'mix.wav', '-af', `loudnorm=I=${TARGET_I}:TP=${TARGET_TP}:LRA=11:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true,aresample=48000`, '-ar', '48000', '-ac', '2', '-c:a', 'pcm_s24le', 'master.wav'])
  console.log('[mix] → build/master.wav')
}

// ---------------------------------------------------------------- 响度报告
export function loudness(file) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-filter_complex', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 28 })
  const s = String(r.stderr)
  const tail = s.slice(s.lastIndexOf('Summary:'))
  const num = (re) => Number((tail.match(re) || [])[1])
  return { I: num(/I:\s+(-?[\d.]+) LUFS/), LRA: num(/LRA:\s+(-?[\d.]+) LU/), TP: num(/Peak:\s+(-?[\d.]+) dBFS/) }
}

// ---------------------------------------------------------------- 编码
function encode() {
  const frames = join(BUILD, 'frames')
  const n = readdirSync(frames).filter((f) => f.endsWith('.jpg')).length
  const want = Math.round(TOTAL * FPS)
  if (n !== want) throw new Error(`帧数 ${n} ≠ ${want}（先跑 node trailer/capture.mjs）`)
  ff(['-framerate', String(FPS), '-i', join('frames', '%06d.jpg'), '-i', 'master.wav',
    '-map', '0:v', '-map', '1:a', '-vf', 'scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-r', String(FPS), '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2', '-movflags', '+faststart', join(HERE, 'trailer.mp4')])
  console.log(`[enc] ${n} 帧 → trailer/trailer.mp4 (${(statSync(join(HERE, 'trailer.mp4')).size / 1048576).toFixed(1)} MB)`)
}

function cover() {
  if (!existsSync(join(BUILD, 'cover.png'))) throw new Error('缺 build/cover.png（capture.mjs 会顺手截）')
  ff(['-i', 'cover.png', '-q:v', '2', join(HERE, 'cover.jpg')])
  ff(['-i', join(HERE, 'cover.jpg'), '-vf', 'scale=480:270', join(BUILD, 'cover_thumb.jpg')])
  console.log('[cov] → trailer/cover.jpg（缩略图 build/cover_thumb.jpg）')
}

// 抽检帧：每个段落挑一张
function checkFrames() {
  const dir = join(BUILD, 'check')
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  const pick = ['cold_template', 'cold_error', 'title', 'claude', 'gpt', 'gemini', 'deepseek', 'battle_card', 'code', 'monty', 'fest_rain_bowls', 'fest_end_gpt', 'endcard', 'sting']
  for (const id of pick) {
    const s = SHOTS.find((q) => q.id === id)
    const t = Math.min(s.end - 0.05, s.start + (s.end - s.start) * 0.7)
    ff(['-ss', t.toFixed(3), '-i', join(HERE, 'trailer.mp4'), '-frames:v', '1', '-q:v', '3', join(dir, `${t.toFixed(2).padStart(5, '0')}_${id}.jpg`)])
  }
  console.log(`[chk] ${pick.length} 张 → build/check/`)
}

mix()
if (!process.argv.includes('--audio')) {
  encode()
  cover()
  checkFrames()
  const L = loudness(join(HERE, 'trailer.mp4'))
  console.log(`[chk] 成片响度：I ${L.I} LUFS, LRA ${L.LRA} LU, true peak ${L.TP} dBTP`)
} else {
  const L = loudness(join(BUILD, 'master.wav'))
  console.log(`[chk] master.wav：I ${L.I} LUFS, LRA ${L.LRA} LU, true peak ${L.TP} dBTP`)
}
