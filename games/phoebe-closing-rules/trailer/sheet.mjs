// 把 stills/ 里匹配前缀的截图拼成一张预览：node sheet.mjs <前缀> [列数]
import { readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
const [prefix = "", cols = 3, TW = 640, out = "_sheet"] = process.argv.slice(2)
const TH = Math.round(TW * 9 / 16)
const num = (f) => Number(f.replace(/\.jpg$/, '').split('_').slice(-2).join('.').replace(/^[^\d]*\./, '')) || 0
const files = readdirSync(join(here, 'stills')).filter((f) => f.startsWith(prefix) && f.endsWith('.jpg') && !f.startsWith('_'))
  .sort((a, b) => a.replace(/_[\d_]+\.jpg$/, '').localeCompare(b.replace(/_[\d_]+\.jpg$/, '')) || num(a) - num(b))
const rows = Math.ceil(files.length / cols)
const args = ['-v', 'error', '-y', ...files.flatMap((f) => ['-i', join(here, 'stills', f)]),
  '-filter_complex', files.map((_, i) => `[${i}:v]scale=${TW}:${TH}[v${i}]`).join(';') + ';' + files.map((_, i) => `[v${i}]`).join('') + `xstack=inputs=${files.length}:layout=` +
  files.map((_, i) => `${(i % cols) * TW}_${Math.floor(i / cols) * TH}`).join('|') + ':fill=black', '-frames:v', '1', '-q:v', '3', join(here, 'stills', out + ".jpg")]
const r = spawnSync('ffmpeg', args, { stdio: 'inherit' })
console.log(files.join(' '), rows + ' rows')
process.exit(r.status)
