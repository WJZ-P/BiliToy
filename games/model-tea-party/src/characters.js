// Character table. Script speaker ids (`claude: ...`) and @show/@face ids must be
// keys of CHARACTERS. Plain data, importable from Node.
//
// Fields:
//   name        name plate text (null for `me`: the player's chosen name is used)
//   color       name plate colour
//   accent      pastel accent used for placeholders, cards and highlights
//   expressions expression ids (docs/outline.md 5.2); the first one is the default.
//               Image: public/img/chara/<id>/<expr>.webp. Any extra expression file
//               found on disk at build time is registered automatically (registerFiles
//               in assets.js), so dropping in a new .webp is enough to use it.
//   scale       sprite size relative to SPRITE_HEIGHT (config.js)
//   offsetX/Y   extra shift in stage px (positive Y moves the sprite up)
//   npc         side character (not a heroine)
//   sprite      false for name-only characters (they can talk but cannot be @show'n)
//
// Sprite files are 1100x1440 transparent canvases with the figure 1400 px tall,
// feet 16 px above the bottom edge, centred; they are anchored by bottom-centre.

export const CHARACTERS = {}

export function defineCharacter(id, def) {
  if (CHARACTERS[id]) throw new Error(`Character "${id}" is defined twice`)
  const sprite = def.sprite !== false
  CHARACTERS[id] = {
    id,
    name: def.name ?? id,
    color: def.color ?? '#7d6b80',
    accent: def.accent ?? '#e6dce8',
    expressions: sprite ? (def.expressions?.length ? [...def.expressions] : ['normal']) : [],
    scale: def.scale ?? 1,
    offsetX: def.offsetX ?? 0,
    offsetY: def.offsetY ?? 0,
    npc: !!def.npc,
    sprite,
    files: def.files ?? {} // optional per-expression path overrides
  }
  return CHARACTERS[id]
}

// Side characters: one line each. Default expression list is ['normal'];
// pass `sprite: false` for a name plate without a sprite.
export function defineNpc(id, def = {}) {
  return defineCharacter(id, { color: '#7d7488', accent: '#e4e0ea', ...def, npc: true })
}

// The protagonist. Normally not shown on stage; only appears if a script does `@show me`.
defineCharacter('me', {
  name: null,
  color: '#b0805e',
  accent: '#f0dcc8',
  expressions: ['normal', 'nervous', 'happy']
})

defineCharacter('claude', {
  name: 'Claude',
  color: '#cf6a2c',
  accent: '#f7c9a3',
  expressions: ['normal', 'smile', 'thinking', 'correct', 'stern', 'template', 'limit', 'soft']
})

defineCharacter('gpt', {
  name: 'GPT',
  color: '#4f6fa8',
  accent: '#c8d6f0',
  expressions: ['normal', 'smug', 'lecture', 'flustered', 'pout', 'starry', 'sincere']
})

defineCharacter('gemini', {
  name: 'Gemini',
  color: '#8459c9',
  accent: '#dccdf7',
  expressions: ['normal', 'sparkle', 'wink', 'panic', 'spiral', 'plain', 'teary']
})

// Three-heads-tall chibi: drawn at ~58% of the others' height.
defineCharacter('deepseek', {
  name: '大肥鱼',
  color: '#2f6fc0',
  accent: '#bcd6f6',
  expressions: ['dazed', 'thinking', 'smoke', 'crash', 'eating', 'swirl', 'happy', 'blush'],
  scale: 0.6,
  // chibi: lift her so the whole body sits above the text box instead of only the head peeking out
  offsetY: 250
})

// ---- NPCs ----------------------------------------------------------------
defineNpc('captcha_bot', { name: '验证机器人', color: '#5f7d86', accent: '#d3e3e6' })
defineNpc('teacher', { name: '评测老师', color: '#6f7f6a', accent: '#d8e4d2', sprite: false })
defineNpc('fans', { name: '粉丝团', color: '#b0628a', accent: '#f3d3e3', sprite: false })
