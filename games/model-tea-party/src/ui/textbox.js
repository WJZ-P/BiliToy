// Dialogue box with name plate and a typewriter driven by the game loop (tick()).

import { h } from './dom.js'

export class TextBox {
  constructor(parent) {
    this.nameEl = h('span', { class: 'name' })
    this.tagEl = h('span', { class: 'tag' })
    this.plate = h('div', { class: 'nameplate' }, this.nameEl, this.tagEl)
    this.textNode = document.createTextNode('')
    this.caret = h('span', { class: 'caret', 'aria-hidden': 'true' })
    this.textEl = h('div', { class: 'text' }, this.textNode, this.caret)
    this.el = h('div', { class: 'textbox narration' }, this.plate, this.textEl)
    parent.append(this.el)
    this.chars = []
    this.shown = 0
    this.acc = 0
  }

  get done() {
    return this.shown >= this.chars.length
  }

  show({ name, tag, color, text }) {
    this.el.classList.toggle('narration', !name)
    this.el.classList.toggle('thought', !!tag && /心/.test(tag))
    this.nameEl.textContent = name || ''
    this.tagEl.textContent = tag ? `（${tag}）` : ''
    this.el.style.setProperty('--name-color', color || '#8a7a8e')
    // long proofs shrink; multi-line code switches to a dark monospace "editor" box that grows upward
    const lines = text.split('\n')
    const code = lines.length >= 3 && /^\s*(def |class |function |const |let |for |while |import |return |if )/m.test(text) && lines.some((l) => /^ {2,}\S/.test(l))
    const len = Array.from(text).length
    this.el.classList.toggle('code', code)
    this.el.classList.toggle('long', !code && (len > 84 || lines.length >= 3))
    this.el.classList.toggle('xlong', !code && (len > 150 || lines.length >= 5))
    this.chars = Array.from(text)
    this.shown = 0
    this.acc = 0
    this.render()
  }

  clear() {
    this.show({ name: '', tag: null, text: '' })
  }

  tick(dt, cps) {
    if (this.done) return
    if (!Number.isFinite(cps)) return this.complete()
    this.acc += (dt * cps) / 1000
    const n = Math.min(this.chars.length, Math.floor(this.acc))
    if (n !== this.shown) {
      this.shown = n
      this.render()
    }
  }

  complete() {
    this.shown = this.chars.length
    this.render()
  }

  render() {
    this.textNode.data = this.chars.slice(0, this.shown).join('')
    this.caret.classList.toggle('on', this.done && this.chars.length > 0)
  }
}
