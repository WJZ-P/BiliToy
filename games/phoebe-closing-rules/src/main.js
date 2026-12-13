// 入口：状态机 + 固定步长主循环，把规则层的事件分发给画面、声音与界面；章节之间的衔接也在这里。
import './style.css'
import { Game, CFG, KINDS, WEAPONS } from './game.js'
import { CHAPTERS, FIRST, loadChapter, chapterInfo } from './chapters/index.js'
import { Scene3D } from './scene.js'
import { HorrorAudio, PA_LEAD } from './audio.js'
import { Store, keyName } from './store.js'
import { Input } from './input.js'
import { UI } from './ui.js'

const canvas = document.getElementById('game')
const store = new Store()
const st = () => store.settings
// 标题画面的背景就是第一章的更衣室，所以第一章启动时就要到位；其余章节进到那一章才取。
const first = await loadChapter(FIRST)
const game = new Game(first)
const scene = new Scene3D(game)
const audio = new HorrorAudio()
const input = new Input(canvas, store)
scene.initRenderer(canvas)

let state = 'boot'
let camYaw = 0
let camPitch = 0
let acc = 0
let last = performance.now()
let deaths = 0
let runTime = 0
let deadT = 0
let endT = 0
let endEv = null
let deathKind = ''
let deathStreak = 0
let freeYaw = 0
let freePitch = 0
let hitStop = 0
let fireBuffer = 0
let visited = new Set()
const timers = []
// 按键边沿要锁存到下一个模拟步：高刷新率下不是每一帧都会跑规则层
const EDGES = ['reloadPressed', 'healPressed', 'interactPressed', 'lightPressed', 'weaponSlot', 'weaponNext']
const latch = {}
const later = (t, fn) => timers.push({ t, fn })
const freeze = (seconds) => { hitStop = Math.max(hitStop, seconds) }
const binding = (action) => keyName(st().keys[action])
// 没有键鼠的设备：只有粗指针且不能悬停，或者干脆是手机 UA
const isTouch = () => /Mobi|Android|iPhone|iPad|HarmonyOS/i.test(navigator.userAgent) ||
  (matchMedia('(pointer: coarse)').matches && !matchMedia('(any-hover: hover)').matches)

const ui = new UI(document.getElementById('ui'), store, input, {
  game: () => game,
  touch: isTouch,
  sound: (type) => type === 'key' ? audio.key() : audio.ui(type),
  // 过场里带语音 id 的那一句：文字在过场框里，这里只出声；翻页或跳过时停掉上一句
  storyLine(l) {
    audio.voice?.stop()
    if (l && l[2]) audio.speak(l[2])
  },
  boot() {
    audio.init(st())
    audio.resume()
    state = 'title'
    ui.show('title')
  },
  start(cont) {
    if (cont && store.save) return resume(store.save)
    deaths = runTime = 0
    store.save = null
    store.write()
    startChapter(FIRST, null)
  },
  // 章节选择：沿用上一次走到那一章时带着的东西
  chapter(id) {
    const rec = store.progress.starts[id]
    deaths = rec ? rec.deaths || 0 : 0
    runTime = rec ? rec.time || 0 : 0
    startChapter(id, rec ? rec.carry : null)
  },
  // 回到最后的选择：通关时存下的那一刻；更早通关、没存下的，用最后一章的起点装备把场景摆到选择前
  async choice() {
    const pg = store.progress
    if (pg.choice) {
      store.save = structuredClone(pg.choice)
      store.write()
      return resume(store.save)
    }
    const id = CHAPTERS.at(-1).id
    const ch = await loadChapter(id)
    if (!ch || !ch.choiceStage || !ch.debug) return
    state = 'loading'
    const rec = pg.starts[id]
    await preload(rec && rec.carry && rec.carry.read)
    game.load(ch, { carry: rec ? rec.carry : ch.loadout || null })
    ch.debug(game, ch.choiceStage)
    deaths = rec ? rec.deaths || 0 : 0
    runTime = rec ? rec.time || 0 : 0
    begin(ch.rooms.map((r) => r.id))
    checkpoint()
    pg.choice = structuredClone(store.save)
    store.write()
  },
  useBand() {
    latch.healPressed = true
    enter('play')
  },
  resume: () => enter('play'),
  retry() {
    // 每章开头都存过起点，所以这里总有档可读
    game.reset(store.save && store.save.chapter === game.ch.id ? store.save : null)
    begin(store.save ? store.save.visited : [])
    // 连续倒下会把动态难度往下拉
    game.easeRetry(deathStreak)
  },
  toTitle() {
    game.load(first)
    state = 'title'
    endT = 0
    hushVoices()
    audio.setMuffled(false)
    ui.hud(false)
    ui.clearSay()
    ui.fade('#000', 0)
    ui.show('title')
  },
  code(code) {
    const ok = game.tryCode(code)
    drainEvents()
    if (ok) enter('play')
    return ok
  },
  changed() {
    audio.setVolumes(st())
    resize()
  }
})
// 章节的 view 钩子拿到的东西
const viewCtx = { game, scene, audio, ui, store, later, binding, voice: (id, o) => voice(id, o) }

// ---------- 预录语音 ----------
// manifest 的 role → 字幕样式
const SUB_STYLE = { broadcast: 'pa', broadcast_phoebe: 'pa', phoebe: 'think', zhou: 'zhou', zhou_voicemail: 'phone', hr_phone: 'phone', hr_tape: 'phone' }
// 换章、读档、回标题时作废还没开口的语音，免得上一段的句子在新场景里响起
let voiceGen = 0
function hushVoices() {
  voiceGen++
  audio.voice?.stop()
}

// 播一条语音并（sub 不为 false 时）出字幕，字幕停留跟随语音时长。
// o: { sub = true, delay = 0, text?（覆盖 manifest 字幕，可为数组）, style?, low?, babble?（广播没录音时的合成音节数） }
// 广播类（channel 'pa'）先叮咚、压低配乐，PA_LEAD 秒后开口。
// 语音缺失、解码失败、没有 AudioContext 时只出字幕（广播另有 babble 合成人声），从不抛错。
function voice(id, o = {}) {
  const gen = voiceGen
  const info = audio.voice?.info(id)
  const text = o.text ?? info?.text
  const style = o.style ?? SUB_STYLE[info?.role] ?? 'think'
  const pa = info ? info.channel === 'pa' : style === 'pa'
  const go = async () => {
    if (gen !== voiceGen) return
    const h = await audio.speak(id)
    if (gen !== voiceGen) return h && h.stop()
    if (pa) {
      if (h) audio.duckFor(h.duration)
      else if (o.babble) audio.babble(o.babble, o.low)
    }
    const lines = [].concat(text || [])
    const dur = h ? h.duration : info?.duration || 0
    if (o.sub !== false && lines.length) ui.say(lines, style, true, dur / lines.length)
  }
  const start = () => {
    if (gen !== voiceGen) return
    // 先开始下载解码，叮咚响完时通常已经就绪
    audio.voice?.prefetch([id], audio.ctx)
    if (!pa) return go()
    audio.chime(o.low)
    audio.duckFor(PA_LEAD + (info?.duration || (o.babble || 14) * 0.22))
    later(PA_LEAD, go)
  }
  if (o.delay > 0) later(o.delay, start)
  else start()
}

// ---------- 章节衔接 ----------
// 背包里要能翻前面章节的文档，所以读过文档的那些章节也得在内存里
const preload = (read) => Promise.all(Object.keys(read || {}).map(loadChapter))

function checkpoint() {
  deathStreak = 0
  store.save = { ...game.snapshot(), time: runTime, deaths, visited: [...visited] }
  store.write()
}

// 进入一章：先放过场（上一章的收尾 + 本章的开场），再亮标题卡，然后才交出控制。
// carry 是上一章带来的状态；章节不存在或载入失败就停在「未完待续」。
async function startChapter(id, carry, lead = []) {
  state = 'loading'
  ui.hud(false)
  ui.show(null)
  const ch = await loadChapter(id)
  await preload(carry && carry.read)
  const card = () => {
    // 标题卡盖着整屏的这几秒里换场景，重建的那一下卡顿不会被看见
    game.load(ch, { carry })
    game.events.length = 0
    ui.fade('#000', 0)
    enter('card', { kicker: ch.kicker, title: ch.title, sub: ch.mapTitle, done: play })
  }
  const play = () => {
    begin([])
    // 每章开头自动存一个起点：「继续」和倒下后的重试都从这里接
    checkpoint()
    ch.view?.start?.(viewCtx)
  }
  const lines = [...lead, ...((ch && ch.intro) || [])]
  const after = ch ? card : () => results(true)
  if (lines.length) enter('story', { lines, done: after })
  else after()
}

async function resume(save) {
  state = 'loading'
  const ch = await loadChapter(save.chapter)
  if (!ch) {
    // 存档指向的章节没有了（换过版本）：当它不存在
    store.save = null
    store.write()
    state = 'title'
    return ui.show('title')
  }
  await preload(save.archive)
  deaths = save.deaths || 0
  runTime = save.time || 0
  game.load(ch, { save })
  begin(save.visited)
}

// 本章走完：把继承记录交给下一章；没有下一章就是全篇结算
function finishChapter(ev) {
  const carry = game.carry()
  if (!ev.next) {
    // 最后一章可以按结局给一段收尾过场（格式同 intro），放完才进结算页
    const lines = game.ch.placeholder ? null : game.ch.epilogue?.(game, ev.ending)
    if (lines && lines.length) return enter('story', { lines, done: () => results(false, ev.ending) })
    return results(false, ev.ending)
  }
  // 下一章的起点记录现在就写：哪怕那一章的文件还没做出来，以后也能从章节选择带着这身装备进去。
  // 目录里根本没有的章节号不记，免得进度里留下打不开的条目。
  if (chapterInfo(ev.next)) {
    store.unlock(ev.next)
    store.progress.starts[ev.next] = { carry, time: runTime, deaths }
    store.write()
  }
  startChapter(ev.next, carry, game.ch.outro || [])
}

// 结算页。tbc: 后面的章节还没有（或当前是占位章节），显示「未完待续」
async function results(tbc, ending) {
  state = 'loading'
  const ch = game.ch
  tbc = tbc || !!ch.placeholder
  const all = await Promise.all(CHAPTERS.map((c) => loadChapter(c.id)))
  const total = all.reduce((n, c) => n + (c ? Object.keys(c.notes || {}).length : 0), 0)
  if (!tbc) {
    if (ending && !store.progress.endings.includes(ending)) store.progress.endings.push(ending)
    // 结局前的最后一个检查点（店长倒下那一刻）留着：结算页和标题页可以从这里回去看另一个结局
    if (ending && store.save && store.save.chapter === ch.id) store.progress.choice = structuredClone(store.save)
    store.save = null
  }
  store.write()
  ui.hud(false)
  ui.fade('#000', 0)
  enter('results', { time: runTime, deaths, read: game.readCount(), total, ending, tbc, ...(tbc ? null : ch.results?.(game, ending)) })
}

// 交出控制前把镜头、输入和界面归位。章节已经由调用方载入 / 读档。
function begin(seen) {
  game.events.length = 0
  timers.length = 0
  hushVoices()
  camYaw = game.p.yaw
  camPitch = 0
  freeYaw = freePitch = 0
  visited = new Set(seen || [])
  deadT = endT = acc = hitStop = fireBuffer = 0
  for (const k of EDGES) latch[k] = false
  ui.clearSay()
  ui.resetFeedback()
  ui.fade('#000', 0)
  ui.hud(true)
  enter('play')
}

// 切换到游玩或某个覆盖界面；先改状态再处理指针锁，避免被当成玩家按了 Esc
function enter(next, data) {
  state = next
  if (next === 'play') {
    // 刚用鼠标或交互键放下文档；那一下是在操作纸张，不该再落到场景里。
    input.setActive(false)
    input.lookX = input.lookY = 0
    ui.show(null)
    audio.setMuffled(false)
    input.setActive(true)
    input.lock()
  } else {
    acc = fireBuffer = 0
    for (const k of EDGES) latch[k] = false
    input.setActive(false)
    input.unlock()
    audio.setMuffled(next === 'pause' || next === 'dead')
    ui.show(next === 'dead' ? 'death' : next, data)
  }
}

input.onEscape = () => {
  if (state === 'play') enter('pause')
  else if (ui.back) {
    audio.ui('back')
    ui.back()
  }
}
document.addEventListener('pointerlockchange', () => {
  if (input.locked) everLocked = true
  if (!input.locked && state === 'play' && !game.p.dead && !game.ended) enter('pause')
})
// 页面不允许指针锁定（例如被嵌在受限 iframe 里）时，退回到不锁定的鼠标视角
let everLocked = false
document.addEventListener('pointerlockerror', () => { if (!everLocked) input.free = true })
canvas.addEventListener('click', () => {
  audio.resume()
  if (state === 'play' && !input.locked) input.lock()
})

// 过场与标题卡用键盘推进；另外监听秘籍：依次按 w j z n b 切换无敌（不掉血、不耗弹）
let typed = ''
addEventListener('keydown', (e) => {
  if (ui.screen === 'keypad' && ui.padKey && !e.repeat) ui.padKey(e)
  if ((state === 'story' || state === 'card') && !e.repeat && ['Space', 'Enter', st().keys.interact].includes(e.code) && ui.advance) ui.advance()
  if (state !== 'play' || e.repeat) return
  if (e.key.length !== 1) return
  typed = (typed + e.key.toLowerCase()).slice(-5)
  if (typed === 'wjznb') {
    typed = ''
    game.god = !game.god
    audio.beep(true)
    ui.toast(game.god ? '无敌模式　已开启' : '无敌模式　已关闭')
  }
})

function resize() {
  scene.applyQuality(st(), innerWidth, innerHeight)
}
addEventListener('resize', resize)
resize()

// 规则事件 → 通用的声音 / 画面 / 界面反馈；章节专属的台词和演出再交给章节的 view.event
function handle(ev) {
  const p = game.p
  switch (ev.type) {
    case 'note':
      audio.paper()
      enter('note', ev.id)
      break
    case 'pickup':
      audio.pickup()
      ui.toast('获得　' + ev.label)
      break
    case 'scare':
      // 店长第一次进入视野：哪一章都一样
      if (ev.id === 'stalker') {
        audio.sting(1.3)
        scene.flicker(1.2)
        scene.shake(0.1)
      }
      break
    case 'pa': {
      // 章节 pa 表的第四项是 manifest 里的语音 id；没有录音就照旧合成含混人声
      const [n, low, lines, id] = game.ch.pa?.[ev.id] || [ev.n || 10, !!ev.low, ev.lines || [], ev.voice]
      voice(id, { text: lines, style: 'pa', low, babble: n })
      break
    }
    case 'voice':
      voice(ev.id, ev)
      break
    case 'checkpoint':
      checkpoint()
      break
    case 'saved':
      audio.beep(true)
      ui.toast(ev.text || '进度已记录')
      break
    case 'keypad':
      audio.key()
      enter('keypad', ev)
      break
    case 'codeOk':
      audio.beep(true)
      audio.door(false)
      break
    case 'codeWrong':
      audio.beep(false)
      break
    case 'say':
      ui.say(ev.text, ev.who || 'think')
      break
    case 'locked':
      audio.locked()
      ui.say(ev.text, 'think')
      break
    case 'unlock':
      audio.beep(true)
      break
    case 'door':
      audio.door(ev.shutter)
      break
    case 'power':
      audio.powerOn()
      scene.shake(0.09)
      break
    case 'quickTurn':
    case 'kickStart':
      camYaw = ev.yaw
      freeYaw = freePitch = 0
      if (ev.type === 'kickStart') audio.kickStart()
      break
    case 'kick':
      audio.kick(ev)
      scene.kickImpact(ev)
      ui.mark('kick')
      freeze(0.085)
      break
    case 'shot':
      audio.gunshot(p.mag)
      if (WEAPONS[ev.weapon].long) {
        // 长枪：在手枪的声音底下再垫一层更沉的膛响
        audio.tone(95, 0.4, { to: 34, vol: 0.9, rev: 0.5 })
        audio.noise(0.34, { freq: 700, to: 140, vol: 0.5, rev: 0.7 })
      }
      scene.muzzle(ev.hit, ev.hits)
      if (ev.hit && Number.isFinite(ev.hit.t)) audio.impact(KINDS[ev.hit.kind]?.blood ? 'hollow' : ev.hit.kind, ev.hit.zone, ev.hit.x, ev.hit.z)
      break
    case 'weapon':
      audio.reload(1)
      break
    case 'shatter':
      scene.shatter(ev)
      audio.shatter(ev.x, ev.z)
      freeze(0.075)
      break
    case 'drop':
      audio.tone(1500, 0.14, { type: 'triangle', vol: 0.05, rev: 0.5 })
      break
    case 'dry':
      audio.dry()
      ui.dry(ev.reserve > 0 ? binding('reload') + '　换弹' : '没有备用弹')
      break
    case 'reload':
      audio.reload(ev.phase)
      break
    case 'healStart':
      audio.heal(false)
      break
    case 'healed':
      audio.heal(true)
      break
    case 'hurt':
      audio.hurt()
      scene.shake(0.14)
      break
    case 'death':
      deaths++
      deathStreak++
      deathKind = ev.kind
      audio.sting(1)
      ui.clearSay()
      ui.hud(false)
      break
    case 'step':
      audio.step(ev.run, ev.floor === 'carpet')
      break
    case 'rise': {
      const e = game.enemy(ev.id)
      if (e) audio.groan(e.x, e.z, false)
      break
    }
    case 'groan':
      audio.groan(ev.x, ev.z, false)
      break
    case 'windup':
      audio.groan(ev.x, ev.z, true)
      break
    case 'creak':
      audio.creak(ev.x, ev.z, ev.soft)
      break
    case 'grab':
      audio.creak(ev.x, ev.z, false)
      audio.sting(0.8)
      scene.shake(0.12)
      break
    case 'stalkerWake':
      audio.tone(55, 2.5, { to: 33, type: 'sawtooth', cut: 300, vol: 0.4, rev: 0.8, attack: 0.6 })
      break
    case 'stalkerStep':
      audio.stalkerStep(ev.x, ev.z)
      scene.shake(Math.max(0, 0.05 - ev.d * 0.004))
      break
    case 'stalkerSwing':
      audio.noise(0.3, { type: 'bandpass', freq: 500, to: 1800, q: 1.5, vol: 0.3, attack: 0.12 })
      break
    case 'stalkerStagger':
      audio.tone(200, 0.5, { to: 70, type: 'sawtooth', cut: 800, vol: 0.2, rev: 0.6 })
      scene.shake(0.06)
      break
    case 'hit': {
      const zone = ev.bodyZone || ev.zone
      ui.mark(zone)
      freeze(zone === 'head' ? 0.065 : zone === 'leg' ? 0.045 : 0.03)
      break
    }
    case 'nearMiss':
      audio.nearMiss(ev.x, ev.z)
      break
    case 'holdCatch':
      audio.tone(180, 0.15, { to: 64, type: 'triangle', vol: 0.3 })
      break
    case 'lamp':
      audio.noise(0.025, { type: 'bandpass', freq: ev.on ? 2600 : 1800, q: 4, vol: 0.22 })
      break
    case 'chapterEnd':
      endT = 0.001
      endEv = ev
      ui.fade(game.ch.endFade || '#000', 1)
      ui.clearSay()
      ui.hud(false)
      break
  }
  game.ch.view?.event?.(ev, viewCtx)
}

function drainEvents() {
  for (const ev of game.events.splice(0)) handle(ev)
}

// 身边正在进行（或可以继续）的按住类装置，给 HUD 画进度条
function activeHold() {
  const p = game.p
  for (const t of game.steppers) {
    const def = game.device(t)
    if (!def.hold || !def.hold.active(game, t)) continue
    if (game.holding === t.id || Math.hypot(p.x - t.x, p.z - t.z) < (def.hold.radius || 2)) {
      return { v: game.holds[t.id]?.v || 0, steps: def.hold.steps, text: def.hold.text, unit: def.hold.unit }
    }
  }
  return null
}

// 章节自己的 HUD 提示条（顶层的广播指令）：{ text, v 进度 0..1, kind 样式 }；文字里的 {动作名} 换成当前键位
function chapterNotice() {
  const n = !game.p.dead && !game.ended && game.ch.hud?.(game)
  return n ? { ...n, text: n.text.replace(/\{(\w+)\}/g, (m, action) => st().keys[action] ? binding(action) : m) } : null
}

function frame(now) {
  requestAnimationFrame(frame)
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  const inp = input.frame()
  const p = game.p
  let playing = state === 'play' && (input.locked || input.free)
  if (playing && !p.dead && !game.ended && (inp.archivePressed || inp.mapPressed)) {
    if (inp.archivePressed) enter('inventory')
    else enter('map', { visited })
    playing = false
  }
  let worldDt = 0

  if (playing) {
    // 顿帧只截走世界时间。准星、输入锁存和声音仍按真实帧推进，不在恢复时补跑这几步。
    const held = Math.min(hitStop, dt)
    hitStop -= held
    worldDt = dt - held
    if (!p.dead && !game.ended) {
      const k = 0.0022 * st().sens * (1 - p.aim * 0.45)
      const dy = inp.lookY * k * (st().invertY ? -1 : 1)
      if (inp.freeLook && p.aim < 0.3) {
        // 自由视角：只转镜头不转身，可以边往前走边回头盯着模特
        freeYaw = Math.max(-Math.PI, Math.min(Math.PI, freeYaw - inp.lookX * k))
        freePitch = Math.max(-0.9, Math.min(0.9, freePitch - dy))
      } else {
        camYaw -= inp.lookX * k
        camPitch = Math.max(-1.05, Math.min(1.05, camPitch - dy))
        const back = Math.exp(-dt * 12)
        freeYaw *= back
        freePitch *= back
        if (Math.abs(freeYaw) < 0.002) freeYaw = 0
      }
      runTime += dt
      visited.add(game.roomAt(p.x, p.z))
      if (!inp.aim || p.reload > 0 || p.heal > 0 || p.kick > 0) fireBuffer = 0
      else if (inp.fire) fireBuffer = 0.14
    }
    p.yaw = camYaw
    p.pitch = camPitch
    for (const k of EDGES) latch[k] = latch[k] || inp[k]
    acc = Math.min(acc + worldDt, 0.1)
    while (acc >= CFG.DT) {
      if (fireBuffer > 0 && p.aim >= 0.7 && p.fireCd <= 0) {
        game.shoot(...scene.aimRay())
        fireBuffer = 0
      }
      fireBuffer = Math.max(0, fireBuffer - CFG.DT)
      // ex / ez：镜头在肩后的实际位置（上一帧），模特的「被看着」按画面里拍得到的范围补算
      const view = { fx: -Math.sin(camYaw + freeYaw), fz: -Math.cos(camYaw + freeYaw), cos: 0.62, ex: scene.camera.position.x, ez: scene.camera.position.z }
      game.step(CFG.DT, { ...inp, ...latch }, view)
      for (const k of EDGES) latch[k] = false
      acc -= CFG.DT
      drainEvents()
      if (state !== 'play') {
        acc = 0
        break
      }
      // 慢帧的剩余预算也含命中停顿，不能清空它后再扣一次完整顿帧。
      if (hitStop > 0) {
        const rest = Math.min(acc, hitStop)
        acc -= rest
        hitStop -= rest
        worldDt = Math.max(0, worldDt - rest)
        if (hitStop > 0) break
      }
    }
    for (let i = timers.length - 1; i >= 0; i--) {
      if ((timers[i].t -= dt) <= 0) timers.splice(i, 1)[0].fn()
    }
    if (p.dead && state === 'play') {
      deadT += dt
      if (deadT > 2.4) enter('dead', deathKind)
    }
    if (endT > 0 && state === 'play') {
      endT += dt
      if (endT > 2.6) {
        endT = 0
        finishChapter(endEv)
      }
    }
  }

  const title = state === 'boot' || state === 'title'
  scene.update(title ? dt : worldDt, st(), { yaw: camYaw, pitch: title ? 0 : camPitch, freeYaw, freePitch }, title ? first.titleView : null)
  scene.render()

  const room = game.room(game.roomAt(p.x, p.z))
  audio.listener(p.x, p.z, camYaw + freeYaw)
  audio.update(dt, {
    active: state === 'play', fear: scene.fear, hp: p.hp, power: game.power, tired: p.tired > 0,
    chase: !game.ended && game.enemies.some((e) => KINDS[e.kind].chasing?.(e)),
    quiet: game.sheltered(), safe: !!room?.safe
  })

  if (state === 'play') {
    ui.updateHud({
      hp: p.hp, stamina: p.stamina, bands: p.bands, healKey: binding('heal'), god: game.god,
      weapon: WEAPONS[p.weapon] || null, weapons: game.weaponList().map((id) => WEAPONS[id]), mag: p.mag, reserve: p.reserve,
      objective: game.objective(), chapter: game.ch.kicker ? `${game.ch.kicker} · ${game.ch.title}` : '', mapKey: binding('map'), room: room && !room.outside ? room.name : '', aim: p.aim, aimKind: scene.aimKind, focus: p.aimFocus,
      reload: p.reload, heal: p.heal, reloadKey: binding('reload'), prompt: !p.dead && !game.ended && game.prompt, key: binding('interact'),
      hold: activeHold(), locked: input.locked || input.free, notice: chapterNotice(),
      visited, mapYaw: camYaw + freeYaw, freeYaw, boss: !p.dead && !game.ended ? game.ch.bossBar?.(game) : null
    })
  }
  if (state === 'play' && playing) ui.tick(dt)
}

ui.show('boot')
requestAnimationFrame(frame)

// 调试钩子：dev 模式或 URL 带 ?debug 时暴露，供控制台和无头浏览器截图脚本使用
if ((import.meta.env && import.meta.env.DEV) || new URLSearchParams(location.search).has('debug')) {
  globalThis.__dbg = {
    game, scene, audio, ui, store, input,
    get state() { return state },
    // 直接跳到某章某阶段：没有继承记录，用那一章的默认装备，再由章节的 debug() 把状态摆到那个阶段。
    // 不写存档到本地，免得冲掉正在玩的进度。
    async goto(chapterId = FIRST, stage = 0) {
      const ch = await loadChapter(chapterId)
      if (!ch) return false
      audio.init(st())
      game.load(ch, { carry: ch.loadout || null })
      if (stage) {
        if (ch.debug) ch.debug(game, stage)
        else game.stage = stage
      }
      deaths = runTime = 0
      store.save = { ...game.snapshot(), time: 0, deaths: 0, visited: [] }
      // 脚本调用没有用户手势，拿不到指针锁：直接用不锁定的鼠标视角
      if (!input.locked) input.free = true
      begin([])
      return true
    },
    // 截图时摆镜头：朝向跟着镜头走，直接改 game.p.yaw 会被下一帧覆盖
    look(yaw, pitch = 0) {
      camYaw = yaw
      camPitch = pitch
      freeYaw = freePitch = 0
    }
  }
}
