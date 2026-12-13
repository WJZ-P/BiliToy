// Parser for the .vn script DSL (docs/script-format.md).
// Pure JavaScript: no DOM, no Vite. Used by the game, the checker and the tests.
//
// parseScene(text, file, id) -> { scene, errors }
//   scene = { id, file, instrs: [...], labels: { name: instrIndex } }
// Every instruction carries `line` (1-based) for error messages.
// Validation against the registry (characters, assets, jump targets) lives in project.js.

export const NAME_RE = /^[A-Za-z0-9_][A-Za-z0-9_-]*$/

// speaker[expr](tag): text     — ASCII or full-width colon / parentheses
const SAY_RE = /^([A-Za-z_][A-Za-z0-9_-]*)(?:\[([^\]\s]*)\])?(?:\s*[(（]([^)）]*)[)）])?\s*[:：]\s*(.*)$/
const NARRATION_RE = /^[:：]\s*(.*)$/
const PENDING_RE = /\s*@@\s*$/

export function formatError(e) {
  return `${e.file}:${e.line}: ${e.msg}`
}

// Inline comments: whitespace followed by '#'. Only stripped on directive, label
// and option lines; dialogue text is kept verbatim.
export function stripComment(s) {
  const i = s.search(/\s#/)
  return i >= 0 ? s.slice(0, i).trimEnd() : s
}

// "*label" | "scene" | "scene*label"
export function parseTarget(raw) {
  const s = raw.trim()
  const m = /^([A-Za-z0-9_][A-Za-z0-9_-]*)?(?:\*([A-Za-z0-9_][A-Za-z0-9_-]*))?$/.exec(s)
  if (!s || !m || (!m[1] && !m[2])) return null
  return { scene: m[1] ?? null, label: m[2] ?? null, raw: s }
}

// "claude +2, exposure -5, gpt =3, flag met_gpt"  (also full-width comma / 、)
export function parseEffects(str) {
  const effects = []
  const parts = str.split(/[,，、]/).map((p) => p.trim()).filter(Boolean)
  for (const part of parts) {
    let m
    if ((m = /^flag\s+([A-Za-z0-9_][A-Za-z0-9_-]*)$/.exec(part))) {
      effects.push({ kind: 'flag', name: m[1] })
    } else if ((m = /^([A-Za-z_][A-Za-z0-9_]*)\s*([+\-=])\s*(\d+)$/.exec(part))) {
      effects.push({ kind: 'var', name: m[1], op: m[2], value: Number(m[3]) })
    } else if (/^[A-Za-z_][A-Za-z0-9_]*\s+\d+$/.test(part)) {
      throw new Error(`"${part}": write +N to add, -N to subtract or =N to assign`)
    } else {
      throw new Error(`cannot read effect "${part}" (expected "var +N", "var -N", "var =N" or "flag name")`)
    }
  }
  if (!effects.length) throw new Error('empty effect list')
  return effects
}

// Conditions:  atom (and|or atom)*   — `and` binds tighter than `or`, no parentheses.
// atom: [not|!] ( flag NAME | top HEROINE | OPERAND OP OPERAND )
// OPERAND: variable name or integer.  OP: >= <= > < == != (= means ==)
export function parseCondition(str) {
  const src = str.trim()
  if (!src) throw new Error('empty condition')
  const or = src.split(/\s+(?:or|\|\|)\s+/).map((group) => ({
    and: group.split(/\s+(?:and|&&)\s+/).map(parseAtom)
  }))
  return { or }
}

function parseAtom(raw) {
  let s = raw.trim()
  let not = false
  const neg = /^(?:not\s+|!\s*)/.exec(s)
  if (neg) {
    not = true
    s = s.slice(neg[0].length).trim()
  }
  let m
  if ((m = /^flag\s+([A-Za-z0-9_][A-Za-z0-9_-]*)$/.exec(s))) return { not, kind: 'flag', name: m[1] }
  if ((m = /^top\s+([A-Za-z_][A-Za-z0-9_]*)$/.exec(s))) return { not, kind: 'top', who: m[1] }
  if ((m = /^(\S+?)\s*(>=|<=|==|!=|>|<|=)\s*(\S+)$/.exec(s))) {
    const l = parseOperand(m[1])
    const r = parseOperand(m[3])
    if (l && r) return { not, kind: 'cmp', l, op: m[2] === '=' ? '==' : m[2], r }
  }
  throw new Error(`cannot read condition "${raw.trim()}" (expected "flag x", "top claude" or "var >= N")`)
}

function parseOperand(s) {
  if (/^-?\d+$/.test(s)) return { num: Number(s) }
  if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(s)) return { var: s }
  return null
}

// "「要得！」 -> *reveal   [exposure +20]"  (target and effects both optional, any order)
export function parseChoiceOption(body) {
  let s = stripComment(body).trim()
  let target = null
  let effects = []
  for (let pass = 0; pass < 2; pass++) {
    let m
    if (!effects.length && (m = /\[([^\]]*)\]\s*$/.exec(s))) {
      effects = parseEffects(m[1])
      s = s.slice(0, m.index).trimEnd()
    } else if (!target && (m = /(?:->|→)\s*(\S+)\s*$/.exec(s))) {
      target = parseTarget(m[1])
      if (!target) throw new Error(`bad jump target "${m[1]}"`)
      s = s.slice(0, m.index).trimEnd()
    }
  }
  if (!s) throw new Error('choice option has no text')
  return { text: s, target, effects }
}

// "图书馆 | claude | lib_day2"   (characters: comma/、/+ separated; empty, - or none = nobody)
export function parseFreeOption(body) {
  const parts = stripComment(body).split('|').map((p) => p.trim())
  if (parts.length !== 3) throw new Error('free option must be "地点 | 角色 | 场景"')
  const [place, whoRaw, targetRaw] = parts
  if (!place) throw new Error('free option has no place name')
  const who = /^(|-|none|无|无人)$/.test(whoRaw) ? [] : whoRaw.split(/[,，、+\s]+/).filter(Boolean)
  const target = parseTarget(targetRaw)
  if (!target) throw new Error(`bad jump target "${targetRaw}"`)
  return { place, who, target }
}

function parseIntArg(s, what) {
  if (s == null || !/^\d+$/.test(s)) throw new Error(`${what} must be a whole number of milliseconds`)
  return Number(s)
}

function need(args, n, usage) {
  if (args.length < n) throw new Error(`usage: ${usage}`)
}

function noExtra(args, n, usage) {
  if (args.length > n) throw new Error(`too many arguments (usage: ${usage})`)
}

// Directive parsers. `rest` is the text after the directive name (comment stripped),
// `args` its whitespace split.
const DIRECTIVES = {
  bg(args) {
    need(args, 1, '@bg <id> [fast]')
    noExtra(args, 2, '@bg <id> [fast]')
    if (args[1] && args[1] !== 'fast') throw new Error(`unknown @bg option "${args[1]}" (only "fast")`)
    return { op: 'bg', id: args[0], fast: args[1] === 'fast' }
  },
  show(args, rest, ctx) {
    need(args, 1, '@show <character> [expression] [position] [fast]')
    const ins = { op: 'show', who: args[0], expr: null, pos: null, fast: false }
    for (const a of args.slice(1)) {
      if (a === 'fast') ins.fast = true
      else if (ctx.positions.includes(a)) {
        if (ins.pos) throw new Error(`position given twice ("${ins.pos}", "${a}")`)
        ins.pos = a
      } else {
        if (ins.expr) throw new Error(`unexpected "${a}" (expression already "${ins.expr}"; positions: ${ctx.positions.join('|')})`)
        ins.expr = a
      }
    }
    return ins
  },
  face(args) {
    need(args, 2, '@face <character> <expression>')
    noExtra(args, 2, '@face <character> <expression>')
    return { op: 'face', who: args[0], expr: args[1] }
  },
  hide(args) {
    need(args, 1, '@hide <character> [character...]')
    return { op: 'hide', who: args }
  },
  hideall(args) {
    noExtra(args, 0, '@hideall')
    return { op: 'hideall' }
  },
  cg(args) {
    need(args, 1, '@cg <id> | @cg off')
    noExtra(args, 1, '@cg <id> | @cg off')
    return { op: 'cg', id: args[0] === 'off' ? null : args[0] }
  },
  bgm(args) {
    need(args, 1, '@bgm <id> | @bgm stop')
    noExtra(args, 1, '@bgm <id> | @bgm stop')
    return { op: 'bgm', id: args[0] === 'stop' ? null : args[0] }
  },
  sfx(args) {
    need(args, 1, '@sfx <id>')
    noExtra(args, 1, '@sfx <id>')
    return { op: 'sfx', id: args[0] }
  },
  shake(args) {
    noExtra(args, 1, '@shake [ms]')
    return { op: 'shake', ms: args[0] ? parseIntArg(args[0], '@shake duration') : 500 }
  },
  wait(args) {
    need(args, 1, '@wait <ms>')
    noExtra(args, 1, '@wait <ms>')
    return { op: 'wait', ms: parseIntArg(args[0], '@wait') }
  },
  sticker(args) {
    need(args, 2, '@sticker <character> <expression> [caption]')
    return { op: 'sticker', who: args[0], expr: args[1], caption: args.slice(2).join(' ') || null }
  },
  title(args, rest) {
    if (!rest) throw new Error('usage: @title <text>')
    return { op: 'title', text: rest }
  },
  set(args, rest) {
    if (!rest) throw new Error('usage: @set <var> +N|-N|=N [, ...]')
    return { op: 'set', effects: parseEffects(rest) }
  },
  flag(args) {
    need(args, 1, '@flag <name> [name...]')
    for (const a of args) if (!NAME_RE.test(a)) throw new Error(`bad flag name "${a}"`)
    return { op: 'flag', names: args }
  },
  if(args, rest) {
    const m = /^(.*?)\s*(?:->|→)\s*(\S+)$/.exec(rest)
    if (!m) throw new Error('usage: @if <condition> -> <target>')
    const target = parseTarget(m[2])
    if (!target) throw new Error(`bad jump target "${m[2]}"`)
    return { op: 'if', cond: parseCondition(m[1]), condText: m[1], target }
  },
  jump(args) {
    need(args, 1, '@jump <scene> | @jump *label')
    noExtra(args, 1, '@jump <scene> | @jump *label')
    const target = parseTarget(args[0])
    if (!target) throw new Error(`bad jump target "${args[0]}"`)
    return { op: 'jump', target }
  },
  end(args) {
    need(args, 1, '@end <ending_id>')
    noExtra(args, 1, '@end <ending_id>')
    return { op: 'end', id: args[0] }
  },
  choice(args) {
    noExtra(args, 0, '@choice')
    return { op: 'choice', options: [] }
  },
  free(args) {
    need(args, 1, '@free <id> [title]')
    if (!NAME_RE.test(args[0])) throw new Error(`bad @free id "${args[0]}"`)
    return { op: 'free', id: args[0], title: args.slice(1).join(' ') || null, options: [] }
  }
}

export const DIRECTIVE_NAMES = [...Object.keys(DIRECTIVES), 'endchoice', 'endfree']

export function parseScene(text, file, id, opts = {}) {
  const positions = opts.positions ?? ['farleft', 'left', 'center', 'right', 'farright']
  const ctx = { positions }
  const scene = { id, file, instrs: [], labels: {} }
  const errors = []
  const err = (line, msg) => errors.push({ file, line, msg })
  let block = null // open @choice / @free instruction

  const lines = text.replace(/^﻿/, '').split(/\r?\n/)
  lines.forEach((rawLine, i) => {
    const line = i + 1
    const s = rawLine.trim()
    if (!s || s.startsWith('#')) return

    try {
      if (block) {
        const closer = block.op === 'choice' ? '@endchoice' : '@endfree'
        const word = stripComment(s)
        if (word === closer) {
          if (!block.options.length) err(block.line, `@${block.op} block has no options`)
          block = null
          return
        }
        if (s.startsWith('-')) {
          const body = s.slice(1)
          const opt = block.op === 'choice' ? parseChoiceOption(body) : parseFreeOption(body)
          block.options.push({ ...opt, line })
          return
        }
        throw new Error(`inside @${block.op} (opened at line ${block.line}): expected "- option" or ${closer}`)
      }

      if (s.startsWith('*')) {
        const name = stripComment(s).slice(1)
        if (!NAME_RE.test(name)) throw new Error(`bad label name "*${name}"`)
        if (name in scene.labels) throw new Error(`label *${name} already defined at line ${scene.instrs[scene.labels[name]].line}`)
        scene.labels[name] = scene.instrs.length
        scene.instrs.push({ op: 'label', name, line })
        return
      }

      if (s.startsWith('@')) {
        const body = stripComment(s).slice(1)
        const m = /^(\S+)\s*(.*)$/.exec(body)
        const name = m ? m[1] : ''
        const rest = m ? m[2].trim() : ''
        if (name === 'endchoice' || name === 'endfree') throw new Error(`@${name} without a matching @${name.slice(3)}`)
        const fn = DIRECTIVES[name]
        if (!fn) throw new Error(`unknown directive "@${name}"`)
        const ins = fn(rest ? rest.split(/\s+/) : [], rest, ctx)
        ins.line = line
        scene.instrs.push(ins)
        if (ins.op === 'choice' || ins.op === 'free') block = ins
        return
      }

      let m
      let who = null
      let expr = null
      let tag = null
      let body
      if ((m = NARRATION_RE.exec(s))) {
        body = m[1]
      } else if ((m = SAY_RE.exec(s))) {
        who = m[1]
        expr = m[2] || null
        tag = m[3]?.trim() || null
        body = m[4]
        if (m[2] === '') throw new Error('empty expression "[]"')
      } else {
        throw new Error(`cannot read line (dialogue is "name: text", narration is ": text", directives start with @)`)
      }
      const pending = PENDING_RE.test(body)
      const textOut = body.replace(PENDING_RE, '').trim().replace(/\\n/g, '\n')
      if (!textOut) throw new Error('empty line of dialogue')
      scene.instrs.push({ op: 'say', who, expr, tag, text: textOut, pending, line })
    } catch (e) {
      err(line, e.message)
    }
  })

  if (block) err(block.line, `@${block.op} is never closed (missing @end${block.op})`)
  return { scene, errors }
}
