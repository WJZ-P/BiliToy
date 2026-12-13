// 设置、检查点与通关进度：只存浏览器本地。
const KEY = 'phoebe-closing-rules:v1'

export const DEFAULTS = {
  sens: 1, invertY: false, fov: 62, shake: true, grain: true,
  quality: 'mid', scale: 1, master: 0.8, music: 0.8, sfx: 0.85, voice: 0.9,
  keys: {
    forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', sprint: 'ShiftLeft',
    interact: 'KeyE', reload: 'KeyR', heal: 'KeyQ', archive: 'Tab', map: 'KeyM', freelook: 'AltLeft', light: 'KeyF'
  }
}

export const ACTIONS = [
  ['forward', '前进'], ['back', '后退'], ['left', '向左'], ['right', '向右'], ['sprint', '奔跑'],
  ['interact', '调查 / 互动 / 踢击'], ['reload', '换弹'], ['heal', '使用绷带'], ['archive', '背包'], ['map', '地图'], ['freelook', '自由视角（按住）'],
  ['light', '手电开关']
]

const NAMES = { Space: '空格', ShiftLeft: 'Shift', ShiftRight: '右 Shift', Tab: 'Tab', Enter: '回车', Mouse1: '鼠标中键', AltLeft: 'Alt', AltRight: '右 Alt' }

export function keyName(code) {
  if (NAMES[code]) return NAMES[code]
  if (code.startsWith('Key')) return code.slice(3)
  if (code.startsWith('Digit')) return code.slice(5)
  return code
}

// 只有第一章的旧版存档没有章节号，武器和钥匙也直接挂在玩家身上。换成现在的格式，别让老玩家的「继续」报错。
export function migrateSave(s) {
  if (!s || s.chapter) return s || null
  const p = s.p || {}
  const { codeMisses, sawCase, ...flags } = s.flags || {}
  if (codeMisses) flags.caseMisses = codeMisses
  if (sawCase) flags.caseSeen = true
  const items = {}
  for (const id of ['badge', 'key', 'fuse']) if (p[id]) items[id] = true
  return {
    ...s, chapter: 'ch1', flags, archive: {},
    holds: { hoist: { notch: s.hoistNotch || 0, done: s.stage >= 6 } },
    p: {
      x: p.x, z: p.z, yaw: p.yaw, hp: p.hp, bands: p.bands || 0, items,
      weapon: p.pistol ? 'pistol' : null, weapons: p.pistol ? { pistol: { mag: p.mag || 0 } } : {}, ammo: { pistol: p.reserve || 0 }
    }
  }
}

export class Store {
  constructor() {
    this.settings = structuredClone(DEFAULTS)
    // save: 当前检查点（带章节号）。progress: 已解锁的章节、各章起点的继承记录（章节选择用）、到过的结局。
    this.save = null
    this.progress = { unlocked: ['ch1'], starts: {}, endings: [] }
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || '{}')
      Object.assign(this.settings, raw.settings || {})
      this.settings.keys = { ...DEFAULTS.keys, ...((raw.settings || {}).keys || {}) }
      this.save = migrateSave(raw.save)
      if (raw.progress) Object.assign(this.progress, raw.progress)
      // 旧版只记了「通关第一夜」
      else if (raw.cleared) this.progress.unlocked = ['ch1', 'ch2']
    } catch {
      // 存档损坏或被禁用时按默认值运行
    }
  }

  write() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ settings: this.settings, save: this.save, progress: this.progress }))
    } catch {
      // 忽略：隐私模式下不可写
    }
  }

  unlock(id) {
    if (!this.progress.unlocked.includes(id)) this.progress.unlocked.push(id)
  }

  resetSettings() {
    this.settings = structuredClone(DEFAULTS)
    this.write()
  }
}
