// 注入到游戏页面里的辅助对象 globalThis.__shot。只读/摆放运行时对象，不改源码。
// 优先用 __dbg（多章节框架的调试钩子）；没有时退回 dev 模式下 main.js 挂的全局 game/scene/audio。
;(() => {
  if (globalThis.__shot) return
  const S = {
    log: [],
    api() {
      const d = globalThis.__dbg
      if (d && d.game) return { via: '__dbg', game: d.game, scene: d.scene, audio: d.audio, ui: d.ui, goto: d.goto && d.goto.bind(d), look: d.look && d.look.bind(d), input: d.input, get state() { return d.state } }
      if (globalThis.game && globalThis.scene) return { via: 'dev-globals', game: globalThis.game, scene: globalThis.scene, audio: globalThis.audio }
      return null
    },
    // 包一层 emit，把规则层事件记下来，便于确认“命中/踢中/死亡”真的发生
    hook() {
      const a = S.api()
      if (!a || a.game.__shotHooked) return !!a
      const g = a.game
      const orig = g.emit.bind(g)
      g.emit = (type, data = {}) => {
        S.log.push({ type, t: performance.now(), ...Object.fromEntries(Object.entries(data).filter(([, v]) => typeof v !== 'object')) })
        if (S.log.length > 400) S.log.splice(0, 100)
        return orig(type, data)
      }
      g.__shotHooked = true
      return true
    },
    since(t0, type) {
      return S.log.filter((e) => e.t >= t0 && (!type || e.type === type))
    },
    screen() {
      const s = document.getElementById('screen')
      return s ? s.className : null
    },
    status() {
      const a = S.api()
      const hud = document.getElementById('hud')
      const tip = document.getElementById('lockTip')
      const out = {
        api: a ? a.via : null, screen: S.screen(), hud: hud ? !hud.hidden : null,
        locked: !!document.pointerLockElement, lockTip: tip ? !tip.hidden : null
      }
      if (a) {
        const p = a.game.p
        Object.assign(out, { x: +p.x.toFixed(2), z: +p.z.toFixed(2), yaw: +p.yaw.toFixed(3), hp: p.hp, stage: a.game.stage, god: !!a.game.god, dead: p.dead, ended: a.game.ended })
      }
      return out
    },
    yawTo(px, pz, tx, tz) {
      return Math.atan2(-(tx - px), -(tz - pz))
    },
    // 摆放主角：位置 + 朝向。有 __dbg.look 就用它改镜头；否则借 quickTurn 事件写回 main.js 的 camYaw
    place(x, z, lookX, lookZ) {
      const a = S.api()
      const g = a.game
      const p = g.p
      p.x = x
      p.z = z
      p.vx = p.vz = 0
      const yaw = lookX === undefined ? p.yaw : S.yawTo(x, z, lookX, lookZ)
      p.yaw = yaw
      if (a.look) a.look(yaw, 0)
      else g.emit('quickTurn', { yaw })
      return yaw
    },
    // 给装备：新框架用 giveWeapon/addAmmo/p.items，旧版用 p.pistol/p.mag
    arm() {
      const g = S.api().game
      const p = g.p
      if (g.giveWeapon) {
        if (!g.weaponList().includes('pistol')) g.giveWeapon('pistol')
        g.addAmmo('pistol', 12)
        if (g.equip) g.equip('pistol')
        p.items = Object.assign(p.items || {}, { badge: true, key: true })
      } else Object.assign(p, { pistol: true, mag: 10, reserve: 12, badge: true, key: true })
      p.bands = 2
      p.hp = 100
      g.god = true
    },
    power() {
      const g = S.api().game
      if (g.powerOn) g.powerOn()
      else g.power = true
    },
    wakeStalker() {
      const g = S.api().game
      if (g.wakeStalker) return g.wakeStalker(true)
      Object.assign(S.enemy('stalker'), { state: 'walk', t: 0 })
    },
    enemy(id) {
      return S.api().game.enemies.find((e) => e.id === id)
    },
    async frames(n = 2) {
      for (let i = 0; i < n; i++) await new Promise((r) => requestAnimationFrame(r))
    },
    renderer() {
      const a = S.api()
      let gl = null
      try { gl = a && a.scene && a.scene.renderer && a.scene.renderer.getContext() } catch {}
      let own = false
      if (!gl) {
        own = true
        const c = document.createElement('canvas')
        gl = c.getContext('webgl2') || c.getContext('webgl')
      }
      if (!gl) return { renderer: 'WebGL 不可用' }
      const ext = gl.getExtension('WEBGL_debug_renderer_info')
      return {
        source: own ? 'probe-canvas' : 'game-renderer',
        version: gl.getParameter(gl.VERSION),
        vendor: ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
        renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
      }
    },
    // 统计一段时间的 rAF 间隔；有 scene 时另外统计 render() 本身的 CPU 提交耗时
    async frameStats(ms = 3000) {
      const a = S.api()
      const render = []
      let orig = null
      if (a && a.scene && a.scene.render) {
        orig = a.scene.render
        a.scene.render = function (...args) {
          const t = performance.now()
          const r = orig.apply(this, args)
          render.push(performance.now() - t)
          return r
        }
      }
      const gaps = []
      let last = performance.now()
      const end = last + ms
      await new Promise((resolve) => {
        const tick = (now) => {
          gaps.push(now - last)
          last = now
          if (now < end) requestAnimationFrame(tick)
          else resolve()
        }
        requestAnimationFrame(tick)
      })
      if (orig) a.scene.render = orig
      gaps.shift()
      const stat = (arr) => {
        if (!arr.length) return null
        const s = [...arr].sort((x, y) => x - y)
        return { n: s.length, avg: +(s.reduce((x, y) => x + y, 0) / s.length).toFixed(2), p95: +s[Math.floor(s.length * 0.95)].toFixed(2), max: +s[s.length - 1].toFixed(2) }
      }
      return { frame: stat(gaps), render: stat(render) }
    }
  }
  globalThis.__shot = S
})()
