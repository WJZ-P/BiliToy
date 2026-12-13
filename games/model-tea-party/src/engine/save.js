// Save files, global (cross-playthrough) data and settings persistence.
// Storage is injected (localStorage in the browser, a Map shim in tests).

export const SAVE_VERSION = 1
export const GLOBAL_VERSION = 1

// Upgrades from older save versions: MIGRATIONS[n] turns a v=n save into v=n+1.
// Example for a future v2:  1: (s) => ({ ...s, v: 2, state: { ...s.state, newField: 0 } })
const MIGRATIONS = {}

const clone = (o) => JSON.parse(JSON.stringify(o))

export function createSave(state, meta = {}) {
  return {
    v: SAVE_VERSION,
    time: meta.time ?? Date.now(),
    scene: state.scene,
    chapter: state.chapter || '',
    snippet: meta.snippet ?? '',
    bg: state.stage.bg,
    state: clone(state)
  }
}

// Validates a save against the current project. -> { ok, state } | { ok: false, error }
export function restoreSave(save, project, registry) {
  if (!save || typeof save !== 'object' || typeof save.v !== 'number' || !save.state) {
    return { ok: false, error: '存档数据已损坏' }
  }
  let s = clone(save)
  while (s.v < SAVE_VERSION && MIGRATIONS[s.v]) s = MIGRATIONS[s.v](s)
  if (s.v !== SAVE_VERSION) return { ok: false, error: `存档版本不兼容（v${save.v}，当前 v${SAVE_VERSION}）` }

  const st = s.state
  const scene = project.scenes[st.scene]
  if (!scene || !Number.isInteger(st.ip) || st.ip < 0 || st.ip >= scene.instrs.length) {
    return { ok: false, error: '存档对应的剧本已变更，无法读取' }
  }
  // Variables added after the save was written start at their initial value.
  st.vars ??= {}
  for (const [name, def] of Object.entries(registry.variables)) if (!(name in st.vars)) st.vars[name] = def.initial ?? 0
  st.flags ??= {}
  st.stage ??= {}
  st.stage.sprites ??= {}
  st.stage.exprs ??= {}
  st.stage.z ??= 0
  // Drop sprites of characters that no longer exist.
  for (const who of Object.keys(st.stage.sprites)) {
    const c = registry.characters[who]
    if (!c) delete st.stage.sprites[who]
    else if (!c.expressions.includes(st.stage.sprites[who].expr)) st.stage.sprites[who].expr = c.expressions[0]
  }
  return { ok: true, state: st }
}

function readJSON(storage, key) {
  try {
    const raw = storage.getItem(key)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function writeJSON(storage, key, value) {
  try {
    storage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

// Save slots: 1..slotCount, 'quick', 'auto'.
export class SaveStore {
  constructor(storage, prefix, slotCount) {
    this.storage = storage
    this.prefix = prefix
    this.slotCount = slotCount
  }
  key(slot) {
    return `${this.prefix}.save.${slot}`
  }
  read(slot) {
    return readJSON(this.storage, this.key(slot))
  }
  write(slot, save) {
    return writeJSON(this.storage, this.key(slot), save)
  }
  remove(slot) {
    this.storage.removeItem(this.key(slot))
  }
  allSlots() {
    return [...Array.from({ length: this.slotCount }, (_, i) => i + 1), 'quick', 'auto']
  }
  latest() {
    let best = null
    for (const slot of this.allSlots()) {
      const s = this.read(slot)
      if (s && typeof s.time === 'number' && (!best || s.time > best.save.time)) best = { slot, save: s }
    }
    return best
  }
}

// Data that survives across playthroughs: endings / CGs / stickers seen and read lines.
export class GlobalStore {
  constructor(storage, prefix) {
    this.storage = storage
    this.key = `${prefix}.global`
    const d = readJSON(storage, this.key)
    const ok = d && d.v === GLOBAL_VERSION
    this.endings = new Set(ok ? d.endings : [])
    this.cgs = new Set(ok ? d.cgs : [])
    this.stickers = new Set(ok ? d.stickers : [])
    this.read = new Set(ok ? d.read : [])
    this.timer = null
  }
  toJSON() {
    return { v: GLOBAL_VERSION, endings: [...this.endings], cgs: [...this.cgs], stickers: [...this.stickers], read: [...this.read] }
  }
  flush() {
    clearTimeout(this.timer)
    this.timer = null
    writeJSON(this.storage, this.key, this.toJSON())
  }
  // Batches frequent writes (read lines) into one write per second.
  touch() {
    if (!this.timer) this.timer = setTimeout(() => this.flush(), 1000)
  }
  mark(setName, id) {
    const set = this[setName]
    if (set.has(id)) return false
    set.add(id)
    if (setName === 'read') this.touch()
    else this.flush()
    return true
  }
}

export function loadSettings(storage, prefix, defaults) {
  const d = readJSON(storage, `${prefix}.settings`)
  const out = { ...defaults }
  if (d && typeof d === 'object') for (const k of Object.keys(defaults)) if (typeof d[k] === typeof defaults[k]) out[k] = d[k]
  return out
}

export function saveSettings(storage, prefix, settings) {
  return writeJSON(storage, `${prefix}.settings`, settings)
}

// Safe localStorage access (private mode / sandboxed iframes can throw).
export function browserStorage() {
  try {
    const s = globalThis.localStorage
    const k = '__probe__'
    s.setItem(k, '1')
    s.removeItem(k)
    return s
  } catch {
    return memoryStorage()
  }
}

export function memoryStorage() {
  const m = new Map()
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    get length() {
      return m.size
    }
  }
}
