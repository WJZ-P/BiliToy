// Isolated Node smoke, no browser, network, stylesheet loader or active checkout required.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const text = readFileSync(new URL('../src/ui.js', import.meta.url), 'utf8')
  .replace("import './style.css'", '')
  .replace('import.meta.env.BASE_URL', "'./'")
  .replace('export function createUI', 'function createUI')
const element = () => ({ dataset: {}, style: {}, classList: { toggle() {} }, setAttribute() {}, remove() {} })
const root = element(), canvas = element(), hud = element()
const menu = { ...element(), addEventListener() {}, querySelector: () => null, querySelectorAll: () => [] }
root.querySelector = name => name === '.na-menu' ? menu : name === '.na-hud' ? hud : element()
hud.querySelectorAll = () => [...root.innerHTML.matchAll(/data-hud="([^"]+)"/g)]
  .map(([, hud]) => ({ ...element(), dataset: { hud } }))
const document = { createElement: () => root, querySelector: name => name === '#game' ? canvas : { append() {} } }
const createUI = runInNewContext(text + '\ncreateUI', { document, clearTimeout })
const actions = []
const ui = createUI({ onAction: action => actions.push(action) })
const press = (code, repeat = false) => {
  let prevented = false
  const handled = ui.handleKey({ code, repeat, preventDefault: () => { prevented = true } })
  return { handled, prevented }
}
const consumed = { handled: true, prevented: true }
ui.show('play', {})
assert.deepEqual(press('KeyE'), { handled: false, prevented: false })
ui.show('terminal', { title: '旧记录', text: '电台', choices: [] })
assert.match(menu.innerHTML, /E \/ Enter/)
for (let i = 0; i < 3; i++) assert.deepEqual(press('KeyE', true), consumed)
assert.deepEqual(actions, [])
assert.deepEqual(press('KeyE'), consumed) // a fresh press after release
assert.deepEqual(actions.splice(0), ['close'])
for (const card of [
  { image: './art/prologue.webp', choices: [] },
  { title: '序章', buttonLabel: '回到洗衣店' },
  { title: '再听一遍', choices: ['甲', '乙'] },
  { title: '提前撤离', choices: ['继续搜寻', '回洗衣店'] }
]) {
  ui.show('terminal', card)
  assert.doesNotMatch(menu.innerHTML, /E \/ Enter/)
  assert.deepEqual(press('KeyE'), consumed)
  assert.deepEqual(press('KeyE', true), consumed)
  assert.deepEqual(actions, [])
}
assert.deepEqual(press('Escape'), consumed)
assert.deepEqual(actions, ['close'])
ui.destroy()
console.log('PASS: only a fresh E closes an in-run note; hold, prologue and choices stay; Esc still works.')
