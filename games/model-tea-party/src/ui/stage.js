// Renders the visual stage (background, sprites, CG, stickers) by diffing the
// VM's `state.stage` against what is on screen.

import { h, delay } from './dom.js'
import { bgNode, cgNode, spriteNode, stickerNode, preloadCharacter } from './media.js'
import { CHARACTERS } from '../assets.js'
import { POSITIONS, SPRITE_HEIGHT, SPRITE_BOTTOM } from '../config.js'

const BG_MS = 700
const CG_MS = 600
const FAST_MS = 200

function restartAnimation(el, cls) {
  el.classList.remove(cls)
  void el.offsetWidth
  el.classList.add(cls)
}

export class StageView {
  constructor(parent) {
    this.root = h('div', { class: 'scene' })
    this.bgLayer = h('div', { class: 'layer bg-layer' })
    this.spriteLayer = h('div', { class: 'layer sprite-layer' })
    this.cgLayer = h('div', { class: 'layer cg-layer' })
    this.stickerLayer = h('div', { class: 'layer sticker-layer' })
    this.root.append(this.bgLayer, this.spriteLayer, this.cgLayer, this.stickerLayer)
    parent.append(this.root)
    this.bg = { id: null, el: null }
    this.cg = { id: null, el: null }
    this.sprites = new Map() // who -> { el, body, expr, pos }
    this.speaker = null
  }

  clear() {
    this.bgLayer.replaceChildren()
    this.cgLayer.replaceChildren()
    this.spriteLayer.replaceChildren()
    this.stickerLayer.replaceChildren()
    this.bg = { id: null, el: null }
    this.cg = { id: null, el: null }
    this.sprites.clear()
  }

  // Returns a promise that resolves when bg/cg transitions are done.
  sync(st, { fast = false, instant = false } = {}) {
    const waits = []
    if (st.bg !== this.bg.id) waits.push(this.swap(this.bgLayer, this.bg, st.bg, bgNode, instant ? 0 : fast ? FAST_MS : BG_MS))
    this.syncSprites(st.sprites, instant)
    if (st.cg !== this.cg.id) waits.push(this.swap(this.cgLayer, this.cg, st.cg, cgNode, instant ? 0 : fast ? FAST_MS : CG_MS))
    return Promise.all(waits)
  }

  swap(layer, slot, id, make, ms) {
    const old = slot.el
    const el = id ? h('div', { class: 'layer-item' }, make(id)) : null
    slot.id = id
    slot.el = el
    if (!ms) {
      old?.remove()
      if (el) layer.append(el)
      return Promise.resolve()
    }
    if (el) {
      el.style.opacity = '0'
      layer.append(el)
      void el.offsetWidth
      el.style.transition = `opacity ${ms}ms ease`
      el.style.opacity = '1'
    } else if (old) {
      old.style.transition = `opacity ${ms}ms ease`
      old.style.opacity = '0'
    }
    return delay(ms).then(() => old?.remove())
  }

  syncSprites(sprites, instant) {
    for (const [who, s] of this.sprites) {
      if (sprites[who]) continue
      this.sprites.delete(who)
      if (instant) s.el.remove()
      else {
        s.el.classList.add('leaving')
        setTimeout(() => s.el.remove(), 380)
      }
    }
    for (const [who, sp] of Object.entries(sprites)) {
      const c = CHARACTERS[who]
      const x = (POSITIONS[sp.pos] ?? POSITIONS.center) + (c?.offsetX ?? 0)
      let s = this.sprites.get(who)
      if (!s) {
        const body = h('div', { class: 'sprite-body' }, spriteNode(who, sp.expr))
        const el = h(
          'div',
          {
            class: 'sprite' + (instant ? '' : ' entering'),
            dataset: { who },
            style: {
              left: `${x}px`,
              bottom: `${SPRITE_BOTTOM + (c?.offsetY ?? 0)}px`,
              height: `${Math.round(SPRITE_HEIGHT * (c?.scale ?? 1))}px`
            }
          },
          body
        )
        this.spriteLayer.append(el)
        s = { el, body, expr: sp.expr, pos: sp.pos }
        this.sprites.set(who, s)
        preloadCharacter(who)
        if (!instant) {
          void el.offsetWidth
          el.classList.remove('entering')
        }
      } else {
        if (s.pos !== sp.pos) {
          s.el.style.left = `${x}px`
          s.pos = sp.pos
        }
        if (s.expr !== sp.expr) {
          s.body.replaceChildren(spriteNode(who, sp.expr))
          s.expr = sp.expr
          if (!instant) restartAnimation(s.body, 'bounce')
        }
      }
      s.el.style.zIndex = String(sp.z ?? 1)
    }
    this.applySpeaker()
  }

  // Dim the others slightly while someone on stage is talking.
  setSpeaker(who) {
    this.speaker = who
    this.applySpeaker()
  }

  applySpeaker() {
    const focus = this.speaker && this.sprites.has(this.speaker) && this.sprites.size > 1
    for (const [who, s] of this.sprites) s.el.classList.toggle('dim', !!focus && who !== this.speaker)
  }

  sticker(who, expr, caption, { fast = false } = {}) {
    for (const old of this.stickerLayer.children) old.classList.add('out')
    const tilt = (Math.random() * 10 - 5).toFixed(1)
    const el = h(
      'div',
      { class: 'sticker', style: { '--tilt': `${tilt}deg` } },
      h('div', { class: 'sticker-img' }, stickerNode(who, expr)),
      caption && h('div', { class: 'sticker-caption', text: caption })
    )
    this.stickerLayer.append(el)
    setTimeout(() => el.classList.add('out'), fast ? 700 : 2900)
    setTimeout(() => el.remove(), fast ? 1100 : 3400)
  }

  shake(ms) {
    const frames = []
    const n = 10
    for (let i = 0; i <= n; i++) {
      const k = 1 - i / n
      const a = i === n ? 0 : 18 * k
      frames.push({ transform: `translate(${(i % 2 ? -1 : 1) * a}px, ${(i % 3 ? 1 : -1) * a * 0.5}px)` })
    }
    this.root.animate(frames, { duration: ms, easing: 'linear' })
  }
}
