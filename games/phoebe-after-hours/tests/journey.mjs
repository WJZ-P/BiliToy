import assert from 'node:assert/strict'
import {checkArchive} from './stage.mjs'
import {finishChapter} from './chapter.mjs'

// No fixture calls here. Read-only observation of the current game, keyboard
// movement, game menu clicks, and pointer drags drive the entire route.
export async function playJourney(page,{state,waitMode,capture}){
  const started=Date.now(),milestones=[]
  // Sample encounter identities and actual HUD warnings while the player runs.
  // No manipulation of the random stream, timers, or entity positions.
  await page.evaluate(()=>{
    const log=window.__qaJourney={active:true,seen:{},warnings:[],hints:[]}
    function sample(){
      if(!log.active)return
      const s=window.__PHOEBE_TEST__.state()
      for(const e of s.enemies)if(e.active && !log.seen[e.id]){
        const distance=Math.hypot(s.player[0]-e.x,s.player[1]-e.z)
        log.seen[e.id]={variant:e.variant,source:e.source,distance:+distance.toFixed(2),stage:s.stage}
      }
      for(const [id,selector] of [['warnings','.ah-danger'],['hints','.ah-feedback']]){
        const el=document.querySelector(selector)
        const str=el?.innerText.trim()
        if(str && el.getClientRects().length && !log[id].includes(str))log[id].push(str)
      }
      requestAnimationFrame(sample)
    }
    sample()
  })
  async function mark(label){
    const s=await state()
    milestones.push({label,stage:s.stage,mode:s.mode,hp:s.hp,
      activeSeconds:+(s.age-start.age).toFixed(2), wallSeconds:+((Date.now()-started)/1000).toFixed(1),
      encounters:s.encounters, difficulty:s.difficulty, enemies:s.enemies.filter(e=>e.active&&e.hp>0).length})
    console.log('route:',label,s.stage,'HP',s.hp,'time',milestones.at(-1).activeSeconds)
    return s
  }
  const start = await state()
  const marker = () => page.locator('#ah-map-player').getAttribute('transform')
  const spawnMarker = await marker()
  await mark('entrance')
  await page.keyboard.down('w')
  await page.waitForTimeout(700)
  await page.keyboard.up('w')
  const walked = await state()
  assert.notDeepEqual(walked.player,start.player,'Keyboard input not moving player')
  assert.notEqual(await marker(),spawnMarker,'Minimap marker not following player')
  await capture('02-play')
  await page.mouse.move(620,330)
  await page.mouse.down({button:'right'})
  await page.mouse.click(620,330)
  await page.mouse.up({button:'right'})
  await page.waitForTimeout(120)
  const fired = await state()
  assert(fired.ammo < walked.ammo, 'Mouse input not consuming ammo')
  await page.keyboard.press('r')
  await page.waitForFunction(n=>window.__PHOEBE_TEST__.state().ammo > n,fired.ammo,{timeout:15000})
  // Read-only position observations, not teleportation; all movement uses real keyboard events.
  async function walk(axis,target,{allow='play',precise=false}={}) {
    const {player,age}=await state()
    const direction = Math.sign(target - player[axis])
    if (!direction || Math.abs(target - player[axis]) < .2) return
    const key = axis === 0 ? direction > 0 ? 'd' : 'a' : direction > 0 ? 's' : 'w'
    if(!precise)await page.keyboard.down('Shift')
    await page.keyboard.down(key)
    try {
      await page.waitForFunction(({axis,target,direction,age,budget})=> {
        const s = window.__PHOEBE_TEST__.state()
        return (target-s.player[axis])*direction < .12 || s.mode!=='play' || s.age-age>budget
      }, {axis,target,direction,age,budget:Math.abs(target-player[axis])/1.9+1.2}, {timeout:36000})
    } finally {
      await page.keyboard.up(key)
      if(!precise)await page.keyboard.up('Shift')
    }
    const s = await state()
    console.log('walk',+target.toFixed(2),s.player.map(x=>x.toFixed(2)),s.near,s.hp)
    assert(s.mode==='play'||s.mode===allow,'Unexpected '+s.mode+' during '+s.stage+' at '+s.player)
    if(s.mode==='play')assert((target-s.player[axis])*direction<.22,'Path blocked: '+s.player+' toward '+target)
    return s
  }
  await walk(0,-4)
  await walk(1,3)
  await page.keyboard.press('e')
  const supply=await state()
  assert(supply.grabbed?.[0]||supply.reserve>fired.reserve,'Supply not collected')
  await walk(1,-.8)
  await walk(0,-4.85)
  await page.keyboard.press('e')
  assert((await state()).power,'Power was not restored')
  await waitMode('power')
  {
    await page.waitForSelector('.ah-panel[data-scene="power"]',{timeout:5000})
    await page.waitForSelector('#ah-map[hidden]',{state:'attached',timeout:5000})
    const powerStart = await state()
    await page.waitForTimeout(850)
    assert.equal((await state()).age,powerStart.age,'Cutscene did not freeze time')
    await capture('03-power')
    await page.keyboard.press('Enter')
    await waitMode('play')
  }
  await mark('power')
  await checkArchive(page,{state,walk,waitMode,capture})
  await mark('locker')
  await page.waitForSelector('#ah-map[data-objective="tank"]',{timeout:5000})
  await walk(0,4.85)
  await walk(1,-2.85)
  await page.keyboard.press('e')
  await page.keyboard.press('2')
  const partial = await state()
  assert.equal(partial.input,'2','Puzzle did not record the first knock')
  // The player can consult the map or pause without losing a partial pattern.
  for (const [key,screen] of [['m','map'],['Escape','pause'],['Tab','inventory']]) {
    await page.keyboard.press(key)
    await waitMode(screen)
    await page.keyboard.press('Escape')
    await waitMode('play')
    const restored = await state()
    assert.equal(restored.input,partial.input,screen + ' cleared the first knock')
    assert.equal(restored.phase,partial.phase,screen + ' changed the puzzle phase')
  }
  for (const digit of ['1','3']) await page.keyboard.press(digit)
  await page.waitForFunction(()=>window.__PHOEBE_TEST__.state().phase === 'choose',null,{timeout:15000})
  await capture('03-echo')
  const puzzle = await state()
  assert(['KeyQ','KeyE'].includes(puzzle.answer),'Missing echo solution')
  assert.equal(puzzle.weapon,1,'Puzzle input inadvertently switched weapons')
  await page.keyboard.press(puzzle.answer === 'KeyQ' ? 'q' : 'e')
  await waitMode('fish')
  await page.waitForTimeout(1100)
  await capture('04-rescue')
  await page.locator('.ah-panel[data-scene="fish"] .ah-action').click({timeout:15000})
  await waitMode('play')
  assert((await state()).rescued,'Rescue did not persist')
  await mark('rescue')
  await finishChapter(page,{state,walk,waitMode,capture,mark})
  await waitMode('win')
  await mark('win')
  const last=milestones.at(-1)
  const observed=await page.evaluate(()=>{window.__qaJourney.active=false;return window.__qaJourney})
  last.observed=observed
  const arrivals=Object.values(observed.seen)
  const waves=new Set(arrivals.map(e=>e.source))
  console.log('Seen in actual run:',arrivals.map(e=>e.source+':'+e.variant).join(' '),'HUD cues:',observed.warnings.length)
  for(const stage of ['detour','return','arcade','exit'])assert(last.encounters.events.includes(stage),'Missing wave trigger '+stage)
  assert(waves.has('return')||waves.has('corner0'),'No post-pump reinforcement reached the game')
  assert(observed.hints.length>0,'Missing camera/objective feedback')
  assert(observed.warnings.length>0,'Missing visible enemy warning')
  console.log('SCRIPTED route:',last.activeSeconds,'active seconds,',last.wallSeconds,'wall seconds incl waits; no claim about first-time play length.')
  return milestones
}
