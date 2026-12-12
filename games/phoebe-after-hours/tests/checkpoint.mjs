// No browser or game loop required: node tests/checkpoint.mjs
import assert from 'node:assert/strict'
import {createInventory} from '../src/inventory.js'
import {createCheckpointStore,CHECKPOINT_KEY} from '../src/checkpoint.js'

const values=new Map()
const storage=()=>({
  getItem:key=>values.get(key)??null,
  setItem:(key,value)=>values.set(key,value),
  removeItem:key=>values.delete(key)
})
const open=()=>createCheckpointStore(7,{storage})
const slot=open(),bag=createInventory()
assert.equal(slot.summary(),null)
assert(bag.action({action:'move',slot:0,to:8}).ok)
assert(bag.equip(2).ok)
assert(bag.fire().ok)
assert(bag.buy('flash').ok)
assert(bag.assign(6,0).ok)
assert(bag.sell(4).ok)
const record={hp:61,seconds:183.67,grabbed:[true,false,false,true,false,false,false],
  entryPending:[false,true],inventory:bag.checkpoint()}
const milestones={entry:'panel',power:'archive',rescue:'shutter',refuge:'pump',pump:'return',
  gate:'arcade',theatre:'arenaApproach',curtain:'seal',ticket:'escape'}
for(const [point,stage] of Object.entries(milestones)){
  assert(slot.save({...record,point,stage}))
  const restored=open().load()
  assert.equal(restored.stage,stage)
  assert.equal(restored.arcadeChoice,'unused')
  assert.equal(restored.seatLamp,'unseen')
  assert.equal(restored.hp,61)
  assert.equal(restored.seconds,183)
  assert.deepEqual(restored.inv.snapshot(),bag.snapshot())
  assert.deepEqual(restored.grabbed,record.grabbed)
  assert.deepEqual(restored.entryPending,record.entryPending)
  assert.equal(restored.progress.bossDead,['curtain','ticket'].includes(point))
  assert.equal(restored.progress.seal,point==='ticket')
  assert.equal(restored.progress.pumpKey,['pump','gate','theatre','curtain','ticket'].includes(point))
  assert.equal(restored.progress.rescued,!['entry','power'].includes(point))
  assert.equal(open().summary().persistent,true)
  restored.inv.fire()
  assert.deepEqual(open().load().inv.snapshot(),bag.snapshot())
}
assert(!slot.save({...record,point:'entry',stage:'panel',arcadeChoice:'nurse'}))
assert(!slot.save({...record,point:'theatre',stage:'arenaApproach',arcadeChoice:'played'}))
assert(slot.save({...record,point:'theatre',stage:'arenaApproach',arcadeChoice:'recorder'}))
assert.equal(open().load().arcadeChoice,'recorder')
assert(slot.save({...record,point:'ticket',stage:'escape',arcadeChoice:'played'}))
assert.equal(open().load().arcadeChoice,'played')
assert(!slot.save({...record,point:'entry',stage:'panel',seatLamp:'lit'}))
assert(slot.save({...record,point:'theatre',stage:'arenaApproach',seatLamp:'stamp'}))
assert.equal(open().load().seatLamp,'stamp')
assert(slot.save({...record,point:'ticket',stage:'escape',arcadeChoice:'played',seatLamp:'lit'}))
assert.equal(open().load().seatLamp,'lit')
const good=values.get(CHECKPOINT_KEY)
assert(!slot.save({...record,point:'theatre',stage:'boss'}))
assert.equal(values.get(CHECKPOINT_KEY),good,'Rejected write changed last checkpoint')
for(const edit of [
  row=>row.version++,row=>row.point='__proto__',row=>row.hp=0,row=>row.stage='boss',
  row=>row.entryPending.pop(),row=>row.grabbed[3]='yes',row=>row.inventory.pack[8]=null,
  row=>row.inventory.loaded.light=999,row=>row.inventory.remaining.flash=-1,
  row=>row.inventory.pack[6].id='constructor',row=>row.inventory.quickSlots=['bubble','bubble']
]){
  const malformed=JSON.parse(good)
  edit(malformed)
  values.set(CHECKPOINT_KEY,JSON.stringify(malformed))
  assert.equal(open().summary(),null)
}
values.set(CHECKPOINT_KEY,'{')
assert.equal(open().load(),null)
const memory=createCheckpointStore(7,{storage(){throw new Error('disabled')}})
assert(memory.save({...record,point:'refuge',stage:'pump'}))
assert.equal(memory.summary().persistent,false)
assert.deepEqual(memory.load().inv.snapshot(),bag.snapshot())
memory.clear()
assert.equal(memory.summary(),null)
slot.clear()
assert.equal(open().summary(),null)
console.log('PASS: 9 milestones, ledger & world flags, invalid saves, denied storage and completion cleanup.')
