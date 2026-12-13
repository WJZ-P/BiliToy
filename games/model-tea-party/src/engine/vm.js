// Script runtime. Pure state machine: no DOM, no timers. The UI calls next() to
// get the next event, renders it, and for blocking events (say/choice/free/end)
// reports the player's action back with proceed()/choose()/chooseFree().
//
// The whole game state is the plain JSON object `runner.state`, which is what
// save files store. While a blocking event is on screen, state.ip points at that
// instruction, so restoring a save re-shows exactly that line.

import { resolveTarget } from './project.js'

export function createState(registry, player) {
  const vars = {}
  for (const [name, def] of Object.entries(registry.variables)) vars[name] = def.initial ?? 0
  return {
    scene: null,
    ip: 0,
    player,
    chapter: '',
    vars,
    flags: {},
    stage: { bg: null, cg: null, bgm: null, sprites: {}, exprs: {}, z: 0 }
  }
}

export function clampVar(registry, name, value) {
  const def = registry.variables[name] ?? {}
  if (def.min != null && value < def.min) return def.min
  if (def.max != null && value > def.max) return def.max
  return value
}

export function applyEffects(state, registry, effects) {
  for (const e of effects) {
    if (e.kind === 'flag') {
      state.flags[e.name] = true
      continue
    }
    const cur = state.vars[e.name] ?? 0
    const next = e.op === '+' ? cur + e.value : e.op === '-' ? cur - e.value : e.value
    state.vars[e.name] = clampVar(registry, e.name, next)
  }
}

function operand(state, o) {
  return o.num != null ? o.num : state.vars[o.var] ?? 0
}

export function evalCondition(state, registry, cond) {
  return cond.or.some((group) =>
    group.and.every((a) => {
      let v
      if (a.kind === 'flag') v = !!state.flags[a.name]
      else if (a.kind === 'top') {
        const mine = state.vars[a.who] ?? 0
        v = registry.heroines.every((h) => h === a.who || (state.vars[h] ?? 0) <= mine)
      } else {
        const l = operand(state, a.l)
        const r = operand(state, a.r)
        v = a.op === '>=' ? l >= r : a.op === '<=' ? l <= r : a.op === '>' ? l > r : a.op === '<' ? l < r : a.op === '==' ? l === r : l !== r
      }
      return a.not ? !v : v
    })
  )
}

// Stable id of a line for read-tracking: survives edits elsewhere in the file.
export function lineKey(sceneId, ins) {
  const s = `${sceneId}|${ins.who ?? ''}|${ins.text}`
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return `${sceneId}:${(h >>> 0).toString(36)}`
}

export function substitute(text, state) {
  return text.replace(/\{me\}/g, state.player)
}

const MAX_STEPS = 10000

export class Runner {
  constructor(project, registry, state) {
    this.project = project
    this.registry = registry
    this.state = state
    this.entered = false
  }

  get scene() {
    return this.project.scenes[this.state.scene]
  }

  get current() {
    return this.scene?.instrs[this.state.ip] ?? null
  }

  start(sceneId) {
    if (!this.project.scenes[sceneId]) throw new Error(`Unknown scene "${sceneId}"`)
    this.state.scene = sceneId
    this.state.ip = 0
    this.entered = true
  }

  jump(target) {
    const r = resolveTarget(this.project.scenes, this.state.scene, target)
    if (!r) throw new Error(`Jump target "${target.raw}" not found (from ${this.state.scene})`)
    if (r.scene !== this.state.scene || (target.scene && !target.label)) this.entered = true
    this.state.scene = r.scene
    this.state.ip = r.ip
  }

  // Returns the next event. Non-blocking instructions advance ip themselves;
  // blocking ones (say/choice/free/end) leave ip on the instruction.
  next() {
    const st = this.state
    const stage = st.stage
    for (let steps = 0; steps < MAX_STEPS; steps++) {
      if (this.entered) {
        this.entered = false
        return { type: 'scene', id: st.scene }
      }
      const ins = this.current
      if (!ins) return { type: 'eof', scene: st.scene }

      switch (ins.op) {
        case 'label':
          st.ip++
          continue
        case 'set':
          applyEffects(st, this.registry, ins.effects)
          st.ip++
          continue
        case 'flag':
          for (const n of ins.names) st.flags[n] = true
          st.ip++
          continue
        case 'if':
          if (evalCondition(st, this.registry, ins.cond)) this.jump(ins.target)
          else st.ip++
          continue
        case 'jump':
          this.jump(ins.target)
          continue

        case 'say': {
          let stageChanged = false
          if (ins.who && ins.expr) {
            stage.exprs[ins.who] = ins.expr
            const sp = stage.sprites[ins.who]
            if (sp && sp.expr !== ins.expr) {
              sp.expr = ins.expr
              stageChanged = true
            }
          }
          return {
            type: 'say',
            who: ins.who,
            tag: ins.tag,
            text: substitute(ins.text, st),
            pending: ins.pending,
            key: lineKey(st.scene, ins),
            stageChanged
          }
        }

        case 'bg':
          stage.bg = ins.id
          st.ip++
          return { type: 'stage', op: 'bg', fast: ins.fast }
        case 'show': {
          const prev = stage.sprites[ins.who]
          const expr = ins.expr ?? prev?.expr ?? stage.exprs[ins.who] ?? this.registry.characters[ins.who].expressions[0]
          const pos = ins.pos ?? prev?.pos ?? 'center'
          stage.sprites[ins.who] = { expr, pos, z: prev?.z ?? ++stage.z }
          stage.exprs[ins.who] = expr
          st.ip++
          return { type: 'stage', op: 'show', fast: ins.fast }
        }
        case 'face':
          stage.exprs[ins.who] = ins.expr
          if (stage.sprites[ins.who]) stage.sprites[ins.who].expr = ins.expr
          st.ip++
          return { type: 'stage', op: 'face' }
        case 'hide':
          for (const w of ins.who) delete stage.sprites[w]
          st.ip++
          return { type: 'stage', op: 'hide' }
        case 'hideall':
          stage.sprites = {}
          st.ip++
          return { type: 'stage', op: 'hideall' }
        case 'cg':
          stage.cg = ins.id
          st.ip++
          return { type: 'stage', op: 'cg', id: ins.id }
        case 'bgm':
          stage.bgm = ins.id
          st.ip++
          return { type: 'bgm', id: ins.id }
        case 'sfx':
          st.ip++
          return { type: 'sfx', id: ins.id }
        case 'shake':
          st.ip++
          return { type: 'shake', ms: ins.ms }
        case 'wait':
          st.ip++
          return { type: 'wait', ms: ins.ms }
        case 'sticker':
          st.ip++
          return { type: 'sticker', who: ins.who, expr: ins.expr, caption: ins.caption ? substitute(ins.caption, st) : null }
        case 'title':
          st.chapter = substitute(ins.text, st)
          st.ip++
          return { type: 'title', text: st.chapter }

        case 'choice':
          return { type: 'choice', options: ins.options.map((o) => ({ text: substitute(o.text, st) })) }
        case 'free':
          return {
            type: 'free',
            id: ins.id,
            title: ins.title ? substitute(ins.title, st) : null,
            options: ins.options.map((o) => ({ place: substitute(o.place, st), who: [...o.who] }))
          }
        case 'end':
          return { type: 'end', id: ins.id }
        default:
          throw new Error(`Unknown instruction "${ins.op}" at ${this.scene.file}:${ins.line}`)
      }
    }
    throw new Error(`Script ran ${MAX_STEPS} steps without pausing near ${this.scene?.file}:${this.current?.line} (infinite @jump loop?)`)
  }

  proceed() {
    const ins = this.current
    if (ins?.op !== 'say') throw new Error('proceed() called while not on a line of dialogue')
    this.state.ip++
  }

  choose(index) {
    const ins = this.current
    if (ins?.op !== 'choice') throw new Error('choose() called while not on a @choice')
    const opt = ins.options[index]
    if (!opt) throw new Error(`No choice option #${index}`)
    applyEffects(this.state, this.registry, opt.effects)
    if (opt.target) this.jump(opt.target)
    else this.state.ip++
    return opt
  }

  // Picking a location sets flag "<freeId>_<character>" for everyone there
  // (e.g. day2_claude) and "<freeId>_done", then jumps to the option's scene.
  chooseFree(index) {
    const ins = this.current
    if (ins?.op !== 'free') throw new Error('chooseFree() called while not on a @free')
    const opt = ins.options[index]
    if (!opt) throw new Error(`No @free option #${index}`)
    for (const w of opt.who) this.state.flags[`${ins.id}_${w}`] = true
    this.state.flags[`${ins.id}_done`] = true
    this.jump(opt.target)
    return opt
  }
}
