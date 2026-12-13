// Builds a project from all .vn sources and validates it against the registry:
// characters, expressions, asset ids, variables, endings and jump targets.
// Pure JavaScript (shared by the game, tools/check-script.mjs and the tests).

import { parseScene, formatError, NAME_RE } from './parser.js'

export function sceneIdFromFile(file) {
  const base = file.split(/[\\/]/).pop()
  return base.replace(/\.vn$/i, '')
}

// sources: [{ file, text }]   registry: see src/assets.js REGISTRY
// returns { scenes, errors: [string], warnings: [string], pending: [string] }
export function buildProject(sources, registry) {
  const scenes = {}
  const errs = []
  const warns = []
  const pending = []
  const positions = Object.keys(registry.positions)

  for (const { file, text } of sources) {
    const id = sceneIdFromFile(file)
    if (!NAME_RE.test(id)) {
      errs.push({ file, line: 1, msg: `scene file name "${id}" must use only letters, digits, _ and -` })
      continue
    }
    if (scenes[id]) {
      errs.push({ file, line: 1, msg: `duplicate scene id "${id}" (also ${scenes[id].file})` })
      continue
    }
    const { scene, errors } = parseScene(text, file, id, { positions })
    errs.push(...errors)
    scenes[id] = scene
  }

  for (const scene of Object.values(scenes)) validateScene(scene, scenes, registry, errs, warns, pending)

  // Reachability from the start scene.
  if (!scenes[registry.start]) {
    errs.push({ file: 'src/config.js', line: 0, msg: `START_SCENE "${registry.start}" does not exist` })
  } else {
    const seen = reachableScenes(scenes, registry.start)
    for (const id of Object.keys(scenes)) {
      if (!seen.has(id)) warns.push({ file: scenes[id].file, line: 1, msg: `scene "${id}" is unreachable from START_SCENE "${registry.start}"` })
    }
  }

  return {
    scenes,
    errors: errs.map(formatError),
    warnings: warns.map(formatError),
    pending: pending.map(formatError)
  }
}

export function targetsOf(ins) {
  if (ins.op === 'jump' || ins.op === 'if') return [ins.target]
  if (ins.op === 'choice' || ins.op === 'free') return ins.options.map((o) => o.target).filter(Boolean)
  return []
}

export function reachableScenes(scenes, start) {
  const seen = new Set([start])
  const queue = [start]
  while (queue.length) {
    const scene = scenes[queue.shift()]
    if (!scene) continue
    for (const ins of scene.instrs) {
      for (const t of targetsOf(ins)) {
        const id = t.scene ?? scene.id
        if (scenes[id] && !seen.has(id)) {
          seen.add(id)
          queue.push(id)
        }
      }
    }
  }
  return seen
}

// Resolve a parsed target relative to `fromScene` -> { scene, ip } or null.
export function resolveTarget(scenes, fromScene, target) {
  const sceneId = target.scene ?? fromScene
  const scene = scenes[sceneId]
  if (!scene) return null
  if (!target.label) return { scene: sceneId, ip: 0 }
  const ip = scene.labels[target.label]
  return ip == null ? null : { scene: sceneId, ip }
}

function isTerminal(ins) {
  if (!ins) return false
  if (ins.op === 'jump' || ins.op === 'end' || ins.op === 'free') return true
  if (ins.op === 'choice') return ins.options.every((o) => o.target)
  return false
}

function validateScene(scene, scenes, reg, errs, warns, pending) {
  const err = (line, msg) => errs.push({ file: scene.file, line, msg })
  const chars = reg.characters
  const usedLabels = new Set()

  const checkChar = (line, who, { allowMe = true } = {}) => {
    if (!chars[who] || (!allowMe && who === 'me')) {
      err(line, `unknown character "${who}" (known: ${Object.keys(chars).join(', ')})`)
      return false
    }
    return true
  }
  const checkExpr = (line, who, expr) => {
    if (expr && chars[who] && !chars[who].expressions.includes(expr)) {
      err(line, `character "${who}" has no expression "${expr}" (known: ${chars[who].expressions.join(', ')})`)
    }
  }
  const checkId = (line, table, id, what) => {
    if (!(id in table)) err(line, `unknown ${what} "${id}"`)
  }
  const checkVar = (line, name) => {
    if (!(name in reg.variables)) err(line, `unknown variable "${name}" (known: ${Object.keys(reg.variables).join(', ')})`)
  }
  const checkEffects = (line, effects) => {
    for (const e of effects) if (e.kind === 'var') checkVar(line, e.name)
  }
  const checkTarget = (line, t) => {
    const sceneId = t.scene ?? scene.id
    const target = scenes[sceneId]
    if (!target) {
      const hint = !t.label && scene.labels[t.scene] != null ? ` (did you mean *${t.scene}?)` : ''
      err(line, `unknown jump target "${t.raw}": no scene "${sceneId}"${hint}`)
      return
    }
    if (t.label) {
      if (target.labels[t.label] == null) err(line, `unknown jump target "${t.raw}": no label *${t.label} in ${sceneId}`)
      else if (sceneId === scene.id) usedLabels.add(t.label)
    }
  }
  const checkCond = (line, cond) => {
    for (const group of cond.or) {
      for (const a of group.and) {
        if (a.kind === 'top' && !reg.heroines.includes(a.who)) err(line, `"top ${a.who}": not a heroine (${reg.heroines.join(', ')})`)
        if (a.kind === 'cmp') for (const o of [a.l, a.r]) if (o.var) checkVar(line, o.var)
      }
    }
  }

  for (const ins of scene.instrs) {
    const L = ins.line
    switch (ins.op) {
      case 'say':
        if (ins.who) {
          if (checkChar(L, ins.who)) checkExpr(L, ins.who, ins.expr)
        } else if (ins.expr) err(L, 'narration cannot have an expression')
        if (ins.pending) pending.push({ file: scene.file, line: L, msg: `[${ins.who ?? 'narration'}] ${ins.text}` })
        break
      case 'bg':
        checkId(L, reg.backgrounds, ins.id, 'background')
        break
      case 'show':
      case 'face':
        if (checkChar(L, ins.who)) {
          if (chars[ins.who].sprite === false) err(L, `character "${ins.who}" is name-only (no sprite) and cannot be shown`)
          else checkExpr(L, ins.who, ins.expr)
        }
        break
      case 'hide':
        for (const w of ins.who) checkChar(L, w)
        break
      case 'cg':
        if (ins.id) checkId(L, reg.cgs, ins.id, 'cg')
        break
      case 'bgm':
        if (ins.id) checkId(L, reg.bgm, ins.id, 'bgm')
        break
      case 'sfx':
        checkId(L, reg.sfx, ins.id, 'sfx')
        break
      case 'sticker':
        if (!reg.stickers[ins.who]?.[ins.expr]) err(L, `unknown sticker "${ins.who} ${ins.expr}" (register it in STICKERS in src/assets.js)`)
        break
      case 'set':
        checkEffects(L, ins.effects)
        break
      case 'if':
        checkCond(L, ins.cond)
        checkTarget(L, ins.target)
        break
      case 'jump':
        checkTarget(L, ins.target)
        break
      case 'end':
        checkId(L, reg.endings, ins.id, 'ending')
        break
      case 'choice':
        for (const o of ins.options) {
          checkEffects(o.line, o.effects)
          if (o.target) checkTarget(o.line, o.target)
        }
        break
      case 'free':
        for (const o of ins.options) {
          for (const w of o.who) checkChar(o.line, w, { allowMe: false })
          checkTarget(o.line, o.target)
        }
        break
    }
  }

  const last = scene.instrs[scene.instrs.length - 1]
  if (!scene.instrs.length) err(1, 'scene is empty')
  else if (!isTerminal(last)) {
    err(last.line, 'scene can run off its end: the last instruction must be @jump, @end, @free or a @choice whose options all jump')
  }
  for (const name of Object.keys(scene.labels)) {
    if (!usedLabels.has(name) && !labelUsedElsewhere(scenes, scene.id, name)) {
      warns.push({ file: scene.file, line: scene.instrs[scene.labels[name]].line, msg: `label *${name} is never jumped to` })
    }
  }
}

function labelUsedElsewhere(scenes, sceneId, label) {
  for (const s of Object.values(scenes)) {
    if (s.id === sceneId) continue
    for (const ins of s.instrs) for (const t of targetsOf(ins)) if (t.scene === sceneId && t.label === label) return true
  }
  return false
}
