import assert from 'node:assert/strict'
import {renderBufferSize,renderProfile} from '../src/render-profile.js'

for(const id of [undefined,'','WebKit WebGL','ANGLE (Intel, hidden)']){
  const p=renderProfile(id,true)
  assert.equal(p.path,'unknown')
  assert.equal(p.fpsLimit,30)
  assert.equal(p.compactModels,true)
  assert.deepEqual(renderBufferSize(p,1920,1080,2),{width:1024,height:576})
  assert.deepEqual(renderBufferSize(p,1920,1080,2,.65),{width:666,height:374})
}
const sw=renderProfile('ANGLE (NVIDIA, SwiftShader Device)',true)
assert.equal(sw.path,'software')
assert.equal(sw.fpsLimit,24)
assert.deepEqual(renderBufferSize(sw,960,540,2),{width:800,height:450})
const gpu=renderProfile('ANGLE (NVIDIA RTX, Direct3D11)')
assert.equal(gpu.path,'hardware-likely')
assert.equal(gpu.fpsLimit,60)
assert.deepEqual(renderBufferSize(gpu,1200,800,2),{width:1800,height:1200})
console.log('PASS: missing/masked, software, hardware, buffer caps and active quality adjustment')
