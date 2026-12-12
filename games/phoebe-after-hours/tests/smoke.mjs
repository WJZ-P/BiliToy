import assert from 'node:assert/strict'
import { stat, readdir, readFile, writeFile, mkdir } from 'node:fs/promises'
import { createServer as createHttpServer } from 'node:http'
import { extname, resolve, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { emulatePointerLock } from './pointer-lock.mjs'
import { checkActors } from './actors.mjs'
import { checkHitFixtures } from './stage.mjs'
import { playJourney } from './journey.mjs'
import { checkEffects } from './effects.mjs'
import { behaviorPlugin,checkBehaviors } from './behavior.mjs'
import { checkDirector } from './director.mjs'
import { checkInventory } from './inventory.mjs'
import { checkFraming, observeRenderer } from './visual.mjs'
import { checkDesktop, checkProductionControls } from './controls.mjs'
import { createServer as createViteServer } from 'vite'

assert(process.platform==='linux' && process.env.PHOEBE_QA_CLOUD==='1' && process.env.PHOEBE_QA_FULL==='1',
  'Full browser QA is cloud-only and opt-in; use the core test by default.')
const root = fileURLToPath(new URL('../', import.meta.url))
const dist = resolve(root, process.env.PHOEBE_QA_STAGE === '1' ? 'test-results/chapter1-candidate' : 'dist')
const prefix = '/toy/after-hours/nested/'
const out = resolve(root, 'test-results')
const mime = {
  '.js':'text/javascript', '.css':'text/css', '.html':'text/html; charset=utf-8',
  '.json':'application/json','.ogg':'audio/ogg','.wav':'audio/wav','.mp3':'audio/mpeg',
  '.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp',
  '.svg':'image/svg+xml','.woff2':'font/woff2','.woff':'font/woff'
}
checkActors()
checkInventory()
checkDirector()
await mkdir(out, { recursive: true })
const html = await readFile(resolve(dist, 'index.html'), 'utf8')
assert(!/(src|href)=["']\//.test(html), 'Root-relative scripts or styles in production HTML')
assert(Buffer.byteLength(html) <= 1000000, 'index.html exceeds our 1 MB entry budget')
const assets = await readdir(dist, { recursive: true, withFileTypes: true })
let bytes = 0
for (const f of assets.filter(f => f.isFile())) {
  const path=resolve(f.parentPath,f.name)
  bytes+=(await stat(path)).size
  if(f.name.endsWith('.js'))
    assert(!/__(?:PHOEBE_TEST__|QA_FRAME__|QA_BEHAVIOR__|qaLock)/.test(await readFile(path,'utf8')),'Debug helper leaked to '+f.name)
}
assert(assets.some(f=>f.isFile()&&/^phoebe-armory.*\.webp$/.test(f.name)),'Production inventory art missing')
assert(bytes <= 50000000, 'Default 50 MB package budget exceeded')
console.log('entry=' + Buffer.byteLength(html) + ' bytes; dist=' + bytes + ' bytes')
const server = createHttpServer(async (req,res) => {
  try {
    const url = new URL(req.url, 'http://127.0.0.1')
    if (!url.pathname.startsWith(prefix)) throw Error('bad prefix')
    const path = resolve(dist, decodeURIComponent(url.pathname.slice(prefix.length)) || 'index.html')
    const rel = relative(dist, path)
    if (!rel || rel.startsWith('..' + sep) || rel === '..' || rel.includes(':')) throw Error('bad path')
    const body = await readFile(path)
    res.writeHead(200, { 'Content-Type': mime[extname(path)] || 'application/octet-stream' })
    res.end(body)
  } catch {
    res.writeHead(404)
    res.end()
  }
})
await new Promise((done, fail) => server.once('error', fail).listen(0, '127.0.0.1', done))
let browser, dev
try {
  browser = await chromium.launch({
    ...(process.env.CHROMIUM_PATH ? { executablePath:process.env.CHROMIUM_PATH } : {}),
    headless:true, ignoreDefaultArgs:['--enable-unsafe-swiftshader'], args:['--disable-software-rasterizer']
  })
  const page = await browser.newPage({ viewport:{width:1280,height:720},deviceScaleFactor:1 })
  await page.addInitScript(emulatePointerLock)
  const errors = []
  page.on('pageerror', error => { errors.push(error.message); console.error(error) })
  page.on('response', response => {
    if (response.status() >= 400) errors.push(response.status() + ' ' + response.url())
  })
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push(msg.text())
    if (msg.type() === 'error' || msg.type() === 'warning') console.log(msg.type(), msg.text().slice(0,500))
  })
  const capture = async (name) => page.screenshot({ path:resolve(out, name + '.png'), timeout:20000 })
  const prodURL = 'http://127.0.0.1:' + server.address().port + prefix
  await page.goto(prodURL, {waitUntil:'networkidle'})
  await page.waitForSelector('#game canvas',{state:'attached',timeout:15000})
  assert(await page.evaluate(()=>window.__qaLock?.sandboxed),'Native pointer-lock shim unavailable; stop before input')
  const webgl = await page.evaluate(() => {
    const canvas = document.querySelector('#game canvas')
    const gl = canvas.getContext('webgl2')
    return [canvas.width,canvas.height,gl && !gl.isContextLost()]
  })
  assert(webgl[0] > 16 && webgl[1] > 16 && webgl[2], 'No active WebGL2 surface')
  console.log('nested production boot:', webgl, await page.title())
  await capture('01-title')
  await page.locator('#ui .ah-panel[data-scene="intro"] .ah-action').click({timeout:15000})
  await page.waitForSelector('.ah-hud:not([hidden])',{timeout:15000})
  await page.keyboard.down('w')
  await page.waitForTimeout(600)
  await page.keyboard.up('w')
  await capture('01-production-walk')
  await page.keyboard.press('Escape')
  await page.waitForSelector('.ah-panel[data-scene="pause"]',{timeout:10000})
  await page.locator('.ah-panel[data-scene="pause"] .ah-action').first().click({timeout:10000})
  await page.waitForSelector('.ah-hud:not([hidden])',{timeout:15000})
  await checkProductionControls(page,capture)
  assert.equal(errors.length,0, errors.join('\n'))
  dev = await createViteServer({ root,plugins:[observeRenderer,behaviorPlugin],server:{host:'127.0.0.1',port:0,hmr:false},logLevel:'error' })
  await dev.listen()
  const url = dev.resolvedUrls.local[0] + '?test=1&seed=42'
  // Dev-only observation: capture the actual master gain connected upstream
  // of the compressor, rather than trusting the displayed slider alone.
  await page.addInitScript(()=>{
    const connect = AudioNode.prototype.connect
    const start=AudioBufferSourceNode.prototype.start
    window.__qaTracks=[]
    window.__qaFades=[]
    const gains=new WeakMap(), filtered=new WeakMap()
    AudioBufferSourceNode.prototype.start=function(...args){
      if(this.loop&&this.buffer?.duration>5){
        window.__qaTracks.push(this.buffer.duration)
        const gain=gains.get(this)
        if(gain){
          const row={duration:this.buffer.duration,begin:gain.value,peak:gain.value,final:null}
          window.__qaFades.push(row)
          this.addEventListener('ended',()=>{row.final=gain.value})
          function sample(){
            row.peak=Math.max(row.peak,gain.value)
            if(row.final===null)requestAnimationFrame(sample)
          }
          requestAnimationFrame(sample)
        }
      }
      return start.apply(this,args)
    }
    AudioNode.prototype.connect = function(...args){
      if(this instanceof AudioBufferSourceNode&&args[0] instanceof BiquadFilterNode) filtered.set(args[0],this)
      if((this instanceof AudioBufferSourceNode||filtered.has(this))&&args[0] instanceof GainNode)
        gains.set(filtered.get(this)??this,args[0].gain)
      if(this instanceof GainNode && args[0] instanceof DynamicsCompressorNode)
        window.__qaMaster = this.gain
      if(this instanceof GainNode && args[0] instanceof AudioDestinationNode)
        window.__qaMusic=this.gain
      return connect.apply(this,args)
    }
  })
  await page.goto(url, {waitUntil:'networkidle'})
  assert(await page.evaluate(()=>window.__qaLock?.sandboxed),'Pointer lock emulator missing on dev page')
  await page.waitForFunction(()=>window.__PHOEBE_TEST__ != null, null, {timeout:30000})
  const run = (method,...args) => page.evaluate(([method,args]) => {
    const api = window.__PHOEBE_TEST__
    api[method](...args)
    return api.state()
  }, [method,args])
  const state = () => page.evaluate(()=>window.__PHOEBE_TEST__.state())
  const waitMode = mode => page.waitForFunction(
    m => window.__PHOEBE_TEST__.state().mode === m,mode,{timeout:10000}
  )
  await page.locator('#ui .ah-panel[data-scene="intro"] .ah-action').click({timeout:15000})
  await waitMode('play')
  await checkDesktop(page,{state,run,waitMode,capture})
  await checkFraming(page,capture)
  const route=await playJourney(page,{state,waitMode,capture})
  await writeFile(resolve(out,'chapter-route.json'),JSON.stringify(route,null,2))
  await page.waitForSelector('#ah-map[hidden]',{state:'attached',timeout:5000})
  await page.waitForTimeout(1100)
  await capture('05-end')
  await page.locator('.ah-panel[data-scene="win"] .ah-action').click({timeout:15000})
  await waitMode('play')
  const reset = await state()
  assert(!reset.power && !reset.rescued && !reset.key && !reset.archive && !reset.seal && !reset.bossDead && !reset.gateOpen && !reset.pumpKey,'Restart retained progress')
  const decoded=await page.evaluate(()=>[...new Set(window.__qaTracks)])
  console.log('Decoded looped stage music durations:',decoded)
  assert(decoded.length>=3,'Expected three distinct decoded music clips along route')
  const fades=await page.evaluate(()=>window.__qaFades)
  const complete=fades.filter(r=>r.begin<.005&&r.peak>.025&&r.final!==null&&r.final<.01)
  assert(complete.length>0,'No complete soundtrack fade in/out: '+JSON.stringify(fades))
  console.log('Observed soundtrack cross-fades:',complete.length)
  await run('harm',999)
  const lost = await state()
  await page.waitForSelector('#ah-map[hidden]',{state:'attached',timeout:5000})
  assert(lost.hp <= 0 && lost.mode === 'lose','Damage did not trigger failure')
  await checkHitFixtures(page,{state,run,capture})
  await checkEffects(page,{state,run,capture})
  await checkBehaviors(page)
  assert.equal(errors.length,0,errors.join('\n'))
  console.log('PASS: WebGL2, subpath, keyboard, mouse, reload, panel, power scene, archive + locker, puzzle pause/resume, rescue, shutter, merchant, pump, gate, arcade, mandatory boss and seal, exit, reset, failure.')
} finally {
  if (browser) await browser.close()
  if (dev) await dev.close()
  server.closeAllConnections()
  await new Promise(done=>server.close(done))
}
