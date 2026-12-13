// Chroma-key generated sprites (art/gen/<char>_<expr>.png on #00FF00) into public/img/chara/<char>/<expr>.webp.
// Every expression of a character is normalised to the same canvas: the figure's bounding box is scaled to a
// fixed height, feet on the bottom margin, horizontally centred on the alpha centroid. Expression swaps then
// don't make the figure jump even when the generator framed the variant slightly differently.
// usage: node tools/art/key.mjs [--force] [name ...]
import { execFileSync } from 'node:child_process'
import { readdirSync, existsSync, mkdirSync, statSync } from 'node:fs'
import { resolve, dirname } from 'node:path'

const ROOT = resolve(dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '../..')
const CHARS = ['claude', 'gpt', 'gemini', 'deepseek', 'me']
const CANVAS_W = 1100
const CANVAS_H = 1440
const FIG_H = 1400 // figure height inside the canvas; bottom margin = CANVAS_H - FIG_H - top margin
const BOTTOM = 16
const KEY = 'colorkey=0x00FF00:0.28:0.10,despill=type=green:mix=0.6:expand=0.1,format=rgba'

const args = process.argv.slice(2)
const force = args.includes('--force')
const names = args.filter((a) => !a.startsWith('--'))

function probe(src) {
  const info = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', src]).toString().trim()
  const [w, h] = info.split(',').map(Number)
  const raw = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', src, '-vf', KEY, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: w * h * 4 + 1024 })
  let x0 = w, y0 = h, x1 = -1, y1 = -1, mass = 0, mx = 0
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = raw[(y * w + x) * 4 + 3]
      if (a < 128) continue
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
      mass++
      mx += x
    }
  }
  if (x1 < 0) throw new Error(`empty sprite: ${src}`)
  return { x0, y0, x1, y1, cx: mx / mass }
}

let n = 0
for (const f of readdirSync(resolve(ROOT, 'art/gen'))) {
  const m = f.match(/^([a-z]+)_([a-z0-9_]+)\.png$/)
  if (!m || !CHARS.includes(m[1])) continue
  if (names.length && !names.includes(`${m[1]}_${m[2]}`)) continue
  const src = resolve(ROOT, 'art/gen', f)
  const out = resolve(ROOT, 'public/img/chara', m[1], `${m[2]}.webp`)
  if (!force && existsSync(out) && statSync(out).mtimeMs > statSync(src).mtimeMs) continue
  const b = probe(src)
  const s = FIG_H / (b.y1 - b.y0 + 1)
  // crop to the bbox, scale, then place: centroid at canvas centre, feet BOTTOM px above the canvas bottom
  const cw = b.x1 - b.x0 + 1
  const ch = b.y1 - b.y0 + 1
  const sw = Math.round(cw * s)
  const ox = Math.round(CANVAS_W / 2 - (b.cx - b.x0) * s)
  const oy = CANVAS_H - BOTTOM - FIG_H
  const vf = `${KEY},crop=${cw}:${ch}:${b.x0}:${b.y0},scale=${sw}:${FIG_H}:flags=lanczos,` +
    `pad=w=max(iw\\,${CANVAS_W})+${Math.abs(ox)}*2:h=${CANVAS_H}:x=${Math.abs(ox)}+${ox}:y=${oy}:color=0x00000000,` +
    `crop=${CANVAS_W}:${CANVAS_H}:${Math.abs(ox)}:0`
  mkdirSync(dirname(out), { recursive: true })
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', src, '-vf', vf, '-c:v', 'libwebp', '-quality', '88', out])
  console.log(`${m[1]}/${m[2]}.webp ${(statSync(out).size / 1024).toFixed(0)} KB (bbox ${cw}x${ch}, cx ${b.cx.toFixed(0)})`)
  n++
}
// Derived expression: Claude "limit" (quota used up) is her normal sprite in greyscale. It must be made from the
// keyed sprite, not the green-screen PNG, or the green turns grey and can no longer be keyed out.
{
  const src = resolve(ROOT, 'public/img/chara/claude/normal.webp')
  const out = resolve(ROOT, 'public/img/chara/claude/limit.webp')
  if (existsSync(src) && (force || !existsSync(out) || statSync(out).mtimeMs < statSync(src).mtimeMs)) {
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', src, '-vf', 'format=rgba,colorchannelmixer=.3:.4:.3:0:.3:.4:.3:0:.3:.4:.3:0:0:0:0:1', '-c:v', 'libwebp', '-quality', '88', out])
    console.log('claude/limit.webp (derived greyscale)')
    n++
  }
}
console.log(`${n} sprite(s) keyed`)
