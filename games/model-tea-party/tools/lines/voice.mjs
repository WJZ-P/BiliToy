// Re-voice every line marked `@@` in src/script/*.vn with the model that character parodies.
// usage: node tools/lines/voice.mjs [scene ...] [--char gpt] [--dry] [--par 4]
// Per scene, all marked lines of one character go to that character's model in a single call,
// together with the whole scene for context and the voice guide in docs/voices/<char>.md.
// Results are written back in place (marker removed); raw replies are kept in tools/lines/out/.
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs'
import { resolve, dirname, basename } from 'node:path'
import { ask } from './models.mjs'

const ROOT = resolve(dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '../..')
const SCRIPT_DIR = resolve(ROOT, process.env.VN_DIR || 'src/script')
const OUT_DIR = resolve(ROOT, 'tools/lines/out')
const VOICED = ['claude', 'gpt', 'gemini', 'deepseek']

const args = process.argv.slice(2)
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : null }
const onlyChar = opt('--char')
const par = Number(opt('--par') || 4)
const dry = args.includes('--dry')
const scenes = args.filter((a, i) => !a.startsWith('--') && !['--char', '--par'].includes(args[i - 1]))

const LINE_RE = /^(\w+)(\[[\w-]+\])?(\([^)]*\))?:\s*(.*?)\s*@@\s*$/

function collect(file) {
  const lines = readFileSync(file, 'utf8').split(/\r?\n/)
  const byChar = {}
  lines.forEach((l, i) => {
    const m = l.match(LINE_RE)
    if (m && VOICED.includes(m[1]) && (!onlyChar || m[1] === onlyChar)) (byChar[m[1]] ||= []).push({ n: i + 1, intent: m[4] })
  })
  return { lines, byChar }
}

function buildPrompt(char, scene, lines, items) {
  const guide = readFileSync(resolve(ROOT, `docs/voices/${char}.md`), 'utf8')
  return `你在为一部中文搞笑恋爱视觉小说（galgame）写台词。你负责的角色 id 是「${char}」。

## 角色与说话风格
${guide}

## 当前场景完整剧本（${scene}.vn，仅供理解上下文；行首数字是行号）
${lines.map((l, i) => `${i + 1}| ${l}`).join('\n')}

## 你的任务
下面列出的行是「${char}」的台词，目前只写了意图（括号里是导演说明）。请把每一行改写成这个角色真正会说的话：
- 严格保持该角色的说话风格；内容要符合导演说明和上下文，和前后台词衔接自然。
- 需要解题、写代码、推理的地方，请真的去解，给出真实的步骤和结论（角色设定会犯错的地方除外，按导演说明处理）。
- 每行是一个对话气泡，通常 1–3 句，最长不超过 120 个汉字；确实需要长篇解题时，可以用「\\n」在气泡内换行，但不超过 220 字。
- 只写台词本身，不要写角色名、动作描写或引号包裹。
- 用简体中文；术语、代码、数学符号可以保留英文。

需要改写的行：
${items.map((it) => `- 第 ${it.n} 行：${it.intent}`).join('\n')}

只输出一个 JSON 对象，键是行号（字符串），值是改写后的台词。不要输出任何其他内容。`
}

function parseReply(text) {
  const s = text.indexOf('{')
  const e = text.lastIndexOf('}')
  if (s < 0 || e < 0) throw new Error('no JSON object in reply')
  return JSON.parse(text.slice(s, e + 1))
}

const files = readdirSync(SCRIPT_DIR).filter((f) => f.endsWith('.vn')).filter((f) => !scenes.length || scenes.includes(basename(f, '.vn')))
const tasks = []
for (const f of files) {
  const { byChar } = collect(resolve(SCRIPT_DIR, f))
  for (const [char, items] of Object.entries(byChar)) tasks.push({ scene: basename(f, '.vn'), char, items })
}
console.log(`${tasks.length} task(s): ${tasks.map((t) => `${t.scene}/${t.char}(${t.items.length})`).join(' ')}`)
if (dry) process.exit(0)
mkdirSync(OUT_DIR, { recursive: true })

// tasks on the same file must not race on write-back: serialize per file
const fileLocks = {}
async function runTask(t) {
  const file = resolve(SCRIPT_DIR, `${t.scene}.vn`)
  const prompt = buildPrompt(t.char, t.scene, readFileSync(file, 'utf8').split(/\r?\n/), t.items)
  const t0 = Date.now()
  let reply
  if (t.char === 'claude') {
    // Claude lines are written by a Claude Code subagent on the project's own subscription:
    // this run drops the prompt; the subagent writes <scene>.claude.reply.txt; the next run applies it.
    const replyFile = resolve(OUT_DIR, `${t.scene}.claude.reply.txt`)
    if (!existsSync(replyFile)) {
      writeFileSync(resolve(OUT_DIR, `${t.scene}.claude.prompt.txt`), prompt)
      console.log(`PEND ${t.scene}/claude -> tools/lines/out/${t.scene}.claude.prompt.txt`)
      return true
    }
    try { reply = parseReply(readFileSync(replyFile, 'utf8')) } catch (e) { console.log(`FAIL ${t.scene}/claude: ${e.message}`); return false }
  }
  for (let attempt = 1; !reply && attempt <= 3; attempt++) {
    try {
      const raw = await ask[t.char](prompt)
      writeFileSync(resolve(OUT_DIR, `${t.scene}.${t.char}.txt`), raw)
      reply = parseReply(raw)
      break
    } catch (e) {
      console.log(`  retry ${t.scene}/${t.char} #${attempt}: ${e.message.slice(0, 200)}`)
      if (attempt === 3) { console.log(`FAIL ${t.scene}/${t.char}`); return false }
    }
  }
  const prev = fileLocks[file] || Promise.resolve()
  let release
  fileLocks[file] = new Promise((r) => { release = r })
  await prev
  try {
    const lines = readFileSync(file, 'utf8').split(/\r?\n/)
    let n = 0
    for (const it of t.items) {
      const text = String(reply[String(it.n)] ?? '').replace(/\r?\n/g, '\\n').trim()
      const m = lines[it.n - 1].match(LINE_RE)
      if (!text || !m) continue
      lines[it.n - 1] = `${m[1]}${m[2] || ''}${m[3] || ''}: ${text}`
      n++
    }
    writeFileSync(file, lines.join('\n'))
    console.log(`OK   ${t.scene}/${t.char} ${n}/${t.items.length} lines ${((Date.now() - t0) / 1000).toFixed(0)}s`)
  } finally { release() }
  return true
}

const queue = [...tasks]
let failed = 0
await Promise.all(Array.from({ length: Math.min(par, queue.length) }, async () => {
  while (queue.length) if (!(await runTask(queue.shift()))) failed++
}))
console.log(`done, ${failed} failed`)
process.exit(failed ? 1 : 0)
