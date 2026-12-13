// 设置、进度与最佳成绩：只存浏览器本地。
const KEY = 'suguang-ascent:v1'

export const DEFAULTS = {
  sens: 1, invertY: false, autoSprint: false, fov: 75, fovFx: true, bob: true, shake: true,
  quality: 'mid', scale: 1, bloom: true, speedLines: true, showTimer: true, showSpeed: false,
  master: 0.8, music: 0.7, sfx: 0.8,
  keys: {
    forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD',
    jump: 'Space', sprint: 'ShiftLeft', slide: 'KeyC', reset: 'KeyR'
  }
}

export const ACTIONS = [
  ['forward', '前进'], ['back', '后退'], ['left', '向左'], ['right', '向右'],
  ['jump', '跳跃 / 蹬墙跳'], ['sprint', '疾跑'], ['slide', '滑铲'], ['reset', '回到检查点']
]

const NAMES = {
  Space: '空格', ShiftLeft: 'Shift', ShiftRight: '右 Shift', ControlLeft: 'Ctrl', ControlRight: '右 Ctrl',
  AltLeft: 'Alt', Mouse0: '鼠标左键', Mouse1: '鼠标中键', Mouse2: '鼠标右键', Enter: '回车', Tab: 'Tab',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→'
}

export function keyName(code) {
  if (NAMES[code]) return NAMES[code]
  if (code.startsWith('Key')) return code.slice(3)
  if (code.startsWith('Digit')) return code.slice(5)
  return code
}

export class Store {
  constructor() {
    this.settings = structuredClone(DEFAULTS)
    this.progress = null
    this.best = null
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || '{}')
      Object.assign(this.settings, raw.settings || {})
      this.settings.keys = { ...DEFAULTS.keys, ...((raw.settings || {}).keys || {}) }
      this.progress = raw.progress || null
      this.best = raw.best || null
    } catch {
      // 存档损坏或被禁用时按默认值运行
    }
  }

  save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ settings: this.settings, progress: this.progress, best: this.best }))
    } catch {
      // 忽略：隐私模式下不可写
    }
  }

  resetSettings() {
    this.settings = structuredClone(DEFAULTS)
    this.save()
  }
}
