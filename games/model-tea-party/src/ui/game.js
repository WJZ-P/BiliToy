// Game controller: owns the DOM layers, input, settings and saves, and drives the
// VM (engine/vm.js) one event at a time.

import { h, frame } from './dom.js'
import { StageView } from './stage.js'
import { TextBox } from './textbox.js'
import { AudioManager } from './audio.js'
import { displayName, hasFile } from './media.js'
import * as screens from './screens.js'
import { Runner, createState } from '../engine/vm.js'
import { createSave, restoreSave, SaveStore, GlobalStore, loadSettings, saveSettings, browserStorage } from '../engine/save.js'
import { REGISTRY, CHARACTERS, ENDINGS, bgmPath } from '../assets.js'
import { START_SCENE, STORAGE_PREFIX, SAVE_SLOTS, DEFAULT_SETTINGS, TITLE_BGM } from '../config.js'

const BACKLOG_MAX = 300
const SKIP_LINE_MS = 45
const TEXT_CPS = [10, 15, 20, 26, 33, 42, 55, 72, 100, Infinity]
const AUTO_BASE = [3400, 3000, 2600, 2200, 1800, 1500, 1200, 950, 700, 450]

export class Game {
  constructor(stageEl, project) {
    this.stageEl = stageEl
    this.project = project
    this.storage = browserStorage()
    this.saves = new SaveStore(this.storage, STORAGE_PREFIX, SAVE_SLOTS)
    this.global = new GlobalStore(this.storage, STORAGE_PREFIX)
    this.settings = loadSettings(this.storage, STORAGE_PREFIX, DEFAULT_SETTINGS)
    this.audio = new AudioManager()

    this.view = new StageView(stageEl)
    this.gameUi = h('div', { class: 'game-ui' })
    this.textbox = new TextBox(this.gameUi)
    this.quick = screens.quickMenu(this)
    this.gameUi.append(this.quick.el)
    this.overlayLayer = h('div', { class: 'overlay-layer' })
    this.titleLayer = h('div', { class: 'title-layer' })
    this.menuLayer = h('div', { class: 'menu-layer' })
    this.modalLayer = h('div', { class: 'modal-layer' })
    this.toastLayer = h('div', { class: 'toast-layer' })
    stageEl.append(this.gameUi, this.overlayLayer, this.titleLayer, this.menuLayer, this.modalLayer, this.toastLayer)

    this.mode = 'title' // 'title' | 'game' | 'ending'
    this.session = null
    this.runner = null
    this.backlog = []
    this.lastLine = null
    this.auto = false
    this.skipOn = false
    this.ctrlHeld = false
    this.uiHidden = false
    this.advanceReq = false
    this.menu = null
    this.modal = null
    this.choiceKeys = null

    this.applySettings()
    this.bindInput()
    window.addEventListener('pagehide', () => this.global.flush())
  }

  // ------------------------------------------------------------------ setup
  applySettings() {
    this.audio.setVolumes(this.settings.bgmVolume / 100, this.settings.sfxVolume / 100)
  }

  updateSettings(patch) {
    Object.assign(this.settings, patch)
    saveSettings(this.storage, STORAGE_PREFIX, this.settings)
    this.applySettings()
  }

  textCps() {
    return TEXT_CPS[Math.max(1, Math.min(10, this.settings.textSpeed)) - 1]
  }

  autoDelay(text) {
    const v = Math.max(1, Math.min(10, this.settings.autoSpeed))
    return AUTO_BASE[v - 1] + Array.from(text).length * (66 - v * 5)
  }

  bindInput() {
    const stage = this.stageEl
    stage.addEventListener('click', (e) => {
      if (this.menu || this.modal || (this.mode !== 'game' && this.mode !== 'ending')) return
      if (e.target.closest('button, input, .quickmenu, .choice-layer, .free-layer')) return
      if (this.uiHidden) return this.setUiHidden(false)
      this.advanceReq = true
    })
    stage.addEventListener('contextmenu', (e) => {
      e.preventDefault()
      if (this.modal) return this.modal.cancel()
      if (this.menu) return this.closeMenu()
      if (this.mode === 'game') this.setUiHidden(!this.uiHidden)
    })
    stage.addEventListener(
      'wheel',
      (e) => {
        if (this.mode !== 'game' || this.menu || this.modal || this.uiHidden) return
        if (e.deltaY < 0) this.openBacklog()
        else if (e.deltaY > 0) this.advanceReq = true
      },
      { passive: true }
    )
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Control') this.ctrlHeld = true
      if (e.target instanceof HTMLInputElement && e.key !== 'Escape') return
      if (e.key === 'Escape') {
        if (this.modal) this.modal.cancel()
        else if (this.menu) this.closeMenu()
        return
      }
      if (this.menu || this.modal) return
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault()
        if (this.mode !== 'game' && this.mode !== 'ending') return
        if (this.uiHidden) this.setUiHidden(false)
        else this.advanceReq = true
      } else if (/^[1-9]$/.test(e.key) && this.choiceKeys) {
        this.choiceKeys(Number(e.key) - 1)
      }
    })
    window.addEventListener('keyup', (e) => {
      if (e.key === 'Control') this.ctrlHeld = false
    })
    window.addEventListener('blur', () => (this.ctrlHeld = false))
  }

  // ------------------------------------------------------------------ state helpers
  paused() {
    return !!this.menu || !!this.modal || this.uiHidden || document.hidden
  }

  // Skip for transitions / waits (no read-check possible there).
  skipping() {
    return (this.skipOn || this.ctrlHeld) && !this.paused()
  }

  // Skip for a line: honours "read text only"; reaching unread text ends 快进.
  skippingLine(key) {
    if (!(this.skipOn || this.ctrlHeld)) return false
    if (this.settings.skipMode === 'all' || this.global.read.has(key)) return true
    if (this.skipOn) this.setSkip(false)
    return false
  }

  setAuto(on) {
    this.auto = on
    if (on) this.skipOn = false
    this.quick.update()
  }

  setSkip(on) {
    this.skipOn = on
    if (on) this.auto = false
    this.quick.update()
  }

  setUiHidden(on) {
    this.uiHidden = on
    this.stageEl.classList.toggle('ui-hidden', on)
  }

  sfx(id) {
    this.audio.sfx(id)
  }

  toast(text) {
    const el = h('div', { class: 'toast', text })
    this.toastLayer.append(el)
    setTimeout(() => el.classList.add('out'), 1900)
    setTimeout(() => el.remove(), 2400)
  }

  // ------------------------------------------------------------------ menus & modals
  openMenu(el, onClose) {
    this.closeMenu()
    this.menu = { el, onClose }
    this.menuLayer.append(el)
    this.ctrlHeld = false
  }

  closeMenu() {
    if (!this.menu) return
    const { el, onClose } = this.menu
    this.menu = null
    el.classList.add('out')
    setTimeout(() => el.remove(), 220)
    onClose?.()
  }

  // Shows a modal built by `build(resolve)`; resolves with the value given, or `cancelValue`.
  showModal(build, cancelValue = null) {
    return new Promise((resolve) => {
      let el
      const done = (v) => {
        if (this.modal?.el !== el) return
        this.modal = null
        el.classList.add('out')
        setTimeout(() => el.remove(), 200)
        resolve(v)
      }
      el = build(done)
      this.modal = { el, cancel: () => done(cancelValue) }
      this.modalLayer.append(el)
      el.querySelector('input')?.focus()
    })
  }

  confirm(text, okLabel = '确定') {
    return this.showModal((done) => screens.confirmDialog(text, okLabel, done), false)
  }

  openBacklog() {
    this.openMenu(screens.backlogMenu(this))
  }

  // ------------------------------------------------------------------ title / sessions
  showTitle() {
    this.session = null
    this.mode = 'title'
    this.closeMenu()
    this.runner = null
    this.setAuto(false)
    this.setSkip(false)
    this.setUiHidden(false)
    this.overlayLayer.replaceChildren()
    this.stageEl.classList.remove('in-game')
    this.view.clear()
    this.titleLayer.replaceChildren(screens.titleScreen(this))
    this.titleLayer.classList.remove('hidden')
    const bgm = TITLE_BGM.find((id) => REGISTRY.bgm[id] && hasFile(bgmPath(id)))
    if (bgm) this.audio.playBgm(bgm)
    else this.audio.stopBgm()
  }

  async newGame() {
    const name = await this.showModal((done) => screens.nameDialog(done))
    if (name == null) return
    this.startSession(createState(REGISTRY, name), START_SCENE)
  }

  async continueGame() {
    const latest = this.saves.latest()
    if (latest) this.loadSave(latest.save)
  }

  loadSave(save) {
    const res = restoreSave(save, this.project, REGISTRY)
    if (!res.ok) {
      this.toast(res.error)
      return false
    }
    this.startSession(res.state, null)
    this.toast('读取完成')
    return true
  }

  startSession(state, startScene) {
    const session = {}
    this.session = session
    this.closeMenu()
    this.overlayLayer.replaceChildren()
    this.runner = new Runner(this.project, REGISTRY, state)
    if (startScene) this.runner.start(startScene)
    this.backlog = []
    this.lastLine = null
    this.advanceReq = false
    this.setAuto(false)
    this.setSkip(false)
    this.setUiHidden(false)
    this.mode = 'game'
    this.titleLayer.classList.add('hidden')
    this.stageEl.classList.add('in-game')
    this.textbox.clear()
    this.view.clear()
    this.view.sync(state.stage, { instant: true })
    this.audio.sync(state.stage.bgm)
    this.play(session)
  }

  async returnToTitle() {
    if (this.mode === 'game' && !(await this.confirm('回到标题画面吗？\n未保存的进度将会丢失。', '回到标题'))) return
    this.showTitle()
  }

  // ------------------------------------------------------------------ saves
  snippet() {
    const ins = this.runner?.current
    if (ins?.op === 'choice') return `【选项】${ins.options.map((o) => o.text).join(' / ')}`
    if (ins?.op === 'free') return '【自由行动】' + ins.options.map((o) => o.place).join(' / ')
    const l = this.lastLine
    if (!l) return ''
    return (l.name ? `${l.name}：` : '') + l.text
  }

  canSave() {
    return this.mode === 'game' && !!this.runner
  }

  saveTo(slot) {
    if (!this.canSave()) return false
    const ok = this.saves.write(slot, createSave(this.runner.state, { snippet: this.snippet() }))
    if (!ok) this.toast('保存失败：浏览器存储空间不足或不可用')
    return ok
  }

  quickSave() {
    if (this.saveTo('quick')) this.toast('已快速存档')
  }

  async quickLoad() {
    const s = this.saves.read('quick')
    if (!s) return this.toast('还没有快速存档')
    this.loadSave(s)
  }

  autosave() {
    this.saves.write('auto', createSave(this.runner.state, { snippet: this.lastLine ? this.snippet() : '（场景开始）' }))
  }

  // ------------------------------------------------------------------ main loop
  async play(session) {
    try {
      while (this.session === session) {
        const ev = this.runner.next()
        await this.handle(ev, session)
      }
    } catch (e) {
      console.error(e)
      if (this.session === session) {
        this.toast('剧本运行出错：' + e.message)
        this.showTitle()
      }
    }
  }

  async handle(ev, session) {
    const st = this.runner.state
    switch (ev.type) {
      case 'scene':
        this.autosave()
        break
      case 'stage': {
        if (ev.op === 'cg' && ev.id) this.global.mark('cgs', ev.id)
        const done = this.view.sync(st.stage, { fast: ev.fast, instant: this.skipping() })
        if (ev.op === 'bg' || ev.op === 'cg') await done
        break
      }
      case 'bgm':
        this.audio.playBgm(ev.id)
        break
      case 'sfx':
        if (!this.skipping()) this.audio.sfx(ev.id)
        break
      case 'shake':
        if (!this.skipping()) {
          this.view.shake(ev.ms)
          await this.sleep(Math.min(ev.ms, 350), session)
        }
        break
      case 'wait':
        await this.sleep(ev.ms, session, { skippable: true })
        break
      case 'sticker':
        this.global.mark('stickers', `${ev.who}/${ev.expr}`)
        this.view.sticker(ev.who, ev.expr, ev.caption, { fast: this.skipping() })
        break
      case 'title':
        await this.chapterCard(ev.text, session)
        break
      case 'say':
        await this.say(ev, session)
        break
      case 'choice':
        await this.choice(ev, session)
        break
      case 'free':
        await this.free(ev, session)
        break
      case 'end':
        await this.ending(ev.id, session)
        break
      case 'eof':
        this.toast(`剧本在 ${ev.scene} 的结尾中断了（缺少 @jump 或 @end）`)
        this.showTitle()
        break
    }
  }

  // Waits `ms` of unpaused time. Ends early when skipping, or on click if skippable.
  async sleep(ms, session, { skippable = false } = {}) {
    if (skippable) this.advanceReq = false
    let t = 0
    let last = performance.now()
    while (t < ms) {
      await frame()
      if (this.session !== session) return
      const now = performance.now()
      const dt = now - last
      last = now
      if (this.paused()) continue
      if (this.skipping()) return
      if (skippable && this.advanceReq) {
        this.advanceReq = false
        return
      }
      t += dt
    }
  }

  pushLog(entry) {
    this.backlog.push(entry)
    if (this.backlog.length > BACKLOG_MAX) this.backlog.shift()
  }

  async say(ev, session) {
    const st = this.runner.state
    if (ev.stageChanged) this.view.sync(st.stage, { instant: this.skipping() })
    this.view.setSpeaker(ev.who)
    const line = {
      who: ev.who,
      name: displayName(ev.who, st.player),
      tag: ev.tag,
      color: ev.who ? CHARACTERS[ev.who]?.color : null,
      text: ev.text
    }
    this.lastLine = line
    this.pushLog(line)
    this.textbox.show(line)
    this.advanceReq = false
    let waited = 0
    let last = performance.now()
    for (;;) {
      await frame()
      if (this.session !== session) return
      const now = performance.now()
      const dt = now - last
      last = now
      if (this.paused()) continue
      const skip = this.skippingLine(ev.key)
      if (!this.textbox.done) {
        if (skip || this.advanceReq) {
          this.advanceReq = false
          this.textbox.complete()
        } else this.textbox.tick(dt, this.textCps())
        continue
      }
      waited += dt
      if (skip) {
        if (waited >= SKIP_LINE_MS) break
        continue
      }
      if (this.advanceReq) break
      if (this.auto && waited >= this.autoDelay(ev.text)) break
    }
    this.advanceReq = false
    this.global.mark('read', ev.key)
    this.runner.proceed()
  }

  // Shows a picker overlay; resolves with the chosen index, or null if the session ended.
  pick(build, count, session) {
    return new Promise((resolve) => {
      let el
      let watch
      const finish = (i) => {
        if (watch == null) return
        clearInterval(watch)
        watch = null
        this.choiceKeys = null
        el.classList.add('out')
        setTimeout(() => el.remove(), 260)
        resolve(i)
      }
      el = build((i) => {
        if (this.paused()) return
        this.sfx('choice')
        finish(i)
      })
      this.overlayLayer.append(el)
      this.choiceKeys = (i) => {
        if (i < count && !this.paused()) {
          this.sfx('choice')
          finish(i)
        }
      }
      watch = setInterval(() => {
        if (this.session !== session) finish(null)
      }, 100)
    })
  }

  async choice(ev, session) {
    this.setSkip(false)
    this.ctrlHeld = false
    const i = await this.pick((choose) => screens.choiceMenu(ev.options, choose), ev.options.length, session)
    if (i == null || this.session !== session) return
    this.pushLog({ choice: true, text: ev.options[i].text })
    this.runner.choose(i)
  }

  async free(ev, session) {
    this.setSkip(false)
    this.ctrlHeld = false
    this.view.setSpeaker(null)
    const i = await this.pick((choose) => screens.freeMenu(ev, choose), ev.options.length, session)
    if (i == null || this.session !== session) return
    this.pushLog({ choice: true, text: `前往「${ev.options[i].place}」` })
    this.runner.chooseFree(i)
  }

  async chapterCard(text, session) {
    const el = screens.chapterCard(text)
    this.overlayLayer.append(el)
    await this.sleep(2600, session, { skippable: true })
    el.classList.add('out')
    setTimeout(() => el.remove(), 500)
    if (this.session === session && !this.skipping()) await this.sleep(250, session)
  }

  async ending(id, session) {
    this.global.mark('endings', id)
    this.setAuto(false)
    this.setSkip(false)
    this.ctrlHeld = false
    this.mode = 'ending'
    this.stageEl.classList.remove('in-game')
    const el = screens.endingCard(id, ENDINGS[id])
    this.overlayLayer.append(el)
    await this.sleep(1600, session)
    el.classList.add('ready')
    this.advanceReq = false
    while (this.session === session && !this.advanceReq) await frame()
    if (this.session !== session) return
    this.showTitle()
  }
}
