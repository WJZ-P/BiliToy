// Headless-browser screenshots of the running dev server, driven by a list of steps.
// usage: node tools/shot.mjs [--url http://127.0.0.1:5180/] [--size 1600x900] step step ...
// steps:
//   wait:<ms>             sleep
//   eval:<js>             evaluate in the page (awaited); result printed
//   key:<Key>             press a key (Enter, Space, Escape, Control...)
//   click:<css>           click the centre of the first element matching the selector
//   adv:<n>               press Enter n times, 250 ms apart (advance dialogue)
//   scene:<id>            start a new session directly at scene <id> (dev only)
//   shot:<name>           save .shots/<name>.png
// The browser runs with hardware GPU flags and is closed at the end.
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Browser, sleep } from './shots/cdp.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args.splice(i, 2)[1] : d }
const url = opt('--url', 'http://127.0.0.1:5180/')
const [W, H] = opt('--size', '1600x900').split('x').map(Number)
const steps = args

const browser = new Browser({ profileDir: resolve(ROOT, '.tmp-browser/shot'), width: W, height: H })
const page = await browser.launch()
const logs = []
page.on('Runtime.consoleAPICalled', (e) => { if (['error', 'warning'].includes(e.type)) logs.push(`${e.type}: ${e.args.map((a) => a.value ?? a.description).join(' ')}`) })
page.on('Runtime.exceptionThrown', (e) => logs.push(`exception: ${e.exceptionDetails.exception?.description || e.exceptionDetails.text}`))
await page.send('Runtime.enable')
await page.send('Page.enable')
await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false })
await page.send('Page.navigate', { url })
await sleep(2500)

async function evaluate(js) {
  const r = await page.send('Runtime.evaluate', { expression: `(async () => { ${js} })()`, awaitPromise: true, returnByValue: true })
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
  return r.result.value
}
async function key(k) {
  const code = { Enter: 'Enter', Space: 'Space', Escape: 'Escape', Control: 'ControlLeft' }[k] || k
  const keyName = k === 'Space' ? ' ' : k
  const vk = { Enter: 13, Space: 32, Escape: 27, Control: 17 }[k] || 0
  await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: keyName, code, windowsVirtualKeyCode: vk })
  await page.send('Input.dispatchKeyEvent', { type: 'keyUp', key: keyName, code, windowsVirtualKeyCode: vk })
}

try {
  for (const s of steps) {
    const i = s.indexOf(':')
    const [cmd, val] = i < 0 ? [s, ''] : [s.slice(0, i), s.slice(i + 1)]
    if (cmd === 'wait') await sleep(Number(val))
    else if (cmd === 'eval') console.log('eval =>', JSON.stringify(await evaluate(val)))
    else if (cmd === 'key') await key(val)
    else if (cmd === 'adv') for (let n = 0; n < Number(val || 1); n++) { await key('Enter'); await sleep(250) }
    else if (cmd === 'click') {
      const box = await evaluate(`const e = document.querySelector(${JSON.stringify(val)}); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]`)
      if (!box) throw new Error(`no element ${val}`)
      for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, x: box[0], y: box[1], button: 'left', clickCount: 1 })
    } else if (cmd === 'scene') {
      await evaluate(`const { createState } = await import('/src/engine/vm.js'); const { REGISTRY } = await import('/src/assets.js'); window.__game.startSession(createState(REGISTRY, '小咪'), ${JSON.stringify(val)})`)
    } else if (cmd === 'shot') {
      const { data } = await page.send('Page.captureScreenshot', { format: 'png' })
      mkdirSync(resolve(ROOT, '.shots'), { recursive: true })
      writeFileSync(resolve(ROOT, '.shots', `${val}.png`), Buffer.from(data, 'base64'))
      console.log(`shot .shots/${val}.png`)
    } else throw new Error(`unknown step ${s}`)
  }
} finally {
  if (logs.length) console.log(logs.slice(0, 20).join('\n'))
  const left = await browser.close()
  if (left.length) console.log('browser processes left:', left)
}
