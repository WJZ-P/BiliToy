// Safety boundary: every automated browser document receives this before
// the game can execute. Never acquire a native cursor, including in headless
// Edge. We still exercise the game's real lock requests and event handlers.
import assert from 'node:assert/strict'

export function emulatePointerLock(){
  let target=null,trigger=null
  const state={policy:'grant',attempts:[],releases:0,pending:null}
  window.__qaLock=state
  document.addEventListener('mousedown',event=>{
    trigger={canvas:event.target.matches?.('#game canvas'),trusted:event.isTrusted,button:event.button}
    setTimeout(()=>{trigger=null},0)
  },true)
  function notify(type){document.dispatchEvent(new Event(type))}
  function request(){
    state.attempts.push(trigger?{...trigger}:null)
    if(state.policy==='deny'){
      setTimeout(()=>notify('pointerlockerror'),0)
      return Promise.reject(new DOMException('Sandboxed frame','NotAllowedError'))
    }
    return new Promise(resolve=>{
      const commit=()=>{target=this;state.pending=null;notify('pointerlockchange');resolve()}
      if(state.policy==='delay')state.pending=commit
      else setTimeout(commit,0)
    })
  }
  function release(){
    if(!target)return
    state.releases++;target=null
    setTimeout(()=>notify('pointerlockchange'),0)
  }
  Object.defineProperty(Element.prototype,'requestPointerLock',{value:request})
  Object.defineProperty(Document.prototype,'pointerLockElement',{get:()=>target})
  Object.defineProperty(Document.prototype,'exitPointerLock',{value:release})
  state.sandboxed=document.createElement('canvas').requestPointerLock===request && document.exitPointerLock===release
}

export async function checkCapture(page){
  const read=()=>page.evaluate(()=>({
    attempts:window.__qaLock.attempts, locked:!!document.pointerLockElement,
    ammo:Number(document.querySelector('.ah-mag b')?.textContent)
  }))
  const play=()=>page.locator('#ah-map[data-mode="mini"]:visible').waitFor({timeout:5000})
  const pause=()=>page.locator('.ah-panel[data-scene="pause"]:visible').waitFor({timeout:5000})
  const click=()=>page.mouse.click(640,360)
  const enter=async()=>{
    const before=await read()
    assert(!before.locked)
    await click()
    await page.waitForFunction(()=>document.pointerLockElement===document.querySelector('#game canvas'),null,{timeout:5000})
    const after=await read()
    assert.equal(after.attempts.length,before.attempts.length+1,'Explicit click did not request capture')
    assert.equal(after.ammo,before.ammo,'First capture click fired')
  }
  const checkUnlocked=async(count)=>{
    await play()
    await page.waitForTimeout(210)
    const result=await read()
    assert(!result.locked && result.attempts.length===count,'Unexpected cursor capture on menu or keyboard input')
  }
  assert(await page.evaluate(()=>window.__qaLock?.sandboxed),'Pointer-lock interception missing')
  await checkUnlocked(0) // includes initial CTA, Escape, resume, Tab, M and UI close
  await enter()
  const loaded=(await read()).ammo
  await click()
  await page.waitForFunction(n=>Number(document.querySelector('.ah-mag b').textContent)<n,loaded,{timeout:5000})
  await page.keyboard.press('Escape')
  await pause()
  await page.keyboard.press('Escape')
  await checkUnlocked(1)
  await enter()
  // The browser may unlock without forwarding Escape to the game.
  await page.evaluate(()=>document.exitPointerLock())
  await pause()
  await page.locator('[data-action="resume"]').click()
  await checkUnlocked(2)
  await enter()
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')))
  await pause()
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await page.locator('[data-action="resume"]').click()
  await checkUnlocked(3)
  await enter()
  await page.keyboard.press('Tab')
  await page.locator('.ah-panel[data-scene="inventory"]:visible').waitFor({timeout:5000})
  await page.keyboard.press('Tab')
  await checkUnlocked(4)
  await enter()
  await page.keyboard.press('m')
  await page.locator('#ah-map-close').click()
  await checkUnlocked(5)
  await page.evaluate(()=>{window.__qaLock.policy='delay'})
  await click()
  await page.keyboard.press('Escape')
  await pause()
  await page.evaluate(()=>window.__qaLock.pending())
  await page.waitForFunction(()=>!document.pointerLockElement,null,{timeout:5000})
  await page.locator('[data-action="resume"]').click()
  await checkUnlocked(6)
  await page.evaluate(()=>{window.__qaLock.policy='deny'})
  const before=(await read()).ammo
  await click()
  await checkUnlocked(7)
  assert.equal((await read()).ammo,before,'Denied capture consumed ammo')
  await page.mouse.down({button:'right'})
  await page.mouse.move(603,335)
  await click()
  await page.mouse.up({button:'right'})
  await page.waitForFunction(n=>Number(document.querySelector('.ah-mag b').textContent)<n,before,{timeout:5000})
  await checkUnlocked(7)
  const {attempts}=await read()
  for(const origin of attempts)assert(origin?.canvas&&origin.trusted&&origin.button===0,
    'Only a trusted left click on the canvas may request capture: '+JSON.stringify(origin))
  console.log('PASS: simulated lock grant/release/denial, delayed grant, click-to-capture, no auto-recapture after blur/Esc/Tab/M, drag fallback; no native lock.')
}
