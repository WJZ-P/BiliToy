// Convert generated backgrounds, CGs, stickers and NPC sprites into the files the engine loads.
//   art/gen/bg/<id>.png            -> public/img/bg/<id>.webp        (centre-cropped to 16:9, 1920x1080)
//   art/gen/cg/<id>.png            -> public/img/cg/<id>.webp        (same)
//   art/gen/sticker/deepseek_<id>.png (green screen) -> public/img/sticker/deepseek/<id>.webp (512x512, keyed)
//   art/gen/npc/<id>_<expr>.png (green screen)       -> public/img/chara/<id>/<expr>.webp
// usage: node tools/art/publish.mjs [--force]
import { execFileSync } from 'node:child_process'
import { readdirSync, existsSync, mkdirSync, statSync } from 'node:fs'
import { resolve, dirname } from 'node:path'

const ROOT = resolve(dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '../..')
const force = process.argv.includes('--force')
const KEY = 'colorkey=0x00FF00:0.28:0.10,despill=type=green:mix=0.6:expand=0.1,format=rgba'

function convert(src, out, vf, quality = 84) {
  if (!force && existsSync(out) && statSync(out).mtimeMs > statSync(src).mtimeMs) return false
  mkdirSync(dirname(out), { recursive: true })
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', src, '-vf', vf, '-c:v', 'libwebp', '-quality', String(quality), out])
  console.log(`${out.slice(ROOT.length + 1)} ${(statSync(out).size / 1024).toFixed(0)} KB`)
  return true
}

const list = (d) => (existsSync(resolve(ROOT, d)) ? readdirSync(resolve(ROOT, d)).filter((f) => f.endsWith('.png')) : [])
const WIDE = 'scale=1920:1080:force_original_aspect_ratio=increase:flags=lanczos,crop=1920:1080'
let n = 0
for (const f of list('art/gen/bg')) n += convert(resolve(ROOT, 'art/gen/bg', f), resolve(ROOT, 'public/img/bg', f.replace('.png', '.webp')), WIDE)
for (const f of list('art/gen/cg')) n += convert(resolve(ROOT, 'art/gen/cg', f), resolve(ROOT, 'public/img/cg', f.replace('.png', '.webp')), WIDE, 86)
for (const f of list('art/gen/sticker')) {
  const m = f.match(/^deepseek_(.+)\.png$/)
  if (m) n += convert(resolve(ROOT, 'art/gen/sticker', f), resolve(ROOT, 'public/img/sticker/deepseek', `${m[1]}.webp`), `${KEY},scale=512:512:flags=lanczos`, 86)
}
for (const f of list('art/gen/npc')) {
  const m = f.match(/^(.+)_([a-z0-9]+)\.png$/)
  if (m) n += convert(resolve(ROOT, 'art/gen/npc', f), resolve(ROOT, 'public/img/chara', m[1], `${m[2]}.webp`), `${KEY},scale=-2:1440:flags=lanczos`, 86)
}
console.log(`${n} file(s) converted`)
