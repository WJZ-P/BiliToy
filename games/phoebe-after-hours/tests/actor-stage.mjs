// Pure Three scene graph probe: no canvas, GL context, browser or frame loop.
import assert from 'node:assert/strict'
import { Scene,Vector3 } from 'three'
import { makeActor } from '../src/actors.js'
import { createActorStage } from '../src/actor-stage.js'
import { ZOMBIE_TYPES } from '../src/enemy-types.js'

const scene=new Scene(),stage=createActorStage(scene)
let visits=0,shadowVisits=0
const actors=[...ZOMBIE_TYPES,'parasite','boss'].map(variant=>{
  const actor=makeActor(ZOMBIE_TYPES.includes(variant)?'zombie':variant,{variant})
  const shadow=stage.mount(actor)
  actor.root.traverse(node=>{
    const original=node.updateMatrixWorld
    node.updateMatrixWorld=function(force){visits++;return original.call(this,force)}
  })
  const update=shadow.updateMatrixWorld
  shadow.updateMatrixWorld=function(force){shadowVisits++;return update.call(this,force)}
  return {actor,shadow,variant,boss:variant==='boss',active:true,attack:1,wake:1}
})
const probe=()=>{
  visits=shadowVisits=0
  stage.updateShadows()
  scene.updateMatrixWorld()
  return [visits,shadowVisits]
}
// The reference path only toggled visibility, leaving sleeping joints attached.
for(const e of actors)e.actor.root.visible=false
const before=probe()
assert.equal(before[1],actors.length)
for(const e of actors){stage.retire(e);stage.retire(e)}
const after=probe()
const boss=actors.find(e=>e.boss)
let bossNodes=0
boss.actor.root.traverse(()=>bossNodes++)
assert.deepEqual(after,[bossNodes,1])
assert(before[0]>after[0])
assert.equal(scene.children.length,2)
for(const e of actors){
  assert(!e.active&&!e.wake&&!e.attack&&!e.actor.root.visible&&!e.shadow.visible)
  assert.equal(e.actor.root.parent,e.boss?scene:null)
  assert.equal(e.shadow.parent,e.boss?scene:null)
}
// A checkpoint may reveal the announcer before activating its encounter.
boss.actor.root.visible=true;stage.updateShadows()
assert(!boss.active&&boss.shadow.visible&&boss.shadow.parent===scene)
stage.retire(boss)
for(const [i,e] of actors.entries()){
  e.active=true
  e.actor.root.position.set(i*.25,0,-i)
  assert.equal(stage.mount(e.actor),e.shadow)
  assert.equal(stage.mount(e.actor),e.shadow)
  assert(e.actor.root.visible&&e.shadow.visible)
  assert.equal(e.actor.root.parent,scene);assert.equal(e.shadow.parent,scene)
  assert.deepEqual(e.shadow.position.toArray(),[i*.25,.026,-i])
  e.actor.animate(.016,{moving:true})
  const skull=e.actor.getHitVolumes().find(hit=>hit.zone==='head')
  assert(skull.center.distanceTo(e.actor.headAnchor.getWorldPosition(new Vector3()))<1e-5)
}
assert.deepEqual(probe(),before)
assert.equal(scene.children.length,actors.length*2)
// While a host is on the floor it is active until the hatch timer elapses.
const host=actors[0],young=actors.find(e=>e.variant==='parasite')
stage.retire(young)
host.actor.animate(.1,{dead:true,burst:.72})
assert(host.actor.root.getObjectByName('burst').visible&&host.actor.root.parent===scene)
stage.retire(host)
young.actor.root.position.copy(host.actor.root.position)
stage.mount(young.actor)
assert(young.shadow.visible&&!host.shadow.visible)
assert.equal(host.actor.root.parent,null)
assert.equal(young.actor.root.parent,scene)
// Reset followed by checkpoint restoration leaves only pending entry encounters.
for(const e of actors)stage.retire(e)
for(const e of actors.slice(0,2))stage.mount(e.actor)
stage.retire(actors[1])
assert.equal(scene.children.length,4)
const fish=makeActor('fish')
fish.root.position.set(4,.59,-3)
const fishShadow=stage.mount(fish)
assert.equal(fishShadow.position.y,.026)
fish.root.visible=false;stage.updateShadows()
assert.equal(fishShadow.visible,false)
console.log('PASS: retired rig/shadow matrix visits per update',before,'→',after,
  '; reuse, boss reveal, anchors, hatch and checkpoint membership')
