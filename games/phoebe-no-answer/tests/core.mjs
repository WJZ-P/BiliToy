import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { mkdir } from 'node:fs/promises'

assert(process.platform === 'linux' && process.env.PHOEBE_QA_CLOUD === '1',
  'Browser smoke runs in a cloud Linux environment only.')
const app = await preview({ base: '/toy/qa/no-answer/', preview: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
const browser = await chromium.launch({
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  headless: true, timeout: 12000
})
let deadline
try {
  deadline = setTimeout(() => {
    process.exitCode = 1
    console.error('Core browser smoke exceeded the 45s budget.')
    void browser.close()
  }, 45000)
  const page = await browser.newPage({ viewport: { width: 1024, height: 640 }, deviceScaleFactor: 1 })
  page.setDefaultTimeout(9000)
  const failures = []
  page.on('pageerror', e => failures.push(e.message))
  page.on('response', r => { if (r.status() >= 400 && r.url().startsWith(app.resolvedUrls.local[0])) failures.push(`${r.status()} ${r.url()}`) })
  await page.goto(app.resolvedUrls.local[0], { waitUntil: 'domcontentloaded' })
  const visible = selector => page.locator(selector).first().waitFor({ state: 'visible' })
  const click = selector => page.locator(selector).first().click()
  await visible('#na-ui[data-screen="title"]')
  const titleArt = await page.locator('.na-cover').first().evaluate(async img => {
    await img.decode()
    return img.naturalWidth
  })
  assert(titleArt > 800, 'Title background art did not decode')
  const capture = process.env.PHOEBE_QA_SCREENSHOTS === '1'
  if (capture) {
    await mkdir('test-results', { recursive: true })
    await page.screenshot({ path: 'test-results/title.png' })
  }
  await click('[data-action="start"]')
  await visible('#na-ui[data-screen="terminal"]')
  await click('[data-action="close"]')
  await visible('#na-ui[data-screen="shelter"]')
  await click('[data-action="stage"][data-stage="0"]')
  await visible('#na-ui[data-screen="play"]')
  await visible('[data-hud="ammo"]')
  const ammo = await page.locator('[data-hud="ammo"]').first().innerText()
  const box = await page.locator('#game').boundingBox()
  assert(box && box.width > 300 && box.height > 200, 'Game canvas is not laid out')
  await page.keyboard.down('d')
  await page.waitForTimeout(260)
  await page.keyboard.up('d')
  await page.mouse.click(box.x + box.width * .68, box.y + box.height * .57)
  await page.waitForFunction(previous => document.querySelector('[data-hud="ammo"]').textContent.trim() !== previous.trim(),
    ammo, { timeout: 6500 })
  await page.keyboard.press('Escape')
  await visible('#na-ui[data-screen="pause"]')
  await click('[data-action="resume"]')
  await visible('#na-ui[data-screen="play"]')
  assert.equal(await page.evaluate(() => !!document.pointerLockElement), false)
  const surface = await page.evaluate(() => {
    const c = document.querySelector('#game')
    const ctx = c.getContext('2d')
    const colors = new Set()
    for (let y=1;y<c.height;y+=29) for(let x=1;x<c.width;x+=31) colors.add(ctx.getImageData(x,y,1,1).data.join(','))
    return {w:c.width,h:c.height,colors:colors.size}
  })
  assert(surface.w>=320 && surface.h>=180 && surface.colors>=8,'Canvas is blank or not drawing the level')
  if (capture) await page.screenshot({ path: 'test-results/street.png' })
  // The bus-terminal start is deliberately just northeast of the return lamp.
  // Verify an actual player can back out and bank a safe checkpoint.
  await page.keyboard.down('a')
  await page.keyboard.down('s')
  try {
    await page.locator('[data-hud="prompt"]').filter({ hasText: '提前撤离' })
      .waitFor({ state: 'visible', timeout: 3500 })
  } finally {
    await page.keyboard.up('a')
    await page.keyboard.up('s')
  }
  await page.keyboard.press('e')
  await visible('#na-ui[data-screen="terminal"]')
  await click('[data-action="choice"][data-index="1"]')
  await visible('#na-ui[data-screen="shelter"]')
  const bank = await page.evaluate(() => JSON.parse(localStorage.getItem('no-answer.progress.v1')))
  assert.equal(bank.version, 1)
  assert.deepEqual(bank.completed, [], 'An early return cannot unlock another district')
  assert.deepEqual(bank.investigated, [0, 0, 0], 'Leaving without an investigation cannot advance it')
  assert.deepEqual(failures, [])
  console.log('CORE OK: title, prologue, shelter selection, pixel world, key input and actual ammo use, pause/resume, early return checkpoint, no pointer lock.')
  console.log('CANVAS',surface)
} finally {
  clearTimeout(deadline)
  await browser.close()
  await new Promise(resolve=>app.httpServer.close(resolve))
}
