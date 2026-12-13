// 入口：把规则、渲染、音频、输入与界面接成完整流程。
// 启动页 → 标题 → 开场 → 游玩（暂停 / 坠落重生）→ 结尾演出 → 结算。
import './style.css'
import { buildLevel, zoneAt } from './level.js'
import { Sim, PHYS } from './physics.js'
import { World, PAL } from './world.js'
import { GameAudio } from './audio.js'
import { Store, keyName } from './store.js'
import { Input } from './input.js'
import { UI } from './ui.js'

const INTRO = [
  '……信号恢复。第 7 号信使，听得见吗？',
  '这里是深井广播。你在井底睡了三百年。',
  '你的背包里还有一封没送到的信。收件地址：天空。',
  '那就往上吧。一直往上。'
]
const ZONE_LINES = [
  [],
  ['锅炉廊。机器还在转，只是没人看着了。', '踩稳那些会动的东西。'],
  ['霓虹街。招牌还亮着，像在等谁回家。', '小心红色的光。'],
  ['井口到了。外面起风了——', '听见哨音就站稳，别在风里起跳。'],
  ['……你看见了吗？云的上面。', '三百年来，第一次有人来送信。']
]
const CP_LINES = {
  1: ['检查点会记住你。掉下去也没关系，我在这儿接着。'],
  6: ['上面的人以前管这里叫「家」。'],
  11: ['你比上一个信使爬得高了。别问上一个是谁。'],
  15: ['就快到了。信还在吧？']
}

const canvas = document.getElementById('game')
const store = new Store()
const level = buildLevel()
const sim = new Sim(level)
const world = new World(sim)
const audio = new GameAudio()
const input = new Input(canvas, store)
const debugCp = Number(new URLSearchParams(location.search).get('cp')) || 0

let state = 'boot'
let prevState = 'play'
let stateT = 0
let acc = 0
let hintT = 0
let pendJump = false
let pendSlide = false
let run = { time: 0, falls: 0, orbs: 0, zone: 0, hints: new Set() }
const fade = { a: 1, target: 1, speed: 1, color: '#000' }
const ZERO = { mx: 0, mz: 0, sprint: false, jumpPressed: false, jumpHeld: false, slidePressed: false, slideHeld: false }
const stepInp = { ...ZERO }

const kbd = (action) => {
  if (input.touch) return { jump: '<kbd>跳</kbd>', slide: '<kbd>滑</kbd>', sprint: '<kbd>推满摇杆</kbd>', forward: '<kbd>摇杆向前</kbd>' }[action] || ''
  return `<kbd>${keyName(store.settings.keys[action])}</kbd>`
}
const HINTS = {
  0: () => input.touch ? '左侧摇杆移动 · 右侧拖动视角 · <kbd>跳</kbd> 起跳' : `${kbd('forward')}${kbd('left')}${kbd('back')}${kbd('right')} 移动 · 鼠标转动视角 · ${kbd('jump')} 跳跃`,
  1: () => `长按 ${kbd('jump')} 跳得更高，轻点则是小跳`,
  2: () => `按住 ${kbd('sprint')} 疾跑，助跑能跳得更远`,
  3: () => '够不到的高台：贴着边缘跳，会自动攀上去',
  5: () => '绿色弹板会把你弹上高处，空中仍可调整方向',
  7: () => '升降台：等它降下来再踏上去',
  8: () => '移动平台：看准节奏再起跳',
  9: () => '黄色裂纹板踩上去就会塌，别停留',
  10: () => `疾跑中按 ${kbd('slide')}${input.touch ? '' : ' 或鼠标右键'} 滑铲，钻过高处的射线；低处的要跳过去`,
  13: () => `斜着跳向条纹墙面，按住 ${kbd('forward')} 蹬墙跑；${kbd('jump')} 蹬离`,
  14: () => '旋臂会把你扫下去——跳过它',
  17: () => `蹬墙跑途中按 ${kbd('jump')}，跳到对面的墙继续跑`,
  24: () => '听见哨音：阵风将至。等风停再跳，或者顺着风跳',
  29: () => '最后一块弹板：穿过云层'
}

const ui = new UI(document.getElementById('ui'), store, input, {
  sound: (t) => audio.ui(t),
  boot() {
    audio.init(store.settings)
    audio.resume()
    audio.ui('start')
    goTitle()
  },
  start: (cont) => startRun(cont),
  resume: () => resume(),
  restartCp() {
    resume()
    onDeath('reset')
  },
  toTitle: () => goTitle(),
  changed(key) {
    audio.setVolumes(store.settings)
    if (['quality', 'scale', 'bloom', 'all'].includes(key)) resize()
  }
})

world.initRenderer(canvas)
world.onThunder = () => {
  audio.thunder()
  world.shake(0.07)
}
ui.setupMeter(level)

function resize() {
  world.applyQuality(store.settings, innerWidth, innerHeight)
}
addEventListener('resize', resize)
resize()

function setFade(target, speed, color) {
  fade.target = target
  fade.speed = speed
  if (color) fade.color = color
}

function goTitle() {
  state = 'title'
  stateT = 0
  ui.hud(false)
  ui.clearSay()
  ui.hint(null)
  ui.show('title')
  input.setActive(false)
  input.unlock()
  audio.setZone(0, true)
  audio.setMuffled(false)
  fade.a = 1
  setFade(0, 0.8, '#000')
}

function startRun(cont) {
  const p = cont ? store.progress : null
  sim.reset(p ? p.cp : debugCp, p ? p.orbs : [])
  run = { time: p ? p.time : 0, falls: p ? p.falls : 0, orbs: p ? p.orbs.length : 0, zone: level.checkpoints[sim.cp].zone, hints: new Set() }
  if (!cont) {
    store.progress = null
    store.save()
  }
  world.resetCheckpoints(sim.cp)
  audio.resume()
  audio.setZone(run.zone, true)
  audio.setMuffled(false)
  ui.show(null)
  ui.hud(true)
  ui.clearSay()
  ui.hint(null)
  input.setActive(true)
  input.lock()
  fade.a = 1
  setFade(0, 0.55, '#000')
  stateT = 0
  acc = 0
  const zn = level.zones[run.zone]
  if (sim.cp === 0) {
    state = 'intro'
    sim.p.pitch = 1.15
    ui.card('深井', '第一章')
    ui.say(INTRO)
  } else {
    state = 'play'
    ui.card(zn.name, `第 ${zn.id + 1} 层 · ${zn.en}`)
  }
}

function pause() {
  if (state !== 'play' && state !== 'intro') return
  prevState = state
  state = 'pause'
  ui.show('pause')
  input.setActive(false)
  input.unlock()
  audio.setMuffled(true)
}

function resume() {
  if (state !== 'pause') return
  state = prevState
  ui.show(null)
  input.setActive(true)
  input.lock()
  audio.setMuffled(false)
}

function saveProgress() {
  const orbs = []
  sim.orbs.forEach((o, i) => o.taken && orbs.push(i))
  store.progress = { cp: sim.cp, time: run.time, falls: run.falls, orbs }
  store.save()
}

function enterZone(z) {
  run.zone = z
  const zn = level.zones[z]
  ui.card(zn.name, `第 ${z + 1} 层 · ${zn.en}`)
  ui.say(ZONE_LINES[z])
  audio.setZone(z)
  audio.zoneEnter()
}

function onDeath(cause) {
  if (state !== 'play') return
  state = 'dead'
  stateT = 0
  sim.p.dead = true
  if (cause !== 'reset') {
    run.falls++
    audio.death(cause)
    world.shake(cause === 'laser' ? 0.35 : 0.12)
  }
  setFade(1, cause === 'laser' ? 6 : 3.2, cause === 'laser' ? '#3a0412' : '#000')
}

function onGoal() {
  state = 'ending'
  stateT = 0
  input.setActive(false)
  input.unlock()
  ui.hint(null)
  ui.clearSay()
  ui.say(['信已送达。', '谢谢你，信使。'])
  audio.setZone(4)
  audio.goal()
  const g = level.goal
  world.burst(g.x, g.top + 1, g.z, 80, '#ffe9b0', 7, 1.4)
}

function finish() {
  const total = sim.orbs.length
  const t = run.time
  let rank = t < 330 && run.falls <= 3 ? 'S' : t < 480 ? 'A' : t < 720 ? 'B' : 'C'
  if (rank === 'A' && run.falls === 0) rank = 'S'
  const newBest = !store.best || t < store.best.time
  if (newBest) store.best = { time: t, falls: run.falls, orbs: run.orbs, orbTotal: total, rank }
  store.progress = null
  store.save()
  state = 'results'
  ui.hud(false)
  ui.show('results', { time: t, falls: run.falls, orbs: run.orbs, orbTotal: total, rank, newBest, height: level.height })
}

function handleEvents() {
  const p = sim.p
  for (const e of sim.events) {
    switch (e.type) {
      case 'jump': audio.jump(); break
      case 'walljump': audio.walljump(); world.fovKick += 3; break
      case 'step': audio.footstep(e.kind, e.zone, e.speed); break
      case 'slide': audio.slide(); break
      case 'wallrun': audio.wallrun(); break
      case 'mantle': audio.mantle(); world.landDip(5); break
      case 'land':
        audio.land(e.impact)
        world.landDip(e.impact)
        if (e.impact > 10) {
          world.shake(Math.min(0.2, e.impact * 0.008))
          world.burst(p.x, p.y + 0.05, p.z, 12, PAL[e.zone].trim, 2.6, 0.35)
        }
        break
      case 'pad':
        audio.pad()
        world.fovKick += 13
        world.shake(0.06)
        world.burst(p.x, p.y + 0.1, p.z, 26, '#b6ff4a', 4.5, 1.3)
        break
      case 'orb':
        run.orbs++
        audio.orb()
        world.burst(e.x, e.y, e.z, 12, '#ffe08a', 3)
        break
      case 'checkpoint':
        world.activateCheckpoint(e.id)
        audio.checkpoint()
        ui.toast('检查点已记录')
        saveProgress()
        if (CP_LINES[e.id]) ui.say(CP_LINES[e.id])
        break
      case 'crumble': audio.crumble(); break
      case 'crumbleFall': audio.crumbleFall(); break
      case 'sweeper': audio.sweeper(); world.shake(0.3); break
      case 'wind': audio.gust(e.state); break
      case 'death': onDeath(e.cause); break
      case 'goal': onGoal(); break
    }
  }
  sim.events.length = 0
}

input.onPause = () => {
  if (state === 'play' || state === 'intro') pause()
  else if (ui.screen && ui.back) {
    audio.ui('back')
    ui.back()
  }
}
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement && !input.touch && (state === 'play' || state === 'intro')) pause()
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause()
})
canvas.addEventListener('click', () => {
  if (state === 'play' || state === 'intro') input.lock()
})

const smooth = (k) => {
  const x = Math.max(0, Math.min(1, k))
  return x * x * (3 - 2 * x)
}
const view = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, fov: 75 }
let endCam = null
let last = performance.now()

function frame(now) {
  requestAnimationFrame(frame)
  const dt = Math.min(0.05, (now - last) / 1000)
  last = now
  const st = store.settings
  const inp = input.frame()
  const p = sim.p
  let useView = null
  let simDt = dt

  if (state === 'boot' || state === 'title' || state === 'results') {
    // 标题背景：在井底缓慢环绕仰望
    stateT += dt
    const a = now * 0.00004
    const ty = state === 'results' ? level.goal.top + 6 : 4 + Math.sin(now * 0.0002)
    const r = state === 'results' ? 30 : 9
    view.x = Math.cos(a) * r
    view.z = Math.sin(a) * r
    view.y = ty
    const dx = Math.cos(a + 1.2) * (r + 5) - view.x
    const dz = Math.sin(a + 1.2) * (r + 5) - view.z
    view.yaw = Math.atan2(-dx, -dz)
    view.pitch = state === 'results' ? 0.05 : 0.5
    view.roll = 0
    view.fov = 70
    useView = view
  } else if (state === 'pause') {
    simDt = 0
  } else {
    stateT += dt
    const playing = state === 'play'
    if ((playing || state === 'intro') && input.locked) {
      const k = 0.0022 * st.sens
      p.yaw -= inp.lookX * k
      if (playing) p.pitch = Math.max(-1.5, Math.min(1.5, p.pitch - inp.lookY * k * (st.invertY ? -1 : 1)))
    }
    if (state === 'intro') {
      p.pitch = 1.15 * (1 - smooth(stateT / 4.2))
      if (stateT > 4.4 || (stateT > 0.6 && (inp.jumpPressed || inp.mz !== 0 || inp.mx !== 0))) {
        state = 'play'
        p.pitch *= 0.999
      }
    }
    if (playing) {
      run.time += dt
      pendJump ||= inp.jumpPressed
      pendSlide ||= inp.slidePressed
      if (inp.resetPressed) onDeath('reset')
    }
    const src = state === 'play' ? inp : ZERO
    Object.assign(stepInp, ZERO, { mx: src.mx, mz: src.mz, sprint: src.sprint, jumpHeld: src.jumpHeld, slideHeld: src.slideHeld })
    acc += dt
    while (acc >= PHYS.DT) {
      stepInp.jumpPressed = pendJump && state === 'play'
      stepInp.slidePressed = pendSlide && state === 'play'
      pendJump = pendSlide = false
      sim.step(PHYS.DT, stepInp)
      acc -= PHYS.DT
      if (sim.events.length) handleEvents()
    }

    if (state === 'play') {
      const g = p.ground
      if (g && g.side !== undefined) {
        if (g.zone > run.zone) enterZone(g.zone)
        if (HINTS[g.side] && !run.hints.has(g.side)) {
          run.hints.add(g.side)
          ui.hint(HINTS[g.side]())
          hintT = 8
        }
      }
      hintT -= dt
      if (hintT <= 0) ui.hint(null)
    } else if (state === 'dead' && stateT > 0.5 && fade.a > 0.96) {
      sim.respawn()
      state = 'play'
      audio.respawn()
      audio.setZone(level.checkpoints[sim.cp].zone)
      setFade(0, 2.6)
      pendJump = pendSlide = false
    } else if (state === 'ending') {
      // 结尾演出：镜头缓缓升起，转向日出，白场收束
      if (!endCam) endCam = { x: p.x, y: p.y + PHYS.EYE, z: p.z, yaw: p.yaw, pitch: p.pitch }
      const t = stateT
      const dy = ((0.62 - endCam.yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI
      const k = smooth(t / 5)
      view.x = endCam.x
      view.z = endCam.z
      view.y = endCam.y + t * t * 0.22
      view.yaw = endCam.yaw + dy * k
      view.pitch = endCam.pitch + (0.12 - endCam.pitch) * k
      view.roll = 0
      view.fov = 62
      useView = view
      if (t > 4.6) setFade(1, 0.45, '#fff6e4')
      if (t > 7.6) {
        endCam = null
        finish()
        setFade(0, 0.7)
      }
    }
  }

  world.update(simDt, st, useView)
  world.render(st)

  fade.a += Math.sign(fade.target - fade.a) * Math.min(Math.abs(fade.target - fade.a), fade.speed * dt)
  ui.fade(fade.color, fade.a)
  ui.tick(dt)

  const inGame = state === 'play' || state === 'intro' || state === 'dead'
  if (inGame || state === 'pause') {
    const w = sim.wind
    const fx = -Math.sin(p.yaw)
    const fz = -Math.cos(p.yaw)
    ui.updateHud({
      zoneName: level.zones[zoneAt(level, p.y)].name, y: p.y, height: level.height,
      cpY: level.checkpoints[sim.cp].y, time: run.time, falls: run.falls,
      orbs: run.orbs, orbTotal: sim.orbs.length, speed: p.speed,
      wind: w.state, windAngle: Math.atan2(w.dx * -fz + w.dz * fx, w.dx * fx + w.dz * fz),
      locked: input.locked || state === 'pause'
    })
  }
  const lineK = st.speedLines && state === 'play'
    ? Math.min(1, Math.max(0, (p.speed - 8.8) / 4) + Math.max(0, (-p.vy - 12) / 20) + world.fovKick / 14)
    : 0
  ui.speedLines(lineK, innerWidth, innerHeight)

  audio.update(dt, {
    active: inGame, h01: Math.max(0, Math.min(1, p.y / level.height)), speed: inGame ? p.speed : 0, vy: p.vy,
    zone: run.zone, wallrun: inGame && !!p.wall, sliding: inGame && p.sliding && !!p.ground, wind: w0()
  })
}

function w0() {
  return state === 'play' || state === 'dead' ? sim.wind.s : 0
}

ui.show('boot')
requestAnimationFrame(frame)
if (import.meta.env && import.meta.env.DEV) globalThis.__game = { sim, world, store, level, audio }
