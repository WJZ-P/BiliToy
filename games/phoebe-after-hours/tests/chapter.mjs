import assert from 'node:assert/strict'
import {solvePump} from '../src/director.js'

async function shop(page,{state,waitMode,capture}){
  await page.keyboard.press('e')
  await waitMode('merchant')
  const initial=await state()
  const scene=page.locator('.ah-panel[data-scene="merchant"]')
  await scene.waitFor({state:'visible',timeout:5000})
  await scene.locator('[data-product="bubble"]').click()
  await page.mouse.wheel(0,425)
  await page.waitForTimeout(250)
  const afterWheel=await state()
  assert.equal(afterWheel.weapon,initial.weapon,'Shop wheel changed held item')
  assert.equal(afterWheel.age,initial.age,'World advanced in shop')
  await capture('21-merchant')
  const offer=initial.stock.find(s=>s.id==='bubble')
  await scene.locator('[data-action="buy"]').click()
  const bought=await state()
  assert.equal(bought.credits,initial.credits-offer.price)
  assert.equal(bought.stock.find(s=>s.id==='bubble').remaining,offer.remaining-1)
  const units=s=>s.pack.filter(c=>c?.id==='bubble').reduce((n,c)=>n+c.qty,0)
  assert.equal(units(bought),units(initial)+offer.bundle)
  await scene.locator('[data-action="shopSell"]').click()
  await scene.locator('[data-sale]').first().click()
  await scene.locator('[data-action="sell"]').click()
  await scene.locator('[data-action="cancelTrade"]').click()
  assert.deepEqual((await state()).pack,bought.pack,'Cancelling trade discarded an item')
  assert.equal((await state()).credits,bought.credits)
  await scene.locator('[data-action="shopBuy"]').click()
  for(const id of ['medkit','tideAmmo']){
    await scene.locator('[data-product="'+id+'"]').click()
    const row=(await state()).stock.find(item=>item.id===id)
    if(row.available)await scene.locator('[data-action="buy"]').click()
  }
  await page.keyboard.press('Escape')
  await waitMode('play')
}

async function pump(page,{state,waitMode,capture}){
  const kb=page.keyboard
  await kb.press('e')
  await waitMode('pump')
  const start=await state()
  const pane=page.locator('#ah-pump:visible')
  await pane.waitFor({timeout:5000})
  await kb.press('e')
  assert.equal((await state()).pump.round,1,'Pump bypassed by early confirmation')
  await pane.locator('[data-pump="2"]').click()
  assert.notDeepEqual((await state()).pump.values,start.pump.values)
  await kb.press('r')
  assert.deepEqual((await state()).pump.values,start.pump.values)
  await pane.locator('[data-pump="hint"]').click()
  await capture('22-pump')
  assert.equal((await state()).age,start.age,'Pump puzzle did not freeze the scene')
  for(const round of [1,2]){
    const s=await state()
    assert.equal(s.mode,'pump')
    assert.equal(s.pump.round,round)
    for(const step of solvePump(s.pump))await kb.press(String(step))
    assert.deepEqual((await state()).pump.values,s.pump.target)
    await kb.press('Enter')
  }
  await waitMode('play')
  const solved=await state()
  assert(solved.pumpKey&&!solved.gateOpen,'Need pump key but still must return to gate')
  assert.equal(solved.weapon,start.weapon,'Valve selection switched held item')
}

async function heal(page,{state,waitMode},threshold=62){
  const s=await state()
  if(s.mode!=='play'||!s.medkits||s.hp>=threshold)return
  await page.keyboard.press('Tab')
  await waitMode('inventory')
  await page.locator('[data-item="medkit"]').first().click()
  await page.locator('[data-action="use"]').first().click()
  const healed=await state()
  assert(healed.hp>s.hp)
  if(healed.mode==='inventory')await page.keyboard.press('Tab')
  await waitMode('play')
}

async function fight(page,{state,waitMode,mark,capture}){
  const kb=page.keyboard
  await waitMode('boss')
  const intro=await mark('theatre-intro')
  assert(!intro.bossDead&&!intro.seal)
  await capture('23-theatre-intro')
  await kb.press('Enter')
  await waitMode('play')
  await page.locator('.ah-boss:visible').waitFor({timeout:6000})
  await heal(page,{state,waitMode},77)
  await kb.press('2')
  const initial=await state()
  assert(initial.boss.alive && initial.boss.hp>0 && !initial.seal)
  await kb.press('e')
  assert(!(await state()).seal,'Ticket was available before defeating the host')
  await capture('24-theatre-stage')
  const waitStep=seconds=>page.evaluate(seconds=>new Promise(resolve=>{
    const read=()=>window.__PHOEBE_TEST__.state()
    const end=read().age+seconds
    function tick(){
      const s=read()
      if(s.age>=end||s.mode!=='play'||s.bossDead)resolve()
      else requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }),seconds)
  // The QA page exposes the rendered boss pose for observation. Only browser
  // input changes play; no setting of HP, position, clock or quest flags.
  const phases=new Set()
  const {width,height}=page.viewportSize()
  const midX=width/2,midY=height/2
  let throws=0,lastThrow=-10,cursorX=midX,cursorY=midY,held=false
  const release=async()=>{if(held)await page.mouse.up({button:'right'});held=false}
  const drag=async()=>{
    if(held)return
    await page.mouse.move(cursorX=midX,cursorY=midY)
    await page.mouse.down({button:'right'})
    held=true
    await waitStep(.26)
  }
  try{
    for(let i=0;i<85;i++){
      const s=await state()
      if(s.bossDead)break
      assert.equal(s.mode,'play','Lost in theatre: '+JSON.stringify(s.boss))
      phases.add(s.boss.phase)
      assert(!s.seal,'Unclaimed award leaked during encounter')
      if(s.hp<61&&s.medkits){await release();await heal(page,{state,waitMode})}
      if(!s.ammo){
        if(s.reserve&&!s.reload)await kb.press('r')
        else if(!s.reserve&&s.weapons.some(w=>w.ammo>0||w.reserve>0))await kb.press(s.weapon===1?'2':'1')
        await waitStep(.34)
        continue
      }
      if(s.reload>0){await waitStep(.26);continue}
      await drag()
      for(let refine=0;refine<2;refine++){
        const delta=await page.evaluate(()=>{
          const frame=window.__QA_FRAME__()
          const actor=frame.agents.find(e=>e.boss&&e.active)
          if(!actor)return null
          const s=window.__PHOEBE_TEST__.state()
          const head=actor.actor.headAnchor.getWorldPosition(frame.camera.position.clone())
          const screen=head.project(frame.camera)
          const scale=Math.tan(frame.camera.fov*Math.PI/360)
          return [Math.atan(screen.x*scale*frame.camera.aspect),-Math.atan(screen.y*scale)].map(r=>Math.round(r/(.00145*s.settings.sensitivity)))
        })
        if(!delta||Math.hypot(...delta)<3)break
        if(cursorX+delta[0]<12||cursorX+delta[0]>width-12||cursorY+delta[1]<12||cursorY+delta[1]>height-12){
          await release();await drag()
        }
        cursorX=Math.max(12,Math.min(width-12,cursorX+delta[0]))
        cursorY=Math.max(12,Math.min(height-12,cursorY+delta[1]))
        await page.mouse.move(cursorX,cursorY)
        await waitStep(.025)
      }
      if(s.age-lastThrow>1.35 && s.quickCounts.some(n=>n>0)){
        await kb.press(s.quickCounts[0]>0?'3':'4')
        lastThrow=s.age;throws++
      }
      await page.mouse.down({button:'left'})
      await page.mouse.up({button:'left'})
      const current=await state()
      if(i%4===0||current.bossDead)console.log('theatre',i,current.hp,current.boss?.hp,current.lastHit)
      await waitStep(s.weapon===2?.34:.14)
    }
  }finally{await release()}
  const defeated=await mark('theatre-cleared')
  assert(defeated.bossDead&&!defeated.seal,'Boss must die before the award can be collected')
  assert(!defeated.boss.alive)
  assert(phases.has(1)&&phases.has(2),'Did not experience both boss phases')
  console.log('Mandatory theatre completed; phases:',[...phases],'quick actions:',throws)
  // Reset the view by drag, leaving movement keys aligned to map axes.
  for(let n=0;n<8;n++){
    const s=await state()
    if(Math.abs(s.yaw)<.003&&Math.abs(s.pitch+.13)<.005)break
    const sens=.00145*s.settings.sensitivity
    await page.mouse.move(midX,midY)
    await page.mouse.down({button:'right'})
    await page.mouse.move(Math.max(50,Math.min(width-50,midX+Math.round(s.yaw/sens))),
      Math.max(50,Math.min(height-50,midY+Math.round((s.pitch+.13)/sens))))
    await page.mouse.up({button:'right'})
  }
  assert(Math.abs((await state()).yaw)<.007,'Could not recover north-facing view')
}

export async function finishChapter(page,tools){
  const {state,walk,mark,capture}=tools
  const kb=page.keyboard
  const x=value=>walk(0,value), z=value=>walk(1,value)
  const start=await state(), m=start.markers
  assert(!start.seal&&!start.bossDead)
  await z(1);await x(4)
  if((await state()).near==='s1')await kb.press('e')
  await x(0);await z(m.exit[1]);await kb.press('e')
  const shutter=await mark('locked-shutter')
  assert(shutter.mode==='play'&&!shutter.gateOpen,'Early exit skipped the chapter')
  await z(1);await x(m.door[0]);await kb.press('e')
  const seen=await mark('east-door')
  assert(seen.doorSeen&&!seen.gateOpen&&!seen.pumpKey)
  await kb.down('d')
  try{
    await page.waitForFunction(age=>window.__PHOEBE_TEST__.state().age>age+.55,seen.age,{timeout:7000})
  }finally{await kb.up('d')}
  assert((await state()).player[0]<7.2,'Crossed a closed gate')
  await x(-4.9);await z(-.9);await x(m.office[0])
  await z(m.office[1]);await z(-8.85)
  if((await state()).near==='s2')await kb.press('e')
  await x(m.keeper[0]);await z(m.keeper[1])
  await shop(page,tools)
  await mark('supply-stop')
  await heal(page,tools,79)
  await z(-8.85);await x(m.pump[0]);await z(m.pump[1])
  await pump(page,tools)
  await mark('pump-key')
  await z(-8.85);await x(-5);await z(-4.3);await x(1);await z(1)
  await x(m.door[0]);await kb.press('e')
  const open=await mark('gate-open')
  assert(open.gateOpen && open.pumpKey)
  await x(11);await z(8.1);await x(21)
  await mark('arcade')
  await heal(page,tools,75)
  await walk(1,m.arenaApproach[1],{allow:'boss'})
  await fight(page,tools)
  await x(m.seal[0]);await z(m.seal[1])
  await capture('25-award')
  await kb.press('e')
  const received=await mark('ticket')
  assert(received.seal&&received.bossDead)
  await kb.press('e')
  const repeated=await state()
  assert.deepEqual([repeated.credits,repeated.seal],[received.credits,received.seal],'Claimed the same award twice')
  await z(8.1);await x(11);await z(1);await x(0);await z(5)
  const home=await mark('return')
  assert(home.encounters.events.includes('exit'),'Missing return reinforcement wave')
  await kb.press('e')
}
