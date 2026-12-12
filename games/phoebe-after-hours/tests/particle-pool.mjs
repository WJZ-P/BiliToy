// Node only. This checks Three scene objects and data, not measured GPU time.
import assert from 'node:assert/strict';
import * as T from 'three';
import {createParticlePool} from '../src/particle-pool.js';

const scene=new T.Scene(),origin=new T.Vector3(1,2,3);
const {burst,advanceFX,clearFX,dispose}=createParticlePool(scene,()=>.5);
const batch=scene.children[0],matrix=batch.instanceMatrix,rgba=batch.geometry.attributes.color;
const material=batch.material,storage=[matrix.array,rgba.array];
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,`${a} != ${b}`);
function colorAt(i,hex,alpha){
  const c=new T.Color(hex);
  close(rgba.getX(i),c.r);close(rgba.getY(i),c.g);close(rgba.getZ(i),c.b);close(rgba.getW(i),alpha);
}
assert.ok(batch.isInstancedMesh&&material.vertexColors&&material.transparent&&!material.depthWrite);
assert.ok(rgba.isInstancedBufferAttribute&&rgba.itemSize===4&&rgba.meshPerAttribute===1);
assert.equal(batch.count,0);assert.equal(batch.visible,false);

// One impact plus three simultaneous reactions: 24 + 3 × (7 + 14).
burst(origin,0x59e4e6,24);
for(let i=0;i<3;i++){
  burst(origin,0x67e5e5,7);
  burst(origin,0x9bf9ee,14);
}
assert.equal(scene.children.length,1);assert.equal(batch.count,87);assert.ok(batch.visible);
colorAt(0,0x59e4e6,1);colorAt(24,0x67e5e5,1);colorAt(86,0x9bf9ee,1);
advanceFX(.1);close(matrix.array[0],.0475);close(matrix.array[13],2+.2175);
assert.ok(batch.boundingSphere.containsPoint(new T.Vector3(1,2+.2175,3)));
advanceFX(.1);colorAt(0,0x59e4e6,.6);close(matrix.array[13],2+.2175+.1575);
advanceFX(.16);assert.equal(batch.count,0);assert.equal(batch.visible,false);

// Old and fresh particles fade independently. Overflow discards the oldest.
burst(origin,0xff0000,110);advanceFX(.2);
const far=new T.Vector3(-20,1,12);
burst(far,0x0000ff,38);
assert.equal(batch.count,128);colorAt(89,0xff0000,.6);colorAt(90,0x0000ff,1);
assert.ok(batch.boundingSphere.containsPoint(far));
advanceFX(.15);
assert.equal(batch.count,38);colorAt(0,0x0000ff,.8);close(matrix.array[12],far.x);
burst(origin,0x67e5e5,1e9);assert.equal(batch.count,128);
colorAt(0,0x67e5e5,1);colorAt(127,0x67e5e5,1);
assert.equal(scene.children.length,1);assert.equal(batch.material,material);
assert.equal(matrix.array,storage[0]);assert.equal(rgba.array,storage[1]);
clearFX();burst(origin,0xfff123);assert.equal(batch.count,5);
advanceFX(2);assert.equal(batch.count,0);assert.equal(batch.visible,false);
let disposed=0;
for(const obj of [batch,batch.geometry,material])obj.addEventListener('dispose',()=>disposed++);
dispose();dispose();burst(origin,0xfff123);
assert.equal(disposed,3);assert.equal(scene.children.length,0);assert.equal(batch.count,0);
console.log('PASS: 87 particles, one batch/material, independent RGBA fades, 128 cap, reset and disposal.');
