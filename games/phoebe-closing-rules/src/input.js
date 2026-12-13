// 输入层：键盘 + 指针锁定鼠标。右键瞄准、左键开枪、数字键与滚轮切枪固定不可改。
export class Input {
  constructor(canvas, store) {
    this.canvas = canvas
    this.store = store
    this.down = new Set()
    this.pressed = new Set()
    this.lookX = 0
    this.lookY = 0
    this.wheel = 0
    this.capture = null
    this.onEscape = null
    this.enabled = false
    this.free = false
    const press = (code, e) => {
      if (this.capture) {
        e.preventDefault()
        const fn = this.capture
        this.capture = null
        fn(code.startsWith('Mouse') ? null : code)
        return
      }
      if (!this.down.has(code)) this.pressed.add(code)
      this.down.add(code)
    }
    addEventListener('keydown', (e) => {
      if (e.code === 'Escape') {
        if (this.capture) {
          const fn = this.capture
          this.capture = null
          fn(null)
        } else if (this.onEscape) this.onEscape()
        return
      }
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'AltLeft', 'AltRight'].includes(e.code)) e.preventDefault()
      if (!e.repeat) press(e.code, e)
    })
    addEventListener('keyup', (e) => {
      if (e.code === 'AltLeft' || e.code === 'AltRight') e.preventDefault()
      this.down.delete(e.code)
    })
    addEventListener('blur', () => this.down.clear())
    addEventListener('mousedown', (e) => press('Mouse' + e.button, e))
    addEventListener('mouseup', (e) => this.down.delete('Mouse' + e.button))
    addEventListener('contextmenu', (e) => e.preventDefault())
    addEventListener('wheel', (e) => {
      if (document.pointerLockElement === canvas || this.free) this.wheel += Math.sign(e.deltaY)
    }, { passive: true })
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === canvas || this.free) {
        this.lookX += e.movementX
        this.lookY += e.movementY
      }
    })
  }

  get locked() {
    return document.pointerLockElement === this.canvas
  }

  lock() {
    if (this.locked) return
    try {
      const r = this.canvas.requestPointerLock()
      if (r && r.catch) r.catch(() => {})
    } catch {
      // 刚退出锁定后浏览器会短暂拒绝，再点一次画面即可
    }
  }

  unlock() {
    if (document.pointerLockElement) document.exitPointerLock()
  }

  setActive(on) {
    this.enabled = on
    if (!on) {
      this.down.clear()
      this.pressed.clear()
      this.wheel = 0
    }
  }

  // 每帧取一次：返回本帧输入并清空边沿
  frame() {
    const k = this.store.settings.keys
    const d = (a) => this.down.has(k[a])
    const p = (a) => this.pressed.has(k[a])
    let slot = 0
    for (let n = 1; n <= 4; n++) if (this.pressed.has('Digit' + n)) slot = n
    const out = {
      mx: (d('right') ? 1 : 0) - (d('left') ? 1 : 0),
      mz: (d('forward') ? 1 : 0) - (d('back') ? 1 : 0),
      sprint: d('sprint'), aim: this.down.has('Mouse2'), fire: this.pressed.has('Mouse0'),
      reloadPressed: p('reload'), healPressed: p('heal'), interactPressed: p('interact'), interactHeld: d('interact'), lightPressed: p('light'),
      archivePressed: p('archive'), mapPressed: p('map'), freeLook: d('freelook'), lookX: this.lookX, lookY: this.lookY,
      // 切枪：数字键直选槽位；滚轮向下是下一把
      weaponSlot: slot, weaponNext: Math.sign(this.wheel)
    }
    this.pressed.clear()
    this.lookX = this.lookY = this.wheel = 0
    return out
  }
}
