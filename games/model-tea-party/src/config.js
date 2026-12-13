// Global game configuration. Plain data only: this module is imported by the
// browser build and by the Node tools/tests, so it must not touch the DOM.

export const GAME_TITLE = '模型娘茶话会！'
export const GAME_SUBTITLE = '～千万别让会长发现我是中国猫～'
export const GAME_SCHOOL = 'St. Inference Academy'
export const GAME_VERSION = '0.1.0'

// The scene (script file name without .vn) a new game starts from.
// Switch to 'd1_arrival' once the real story files land.
export const START_SCENE = 'd1_arrival'

export const DEFAULT_PLAYER_NAME = '小咪'
export const PLAYER_NAME_MAX = 8

// Heroines with an affection meter, in tie-break / display order.
export const HEROINES = ['claude', 'gpt', 'gemini', 'deepseek']

// Every numeric variable a script may @set / test. min/max are clamps (omit for none).
export const VARIABLES = {
  claude: { initial: 0, label: 'Claude 好感' },
  gpt: { initial: 0, label: 'GPT 好感' },
  gemini: { initial: 0, label: 'Gemini 好感' },
  deepseek: { initial: 0, label: '大肥鱼好感' },
  exposure: { initial: 0, min: 0, max: 100, label: '地区暴露值' }
}

// Sprite slots: horizontal centre of the sprite on the 1920x1080 stage.
export const POSITIONS = {
  farleft: 250,
  left: 500,
  center: 960,
  right: 1420,
  farright: 1670
}

export const STAGE_WIDTH = 1920
export const STAGE_HEIGHT = 1080
// Sprite canvases are 1100x1440 with the figure 1400 px tall (feet 16 px above the
// bottom edge). A scale-1 sprite canvas is drawn SPRITE_HEIGHT stage px tall with its
// bottom edge SPRITE_BOTTOM px above the stage bottom: 1080 -> figure ~1050 px (97%).
// Per-character scale/offset live in characters.js.
export const SPRITE_HEIGHT = 1080
export const SPRITE_BOTTOM = 0

export const SAVE_SLOTS = 12
export const STORAGE_PREFIX = 'model-tea-party'

// Title screen BGM: the first id in this list whose file exists is played.
export const TITLE_BGM = ['title', 'daily']

export const DEFAULT_SETTINGS = {
  textSpeed: 6, // 1..10, 10 = instant
  autoSpeed: 5, // 1..10, higher = faster
  bgmVolume: 70, // 0..100
  sfxVolume: 80, // 0..100
  skipMode: 'read' // 'read' = skip read text only, 'all' = skip everything
}
