// Inspect the authored geometry and moving rig in Node; no browser or desktop
// input needed. Head size is measured at the centerline, not at an ear tip.
import assert from 'node:assert/strict'
import {Box3,Vector3} from 'three'
import {makeActor} from '../src/actors.js'
import {ZOMBIE_TYPES} from '../src/enemy-types.js'
import {createHash} from 'node:crypto'

export function checkActors(){
  const meshes=new Set()
  for(const type of [...ZOMBIE_TYPES,'boss','parasite']){
    const subject=makeActor(ZOMBIE_TYPES.includes(type)?'zombie':type,{variant:type})
    assert.equal(subject.variant,type)
    const hash=createHash('sha256')
    // Compare baked vertex arrays only: recoloring the same mesh cannot pass.
    subject.root.traverse(m=>{if(m.isMesh)hash.update(m.geometry.attributes.position.array)})
    meshes.add(hash.digest('hex'))
    const head=new Vector3()
    for(let i=0;i<90;i++){
      subject.animate(1/60,{moving:i>24,hidden:i<24,attacking:i>70,phase:1+i%2,telegraph:i/90,burst:i%10/10})
      const hit=subject.getHitVolumes()
      assert(hit.every(v=>v.radius>0&&v.center.toArray().every(Number.isFinite)),type+' invalid joint')
      assert(hit.find(v=>v.zone==='head').center.distanceTo(subject.headAnchor.getWorldPosition(head))<.0001)
      if(type==='crawler')assert(head.y<1,'Crawler no longer has a low silhouette')
    }
  }
  assert.equal(meshes.size,12,'Enemy model changes must not be color-only')
  console.log('PASS: 10 profiles, parasite and boss use distinct geometry and track live poses.')
  for(const kind of ['phoebe','fish']){
    const actor=makeActor(kind)
    assert(!actor.root.getObjectByName('stature'),'Survivor unexpectedly has the enemy skeleton')
  }
  const span=a=>Math.max(...a)-Math.min(...a)
  for(const kind of ['zombie','boss']){
    const actor=makeActor(kind)
    const straight=actor.root.clone(true)
    straight.traverse(o=>o.rotation.set(0,0,0))
    straight.updateMatrixWorld(true)
    const head=straight.getObjectByName('head')
    const scale=head.getWorldScale(new Vector3()).y
    const pos=head.children.find(o=>o.isMesh&&!o.material.isMeshBasicMaterial).geometry.attributes.position
    const central=[]
    for(let i=0;i<pos.count;i++)if(Math.abs(pos.getX(i))<.003&&Math.abs(pos.getZ(i))<.03)central.push(pos.getY(i)*scale)
    const sole=new Box3().setFromObject(straight.getObjectByName('ankle1'),true).min.y
    const stature=head.getWorldPosition(new Vector3()).y+Math.max(...central)-sole
    const ratio=stature/span(central)
    assert(ratio>8.7&&ratio<9.4,kind+' upright silhouette not near nine heads: '+ratio)
    const headY=[],steps=[[],[]],limbs=['ankle-1','ankle1'].map(n=>actor.root.getObjectByName(n))
    const world=new Vector3()
    let zones=0
    for(let i=0;i<240;i++){
      actor.animate(1/60,{moving:true})
      const samples=actor.getHitVolumes()
      zones=samples.length
      const skull=samples.find(v=>v.zone==='head')
      assert(skull.center.distanceTo(actor.headAnchor.getWorldPosition(world))<.0001,'Hit region does not follow moving skull')
      assert(skull.radius*2<=span(central)+.005,'Critical area exceeds measured head height')
      headY.push(skull.center.y)
      limbs.forEach((bone,k)=>steps[k].push(bone.getWorldPosition(world).y))
    }
    const rises=steps.map(span)
    assert(span(headY)>.025,'Head did not bob')
    assert(Math.abs(rises[0]-rises[1])>.015,'Foot lifts not asymmetric')
    console.log('Actor:',kind,'head units:',ratio.toFixed(2),'head height:',span(central).toFixed(3),
      'vertical travel:',span(headY).toFixed(3),'ankle lifts:',rises.map(v=>v.toFixed(3)),'volumes:',zones)
  }
}
