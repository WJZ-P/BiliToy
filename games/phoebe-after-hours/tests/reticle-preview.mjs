// Pure Node + Three. No page, WebGL context, or device access.
import assert from 'node:assert/strict';
import * as T from 'three';
import {createReticleScan} from '../src/reticle-scan.js';

const camera=new T.PerspectiveCamera(58,16/9,.034,50);
camera.position.set(0,1.4,5);camera.lookAt(0,1.4,0);
const hand=new T.Vector3(.32,1.27,3.7);
const hero={root:new T.Group(),getFlashPosition(out){reads++;return out.copy(hand);}};
hero.root.position.set(0,0,4);
const agents=[],calls=[];
let reads=0,obstruction='';
function block(a,b,r,spatial){
  assert.ok(a.isVector3&&b.isVector3&&spatial);
  calls.push(r);
  if(r===0&&obstruction==='camera')return .1;
  if(r===.012&&obstruction==='chest')return .25;
  if(r===.006&&obstruction==='path')return .4;
  return 1;
}
function actor(x,z,zone){
  const volume={center:new T.Vector3(x,1.4,z),radius:.2,zone};
  return {active:true,health:3,actor:{root:new T.Group(),getHitVolumes:()=>[volume]},volume};
}
const {scan,previewPart}=createReticleScan({camera,hero,agents,block});
function check(expected,sweeps,where=''){
  obstruction=where;calls.length=reads=0;
  assert.equal(previewPart(),expected);
  assert.equal(calls.length,sweeps);
  assert.equal(reads,sweeps===1?0:1);
  calls.length=reads=0;
  const full=scan();
  assert.equal(full.part,expected);
  assert.equal(!!full.victim,!!expected);
  assert.equal(reads,1);
  assert.deepEqual(calls,where==='chest'?[0,.012]:[0,.012,.006]);
  assert.ok(full.origin.isVector3&&full.pos.isVector3);
  return full;
}
check('',1);
const front=actor(2,0,'head'),back=actor(-2,-1,'body');
agents.push(front,back);
check('',1);
front.volume.center.x=back.volume.center.x=0;
const selected=check('head',3);
assert.equal(selected.victim,front);
assert.ok(Math.abs(selected.pos.z-.2)<1e-6);
front.actor.root.visible=false;check('body',3);
front.actor.root.visible=true;front.health=0;check('body',3);
front.health=3;front.active=false;check('body',3);
front.active=true;check('',1,'camera');check('',2,'chest');check('',3,'path');

// Changing the model or camera between callbacks must not change retained
// effect endpoints. A preview must also reflect the change without a frame.
const oldOrigin=selected.origin.clone(),oldPos=selected.pos.clone();
hand.x+=.35;
const fresh=check('head',3);
assert.notEqual(fresh.origin,selected.origin);assert.notEqual(fresh.pos,selected.pos);
assert.ok(fresh.origin.equals(hand));
camera.lookAt(3,1.4,0);check('',1);
assert.ok(oldOrigin.equals(selected.origin)&&oldPos.equals(selected.pos));
console.log('PASS: live labels, occlusion, retained endpoints; empty HUD 1 sweep vs full 3.');
