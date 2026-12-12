// Isolated rules smoke. No browser, timers, disk saves, cheats in the shipping module
// or traversal bot: place each test player at the interaction under examination.
import assert from 'node:assert/strict'
import { createGame } from '../src/simulation.js'
import { districts } from '../src/chapter.js'

const seed = 879
const tick = 1 / 45
function run(index = 0, options = { seed }) {
  const game = createGame(options)
  assert.equal(game.start(index), true)
  return game
}
function use(game, o) {
  assert.ok(o, 'missing interaction fixture')
  const { player } = game.state
  player.x = o.x
  player.y = o.y
  game.step(tick, { interact: true })
}
function stepFor(game, seconds, input = {}) {
  for (let i = 0; i < Math.ceil(seconds / tick); i++) game.step(tick, input)
}
const first = run(), clone = run()
assert.equal(createGame().start(1), false)
assert.equal(createGame({ save: { version: 1, seed, completed: [districts[2].id], won: true } }).state.won, false)
assert.deepEqual(first.state.enemies, clone.state.enemies)
assert.notDeepEqual(first.state.enemies, run(0, { seed: seed + 1 }).state.enemies)
assert.equal(first.state.objects.filter(o => o.cache).length, 3)
assert.ok(first.state.objective && first.state.goal)

const p = first.state.player
const reserve = p.reserve
first.step(tick, { fire: true, mx: 1 })
assert.equal(p.ammo, p.capacity - 1)
assert.ok(p.noise > 0 && first.drainEvents().some(e => e.type === 'shot'))
first.step(tick, { reload: true })
assert.ok(p.reload > 0)
stepFor(first, 1.25)
assert.equal(p.ammo, p.capacity)
assert.equal(p.reserve, reserve - 1)

// Early extraction banks only the clue. A fresh attempt rolls a new encounter,
// preserves the bank, and does not offer the already-recorded clue again.
const clue = first.state.objects.find(o => o.kind === 'clue')
use(first, clue)
assert.deepEqual(first.state.carried, [clue.id])
assert.deepEqual(first.snapshot().clues, [])
const frozen = first.state.time
first.step(.2, { fire: true })
assert.equal(first.state.time, frozen)
first.choose(-1)
use(first, first.state.objects.find(o => o.kind === 'exit'))
assert.equal(first.choose(1), true)
assert.equal(first.state.mode, 'hub')
assert.deepEqual(first.snapshot().clues, [clue.id])
assert.deepEqual(first.snapshot().completed, [])
const retry = run(0, { save: JSON.parse(JSON.stringify(first.snapshot())) })
assert.notEqual(retry.state.runSeed, clone.state.runSeed)
assert.ok(retry.state.objects.find(o => o.id === clue.id).used)
const second = retry.state.objects.find(o => o.kind === 'clue' && !o.used)
use(retry, second)
retry.choose(-1)
const ep = retry.state.player
const enemy = retry.state.enemies[0]
ep.hp = 1
Object.assign(enemy, { x: ep.x, y: ep.y, phase: 'tell', timer: tick * 2 })
retry.step(tick)
assert.equal(ep.hp, 1)
retry.step(tick)
assert.equal(retry.state.mode, 'dead')
assert.deepEqual(retry.snapshot().clues, [clue.id])
assert.ok(retry.retry())
assert.ok(retry.state.player.reserve > reserve && retry.state.player.hp > 1)

// A solved timetable becomes durable only on a confirmed retreat. Cancelling
// retreat, dying, or merely asking for a snapshot must not bank new facts.
const research = run(), r = research.state
for (let i = 0; i < 3; i++) {
  const point = r.goal
  use(research, point)
  if (point.choices) research.choose(point.answer)
  research.choose(-1)
}
const fourth = r.goal.id
const entrance = r.objects.find(o => o.kind === 'exit')
use(research, entrance)
research.choose(0)
assert.deepEqual(research.snapshot().investigated, [0, 0, 0])
use(research, entrance)
research.choose(1)
const bank = JSON.parse(JSON.stringify(research.snapshot()))
assert.deepEqual(bank.investigated, [3, 0, 0])
assert.deepEqual(bank.completed, [])
const resumed = run(0, { save: bank }), a = resumed.state
assert.equal(a.goal.id, fourth)
assert.equal(a.objects.filter(o => o.kind === 'objective' && o.used).length, 3)
assert.notEqual(a.runSeed, r.runSeed)
use(resumed, a.goal)
resumed.choose(-1)
assert.equal(a.progress, 4)
a.player.hp = 1
Object.assign(a.enemies[0], { x: a.player.x, y: a.player.y, phase: 'tell', timer: tick })
resumed.step(tick)
assert.equal(a.mode, 'dead')
assert.deepEqual(resumed.snapshot().investigated, [3, 0, 0])
assert.ok(resumed.retry())
assert.equal(a.goal.id, fourth)

// Unsupported counts can't unlock a later route, claim a final part or poison
// a fresh game. Old saves with only completed[] still allow an optional revisit.
const checked = investigated => createGame({ save: { ...bank, investigated } }).snapshot().investigated
assert.deepEqual(checked([999, 6, 2]), [8, 0, 0])
for (const bad of [null, {}, [-1], [1.5], ['4'], [Infinity]]) assert.deepEqual(checked(bad), [0, 0, 0])
const legacy = { version: 1, seed, completed: [districts[0].id], clues: [clue.id] }
const revisit = run(0, { save: legacy }), v = revisit.state
assert.deepEqual(revisit.snapshot().investigated, [9, 0, 0])
assert.ok(v.revisit && !v.cargo && v.goal.kind === 'clue' && v.goal.id !== clue.id)
assert.ok(v.objects.filter(o => o.kind === 'objective').every(o => o.used))
const missing = v.goal.id
use(revisit, v.goal)
revisit.choose(-1)
assert.deepEqual(revisit.snapshot().clues, [clue.id])
use(revisit, v.objects.find(o => o.kind === 'exit'))
assert.equal(v.mode, 'hub')
assert.deepEqual(revisit.snapshot().clues, [clue.id, missing])
assert.deepEqual(revisit.snapshot().completed, legacy.completed)
assert.ok(!revisit.drainEvents().some(e => e.type === 'objective'))
const allNotes = districts[0].objects.filter(o => o.kind === 'clue').map(o => o.id)
const done = run(0, { save: { ...legacy, clues: allNotes } })
assert.equal(done.state.goal.kind, 'exit')
use(done, done.state.goal)
assert.deepEqual(done.snapshot().completed, legacy.completed)
assert.deepEqual(done.snapshot().clues, allNotes)

// Exercise the actual choice/return rules, without a second route walk or renderer.
const g = run()
const s = g.state
use(g, s.objects.find(o => o.cache))
assert.equal(s.dialog.choices.length, 3)
g.choose(0)
assert.equal(s.perks.length, 1)
let triedWrong = false
for (const goal of s.objects.filter(o => o.kind === 'objective')) {
  assert.equal(s.goal, goal)
  use(g, goal)
  if (goal.choices?.length) {
    if (!triedWrong) {
      const before = s.progress
      g.choose((goal.answer + 1) % goal.choices.length)
      assert.equal(s.progress, before)
      assert.ok(s.dialog)
      triedWrong = true
    }
    g.choose(goal.answer)
  }
  if (s.dialog) g.choose(-1)
  assert.equal(goal.used, true, goal.label)
}
assert.ok(triedWrong && s.cargo)
assert.equal(g.snapshot().completed.length, 0)
assert.equal(g.snapshot().investigated[0], 0)
use(g, s.goal)
assert.deepEqual(g.snapshot().completed, [districts[0].id])
assert.equal(g.snapshot().investigated[0], 9)
assert.ok(g.start(1))

// A valid bank can start the broadcast. Time outside its radius cannot win.
// Shorten each segment in this fixture only, retaining the relay and win checks.
const full = districts.flatMap(d => d.objects.filter(o => o.kind === 'clue').map(o => o.id))
const defense = run(3, { save: { ...g.snapshot(), completed: districts.map(d => d.id), clues: full } })
for (let wave = 1; wave <= 3; wave++) {
  const state = defense.state
  use(defense, state.goal)
  assert.equal(state.defense.wave, wave)
  assert.ok(state.enemies.length && state.broadcasting)
  const time = state.timer
  state.player.x = state.goal.x < state.map.size[0] / 2 ? state.map.size[0] - 20 : 20
  defense.step(tick)
  assert.equal(state.timer, time)
  state.player.x = state.goal.x
  state.defense.remaining = tick / 2
  defense.step(tick)
  assert.equal(state.mode, wave < 3 ? 'field' : 'won')
}
assert.equal(defense.state.fullEnding, true)
assert.equal(defense.snapshot().won, true)
assert.ok(defense.drainEvents().some(e => e.type === 'finish'))
console.log('Simulation core: seed, controls, guarded checkpoint, revisit, retry, puzzles, broadcast OK')
