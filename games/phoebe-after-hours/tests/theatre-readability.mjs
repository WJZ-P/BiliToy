// No WebGL or page needed: run the three production cue functions with
// their visual/audio side effects replaced by observations.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {createArcadeChoice} from '../src/arcade-choice.js'

const source=readFileSync(new URL('../src/main.js',import.meta.url),'utf8')
function cueSource(name){
  const start=source.indexOf('function '+name+'(')
  const end=source.indexOf('\n}',start)
  assert(start>=0&&end>start,'Missing production cue: '+name)
  return source.slice(start,end+2)
}
const cues=['warn','secondBroadcast','bossBeat'].map(cueSource).join('\n')

for(const gift of ['unused','recorder'])for(const firstRing of [true,false]){
  const hazards=[]
  const scene={
    hazards, danger:'', dangerTime:0, warningPriority:0, p:{},
    gift:createArcadeChoice(gift), sound(){},burst(){},
    area(origin,radius,delay,damage,color,caster){
      const ring={damage,delay,color,caster}
      ring.mesh={material:{color:{setHex(hex){ring.color=hex}}}}
      hazards.push(ring)
    }
  }
  runInNewContext(cues,scene)
  const boss={phase:1,attack:0,special:0,stun:0,pos:{clone:()=>({setY(){}})}}
  if(firstRing){
    scene.bossBeat(boss,4,true)
    assert.match(scene.danger,/离开红圈/)
    assert.equal(hazards[0].delay,1.52)
  }
  scene.secondBroadcast(boss)
  if(firstRing){
    assert.equal(hazards[0].damage,0)
    assert.equal(hazards[0].color,0xffc473)
  }
  assert.match(scene.danger,/第二次播报/,'A cancelled first ring was still telling players to run')
  assert.equal(scene.danger.includes('已熄'),firstRing,'Do not announce a cancellation if no ring existed')
  if(gift==='recorder')assert.doesNotMatch(scene.danger,/更快/,'The recorded cue actually lasts longer')
  scene.warn('拐角门铃')
  assert.match(scene.danger,/第二次播报/)
  // The next real warning must be able to interrupt the transition notice.
  scene.dangerTime=Math.max(0,scene.dangerTime-boss.special)
  boss.special=boss.stun=0
  scene.bossBeat(boss,4,true)
  assert.match(scene.danger,/离开红圈/)
  assert.equal(hazards.at(-1).delay,1.14+(gift==='recorder'?1.2:0))
  assert.equal(scene.dangerTime,hazards.at(-1).delay)
}
console.log('PASS: cancelled ring → phase notice → next real ring, with and without recorder.')
