// Progression (.walk uses held movement keys) and isolated, dev-only hit
// fixtures are deliberately separate. The story never uses a fixture.
import assert from 'node:assert/strict'

export async function checkArchive(page,{state,walk,waitMode,capture}){
  const keyboard=page.keyboard
  const projections=await state()
  assert(projections.power && !projections.key,'Unexpected key state after restoring power')
  const {archive,lockers}=projections.markers
  assert(archive && lockers?.length===3,'Missing desk or lockers')
  const objective=async()=>{
    const {objective}=await state()
    await page.waitForFunction(goal=>document.querySelector('#ah-map[data-mode="mini"]')?.dataset.objective===goal,objective,{timeout:5000})
  }
  await objective()
  // Pass through the real west door, then turn north at the extension.
  await walk(1,-.9)
  await walk(0,-8.35)
  await walk(0,archive[0])
  await walk(1,archive[1]+.48)
  await keyboard.press('e')
  await waitMode('archive')
  const review='.ah-panel[data-scene="archive"]'
  await page.locator(review).waitFor({state:'visible',timeout:5000})
  const start=await state()
  await keyboard.press('2')
  await page.locator(review+' [data-frame="1"][aria-pressed="true"]').waitFor({state:'visible',timeout:5000})
  await keyboard.press('e')
  assert.equal((await state()).mode,'archive','Wrong clip advanced progression')
  await page.locator(review+' .ah-archive-feedback').waitFor({state:'visible',timeout:5000})
  await capture('16-archive-retry')
  assert.equal((await state()).age,start.age,'Archive review did not freeze game time')
  await keyboard.press('1')
  await keyboard.press('Enter')
  await waitMode('play')
  const reviewed=await state()
  assert(reviewed.archive && !reviewed.key,'Key should only be acquired at the locker')
  assert.equal(reviewed.weapon,start.weapon,'Clip selection changed the equipped item')
  await objective()
  await walk(0,-11)
  await walk(1,lockers[0][1])
  await walk(0,lockers[0][0]+.86)
  await keyboard.press('e')
  assert(!(await state()).key,'Wrong locker granted a key')
  await walk(1,lockers[1][1])
  await capture('17-lockers')
  await keyboard.press('e')
  assert((await state()).key,'Correct locker did not yield the key')
  await objective()
  await walk(1,-.9)
  await walk(0,-8.25)
  await walk(0,-4)
  console.log('PASS: west door, desk rewind, wrong clip, wrong and correct locker, key and east return.')
}

export async function checkHitFixtures(page,{state,run,capture}){
  const results=[]
  for(const [name,part] of [['body','body'],['head','head'],['occluded','miss']]){
    const initial=await run('fixture',name)
    assert.equal(initial.mode,'play')
    assert.equal(initial.weapon,1,'Compare hits with the same item')
    await page.waitForTimeout(150)
    await capture((18+results.length)+'-fixture-'+name)
    await page.mouse.click(640,360)
    const next=await state()
    const hit=next.lastHit
    assert(next.ammo<initial.ammo,'Input not registered in fixture '+name)
    assert.equal(hit?.part,part,name+' hit classification')
    const health=s=>s.enemies.reduce((total,e)=>total+e.hp,0)
    const change=health(initial)-health(next)
    assert.equal(hit.amount,change,'Reported and actual health loss differ for '+name)
    if(part==='miss')assert.equal(change,0,'Occlusion failed')
    else assert(change>0,part+' did not apply damage')
    results.push({name,amount:change,remaining:hit.remaining})
  }
  assert(results[1].amount>results[0].amount,'A head hit should exceed torso damage')
  console.log('PASS: same-item click fixtures, actual health deltas:',JSON.stringify(results))
}
