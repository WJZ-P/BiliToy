// Engine tests (Node, no browser):  node tests/engine.mjs
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { parseScene, parseEffects, parseCondition, parseChoiceOption, parseTarget } from '../src/engine/parser.js'
import { buildProject, resolveTarget } from '../src/engine/project.js'
import { Runner, createState, applyEffects, evalCondition, lineKey } from '../src/engine/vm.js'
import { createSave, restoreSave, SaveStore, GlobalStore, memoryStorage, loadSettings, saveSettings, SAVE_VERSION } from '../src/engine/save.js'
import { REGISTRY, registerFiles, CHARACTERS, STICKERS, BGM } from '../src/assets.js'
import { DEFAULT_SETTINGS } from '../src/config.js'

let passed = 0
let failed = 0
function test(name, fn) {
  try {
    fn()
    passed++
  } catch (e) {
    failed++
    console.log(`FAIL ${name}\n     ${e.stack.split('\n').slice(0, 3).join('\n     ')}`)
  }
}

// A registry whose start scene is `a` for the small inline projects below.
const REG = { ...REGISTRY, start: 'a' }
const project = (files, reg = REG) => buildProject(Object.entries(files).map(([id, text]) => ({ file: `src/script/${id}.vn`, text })), reg)
const parse = (text) => parseScene(text, 'src/script/t.vn', 't')

// Drive a runner until a blocking event; returns the list of events seen.
function runUntil(runner, types = ['say', 'choice', 'free', 'end', 'eof']) {
  const seen = []
  for (let i = 0; i < 1000; i++) {
    const ev = runner.next()
    seen.push(ev)
    if (types.includes(ev.type)) return seen
  }
  throw new Error('runUntil: no blocking event')
}
const lastOf = (evs) => evs[evs.length - 1]

// ---------------------------------------------------------------- parser
test('dialogue forms', () => {
  const { scene, errors } = parse(['claude: 台词。', 'claude[smug]: 换表情。', 'me(心): 内心独白。', ': 旁白。', 'gpt[smile](小声)：全角冒号', '：全角旁白'].join('\n'))
  assert.deepEqual(errors, [])
  const [a, b, c, d, e, f] = scene.instrs
  assert.deepEqual([a.who, a.expr, a.tag, a.text], ['claude', null, null, '台词。'])
  assert.deepEqual([b.who, b.expr], ['claude', 'smug'])
  assert.deepEqual([c.who, c.tag, c.text], ['me', '心', '内心独白。'])
  assert.deepEqual([d.who, d.text], [null, '旁白。'])
  assert.deepEqual([e.who, e.expr, e.tag, e.text], ['gpt', 'smile', '小声', '全角冒号'])
  assert.deepEqual([f.who, f.text], [null, '全角旁白'])
})

test('comments, blank lines, @@ pending marker, # inside dialogue kept', () => {
  const { scene, errors } = parse('# comment\n\n  \ngpt: （解释动态规划）@@\nclaude: 第 #1 名  # 不是注释\n@bg classroom   # 切背景')
  assert.deepEqual(errors, [])
  assert.equal(scene.instrs.length, 3)
  assert.equal(scene.instrs[0].pending, true)
  assert.equal(scene.instrs[0].text, '（解释动态规划）')
  assert.equal(scene.instrs[1].text, '第 #1 名  # 不是注释')
  assert.deepEqual(scene.instrs[2], { op: 'bg', id: 'classroom', fast: false, line: 6 })
})

test('stage directives', () => {
  const src = [
    '@bg cafeteria fast',
    '@show claude normal left',
    '@show deepseek right',
    '@face gpt smug',
    '@hide claude gpt',
    '@hideall',
    '@cg duel_board',
    '@cg off',
    '@bgm daily',
    '@bgm stop',
    '@sfx bell',
    '@shake',
    '@wait 800',
    '@sticker deepseek dazed 服务器繁忙',
    '@title 第一天 · 转学生'
  ].join('\n')
  const { scene, errors } = parse(src)
  assert.deepEqual(errors, [])
  const i = scene.instrs
  assert.equal(i[0].fast, true)
  assert.deepEqual([i[1].who, i[1].expr, i[1].pos], ['claude', 'normal', 'left'])
  assert.deepEqual([i[2].who, i[2].expr, i[2].pos], ['deepseek', null, 'right'])
  assert.deepEqual(i[4].who, ['claude', 'gpt'])
  assert.equal(i[7].id, null)
  assert.equal(i[9].id, null)
  assert.equal(i[11].ms, 500)
  assert.equal(i[12].ms, 800)
  assert.equal(i[13].caption, '服务器繁忙')
  assert.equal(i[14].text, '第一天 · 转学生')
})

test('effects / conditions / targets', () => {
  assert.deepEqual(parseEffects('claude +2， exposure -5、gpt =3, flag met'), [
    { kind: 'var', name: 'claude', op: '+', value: 2 },
    { kind: 'var', name: 'exposure', op: '-', value: 5 },
    { kind: 'var', name: 'gpt', op: '=', value: 3 },
    { kind: 'flag', name: 'met' }
  ])
  assert.throws(() => parseEffects('claude 2'), /\+N/)
  const c = parseCondition('exposure >= 100 or flag a and not flag b')
  assert.equal(c.or.length, 2)
  assert.equal(c.or[1].and[1].not, true)
  assert.deepEqual(parseTarget('*x'), { scene: null, label: 'x', raw: '*x' })
  assert.deepEqual(parseTarget('day2*x'), { scene: 'day2', label: 'x', raw: 'day2*x' })
  assert.equal(parseTarget('a b'), null)
})

test('choice option forms', () => {
  assert.deepEqual(parseChoiceOption(' 「要得！」 -> *reveal            [exposure +20]'), {
    text: '「要得！」',
    target: { scene: null, label: 'reveal', raw: '*reveal' },
    effects: [{ kind: 'var', name: 'exposure', op: '+', value: 20 }]
  })
  const o = parseChoiceOption(' 「（默默吃饭）」                   [deepseek +1]   # 没有 -> 时继续')
  assert.equal(o.target, null)
  assert.equal(o.text, '「（默默吃饭）」')
  const p = parseChoiceOption(' 好 [gpt +1] -> day2')
  assert.equal(p.target.scene, 'day2')
  assert.equal(p.effects.length, 1)
})

test('choice and free blocks', () => {
  const { scene, errors } = parse('@choice\n- A -> *x [claude +1]\n- B\n@endchoice\n@free day2 去哪？\n- 图书馆 | claude | lib\n- 中庭 | gemini, gpt | yard\n- 机房 | - | *x\n@endfree\n*x\n@end ending_ban')
  assert.deepEqual(errors, [])
  const [ch, fr] = scene.instrs
  assert.equal(ch.options.length, 2)
  assert.equal(ch.options[1].target, null)
  assert.equal(fr.id, 'day2')
  assert.equal(fr.title, '去哪？')
  assert.deepEqual(fr.options.map((o) => o.who), [['claude'], ['gemini', 'gpt'], []])
  assert.equal(scene.labels.x, 2)
})

test('syntax errors carry file:line', () => {
  const p = project({ a: 'claude: ok\n这一行不对\n@bogus x\n@wait soon\n@choice\n- A\nnot an option\n@endchoice\n@endfree\n@set claude 3\n@end ending_ban' })
  const errs = p.errors.join('\n')
  assert.match(errs, /src\/script\/a\.vn:2: cannot read line/)
  assert.match(errs, /a\.vn:3: unknown directive "@bogus"/)
  assert.match(errs, /a\.vn:4: @wait must be a whole number/)
  assert.match(errs, /a\.vn:7: inside @choice/)
  assert.match(errs, /a\.vn:9: @endfree without a matching @free/)
  assert.match(errs, /a\.vn:10: .*\+N/)
})

test('unclosed block and duplicate label', () => {
  const p = project({ a: '*x\n*x\n@choice\n- A -> *x' })
  assert.match(p.errors.join('\n'), /a\.vn:2: label \*x already defined at line 1/)
  assert.match(p.errors.join('\n'), /a\.vn:3: @choice is never closed/)
})

test('unknown characters, expressions, assets, variables, endings', () => {
  const p = project({
    a: ['nobody: hi', 'claude[nope]: hi', '@show gpt flying', '@bg nowhere', '@cg nocg', '@bgm nobgm', '@sfx nosfx', '@sticker claude crash', '@set luck +1', '@if top fans -> *z', '*z', '@end ending_nope'].join('\n')
  })
  const errs = p.errors.join('\n')
  assert.match(errs, /a\.vn:1: unknown character "nobody"/)
  assert.match(errs, /a\.vn:2: character "claude" has no expression "nope"/)
  assert.match(errs, /a\.vn:3: character "gpt" has no expression "flying"/)
  assert.match(errs, /a\.vn:4: unknown background "nowhere"/)
  assert.match(errs, /a\.vn:5: unknown cg "nocg"/)
  assert.match(errs, /a\.vn:6: unknown bgm "nobgm"/)
  assert.match(errs, /a\.vn:7: unknown sfx "nosfx"/)
  assert.match(errs, /a\.vn:8: unknown sticker/)
  assert.match(errs, /a\.vn:9: unknown variable "luck"/)
  assert.match(errs, /a\.vn:10: "top fans": not a heroine/)
  assert.match(errs, /a\.vn:12: unknown ending "ending_nope"/)
})

test('name-only NPCs can talk but cannot be shown', () => {
  const p = project({ a: 'teacher: 出题。\nfans(齐声): 好！\n@show teacher\n@face fans normal\n@end ending_ban' })
  assert.match(p.errors.join('\n'), /a\.vn:3: character "teacher" is name-only/)
  assert.match(p.errors.join('\n'), /a\.vn:4: character "fans" is name-only/)
  assert.equal(p.errors.length, 2)
})

test('unknown jump targets, run-off end, unreachable scenes', () => {
  const p = project({ a: '@jump *missing\n@if flag x -> nosuch\n@jump b*nolabel\nclaude: 结尾没有跳转', b: '*lab\n@end ending_ban', c: '@end ending_ban', d: '*here\n@jump here' })
  const errs = p.errors.join('\n')
  assert.match(errs, /a\.vn:1: unknown jump target "\*missing": no label \*missing in a/)
  assert.match(errs, /a\.vn:2: unknown jump target "nosuch": no scene "nosuch"/)
  assert.match(errs, /a\.vn:3: unknown jump target "b\*nolabel"/)
  assert.match(errs, /a\.vn:4: scene can run off its end/)
  assert.match(errs, /d\.vn:2: .*did you mean \*here\?/)
  const warns = p.warnings.join('\n')
  assert.match(warns, /scene "c" is unreachable/)
  assert.doesNotMatch(warns, /scene "b" is unreachable/)
})

// ---------------------------------------------------------------- runtime
test('variable effects clamp exposure to 0..100', () => {
  const st = createState(REGISTRY, '小咪')
  applyEffects(st, REGISTRY, parseEffects('exposure +70, exposure +70, claude +2, claude -5'))
  assert.equal(st.vars.exposure, 100)
  assert.equal(st.vars.claude, -3)
  applyEffects(st, REGISTRY, parseEffects('exposure -500, gpt =7, flag hotpot'))
  assert.equal(st.vars.exposure, 0)
  assert.equal(st.vars.gpt, 7)
  assert.equal(st.flags.hotpot, true)
})

test('conditions: comparisons, flags, not, and/or, top', () => {
  const st = createState(REGISTRY, '小咪')
  Object.assign(st.vars, { claude: 5, gpt: 3, gemini: 5, deepseek: 1, exposure: 40 })
  st.flags.hotpot = true
  const ev = (s) => evalCondition(st, REGISTRY, parseCondition(s))
  assert.equal(ev('claude >= 5'), true)
  assert.equal(ev('claude > 5'), false)
  assert.equal(ev('gpt < claude'), true)
  assert.equal(ev('exposure == 40'), true)
  assert.equal(ev('exposure != 40'), false)
  assert.equal(ev('exposure = 40'), true)
  assert.equal(ev('flag hotpot'), true)
  assert.equal(ev('!flag hotpot'), false)
  assert.equal(ev('not flag nope'), true)
  assert.equal(ev('flag nope or claude >= 5 and gpt >= 3'), true)
  assert.equal(ev('flag nope or claude >= 5 and gpt >= 4'), false)
  assert.equal(ev('top claude'), true) // tie with gemini counts as top
  assert.equal(ev('top gemini'), true)
  assert.equal(ev('top gpt'), false)
})

const MINI = {
  a: [
    '@title 第一章',
    '@bg classroom',
    '@show claude normal left',
    'claude[thinking]: 你好，{me}。',
    '@choice',
    '- 「要得！」 -> *reveal [exposure +60, claude -1]',
    '- 「好的呢。」 [claude +2, flag polite]',
    '@endchoice',
    'claude: 很有礼貌。',
    '@if flag polite -> b',
    '*reveal',
    '@if exposure >= 50 -> b*ban',
    '@jump b'
  ].join('\n'),
  b: ['@free d1', '- 图书馆 | claude | c', '- 机房 | - | *ban', '@endfree', '*ban', '@end ending_ban'].join('\n'),
  c: ['gpt: 你来了。', '@end ending_gpt'].join('\n')
}

test('mini project validates', () => {
  const p = project(MINI)
  assert.deepEqual(p.errors, [])
  assert.deepEqual(resolveTarget(p.scenes, 'a', parseTarget('b*ban')), { scene: 'b', ip: 1 })
  assert.equal(resolveTarget(p.scenes, 'a', parseTarget('*nope')), null)
})

test('runner: stage, say, substitution, choice effects, cross-file jump, free flags', () => {
  const p = project(MINI)
  const r = new Runner(p, REG, createState(REG, '阿喵'))
  r.start('a')
  let evs = runUntil(r)
  assert.deepEqual(evs.map((e) => e.type), ['scene', 'title', 'stage', 'stage', 'say'])
  const say = lastOf(evs)
  assert.equal(say.text, '你好，阿喵。')
  assert.equal(say.stageChanged, true)
  assert.equal(r.state.stage.sprites.claude.expr, 'thinking')
  assert.equal(r.state.stage.bg, 'classroom')
  assert.equal(r.state.chapter, '第一章')
  assert.equal(say.key, lineKey('a', p.scenes.a.instrs[3]))
  r.proceed()
  const choice = lastOf(runUntil(r))
  assert.equal(choice.type, 'choice')
  assert.deepEqual(choice.options.map((o) => o.text), ['「要得！」', '「好的呢。」'])
  r.choose(1) // no target: falls through
  assert.equal(r.state.vars.claude, 2)
  assert.equal(r.state.flags.polite, true)
  assert.equal(lastOf(runUntil(r)).text, '很有礼貌。')
  r.proceed()
  evs = runUntil(r)
  assert.deepEqual(evs.map((e) => e.type), ['scene', 'free'])
  assert.equal(r.state.scene, 'b')
  r.chooseFree(0)
  assert.equal(r.state.flags.d1_claude, true)
  assert.equal(r.state.flags.d1_done, true)
  evs = runUntil(r)
  assert.equal(r.state.scene, 'c')
  r.proceed()
  assert.deepEqual(lastOf(runUntil(r)), { type: 'end', id: 'ending_gpt' })
})

test('runner: choice with target and @if into a label of another file', () => {
  const r = new Runner(project(MINI), REG, createState(REG, '小咪'))
  r.start('a')
  runUntil(r)
  r.proceed()
  runUntil(r)
  r.choose(0)
  assert.equal(r.state.vars.exposure, 60)
  assert.equal(r.state.vars.claude, -1)
  const evs = runUntil(r)
  assert.equal(r.state.scene, 'b')
  assert.deepEqual(lastOf(evs), { type: 'end', id: 'ending_ban' })
})

test('runner: falling off the end yields eof; runaway loops are caught', () => {
  const p = project({ a: 'claude: x', b: '*l\n@jump *l' })
  const r = new Runner(p, REG, createState(REG, '小咪'))
  r.start('a')
  runUntil(r)
  r.proceed()
  assert.equal(r.next().type, 'eof')
  const r2 = new Runner(p, REG, createState(REG, '小咪'))
  r2.start('b')
  r2.next()
  assert.throws(() => r2.next(), /infinite @jump loop/)
})

test('files on disk register extra ids (run last among registry users)', () => {
  const added = registerFiles(['img/chara/claude/cold.webp', 'img/chara/claude/normal.webp', 'img/chara/teacher/x.webp', 'img/sticker/deepseek/new_one.webp', 'audio/bgm/extra_loop.ogg', 'img/ui/title.webp'])
  assert.deepEqual(added, ['sprite claude/cold', 'sticker deepseek/new_one', 'bgm extra_loop'])
  assert.ok(CHARACTERS.claude.expressions.includes('cold'))
  assert.equal(CHARACTERS.claude.expressions[0], 'normal')
  assert.ok(STICKERS.deepseek.new_one)
  assert.ok(BGM.extra_loop)
  assert.deepEqual(CHARACTERS.teacher.expressions, [])
})

// ---------------------------------------------------------------- saves
test('save / load round trip resumes on the same line with the same state', () => {
  const p = project(MINI)
  const r = new Runner(p, REG, createState(REG, '阿喵'))
  r.start('a')
  runUntil(r)
  r.proceed()
  runUntil(r)
  r.choose(1)
  const line = lastOf(runUntil(r))
  const store = new SaveStore(memoryStorage(), 'test', 12)
  assert.equal(store.write(3, createSave(r.state, { snippet: line.text, time: 1000 })), true)
  store.write('quick', createSave(r.state, { time: 2000 }))
  assert.equal(store.latest().slot, 'quick')

  const saved = store.read(3)
  assert.equal(saved.v, SAVE_VERSION)
  assert.equal(saved.scene, 'a')
  assert.equal(saved.chapter, '第一章')
  assert.equal(saved.snippet, '很有礼貌。')
  const res = restoreSave(saved, p, REG)
  assert.equal(res.ok, true)
  assert.deepEqual(res.state, r.state)
  const r2 = new Runner(p, REG, res.state)
  const again = r2.next()
  assert.equal(again.type, 'say')
  assert.equal(again.text, '很有礼貌。')
  // Mutating the restored game does not touch the stored save.
  r2.state.vars.claude = 99
  assert.equal(store.read(3).state.vars.claude, 2)
})

test('save validation: version, corruption, changed script, new variables', () => {
  const p = project(MINI)
  const st = createState(REG, '小咪')
  st.scene = 'a'
  st.ip = 3
  const good = createSave(st)
  assert.equal(restoreSave({ ...good, v: 999 }, p, REG).ok, false)
  assert.match(restoreSave({ ...good, v: 999 }, p, REG).error, /版本/)
  assert.equal(restoreSave(null, p, REG).ok, false)
  assert.equal(restoreSave({ ...good, state: { ...good.state, scene: 'gone' } }, p, REG).ok, false)
  assert.equal(restoreSave({ ...good, state: { ...good.state, ip: 500 } }, p, REG).ok, false)
  const old = JSON.parse(JSON.stringify(good))
  delete old.state.vars.exposure
  assert.equal(restoreSave(old, p, REG).state.vars.exposure, 0)
})

test('global data and settings persist', () => {
  const storage = memoryStorage()
  const g = new GlobalStore(storage, 'test')
  assert.equal(g.mark('endings', 'ending_ban'), true)
  assert.equal(g.mark('endings', 'ending_ban'), false)
  g.mark('cgs', 'duel_board')
  g.mark('read', 'a:xyz')
  g.flush()
  const g2 = new GlobalStore(storage, 'test')
  assert.equal(g2.endings.has('ending_ban'), true)
  assert.equal(g2.cgs.has('duel_board'), true)
  assert.equal(g2.read.has('a:xyz'), true)
  saveSettings(storage, 'test', { ...DEFAULT_SETTINGS, textSpeed: 9, bogus: 1 })
  const s = loadSettings(storage, 'test', DEFAULT_SETTINGS)
  assert.equal(s.textSpeed, 9)
  assert.equal('bogus' in s, false)
})

// ---------------------------------------------------------------- demo script
test('demo script validates and plays through to an ending', () => {
  const dir = fileURLToPath(new URL('./fixtures/', import.meta.url))
  const sources = readdirSync(dir)
    .filter((f) => /^demo_.*\.vn$/.test(f))
    .map((f) => ({ file: `tests/fixtures/${f}`, text: readFileSync(join(dir, f), 'utf8') }))
  const p = buildProject(sources, { ...REGISTRY, start: 'demo_start' })
  assert.deepEqual(p.errors, [])
  // Path to the true ending: 「谢谢夸奖」 -> 大白饭 -> 中庭.
  const r = new Runner(p, REGISTRY, createState(REGISTRY, '小咪'))
  r.start('demo_start')
  const picks = { choice: [1, 1], free: [3] }
  for (let i = 0; i < 500; i++) {
    const ev = r.next()
    if (ev.type === 'say') r.proceed()
    else if (ev.type === 'choice') r.choose(picks.choice.shift())
    else if (ev.type === 'free') r.chooseFree(picks.free.shift())
    else if (ev.type === 'end') {
      assert.equal(ev.id, 'ending_tea')
      return
    } else if (ev.type === 'eof') assert.fail('demo fell off the end of ' + ev.scene)
  }
  assert.fail('demo did not reach an ending')
})

console.log(`engine tests: ${passed} passed, ${failed} failed`)
if (failed) process.exit(1)
