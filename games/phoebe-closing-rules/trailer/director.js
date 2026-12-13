// 预告片的「导演」脚本：由 tools/record.mjs 注入游戏页面（需要 ?debug 暴露的 __dbg）。
// 只摆放运行时对象（主角、镜头、敌人、灯），不改 src。每个镜头：
//   { dur 秒, setup() 可异步（切章、摆位）, tick(t) 每张截图前调用一次（t 为镜头内秒数） }
// 坐标约定见 docs/chapter-api.md：x 向东、z 向南，yaw = 0 面朝 -z。
;(() => {
  const D = globalThis.__dbg
  const R = globalThis.__rec
  const scene = D.scene
  const G = () => D.game
  const T = globalThis.__tr = { shots: {}, cam: null, cur: null, notice: null }

  // ---------- 画面：藏掉 HUD，只留广播指令横幅 ----------
  const css = document.createElement('style')
  css.textContent = `
    #cross, #impact, #mini, #objective, #room, .status, #ammo, #prompt, #hoist, #boss, #toast, #sub, #lockTip, #fade, #b1noise { display: none !important; }
    #notice { top: 17vh !important; transform: scale(1.9); transform-origin: 50% 0; animation: none !important; }
    #notice b { animation: none !important; }
    body.tr-nonotice #notice { display: none !important; }
    * { cursor: none !important; }`
  document.head.appendChild(css)

  // ---------- 自由机位：在 render 前改写镜头（scene.update 已经算完越肩镜头） ----------
  const origRender = scene.render.bind(scene)
  scene.render = () => {
    const c = T.cam
    if (c) {
      const cam = scene.camera
      const dx = c.tx - c.x
      const dy = c.ty - c.y
      const dz = c.tz - c.z
      cam.position.set(c.x, c.y, c.z)
      cam.rotation.set(Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(-dx, -dz), c.roll || 0)
      cam.fov = c.fov || 50
      cam.updateProjectionMatrix()
      cam.updateMatrixWorld()
      scene.phoebe.root.visible = c.phoebe !== false
      scene.fade.value = 1
      scene.dim.value = 1
    }
    if (T.fear != null) scene.fear = T.fear
    // 亮度倍率：scene.update 每帧都会重算这三盏灯，所以这里乘一次不会累积
    const L = T.light
    if (L) {
      scene.hemi.intensity *= L.hemi ?? 1
      scene.torch.intensity *= L.torch ?? 1
      scene.fill.intensity *= L.fill ?? 1
    }
    // 镜头自己的收尾：在规则层和 scene.update 之后改骨骼（转头、摆姿势）
    T.cur?.post?.(T.t, scene)
    origRender()
  }

  // ---------- 小工具 ----------
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
  const lerp = (a, b, k) => a + (b - a) * k
  const ease = (k) => { k = clamp(k); return k * k * (3 - 2 * k) }
  // seg(t, a, b)：t 在 [a, b] 内从 0 平滑到 1
  const seg = (t, a, b) => ease((t - a) / (b - a))
  const yawTo = (px, pz, tx, tz) => Math.atan2(-(tx - px), -(tz - pz))
  // 关键帧：keys = [[t, v], …]，段内平滑插值
  const kf = (t, keys) => {
    if (t <= keys[0][0]) return keys[0][1]
    for (let i = 1; i < keys.length; i++) {
      if (t <= keys[i][0]) return lerp(keys[i - 1][1], keys[i][1], seg(t, keys[i - 1][0], keys[i][0]))
    }
    return keys[keys.length - 1][1]
  }
  const key = (code, down) => dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true }))
  const mouse = (button, down) => dispatchEvent(new MouseEvent(down ? 'mousedown' : 'mouseup', { button, bubbles: true }))
  const allUp = () => {
    for (const c of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft']) key(c, false)
    mouse(0, false)
    mouse(2, false)
  }
  const E = (id) => G().enemies.find((e) => e.id === id)
  const kind = (k) => G().enemies.filter((e) => e.kind === k || (k.test && k.test(e.kind)))
  const place = (x, z, yaw, pitch = 0) => {
    const p = G().p
    p.x = x
    p.z = z
    p.vx = p.vz = 0
    if (yaw != null) D.look(yaw, pitch)
  }
  const put = (e, x, z, yaw, more) => Object.assign(e, { x, z, speed: 0 }, yaw != null ? { yaw } : null, more)
  const face = (e, x, z) => { e.yaw = yawTo(e.x, e.z, x, z) }
  const hideAll = (keep = []) => { for (const e of G().enemies) if (!keep.includes(e)) e.state = e.kind === 'stalker' || e.kind === 'manager' ? e.state : 'hidden' }
  const realFrames = (n) => new Promise((res) => { const f = () => (n-- > 0 ? R.real(f) : res()); f() })
  const goto = async (ch, stage = 0) => {
    await D.goto(ch, stage)
    G().god = true
    G().p.hp = 100
    await realFrames(8)
  }
  const noNotice = (on) => document.body.classList.toggle('tr-nonotice', on)
  Object.assign(T, { D, G, scene, clamp, lerp, ease, seg, kf, yawTo, key, mouse, E, kind, place, put, face, goto, noNotice, hideAll })

  T.renderer = () => {
    const gl = scene.renderer.getContext()
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
  }
  T.begin = async (name) => {
    const s = T.cur = T.shots[name]
    T.cam = null
    T.fear = null
    T.light = null
    T.t = 0
    D.store.settings.fov = s.fov || 62
    // 游戏自带的胶片颗粒压到很轻：满强度的逐帧噪点会让 x264 的码率翻几倍，B 站二压以后也只剩一片糊
    scene.final.uniforms.grain.value = 0.02
    allUp()
    noNotice(true)
    R.auto = true
    R.arm()
    await s.setup?.()
    R.auto = false
    // 预热：让越肩镜头、灯光的缓动先收敛
    for (let i = 0; i < (s.warm ?? 40); i++) {
      s.tick?.(0, true)
      R.step(1)
    }
    return { dur: s.dur }
  }
  T.frame = (t, sub) => {
    T.t = t
    T.cur.tick?.(t, false)
    R.step(sub)
  }
  T.end = () => {
    allUp()
    T.cam = null
    R.auto = true
    R.arm()
  }

})()
