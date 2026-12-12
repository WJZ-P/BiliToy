import { createGame } from './simulation.js'
import { districts, hub, endings } from './chapter.js'
import { createRenderer } from './render.js'
import { createUI } from './ui.js'
import { createAudio } from './audio.js'

const canvas = document.querySelector('#game')
const PROGRESS = 'no-answer.progress.v1'
const OPTIONS = 'no-answer.options.v1'
function read(key) {
  try {
    const raw = localStorage.getItem(key)
    return raw && raw.length < 40000 ? JSON.parse(raw) : undefined
  } catch { return undefined }
}
function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true } catch { return false }
}
function clearProgress() {
  try { localStorage.removeItem(PROGRESS) } catch { /* Storage is optional. */ }
}
const userSettings = read(OPTIONS) || {}
const options = {
  volume: Number.isFinite(userSettings.volume) ? Math.max(0, Math.min(1, userSettings.volume)) : .45,
  muted: userSettings.muted === true,
  reducedMotion: userSettings.reducedMotion ?? !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}
const makeGame = save => createGame({
  seed: globalThis.crypto?.getRandomValues?.(new Uint32Array(1))[0] ?? Date.now(),
  save
})
let game = makeGame(read(PROGRESS))
const renderer = createRenderer(canvas)
const audio = createAudio()
audio.setVolume(options.volume)
audio.setMuted(options.muted)
renderer.setReducedMotion?.(options.reducedMotion)

let screen = 'title', resumeTo = 'play', scene = '', requested = 0, last = 0, next = 0, uiDue = 0
let currentDialog = '', pointerKnown = false
const keys = new Set(), pulses = {}
let mouseDown = false, px = 0, py = 0
const playMode = () => screen === 'play'
const getState = () => game.state
const pxToWorld = (x, y) => (renderer.screenToWorld || renderer.toWorld)(x, y)
const titles = ['洗衣店', '沿街药铺', '旧售票厅', '空车场', '中继台']

const ui = createUI({
  onStart: begin,
  onResume: resume,
  onPause: () => openPause(),
  onRestart: restart,
  onHome: home,
  onSettings: changeSettings,
  onAction: action
})

function cleanInput() {
  keys.clear()
  mouseDown = false
  for (const k of Object.keys(pulses)) delete pulses[k]
}
function stopFrames() {
  if (requested) cancelAnimationFrame(requested)
  requested = last = next = 0
}
function schedule() {
  if (!requested && !document.hidden) requested = requestAnimationFrame(updateFrame)
}
function setMusic(nextScene) {
  if (scene !== nextScene) { scene = nextScene; audio.setScene(nextScene) }
}
function show(nextScreen, data = {}) {
  screen = nextScreen
  cleanInput()
  stopFrames()
  audio.setPaused(screen === 'pause' || document.hidden)
  ui.show(nextScreen, { ...data, ...options })
  if (nextScreen === 'play') canvas.focus({ preventScroll: true })
  schedule()
}
function snapshot() { return game.snapshot() }
function unlockedAt(s) {
  if (Number.isInteger(s.unlocked)) return s.unlocked
  const done = Array.isArray(s.completed) ? s.completed.length : Number(s.completed)
  return Number.isFinite(done) ? done : 0
}
function isDone(s, id, i) {
  const done = s.completed
  if (Array.isArray(done)) return done.includes(id) || done.includes(i) || done[i] === true
  return Number.isFinite(done) && i < done
}
function shelterInfo() {
  const s = getState()
  const options = districts.map((d, index) => ({
    index, title: d.title || d.name || titles[index + 1] || '下一段',
    description: [d.description || d.brief || d.teaser || '',
      !isDone(s, d.id, index) && (s.investigated?.[index] || 0) > 0 ?
        `已确认 ${s.investigated[index]} 处调查，下次从新线索接着查。` : ''
    ].filter(Boolean).join(' '),
    locked: index > unlockedAt(s),
    completed: isDone(s, d.id, index)
  }))
  options.push({
    index: districts.length, title: '终局 · 让电台再响一次',
    description: '零件带齐后回到洗衣店，启动修好的中继台。',
    locked: unlockedAt(s) < districts.length, completed: s.won === true
  })
  const clues = Array.isArray(s.clues) ? s.clues : []
  const objectIndex = new Map([hub, ...districts].flatMap(d => (d.objects || []).map(o => [o.id, o])))
  const records = clues.flatMap(c => {
    const key = typeof c === 'string' ? c : c?.id
    const record = objectIndex.get(key) ?? c
    const text = asText(record?.text)
    return text ? [{ title: record.label || record.title || '带回来的线索', text }] : []
  })
  return { options, title: '洗衣店', text: '街灯没亮，不代表街上没人。', clues, records, completed: s.completed ?? 0 }
}
function home() {
  if (getState().mode === 'field') {
    openPause()
    ui.toast?.('想撤回洗衣店，先回到路口的返回点。')
    return
  }
  currentDialog = false
  setMusic('base')
  show('shelter', shelterInfo())
}
function begin() {
  audio.unlock()
  if (screen !== 'title') return
  setMusic('base')
  if (read(PROGRESS)) { home(); return }
  currentDialog = 'intro'
  show('terminal', {
    title: '黑雨之后 · 第七天',
    text: '灯灭之前，菲比把最后一只湿袜子搭上烘干机。街上的喇叭突然响了：「菲比，乘车前记得带好你的钥匙。」\n\n是她自己的声音。门外传来三下敲击。',
    buttonLabel: '回到洗衣店',
    image: import.meta.env.BASE_URL + (__HAS_PROLOGUE_ART__ ? 'art/prologue.webp' : 'art/cover.webp')
  })
  audio.play('knocks')
}
function start(index) {
  audio.unlock()
  if (!Number.isInteger(index)) index = 0
  const result = game.start(index)
  if (result === false || result?.ok === false || getState().mode !== 'field') {
    ui.toast?.(result?.text || result?.feedback || '这条路还没探明。')
    return
  }
  currentDialog = false
  setMusic(getState().index >= districts.length ? 'base' : 'street')
  show('play', hud())
}
function restart() {
  if (getState().mode === 'dead') {
    game.retry()
    if (getState().mode === 'field') { setMusic('street'); show('play', hud()); return }
  }
  if (getState().mode !== 'hub') game = makeGame(read(PROGRESS))
  home()
}
function openPause() {
  if (!['play', 'shelter', 'terminal'].includes(screen)) return
  resumeTo = screen
  show('pause', { title: '先歇口气', canResume: true })
}
function resume() {
  if (screen !== 'pause') return
  audio.unlock()
  if (resumeTo === 'play') show('play', hud())
  else home()
}
function changeSettings(change) {
  if (change && typeof change === 'object') {
    if (Number.isFinite(change.volume)) options.volume = Math.max(0, Math.min(1, change.volume))
    if (typeof change.muted === 'boolean') options.muted = change.muted
    if (typeof change.reducedMotion === 'boolean') options.reducedMotion = change.reducedMotion
  }
  audio.setVolume(options.volume)
  audio.setMuted(options.muted)
  renderer.setReducedMotion?.(options.reducedMotion)
  write(OPTIONS, options)
  schedule()
}
function action(action, arg) {
  const cmd = typeof action === 'object' ? action?.action ?? action?.type : action
  const value = typeof action === 'object' ? action?.index ?? action?.value : arg
  if (cmd === 'choice' && screen === 'terminal' && currentDialog === 'game') {
    const index = Number(value)
    if (!Number.isInteger(index) || index < 0) return
    game.choose?.(index)
    dispatchEvents()
    if (getState().dialog) openDialog(getState().dialog)
    else if (getState().mode === 'field') { currentDialog = ''; show('play', hud()) }
    else home()
  }
  else if (cmd === 'start' || cmd === 'sortie' || cmd === 'expedition') start(Number(value))
  else if (cmd === 'close' || cmd === 'continue') {
    if (screen === 'terminal') {
      if (currentDialog === 'game') game.choose?.(-1)
      currentDialog = ''
      if (getState().mode === 'field') show('play', hud())
      else home()
    } else if (screen === 'title') begin()
    else if (screen === 'pause') resume()
  } else if (cmd === 'pause') openPause()
  else if (cmd === 'resume') resume()
  else if (cmd === 'retry') restart()
  else if (cmd === 'home') home()
  else if (cmd === 'reset-confirmed') { audio.unlock(); clearProgress(); game = makeGame(); home() }
}
function asText(value) {
  return typeof value === 'string' ? value : value?.text || value?.label || ''
}
function hud() {
  const s = getState(), p = s.player ?? {}
  return {
    hp: p.hp ?? 100, maxHp: p.maxHp ?? 100, ammo: p.ammo ?? 0,
    reserve: p.reserve ?? 0, capacity: p.capacity ?? 0, meds: p.meds ?? 0,
    reload: p.reload ?? 0, noise: p.noise ?? s.noise ?? 0, stamina: p.stamina, dodgeCooldown: p.dodgeCooldown,
    stage: s.map?.name || s.map?.title || s.district?.name || '城区',
    objective: asText(s.objective), prompt: asText(s.prompt),
    time: s.time ?? 0, timer: s.timer ?? s.remaining, clues: s.clues || [], carried: s.carried ?? [],
    ...options
  }
}
function dispatchEvents() {
  for (const e of game.drainEvents?.() || []) {
    const type = e.type ?? e.kind
    if (type === 'loot') audio.play('pickup')
    else if (type === 'broadcast') audio.play('radio')
    else if (type === 'objective' && ['bus-step9', 'block-step7', 'radio-step8'].includes(e.id)) audio.play(e.id)
    else if (type === 'heal') audio.play('confirm')
    else if (['shot', 'pickup', 'reload', 'hurt', 'door', 'radio', 'confirm', 'knock', 'knocks', 'interact', 'step'].includes(type)) audio.play(type)
    if (['save', 'evacuate', 'return', 'victory', 'death', 'won', 'extract', 'finish'].includes(type)) {
      write(PROGRESS, snapshot())
    }
    const text = asText(e.text || e.message || e.feedback)
    if (text) ui.toast?.(text, e.ms)
  }
}
function openDialog(dialog) {
  currentDialog = 'game'
  show('terminal', { title: dialog.title, text: dialog.text, choices: dialog.choices, buttonLabel: '收起' })
}
function updateFrame(now) {
  requested = 0
  if (document.hidden) return
  if (!playMode()) {
    renderer.draw(getState(), now)
    return
  }
  if (now + .6 < next) { schedule(); return }
  const interval = 1000 / (options.reducedMotion ? 30 : 45)
  const dt = last ? Math.min(.074, (now - last) / 1000) : 1 / 45
  last = now
  next = !next || now - next > interval ? now + interval : next + interval
  const s = getState()
  const p = s.player || { x: 0, y: 0, angle: 0 }
  const aim = pointerKnown ? pxToWorld(px, py) : { x: p.x + Math.cos(p.angle || 0) * 100, y: p.y + Math.sin(p.angle || 0) * 100 }
  const has = (...values) => values.some(v => keys.has(v))
  const input = {
    mx: +has('KeyD', 'ArrowRight') - +has('KeyA', 'ArrowLeft'),
    my: +has('KeyS', 'ArrowDown') - +has('KeyW', 'ArrowUp'),
    aimX: aim.x, aimY: aim.y, fire: mouseDown,
    sprint: has('ShiftLeft', 'ShiftRight'), ...pulses
  }
  for (const key of Object.keys(pulses)) delete pulses[key]
  game.step(dt, input)
  dispatchEvents()
  const after = getState(), m = after.mode
  if (m !== 'field') {
    write(PROGRESS, snapshot())
    if (m === 'hub') home()
    else {
      setMusic(m === 'dead' ? 'silent' : 'base')
      show('result', {
        won: m === 'won', type: m === 'won' ? 'win' : 'lose',
        title: m === 'won' ? '洗衣店的灯' : '雨声盖过来了',
        text: m === 'won'
          ? ((after.fullEnding ? endings?.full : endings?.normal) || '一扇窗亮了。接着是第二扇。最后亮起来的，是菲比出门前亲手拉掉电闸的洗衣店。')
          : '街上的东西还在念名字。带回过洗衣店的线索都还在，再走一趟吧。',
        clues: after.clues || []
      })
    }
    return
  }
  if (after.dialog) { openDialog(after.dialog); return }
  setMusic(after.broadcasting ? 'broadcast' : after.index >= districts.length ? 'base' : 'street')
  renderer.draw(after, now)
  if (now >= uiDue) {
    ui.update(hud())
    uiDue = now + 80
  }
  schedule()
}
const supportedKeys = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'ShiftLeft', 'ShiftRight', 'KeyE', 'KeyR', 'KeyQ', 'Space'
])
const pulseKey = { KeyE: 'interact', KeyR: 'reload', KeyQ: 'heal', Space: 'dodge' }
document.addEventListener('keydown', e => {
  if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.altKey || e.metaKey) return
  if (!playMode() && ui.handleKey?.(e)) return
  if (e.code === 'Escape') {
    e.preventDefault()
    if (e.repeat) return
    if (screen === 'pause') resume()
    else if (currentDialog && screen === 'terminal') action('close')
    else openPause()
    return
  }
  if (!playMode()) return
  if (!supportedKeys.has(e.code)) return
  e.preventDefault()
  if (!e.repeat && pulseKey[e.code]) pulses[pulseKey[e.code]] = true
  keys.add(e.code)
})
document.addEventListener('keyup', e => keys.delete(e.code))
canvas.addEventListener('pointermove', e => { px = e.clientX; py = e.clientY; pointerKnown = true })
canvas.addEventListener('pointerdown', e => {
  if (!playMode() || e.button !== 0) return
  px = e.clientX; py = e.clientY; pointerKnown = true
  mouseDown = true
  pulses.fire = true // Preserve a quick click between two render frames.
  canvas.focus({ preventScroll: true })
  audio.unlock()
})
window.addEventListener('pointerup', () => { mouseDown = false })
window.addEventListener('pointercancel', () => { mouseDown = false })
canvas.addEventListener('contextmenu', e => { if (playMode()) e.preventDefault() })
window.addEventListener('blur', () => {
  cleanInput()
  if (playMode()) openPause()
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    cleanInput()
    stopFrames()
    if (playMode()) openPause()
    audio.setPaused(true)
  } else {
    audio.setPaused(screen === 'pause')
    schedule()
  }
})
window.addEventListener('resize', () => { renderer.resize(); schedule() }, { passive: true })
if (import.meta.hot) import.meta.hot.dispose(() => {
  stopFrames()
  audio.dispose?.()
  ui.destroy?.()
  ;(renderer.destroy || renderer.dispose)?.()
})
show('title', { title: '菲比：不要应答', subtitle: '黑雨之后 · 第一章：空车', canContinue: !!read(PROGRESS) })
