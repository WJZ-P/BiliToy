import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { emulatePointerLock } from './pointer-lock.mjs'
import { CHECKPOINT_KEY, createCheckpointStore } from '../src/checkpoint.js'
import { createInventory } from '../src/inventory.js'

// Reuse this throwaway browser's real v1 entry shape, not a dev teleport.
// This checks only the theatre lobby, never the route leading to it.
async function checkSeatLamp(browser,entryPage,url,resumeSave,mini,faults){
  const key=CHECKPOINT_KEY, previous=await entryPage.evaluate(k=>localStorage.getItem(k),key)
  const entry=JSON.parse(previous)
  const raw=JSON.stringify({...entry,point:'theatre',stage:'arenaApproach',seconds:420,
    hp:100,inventory:createInventory().checkpoint(),entryPending:entry.entryPending.map(()=>false),
    arcadeChoice:'unused',seatLamp:'unseen'})
  const store=createCheckpointStore(entry.grabbed.length,{entryCount:entry.entryPending.length,
    storage:()=>({getItem:()=>raw})})
  assert.equal(store.load()?.marker,'arenaApproach','Invalid theatre fixture')
  // Same browser, but a fresh temporary context releases the first page's GL
  // resources and isolates the late-game fixture from entry-save lifecycle.
  await entryPage.close()
  const page=await browser.newPage({viewport:{width:960,height:540},deviceScaleFactor:1})
  page.setDefaultTimeout(6500)
  page.on('pageerror',e=>faults.push(e.message))
  try{
    await page.addInitScript(emulatePointerLock)
    await page.addInitScript(([k,s])=>localStorage.setItem(k,s),[key,raw])
    await page.goto(url,{waitUntil:'domcontentloaded',timeout:10000})
    await page.locator(resumeSave).click({timeout:9000})
    const lobby=page.locator(mini+'[data-objective="arenaApproach"]')
    await lobby.waitFor({state:'visible'})
    const lamp=page.locator('.ah-panel[data-scene="lamp"]')
    await page.mouse.move(480,270)
    await page.mouse.down({button:'right'})
    try{
      await page.keyboard.down('d')
      try{
        await page.locator('.ah-hud.ah-aim .ah-notice .ah-prompt').filter({hasText:/E\s*查看座灯台/})
          .waitFor({state:'visible',timeout:6500})
      }finally{await page.keyboard.up('d')}
      await page.keyboard.press('e')
      await lamp.waitFor({state:'visible'})
    }finally{await page.mouse.up({button:'right'})}
    for(const id of ['stamp','thread','B2'])await lamp.locator('[data-lamp="'+id+'"]').click()
    await lamp.locator('[data-seat="B2"][data-lit="true"]').waitFor({state:'visible'})
    assert.match(await lamp.locator('.ah-lamp-message').innerText(),/我也怕黑/)
    await page.keyboard.press('Escape')
    await lobby.waitFor({state:'visible'})
    assert(await page.evaluate(()=>!document.pointerLockElement&&!window.__qaLock.attempts.length),
      'Returning from the desk requested pointer capture')
    console.log('LOBBY FIXTURE OK: aimed E prompt, both clues, B2 payoff and Esc without capture.')
  }finally{
    await page.close()
  }
}

assert(process.platform==='linux' && process.env.PHOEBE_QA_CLOUD==='1',
  'Browser QA is cloud-only. Run on the cloud runner with PHOEBE_QA_CLOUD=1; do not run it on the player PC.')
const software=process.env.PHOEBE_QA_SOFTWARE==='1'
const args=software?['--enable-unsafe-swiftshader','--use-angle=swiftshader']:['--disable-software-rasterizer']
const browser=await chromium.launch({
  ...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),
  headless:true,ignoreDefaultArgs:software?[]:['--enable-unsafe-swiftshader'],args,timeout:12000
})
const coreDeadline=setTimeout(()=>{
  console.error('Core browser QA exceeded its 55-second budget.')
  void browser.close().finally(()=>process.exit(1))
  setTimeout(()=>process.exit(1),2000).unref()
},55000)
let prod
try {
  const page=await browser.newPage({viewport:{width:960,height:540},deviceScaleFactor:1})
  page.setDefaultTimeout(9000)
  const faults=[]
  page.on('pageerror',error=>faults.push(error.message))
  // Three reports shader failures through the console, not pageerror.
  page.on('console',message=>{
    if(message.type()==='error'&&/WebGLProgram|shader|linkProgram|VALIDATE_STATUS/i.test(message.text()))
      faults.push(message.text().slice(0,600))
  })
  await page.addInitScript(emulatePointerLock)
  const visible=selector=>page.locator(selector).first().waitFor({state:'visible'})
  const mini='#ah-map[data-mode="mini"]:not([hidden])'
  const intro='.ah-panel[data-scene="intro"] .ah-action'
  const pause='.ah-panel[data-scene="pause"]'
  const enter=async url=>{
    await page.goto(url,{waitUntil:'domcontentloaded',timeout:10000})
    await visible(intro)
    await page.locator(intro).click()
    await visible(mini)
  }
  prod=await preview({preview:{host:'127.0.0.1',port:0},logLevel:'error'})
  await enter(prod.resolvedUrls.local[0])
  const gl=await page.evaluate(()=>{
    const c=document.querySelector('#game canvas')
    const gl=c?.getContext('webgl2'), ext=gl?.getExtension('WEBGL_debug_renderer_info')
    return {width:c?.width,height:c?.height,active:!!gl&&!gl.isContextLost(),path:c?.dataset.renderPath,fpsLimit:Number(c?.dataset.fpsLimit),renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):null}
  })
  assert(gl.active && gl.width>100 && gl.height>100,'Production WebGL2 did not initialize')
  if(software&&/swiftshader/i.test(gl.renderer??'')) {
    assert.equal(gl.path,'software')
    assert(gl.width<=800 && gl.height<=500 && gl.fpsLimit<=24,'Software render caps not applied')
  }
  if(!software) assert(!/swiftshader|llvmpipe|softpipe|software/i.test(gl.renderer??''),'Unexpected software rasterizer')
  assert.equal(await page.evaluate(()=>typeof window.__PHOEBE_TEST__),'undefined')
  await page.keyboard.press('Tab')
  await visible('.ah-panel[data-scene="inventory"]')
  assert.equal(await page.locator('.ah-panel[data-scene="inventory"] .ah-grid9 [data-slot]').count(),9)
  await page.keyboard.press('Shift+ArrowDown')
  await visible('.ah-grid9 [data-slot="3"][data-item="light"]')
  await page.keyboard.press('Shift+ArrowUp')
  await visible('.ah-grid9 [data-slot="0"][data-item="light"]')
  assert.equal(await page.evaluate(()=>!!document.pointerLockElement),false)
  await page.keyboard.press('Tab')
  await visible(mini)
  await page.keyboard.press('m')
  await visible('#ah-map[data-mode="full"]:not([hidden])')
  await page.keyboard.press('Escape')
  await visible(mini)
  await page.keyboard.press('Escape')
  await visible(pause)
  await page.locator(pause+' [data-action="settings"]').click()
  await visible(pause+'[data-sub="settings"] .ah-render-info')
  console.log('PRODUCTION OK:',gl,'Tab nine-slot inventory, M map, Esc settings')
  await page.keyboard.press('Escape')
  await visible(pause+'[data-sub="root"]')
  await page.locator(pause+' [data-action="resume"]').click()
  await visible(mini)
  await page.keyboard.press('2')
  await page.waitForFunction(()=>document.querySelector('.ah-mag small').textContent.includes('潮音匣'))
  const marker=await page.locator('#ah-map-player').getAttribute('transform')
  await page.keyboard.down('w')
  try{
    await page.waitForFunction(before=>document.querySelector('#ah-map-player').getAttribute('transform')!==before,
      marker,{timeout:7000})
  }finally{await page.keyboard.up('w')}
  await page.keyboard.press('Escape')
  await visible(pause+'[data-sub="root"]')
  // The first checkpoint records the entrance, not every movement after it.
  // Reload in place. The unmodified entry save is tested before the lobby fixture.
  const saved=pause+' .ah-last-save'
  await visible(saved)
  assert.match(await page.locator(saved).textContent(),/南门/,'Missing entrance checkpoint in pause menu')
  await page.reload({waitUntil:'domcontentloaded',timeout:10000})
  const resumeSave='.ah-panel[data-scene="intro"] [data-action="continue"]'
  await visible(resumeSave)
  await page.locator(resumeSave).click()
  await visible(mini)
  await page.waitForFunction(()=>document.querySelector('.ah-mag small')?.textContent.includes('星灯芯'))
  assert.equal(await page.locator('#ah-map-player').getAttribute('transform'),marker,
    'Continue must return to the saved entrance, not the last movement')
  assert.equal(await page.evaluate(()=>!!document.pointerLockElement||window.__qaLock.attempts.length>0),false,
    'Continue requested pointer capture')
  // The entrance has an unobstructed throw and no overlapping impact. Observe
  // one real indexed cube batch on the game canvas, never the inventory preview.
  await page.evaluate(()=>{
    const gl=document.querySelector('#game canvas').getContext('webgl2')
    const draw=gl.drawElementsInstanced
    const count=matchMedia('(prefers-reduced-motion: reduce)').matches?6:24
    gl.drawElementsInstanced=function(mode,indices,type,offset,instances){
      draw.call(this,mode,indices,type,offset,instances)
      if(mode!==gl.TRIANGLES||indices!==36||instances!==count)return
      const program=gl.getParameter(gl.CURRENT_PROGRAM)
      const linked=!!program&&gl.getProgramParameter(program,gl.LINK_STATUS)
      const color=linked?gl.getAttribLocation(program,'color'):-1
      if(color<0)return // Scenery uses instanceColor instead.
      delete gl.drawElementsInstanced
      window.__qaBurst={instances,linked,size:gl.getVertexAttrib(color,gl.VERTEX_ATTRIB_ARRAY_SIZE),
        divisor:gl.getVertexAttrib(color,gl.VERTEX_ATTRIB_ARRAY_DIVISOR),error:gl.getError()}
    }
  })
  await page.keyboard.press('3')
  await page.waitForFunction(()=>!!window.__qaBurst,null,{timeout:5000})
  const burst=await page.evaluate(()=>window.__qaBurst)
  assert(burst.linked&&burst.size===4&&burst.divisor===1&&burst.error===0,
    'Invalid instanced impact draw: '+JSON.stringify(burst))
  console.log('IMPACT OK:',burst)
  await checkSeatLamp(browser,page,prod.resolvedUrls.local[0],resumeSave,mini,faults)
  assert.deepEqual(faults,[])
  console.log('CORE OK: weapon switch, WASD, minimap, pause, reload/continue at entrance with default equipment and no capture; no page errors.')
} finally {
  clearTimeout(coreDeadline)
  await browser.close()
  await new Promise(resolve=>prod?prod.httpServer.close(resolve):resolve())
}
