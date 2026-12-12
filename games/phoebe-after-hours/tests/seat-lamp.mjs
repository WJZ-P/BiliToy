import assert from 'node:assert/strict'
import {createSeatLamp, validLampSave} from '../src/seat-lamp.js'

const open = {gateOpen:true,bossTriggered:false,bossDead:false}
const closed = {...open,gateOpen:false}
const combat = {...open,bossTriggered:true}
const clear = {...combat,bossDead:true}

assert(validLampSave(undefined, closed)) // Earlier v1 checkpoint.
assert(!validLampSave('ready', closed))
assert(!validLampSave('lit', closed))
assert(!validLampSave('B2', open))
assert.throws(() => createSeatLamp(null), TypeError)

for (const [site, first, second] of [
  ['photo','stamp','thread'], ['desk','thread','stamp']
]) {
  const lamp = createSeatLamp()
  for (const progress of [closed, combat]) {
    assert.equal(lamp.canUse(progress), false)
    assert.equal(lamp.choose(site,first,progress).ok, false)
  }
  const start = lamp.preview(site,open)
  assert(start.available && !start.ready && !start.lit && start.details.every(d => !d.text))
  assert.equal(start.payoff, null)
  assert.equal(lamp.choose('desk','B2',open).ok, false)
  assert.equal(lamp.checkpoint(), 'unseen')
  assert(lamp.choose(site,first,open).ok)
  assert.equal(lamp.choose(site,first,open).preview.ready, false)
  assert.equal(lamp.checkpoint(),first)
  assert(validLampSave(first,open))

  // A player may close the photo, save and inspect the duplicate at the desk.
  const resumed = createSeatLamp(lamp.checkpoint())
  const complete = resumed.choose('desk',second,open).preview
  assert(complete.ready && complete.details.every(d => d.text))
  assert.equal(resumed.choose('photo','B2',open).ok, false)
  assert.equal(resumed.choose('desk','B2',combat).ok, false)
  assert.equal(resumed.checkpoint(), 'ready')
  assert.equal(complete.seats.length, 8)
  const results = complete.seats.map(({id}) => {
    const run = createSeatLamp('ready')
    const result = run.choose('desk',id,open)
    assert.equal(result.ok, result.justLit)
    if (!result.ok) {
      assert(result.feedback && result.preview.ready && !result.preview.lit)
      assert.equal(run.checkpoint(),'ready')
      assert(run.choose('desk','B2',open).justLit)
    }
    return result.ok ? id : null
  })
  assert.deepEqual(results.filter(Boolean), ['B2'])
  const solved = resumed.choose('desk','B2',clear)
  assert(solved.justLit && solved.preview.payoff && solved.preview.litSeat === 'B2')
  assert(validLampSave(resumed.checkpoint(),clear))
  const replay = createSeatLamp(resumed.checkpoint())
  assert.equal(replay.preview('photo',clear).payoff,solved.preview.payoff)
  assert.equal(replay.choose('desk','B2',clear).justLit,false)
  assert.equal(createSeatLamp().checkpoint(),'unseen')
}
console.log('留一盏灯：两处入口、双向读图、八座唯一解、提示后纠正、存档和战后回访通过。')
