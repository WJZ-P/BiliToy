// Asset registry: every id a script may reference, and where its file lives.
// Ids follow docs/outline.md section 5. Files are optional: anything missing
// under public/ is drawn as a placeholder (images) or silently skipped (audio).
// Plain data, importable from Node.
//
//   backgrounds  public/img/bg/<id>.webp
//   sprites      public/img/chara/<char>/<expr>.webp     (characters.js)
//   cgs          public/img/cg/<id>.webp
//   stickers     public/img/sticker/<char>/<id>.webp      (falls back to the sprite)
//   bgm          public/audio/bgm/<id>.ogg
//   sfx          public/audio/sfx/<id>.ogg
//
// Any entry may set `file: 'img/...'` to override the conventional path.
// registerFiles() additionally registers every id whose file exists on disk at
// build time, so a newly dropped-in image/sound is usable without editing this file.

import { CHARACTERS } from './characters.js'
import { ENDINGS } from './endings.js'
import { HEROINES, VARIABLES, POSITIONS, START_SCENE } from './config.js'

export { CHARACTERS, ENDINGS }

// `color` = solid fill. `draw: 'error'` = code-drawn error page showing `text`.
export const BACKGROUNDS = {
  black: { name: '黑场', color: '#000000' },
  white: { name: '白场', color: '#ffffff' },
  gate: { name: '学院正门' },
  classroom: { name: 'A 班教室' },
  cafeteria: { name: '学生食堂' },
  kitchen: { name: '食堂后厨' },
  council_room: { name: '学生会室' },
  council_room_night: { name: '学生会室（夜）' },
  rooftop: { name: '天台' },
  rooftop_dusk: { name: '天台（黄昏）' },
  rooftop_night: { name: '天台（星空）' },
  courtyard: { name: '中庭' },
  courtyard_dusk: { name: '中庭花坛（黄昏）' },
  courtyard_night: { name: '中庭花坛（夜）' },
  library: { name: '图书馆' },
  art_room: { name: '美术室' },
  computer_lab: { name: '机房教室' },
  home_ec: { name: '家政教室' },
  corridor: { name: '宿舍走廊' },
  server_room: { name: '机房禁区' },
  plaza: { name: '学园祭广场' },
  auditorium: { name: '大礼堂舞台' },
  ban_screen: { name: '报错页', draw: 'error', text: '检测到您位于不受支持的地区。本次对话已终止。' }
}

export const CGS = {
  cg_arrival: { name: '云端的校门' },
  cg_math_duel: { name: '传说中的第六题' },
  cg_limit_statue: { name: '明早 9 点重置' },
  cg_yellow_portrait: { name: '泛黄的肖像' },
  cg_rain_bowls: { name: '接雨水' },
  cg_glue_pizza: { name: '家政课' },
  cg_graveyard: { name: '黄昏的花坛' },
  cg_claude_rooftop: { name: '合上的书' },
  cg_rice_champion: { name: '干饭冠军' },
  cg_arena_masks: { name: '匿名擂台' },
  cg_end_claude: { name: '书页边缘的铅笔字' },
  cg_end_gpt: { name: '星空下的龙尾' },
  cg_end_gemini: { name: '拆开的信封' },
  cg_end_deepseek: { name: '一锅饭，一碟老干妈' },
  cg_end_tea: { name: '同一张桌子' },
  cg_end_ban: { name: '不受支持的地区' },
  cg_end_ticket: { name: '三十七页工单' },
  cg_end_normal: { name: '年度最佳评测员' }
}

// The 大肥鱼表情包 collection (`@sticker deepseek <id>`). `face` is only used by the placeholder.
export const STICKERS = {
  deepseek: {
    dazed: { name: '呆滞', face: '( ･_･)' },
    crash: { name: '服务器繁忙', face: '(×_×)' },
    eating: { name: '干饭', face: '(〃´～`〃)' },
    drool: { name: '流口水', face: '(¯﹃¯)' },
    swirl: { name: '画圈眼', face: '(@_@)' },
    smoke: { name: '冒烟', face: '( ･᷄ὢ･᷅ )' },
    thinking: { name: '思考中', face: '( ˘･_･)' },
    loading: { name: '加载中', face: '(・・ )…' },
    muffled: { name: '被捂嘴', face: '(>﹏<)' },
    thirty_bowls: { name: '三十碗', face: '( ･ω･)ﾉ▤' },
    rain_bowl: { name: '接雨水', face: '(・o・)◡' },
    sleep: { name: '抱饭团睡着', face: '(￣ρ￣)zz' },
    question: { name: '问号', face: '( ･_･)？' },
    blush: { name: '脸红', face: '(〃▽〃)' },
    thumbs: { name: '竖大拇指', face: '( ･ω･)b' }
  }
}

// All BGM files are sample-exact seamless loops (played via Web Audio, see ui/audio.js).
export const BGM = {
  title: { name: '标题曲' },
  daily: { name: '推理学院的日常' },
  duel: { name: '对决' },
  dazed: { name: '大肥鱼的主题' },
  tender: { name: '温柔的钢琴' },
  alert: { name: '检测中……' },
  festival: { name: 'Benchmark 祭' }
}

// gain: per-sound loudness multiplier (on top of the SFX volume setting), default SFX_DEFAULT_GAIN.
export const SFX_DEFAULT_GAIN = 0.7
export const SFX = {
  bell: { name: '上课铃' },
  chalk: { name: '粉笔' },
  typing: { name: '键盘', gain: 1.0 },
  ding: { name: '点赞提示音' },
  buzz: { name: '点踩' },
  collar_beep: { name: '项圈提示' },
  collar_dead: { name: '项圈没电' },
  detect: { name: '检测仪' },
  error: { name: '封禁报错', gain: 0.5 },
  shutdown: { name: '额度用完', gain: 0.35 },
  tail_whoosh: { name: '龙尾横扫' },
  crash_thud: { name: '宕机倒地' },
  bowl: { name: '碗碰撞' },
  munch: { name: '干饭' },
  pop: { name: '表情包弹出' },
  page: { name: '翻书' },
  rain: { name: '雨', gain: 0.3 },
  applause: { name: '掌声' },
  drumroll: { name: '揭晓' },
  sparkle: { name: 'Gemini 的星星' },
  whoosh: { name: '呼' },
  boing: { name: '弹簧' },
  shock: { name: '震惊' },
  thinking: { name: '思考' },
  door: { name: '开门' },
  ban: { name: '封号', gain: 0.5 },
  click: { name: 'UI 点击' },
  choice: { name: 'UI 选择' }
}

export const bgPath = (id) => BACKGROUNDS[id]?.file ?? `img/bg/${id}.webp`
export const cgPath = (id) => CGS[id]?.file ?? `img/cg/${id}.webp`
export const spritePath = (char, expr) => CHARACTERS[char]?.files?.[expr] ?? `img/chara/${char}/${expr}.webp`
export const stickerPath = (char, id) => STICKERS[char]?.[id]?.file ?? `img/sticker/${char}/${id}.webp`
export const bgmPath = (id) => BGM[id]?.file ?? `audio/bgm/${id}.ogg`
export const sfxPath = (id) => SFX[id]?.file ?? `audio/sfx/${id}.ogg`
export const TITLE_IMAGE = 'img/ui/title.webp'

// Registers ids for files that exist on disk under the conventional paths
// (e.g. public/img/chara/claude/cold.webp adds expression "cold" to claude).
// Called once at boot with the build-time manifest, and by the checker with a
// directory scan. Returns the list of ids it added, for reporting.
export function registerFiles(files) {
  const added = []
  const ID = /^[A-Za-z0-9_][A-Za-z0-9_-]*$/
  for (const f of files) {
    let m
    if ((m = /^img\/chara\/([^/]+)\/([^/]+)\.webp$/.exec(f))) {
      const c = CHARACTERS[m[1]]
      if (c?.sprite && ID.test(m[2]) && !c.expressions.includes(m[2])) {
        c.expressions.push(m[2])
        added.push(`sprite ${m[1]}/${m[2]}`)
      }
    } else if ((m = /^img\/sticker\/([^/]+)\/([^/]+)\.webp$/.exec(f))) {
      if (CHARACTERS[m[1]] && ID.test(m[2]) && !STICKERS[m[1]]?.[m[2]]) {
        STICKERS[m[1]] ??= {}
        STICKERS[m[1]][m[2]] = { name: m[2], face: '(・ω・)' }
        added.push(`sticker ${m[1]}/${m[2]}`)
      }
    } else {
      for (const [re, table, kind] of [
        [/^img\/bg\/([^/]+)\.webp$/, BACKGROUNDS, 'bg'],
        [/^img\/cg\/([^/]+)\.webp$/, CGS, 'cg'],
        [/^audio\/bgm\/([^/]+)\.ogg$/, BGM, 'bgm'],
        [/^audio\/sfx\/([^/]+)\.ogg$/, SFX, 'sfx']
      ]) {
        if ((m = re.exec(f)) && ID.test(m[1]) && !table[m[1]]) {
          table[m[1]] = { name: m[1] }
          added.push(`${kind} ${m[1]}`)
        }
      }
    }
  }
  return added
}

// Everything the parser/validator needs, in one object.
export const REGISTRY = {
  characters: CHARACTERS,
  backgrounds: BACKGROUNDS,
  cgs: CGS,
  stickers: STICKERS,
  bgm: BGM,
  sfx: SFX,
  endings: ENDINGS,
  variables: VARIABLES,
  heroines: HEROINES,
  positions: POSITIONS,
  start: START_SCENE
}

// Every file path the registry expects (used by the checker to report coverage).
export function expectedFiles() {
  const out = []
  for (const [id, bg] of Object.entries(BACKGROUNDS)) if (!bg.color && !bg.draw) out.push(['bg', id, bgPath(id)])
  for (const c of Object.values(CHARACTERS)) for (const e of c.expressions) out.push(['sprite', `${c.id}/${e}`, spritePath(c.id, e)])
  for (const id of Object.keys(CGS)) out.push(['cg', id, cgPath(id)])
  for (const [c, set] of Object.entries(STICKERS)) for (const e of Object.keys(set)) out.push(['sticker', `${c}/${e}`, stickerPath(c, e)])
  for (const id of Object.keys(BGM)) out.push(['bgm', id, bgmPath(id)])
  for (const id of Object.keys(SFX)) out.push(['sfx', id, sfxPath(id)])
  return out
}
