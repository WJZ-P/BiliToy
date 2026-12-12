import assert from 'node:assert/strict'

export async function checkEffects(page,{run,state,capture}){
  const key=k=>page.keyboard.press(k)
  const seed=n=>page.evaluate(n=>{
    const url=new URL(location.href)
    url.searchParams.set('seed',String(n))
    history.replaceState(null,'',url.href)
  },n)
  const fixture=(variant,part='body')=>run('fixture',part,variant)
  const actor=s=>s.enemies.find(e=>e.active&&e.source==='fixture')
  const advance=async seconds=>{
    const until=(await state()).age+seconds
    await page.waitForFunction(t=>window.__PHOEBE_TEST__.state().age>=t,until,{timeout:10000})
  }
  async function shot(){
    await page.mouse.click(640,360)
    const s=await state()
    assert(s.lastHit && s.lastHit.part!=='miss','Fixture missed the marked target')
    return s
  }
  async function host(){
    await fixture('lurcher')
    await shot();await advance(.31)
    await shot();await advance(.31)
    return shot()
  }
  await fixture('shell','head')
  const guarded=await shot()
  assert(guarded.lastHit.guard && !actor(guarded).guarded)
  await advance(.3)
  const exposed=await shot()
  assert(!exposed.lastHit.guard&&exposed.lastHit.amount>guarded.lastHit.amount)
  await fixture('heavy')
  await key('3')
  const thrown=await state()
  assert.equal(thrown.flight,'bubble')
  assert.equal(actor(thrown).hp,7)
  await key('4')
  assert.deepEqual((await state()).quickCounts,[0,1])
  await advance(.6)
  assert.equal(actor(await state()).hp,2,'Bubble didn’t change the affected enemy HP')
  await fixture('stalker')
  await key('4')
  await advance(.6)
  const blind=actor(await state())
  assert(blind.stun>1&&blind.action==='blind'&&blind.hp===3,'Flash must stun without HP loss')
  await seed(42)
  await fixture('bellows')
  for(let i=0;i<4;i++){if(i)await advance(.31);await shot()}
  const warningFog=await state()
  assert(warningFog.danger && !actor(warningFog).hatching,'Bellows did not warn before releasing its area effect')
  const quiet=await host()
  assert(!actor(quiet).hatching)
  await advance(1.4)
  assert(!(await state()).enemies.some(e=>e.active&&e.variant==='parasite'))
  await seed(12345)
  const warning=await host()
  assert(actor(warning).hatching&&warning.danger,'Missing warning before hatching')
  await advance(1.4)
  const hatched=await state()
  const baby=hatched.enemies.filter(e=>e.active&&e.variant==='parasite'&&e.source==='host')
  assert.equal(baby.length,1,'Host must produce exactly one parasite')
  assert.equal(hatched.encounters.parasites,1)
  await capture('26-parasite')
  assert(actor(await host()).hatching,'Retrying seed did not reproduce hatching')
  await key('4')
  await advance(1.43)
  assert.equal((await state()).encounters.parasites,0,'Flash did not suppress the pending hatch')
  await seed(42)
  console.log('PASS: shell guard, bubble 7→2, flash stun, seed-dependent body outcomes, delayed hatch, flash interruption.')
}
