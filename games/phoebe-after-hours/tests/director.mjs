import assert from 'node:assert/strict'
import {createDirector,createPump,difficultyFor,makeRandom,rollParasite,solvePump,WAVES} from '../src/director.js'
import {ENEMY_TYPES,ZOMBIE_TYPES} from '../src/enemy-types.js'

function pumpChecks(){
  const digits=n=>[n%5,Math.floor(n/5)%5,Math.floor(n/25)]
  const links=[[0,1],[1,2],[0,2]]
  // All five positions on all three dials, not just the two authored examples.
  for(let i=0;i<125;i++)for(let j=0;j<125;j++){
    const values=digits(i),target=digits(j)
    const route=solvePump({values:[...values],target:[...target]})
    assert(route.length<=12)
    for(const key of route)for(const dial of links[key-1])values[dial]=(values[dial]+1)%5
    assert.deepEqual(values,target)
  }
  const pump=createPump()
  for(let round=1;round<=2;round++){
    const initial=pump.snapshot()
    assert.equal(initial.round,round)
    assert.equal(pump.act('check'),'mismatch')
    pump.act('1');pump.act('reset')
    assert.deepEqual(pump.snapshot().values,initial.values)
    pump.act('hint')
    assert(pump.snapshot().feedback)
    for(const key of solvePump(initial))pump.act(String(key))
    assert.equal(pump.act('check'),round===1?'next':'complete')
  }
}

function pressureChecks(){
  const interval=(v,lo,hi)=>assert(Number.isFinite(v)&&v>=lo&&v<=hi,'Unexpected pressure value '+v)
  for(const hp of [0,9,28,29,70,100])for(const ammo of [0,3,4,24,128])
    for(const streak of [0,3,5,20])for(const struggle of [0,1,6,10])for(const pressure of [undefined,-1,.5,2]){
      const d=difficultyFor({hp,ammo,streak,struggle,pressure})
      interval(d.pressure,.08,.78);interval(d.target,.08,.78)
      interval(d.speed,.84,1.08);interval(d.damage,.78,1.09)
      interval(d.windup,.91,1.16);interval(d.interval,1.45,3.4)
      interval(d.respite,2,5.3);interval(d.cap,2,4)
      if(hp<=28||ammo<=3)assert(d.urgent&&d.cap===2&&d.bonus>=4)
    }
  const points={encounters:{entry:[[4,-3],[-4,-5]]},ambushes:[
    {trigger:[1,1],spawn:[4,4]},{trigger:[2,9],spawn:[6,9]}]}
  const d=createDirector(42,points)
  d.cue('entry');d.cue('entry')
  assert.equal(d.snapshot().queued,2,'Duplicated entry wave')
  const neutral=d.difficulty.pressure, healthy={hp:100,ammo:36,safe:false}
  assert.equal(d.candidate(0,()=>false),null,'Ignored visibility/placement restriction')
  assert.equal(d.candidate(d.difficulty.cap,()=>true),null)
  assert.equal(d.candidate(0,()=>true).variant,'lurcher')
  assert.equal(d.candidate(0,()=>true),null,'Spawn spacing lost')
  d.hurt()
  assert(d.snapshot().rest>0)
  d.advance(1,{hp:20,ammo:2,safe:false})
  assert(d.difficulty.pressure<neutral&&d.difficulty.cap===2)
  assert.equal(d.candidate(0,()=>true),null,'No respite after taking damage')
  const low=d.difficulty.pressure
  for(let i=0;i<9;i++)d.defeat()
  for(let i=0;i<120;i++)d.advance(.05,{...healthy,safe:true})
  assert(d.difficulty.pressure<=low+.0001,'Difficulty rose in a safe room')
  const prev=d.difficulty.pressure
  d.advance(.05,healthy)
  assert(d.difficulty.pressure>prev && d.difficulty.pressure-prev<.01,'Abrupt pressure increase')
  assert.equal(d.candidate(0,()=>true).variant,'stalker')
  d.trigger({x:1,z:1},false,false)
  assert.equal(d.snapshot().queued,0)
  d.trigger({x:1,z:1},false,true);d.trigger({x:1,z:1},false,true)
  assert.equal(d.snapshot().queued,1,'Corner trigger should fire once')
  d.trigger({x:2,z:9},true,true)
  assert.equal(d.snapshot().queued,2)
  d.stalled()
  assert(d.snapshot().rest>=1.4)

  const corner=createDirector(42,points)
  corner.cue('entry');corner.candidate(0,()=>true)
  corner.trigger({x:1,z:1},false,true)
  corner.advance(.26,healthy)
  assert.equal(corner.candidate(1,()=>true),null,'Corner bypassed the last spawn interval')
  corner.advance(4,healthy)
  assert.equal(corner.candidate(1,()=>true)?.stage,'entry','A stale ambush displaced the next ordinary wave')
  assert(difficultyFor({...healthy,ammo:3,streak:5}).target<=.28,'Streak overrode low-supply relief')
  console.log('PASS: pressure [.08,.78], crowd cap 2..4, low-resource relief, sanctuary, cooldowns, single-trigger ambushes.')
}

function seededChecks(){
  const count=32768
  const run=(seed,pressure,headshot)=>{
    const rng=makeRandom(seed)
    let n=0
    for(let i=0;i<count;i++)n+=Number(rollParasite(rng,{headshot,pressure}))
    return n
  }
  const normal=run(42,.5,false), critical=run(42,.5,true)
  assert.equal(normal,run(42,.5,false),'Seed replay diverged')
  assert(Math.abs(normal/count-.23)<.01 && Math.abs(critical/count-.0506)<.007)
  assert(run(42,.08,false)<normal && normal<run(42,.78,false))
  // Seed 12345 starts with a positive roll even at minimum pressure.
  const [free,hurt,urgent]=Array.from({length:3},()=>createDirector(12345,{}))
  hurt.hurt()
  urgent.advance(.05,{hp:20,ammo:36,safe:false})
  assert.deepEqual([free,hurt,urgent].map(d=>d.hatch(false)),[true,false,false],'Mercy must suppress new hatches')
  for(const seed of [42,12345,1972]){
    const director=createDirector(seed,{}),rng=makeRandom(seed)
    for(let n=0;n<100;n++)assert.equal(director.hatch(n%2===0),rollParasite(rng,{pressure:director.difficulty.pressure,headshot:n%2===0}))
  }
  console.log('Seed 42 parasite simulation, pressure=.5:',{normal,critical,count})
}

export function checkDirector(){
  const all=Object.values(WAVES).flat()
  assert.equal(ZOMBIE_TYPES.length,10)
  assert.deepEqual([...new Set(all)].sort(),[...ZOMBIE_TYPES].sort())
  const fingerprints=ZOMBIE_TYPES.map(id=>{
    const t=ENEMY_TYPES[id]
    const stats=[t.hp,t.speed,t.reach,t.damage,t.windup,t.cooldown]
    assert(stats.every(n=>Number.isFinite(n)&&n>0))
    return JSON.stringify(stats)
  })
  assert.equal(new Set(fingerprints).size,10,'Enemy types differ in name or art only')
  assert(ENEMY_TYPES.heavy.hp>ENEMY_TYPES.lurcher.hp && ENEMY_TYPES.heavy.speed<ENEMY_TYPES.lurcher.speed)
  assert(ENEMY_TYPES.sprinter.speed>ENEMY_TYPES.stalker.speed)
  pressureChecks();seededChecks();pumpChecks()
  console.log('PASS: ten unique stat profiles scheduled, 15625 pump start/goal pairs and both rounds.')
}
