import assert from 'node:assert/strict'
import {createArcadeChoice, validArcadeSave} from '../src/arcade-choice.js'

const open = Object.freeze({gateOpen:true, bossTriggered:false, hp:88, maxHp:100})
const fresh = createArcadeChoice()
for (const context of [{...open, gateOpen:false}, {...open, bossTriggered:true}, {...open, hp:0}, {...open, hp:NaN}]) {
  assert.equal(fresh.choose('recorder',context).ok,false)
}
assert.equal(fresh.choose('cancel',open).reason,'cancelled')
assert.equal(fresh.choose('unknown',open).reason,'invalid')
assert.equal(fresh.choose('nurse',{...open,hp:100}).reason,'full')
assert.equal(fresh.checkpoint(),'unused')
assert.equal(fresh.preview({...open,hp:30}).heal,25)
assert.equal(fresh.choose('nurse',open).heal,12)
assert.equal(fresh.choose('nurse',open).ok,false)
assert.equal(fresh.choose('recorder',open).ok,false)
assert.equal(fresh.takeWarningBonus(2),0)
assert.equal(createArcadeChoice(fresh.checkpoint()).canUse(true,false),false)

const machine = createArcadeChoice()
assert.equal(machine.choose('recorder',{...open,hp:100}).heal,0)
const beforeBoss = machine.checkpoint()
assert.equal(beforeBoss,'recorder')
assert.equal(machine.choose('nurse',open).ok,false)
for (const run of [machine, createArcadeChoice(beforeBoss)]) {
  assert.equal(run.takeWarningBonus(1),0)
  assert.equal(run.takeWarningBonus(2),1.2)
  assert.equal(run.takeWarningBonus(2),0)
  assert.equal(run.checkpoint(),'played')
  assert.equal(createArcadeChoice(run.checkpoint()).takeWarningBonus(2),0)
}
assert(validArcadeSave(undefined,{}))
assert(!validArcadeSave('nurse',{}))
assert(validArcadeSave(beforeBoss,open))
assert(!validArcadeSave('played',open))
assert(validArcadeSave('played',{...open,bossDead:true}))
for (const invalid of ['replay', 1, null, {}]) {
  assert(!validArcadeSave(invalid,open))
  assert.throws(()=>createArcadeChoice(invalid),TypeError)
}
assert.equal(createArcadeChoice().checkpoint(),'unused')
console.log('PASS arcade: optional, no double claim, heal cap, one real cue, checkpoint replay and reset')
