// 输入层：键鼠（指针锁定）与触屏（左摇杆、右侧拖动视角、跳/滑按钮）。
export class Input {
  constructor(canvas, store) {
    this.canvas = canvas
    this.store = store
    this.down = new Set()
    this.pressed = new Set()
    this.lookX = 0
    this.lookY = 0
    this.touch = matchMedia('(pointer: coarse)').matches
    this.capture = null      // 改键时接管下一次按键
    this.onPause = null
    this.onAnyKey = null
    this.enabled = false
    this.stick = { id: -1, ox: 0, oy: 0, x: 0, y: 0 }
    this.look = { id: -1, x: 0, y: 0 }

    const press = (code, e) => {
      if (this.capture) {
        e.preventDefault()
        const fn = this.capture
        this.capture = null
        fn(code === 'Mouse0' ? null : code)
        return
      }
      if (!this.down.has(code)) this.pressed.add(code)
      this.down.add(code)
      if (this.onAnyKey) this.onAnyKey(code)
    }
    addEventListener('keydown', (e) => {
      if (e.code === 'Escape') {
        if (this.capture) {
          const fn = this.capture
          this.capture = null
          fn(null)
        } else if (this.onPause) this.onPause()
        return
      }
      if (this.enabled && ['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault()
      if (!e.repeat) press(e.code, e)
    })
    addEventListener('keyup', (e) => this.down.delete(e.code))
    addEventListener('blur', () => this.down.clear())
    addEventListener('mousedown', (e) => press('Mouse' + e.button, e))
    addEventListener('mouseup', (e) => this.down.delete('Mouse' + e.button))
    addEventListener('contextmenu', (e) => e.preventDefault())
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === canvas) {
        this.lookX += e.movementX
        this.lookY += e.movementY
      }
    })
    this.buildTouch()
  }

  get locked() {
    return this.touch || document.pointerLockElement === this.canvas
  }

  lock() {
    if (this.touch || document.pointerLockElement === this.canvas) return
    try {
      const r = this.canvas.requestPointerLock()
      if (r && r.catch) r.catch(() => {})
    } catch {
      // 浏览器在刚退出锁定后会短暂拒绝，再点一次画面即可
    }
  }

  unlock() {
    if (document.pointerLockElement) document.exitPointerLock()
  }

  buildTouch() {
    const el = this.touchEl = document.createElement('div')
    el.id = 'touch'
    el.innerHTML = '<div class="stick"><i></i></div><button data-a="jump">跳</button><button data-a="slide">滑</button><button data-a="pause">Ⅱ</button>'
    document.body.appendChild(el)
    el.hidden = true
    const base = el.querySelector('.stick')
    const knob = base.firstChild
    const place = () => {
      base.style.left = this.stick.ox + 'px'
      base.style.top = this.stick.oy + 'px'
      knob.style.transform = `translate(${this.stick.x * 46}px,${this.stick.y * 46}px)`
      base.classList.toggle('on', this.stick.id !== -1)
    }
    el.addEventListener('touchstart', (e) => {
      this.touch = true
      for (const t of e.changedTouches) {
        const a = t.target.dataset && t.target.dataset.a
        if (a === 'pause') {
          if (this.onPause) this.onPause()
        } else if (a) {
          const code = 'Touch' + a
          this.pressed.add(code)
          this.down.add(code)
          t.target.dataset.id = t.identifier
        } else if (t.clientX < innerWidth * 0.45 && this.stick.id === -1) {
          Object.assign(this.stick, { id: t.identifier, ox: t.clientX, oy: t.clientY, x: 0, y: 0 })
          place()
        } else if (this.look.id === -1) {
          Object.assign(this.look, { id: t.identifier, x: t.clientX, y: t.clientY })
        }
      }
      e.preventDefault()
    }, { passive: false })
    el.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.stick.id) {
          let dx = (t.clientX - this.stick.ox) / 56
          let dy = (t.clientY - this.stick.oy) / 56
          const l = Math.hypot(dx, dy)
          if (l > 1) {
            dx /= l
            dy /= l
          }
          this.stick.x = dx
          this.stick.y = dy
          place()
        } else if (t.identifier === this.look.id) {
          this.lookX += (t.clientX - this.look.x) * 2.4
          this.lookY += (t.clientY - this.look.y) * 2.4
          this.look.x = t.clientX
          this.look.y = t.clientY
        }
      }
      e.preventDefault()
    }, { passive: false })
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.stick.id) {
          Object.assign(this.stick, { id: -1, x: 0, y: 0 })
          place()
        } else if (t.identifier === this.look.id) this.look.id = -1
        else {
          for (const b of el.querySelectorAll('button')) {
            if (b.dataset.id === String(t.identifier)) {
              this.down.delete('Touch' + b.dataset.a)
              b.dataset.id = ''
            }
          }
        }
      }
    }
    el.addEventListener('touchend', end)
    el.addEventListener('touchcancel', end)
  }

  setActive(on) {
    this.enabled = on
    this.touchEl.hidden = !(on && this.touch)
    if (!on) {
      this.down.clear()
      this.pressed.clear()
      this.stick.id = this.look.id = -1
      this.stick.x = this.stick.y = 0
    }
  }

  // 每帧取一次：返回本帧输入并清空边沿
  frame() {
    const k = this.store.settings.keys
    const st = this.store.settings
    const d = (a) => this.down.has(k[a])
    const p = (a) => this.pressed.has(k[a])
    let mx = (d('right') ? 1 : 0) - (d('left') ? 1 : 0) + this.stick.x
    let mz = (d('forward') ? 1 : 0) - (d('back') ? 1 : 0) - this.stick.y
    mx = Math.max(-1, Math.min(1, mx))
    mz = Math.max(-1, Math.min(1, mz))
    const stickRun = Math.hypot(this.stick.x, this.stick.y) > 0.82
    const out = {
      mx, mz,
      sprint: (d('sprint') !== st.autoSprint) || stickRun,
      jumpPressed: p('jump') || this.pressed.has('Touchjump'),
      jumpHeld: d('jump') || this.down.has('Touchjump'),
      slidePressed: p('slide') || this.pressed.has('Mouse2') || this.pressed.has('Touchslide'),
      slideHeld: d('slide') || this.down.has('Mouse2') || this.down.has('Touchslide'),
      resetPressed: p('reset'),
      lookX: this.lookX, lookY: this.lookY
    }
    this.pressed.clear()
    this.lookX = this.lookY = 0
    return out
  }
}
