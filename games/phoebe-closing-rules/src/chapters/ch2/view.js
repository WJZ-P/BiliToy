// 第二章的画面、声音与台词（浏览器）。three 由渲染层从 ctx 递进来，这个文件不 import three。
// 瓶子、消防铃、车的位置从章节对象的 tune 里读：ch2.js 引用本文件，反过来再 import 就成环了。

const RAIL_Y = 2.78
const RAILS = [44.5, 48, 51.5, 55]
// 仓储区的吊灯（灯灭之前亮着）与冷库的冷光灯
// 值班室自己的一盏灯：灯灭之后它还亮着，隔着半个仓储区也看得见门缝里的光
const DUTY = [35.5, 20]
const WORK = [[15, 8.1], [25.5, 8.1], [36, 8.1], [15.5, 13], [27, 13], [37.5, 13], [19, 2.6], [30, 2.6], [22, 17.6], [27, 22], [13.5, 20.6], [5, 4]]
const COLD = [[44, 3.5], [44, 10.5], [50, 7], [55.5, 3.5], [55.5, 10.5]]
const LEVELS = [0.14, 0.92, 1.7]
const TINTS = [0xffffff, 0xe6d6bc, 0xcdb89a, 0xf2e6d0, 0xb9a488, 0xd9c7a8]
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x))
const ease = (x) => x * x * (3 - 2 * x)

// ---------- 小工具 ----------
// 大量重复的盒子（货架的立柱、横梁、纸箱）攒起来，build 时每种材质合成一个 InstancedMesh
function part(ctx, key, x, y, z, sx, sy, sz, color = 0xffffff) {
  ((ctx.refs.parts ||= {})[key] ||= []).push([x, y, z, sx, sy, sz, color])
}

function flush(ctx, mats) {
  const { THREE, level, refs } = ctx
  const o = new THREE.Object3D()
  const c = new THREE.Color()
  for (const key in refs.parts || {}) {
    const list = refs.parts[key]
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mats[key], list.length)
    list.forEach(([x, y, z, sx, sy, sz, color], i) => {
      o.position.set(x, y, z)
      o.scale.set(sx, sy, sz)
      o.updateMatrix()
      m.setMatrixAt(i, o.matrix)
      m.setColorAt(i, c.set(color))
    })
    m.castShadow = m.receiveShadow = true
    level.add(m)
  }
}

// 一块写着字的牌子的贴图。aspect 是牌子的宽高比：画布是方的，字要先压扁
function plate(ctx, text, aspect = 1, o = {}) {
  return ctx.tex(o.size || 128, (g, S) => {
    g.fillStyle = o.bg || '#d8d2c0'
    g.fillRect(0, 0, S, S)
    g.fillStyle = o.fg || '#1b1814'
    g.font = `bold ${Math.round(S * (o.k || 0.62))}px "Microsoft YaHei", sans-serif`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.save()
    g.translate(S / 2, S / 2)
    g.scale(1 / aspect, 1)
    g.fillText(text, 0, S * 0.04)
    g.restore()
  })
}

// 贴在墙上的一张纸：ry 是纸面法线的朝向，off 是从物件位置退回墙面的距离
function sheet(ctx, grp, ry, w, h, off, mat) {
  const { THREE } = ctx
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat || ctx.std({ color: 0xd8d2c0, emissive: 0x15140f, side: THREE.DoubleSide }))
  m.rotation.y = ry
  m.position.set(-Math.sin(ry) * off, 0, -Math.cos(ry) * off)
  grp.add(m)
  return m
}

// 印着一行行字的纸（名单、盘点表）：字不用真能读，行数和最后一行的位置要对
function printed(ctx, rows, mark) {
  const { THREE } = ctx
  return ctx.std({
    map: ctx.tex(128, (g, S) => {
      g.fillStyle = '#cfc39a'
      g.fillRect(0, 0, S, S)
      g.fillStyle = '#2a251c'
      g.fillRect(S * 0.12, S * 0.07, S * 0.5, S * 0.04)
      for (let i = 0; i < rows; i++) {
        const y = S * (0.18 + i * 0.74 / rows)
        g.fillStyle = i === mark ? '#7a1418' : '#3a3428'
        g.fillRect(S * 0.1, y, S * 0.12, S * 0.03)
        g.fillRect(S * 0.3, y, S * 0.26, S * 0.03)
        if (i !== mark) g.fillRect(S * 0.66, y, S * 0.22, S * 0.03)
      }
    }),
    emissive: 0x14120c, roughness: 0.9, side: THREE.DoubleSide
  })
}

// 一辆车：车头朝 -z；横着停的整组转九十度。cloth 为真时是盖着防尘布的
function car(ctx, p, cloth) {
  const { THREE, mesh, std, level, refs } = ctx
  const g = new THREE.Group()
  g.position.set(p.x, 0, p.z)
  if (p.sx > p.sz) g.rotation.y = Math.PI / 2
  level.add(g)
  const W = Math.min(p.sx, p.sz)
  const L = Math.max(p.sx, p.sz)
  if (cloth) {
    const m = std({ map: ctx.grime('#7b7566', { stains: 12 }), roughness: 1 })
    mesh(new THREE.BoxGeometry(W, 0.78, L), m, 0, 0.39, 0, g)
    mesh(new THREE.BoxGeometry(W - 0.22, 0.5, L * 0.56), m, 0, 1.02, 0.2, g)
    return g
  }
  // 深酒红的漆：手电扫过去认得出这是一辆没盖布的车；车里的顶灯一直亮着，车窗透一点暖光
  const paint = std({ color: 0x4a171c, metalness: 0.55, roughness: 0.35 })
  const glass = std({ color: 0x0a1014, metalness: 0.6, roughness: 0.1, emissive: 0xffc88a, emissiveIntensity: 0.16 })
  const tire = std({ color: 0x0a0a0a, roughness: 0.95 })
  mesh(new THREE.BoxGeometry(W - 0.1, 0.55, L - 0.1), paint, 0, 0.55, 0, g)
  mesh(new THREE.BoxGeometry(W - 0.3, 0.5, L * 0.5), paint, 0, 1.07, 0.25, g)
  mesh(new THREE.BoxGeometry(W - 0.28, 0.34, L * 0.5 - 0.14), glass, 0, 1.08, 0.25, g)
  mesh(new THREE.BoxGeometry(W - 0.5, 0.36, L * 0.5 + 0.02), glass, 0, 1.08, 0.25, g)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 14), tire, sx * (W / 2 - 0.12), 0.32, sz * L * 0.32, g).rotation.z = Math.PI / 2
  }
  refs.headMat = new THREE.MeshBasicMaterial({ color: 0x1a1a18 })
  for (const s of [-1, 1]) {
    mesh(new THREE.BoxGeometry(0.34, 0.12, 0.04), refs.headMat, s * 0.58, 0.66, -L / 2 + 0.04, g).castShadow = false
    mesh(new THREE.BoxGeometry(0.3, 0.1, 0.04), new THREE.MeshBasicMaterial({ color: 0x3a0406 }), s * 0.6, 0.7, L / 2 - 0.04, g).castShadow = false
  }
  // 后备箱盖
  const lid = refs.trunkLid = new THREE.Group()
  lid.position.set(0, 0.84, L / 2 - 0.95)
  g.add(lid)
  mesh(new THREE.BoxGeometry(W - 0.16, 0.05, 0.9), paint, 0, 0, 0.45, lid)
  // 副驾上的保温杯：隔着玻璃看得见一点反光
  mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.2, 10), std({ color: 0x7c2a22, metalness: 0.6, roughness: 0.3, emissive: 0x200806 }), W / 2 - 0.22, 1.0, -0.6, g)
  return g
}

// ---------- 敌人的装扮（骨骼是通用的，章节往上挂自己的东西） ----------
function dress(ctx, e, rig) {
  const { THREE, std } = ctx
  rig.dressed = true
  const add = (parent, geo, mat, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, y, z)
    m.castShadow = true
    parent.add(m)
    return m
  }
  const steel = std({ color: 0x6a6d72, metalness: 0.8, roughness: 0.4 })
  if (e.kind === 'stocker') {
    const cloth = std({ color: 0x2f3a30, roughness: 0.85 })
    const apron = std({ color: 0x4a4636, roughness: 1 })
    const pale = std({ color: 0x8e897e, roughness: 0.7, emissive: 0xaaa59a, emissiveIntensity: 0.03 })
    // 过长的手臂
    rig.armL.shoulder.scale.y = rig.armR.shoulder.scale.y = 1.34
    // 驼起来的背、围裙、压得很低的帽子
    add(rig.chest, new THREE.SphereGeometry(0.15, 12, 10), cloth, 0, 0.13, 0.09).scale.set(1.3, 1, 0.95)
    add(rig.spine, new THREE.BoxGeometry(0.27, 0.52, 0.02), apron, 0, -0.1, -0.125)
    add(rig.head, new THREE.CylinderGeometry(0.124, 0.128, 0.07, 14), cloth, 0, 0.14, 0)
    add(rig.head, new THREE.BoxGeometry(0.2, 0.014, 0.13), cloth, 0, 0.108, -0.15)
    // 眼睛的位置缠着一圈封箱胶带；耳朵比常人大
    add(rig.head, new THREE.CylinderGeometry(0.119, 0.119, 0.055, 16, 1, true), std({ color: 0xb59a5c, roughness: 0.35, side: THREE.DoubleSide }), 0, 0.068, 0)
    for (const s of [-1, 1]) add(rig.head, new THREE.SphereGeometry(0.05, 8, 8), pale, s * 0.118, 0.04, 0.01).scale.set(0.35, 1.15, 0.8)
    // 货架车：车上码的是纸箱和拆散的模特
    const cart = rig.cart = new THREE.Group()
    cart.position.set(0, 0, -0.98)
    rig.root.add(cart)
    add(cart, new THREE.BoxGeometry(0.6, 0.04, 0.95), steel, 0, 0.17, 0)
    for (const sx of [-1, 1]) {
      add(cart, new THREE.BoxGeometry(0.03, 0.62, 0.03), steel, sx * 0.27, 0.48, 0.44)
      for (const sz of [-1, 1]) add(cart, new THREE.CylinderGeometry(0.06, 0.06, 0.04, 10), steel, sx * 0.27, 0.06, sz * 0.4).rotation.z = Math.PI / 2
    }
    add(cart, new THREE.BoxGeometry(0.6, 0.035, 0.035), steel, 0, 0.79, 0.44)
    const box = std({ map: ctx.grime('#8d7350', { stains: 5 }) })
    add(cart, new THREE.BoxGeometry(0.5, 0.3, 0.42), box, -0.02, 0.34, -0.18)
    add(cart, new THREE.BoxGeometry(0.38, 0.24, 0.34), box, 0.05, 0.61, -0.2).rotation.y = 0.3
    add(cart, new THREE.CapsuleGeometry(0.042, 0.42, 4, 8), pale, 0, 0.78, -0.2).rotation.z = Math.PI / 2
    add(cart, new THREE.CapsuleGeometry(0.055, 0.6, 4, 8), pale, -0.19, 0.55, 0.14).rotation.x = 0.25
    add(cart, new THREE.CapsuleGeometry(0.05, 0.5, 4, 8), pale, 0.2, 0.5, 0.18).rotation.set(-0.2, 0, 0.3)
    add(cart, new THREE.SphereGeometry(0.11, 14, 12), pale, 0.1, 0.3, 0.22)
    // 车头的警示灯：它的状态看这盏灯
    add(cart, new THREE.CylinderGeometry(0.012, 0.012, 0.78, 6), steel, 0.27, 0.58, -0.44)
    rig.beacon = new THREE.MeshBasicMaterial({ color: 0x3a2408 })
    add(cart, new THREE.SphereGeometry(0.05, 10, 8), rig.beacon, 0.27, 0.99, -0.44).castShadow = false
    return
  }
  // 挂件与挂着的替班：钩子、链子；挂件头上套着防尘袋。
  // 规则层的身高是命中圆柱（吊离了地面），模型按自己的身高缩回去
  rig.root.scale.setScalar(e.vis / rig.D.ref)
  const lift = 0.34
  const top = (RAIL_Y - lift) / rig.root.scale.y
  add(rig.root, new THREE.CylinderGeometry(0.008, 0.008, top - 1.78, 5), steel, 0, (top + 1.78) / 2, 0)
  add(rig.root, new THREE.BoxGeometry(0.2, 0.035, 0.05), steel, 0, 1.79, 0)
  if (e.kind === 'hanger') {
    const bag = new THREE.MeshStandardMaterial({ color: 0xcfd8dc, roughness: 0.25, transparent: true, opacity: 0.34, depthWrite: false })
    const m = add(rig.head, new THREE.SphereGeometry(0.155, 12, 10), bag, 0, 0.04, 0)
    m.scale.set(1, 1.25, 1)
    m.castShadow = false
  }
}

// ---------- HUD：动静 ----------
function makeHud() {
  if (typeof document === 'undefined' || !document.getElementById) return null
  const host = document.getElementById('hud')
  if (!host) return null
  const root = document.createElement('div')
  root.id = 'b1noise'
  root.style.cssText = 'position:absolute;left:3vw;bottom:calc(5vh + 64px);width:190px;font:12px var(--sans);letter-spacing:.14em;color:var(--dim);opacity:0;transition:opacity .4s'
  root.innerHTML = '<span style="display:flex;justify-content:space-between"><em style="font-style:normal">动静</em><b style="font-weight:400"></b></span>'
    + '<div style="height:3px;margin-top:5px;background:rgba(255,255,255,.1)"><i style="display:block;height:100%;width:0"></i></div>'
  host.appendChild(root)
  return { root, label: root.querySelector('b'), bar: root.querySelector('i'), text: '', w: -1, on: false }
}

const HEARD = [['它听不见你', '#8d8a80'], ['它在听', '#d9a441'], ['它过来了', '#e0453a']]
const levelOf = (e) => ['charge', 'windup', 'swing'].includes(e.state) ? 2 : ['seek', 'search', 'recover'].includes(e.state) ? 1 : 0
const active = (e) => e.kind === 'stocker' && !['hidden', 'dead', 'idle'].includes(e.state)

// 一处响动：地上荡开一圈，HUD 的条跳一下
function ring(scene, game, ev) {
  const refs = scene.ctx.refs
  if (!refs.rings) return
  const heard = game.enemies.some((e) => active(e) && !e.deaf && Math.hypot(e.x - ev.x, e.z - ev.z) < ev.r)
  const r = refs.rings[refs.ringN = ((refs.ringN || 0) + 1) % refs.rings.length]
  r.t = 0
  r.r = ev.r
  r.mesh.position.set(ev.x, 0.03, ev.z)
  r.mesh.material.color.set(heard ? 0xff5a3c : 0xb8c4cc)
  refs.loud = Math.max(refs.loud || 0, clamp(ev.r / 18))
}

export const view = {
  props: {
    // 整排的货架：立柱、横梁、层板和码满的纸箱。下两层码死（规则上它挡视线也挡子弹），顶层留空
    pallet(ctx, p) {
      const len = p.sx
      const dep = p.sz
      const n = Math.max(2, Math.round(len / 2.7) + 1)
      for (let i = 0; i < n; i++) for (const s of [-1, 1]) part(ctx, 'steel', p.x - len / 2 + 0.05 + i * (len - 0.1) / (n - 1), p.h / 2, p.z + s * (dep / 2 - 0.05), 0.09, p.h, 0.09, 0x27425c)
      let seed = (p.id + 3) * 7919
      const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296
      LEVELS.forEach((y, lv) => {
        for (const s of [-1, 1]) part(ctx, 'steel', p.x, y, p.z + s * (dep / 2 - 0.05), len, 0.1, 0.05, 0x9a4d1c)
        part(ctx, 'steel', p.x, y + 0.06, p.z, len - 0.1, 0.03, dep - 0.16, 0x3a3d40)
        let a = -len / 2 + 0.12
        while (a < len / 2 - 0.5) {
          const w = Math.min(0.7 + rnd() * 0.6, len / 2 - 0.1 - a)
          const h = lv === 2 ? 0.3 + rnd() * 0.36 : 0.6 + rnd() * 0.12
          const d = dep - 0.22 - rnd() * 0.12
          if (!(lv === 2 && rnd() < 0.3)) part(ctx, 'carton', p.x + a + w / 2, y + 0.075 + h / 2, p.z + (rnd() - 0.5) * 0.06, w - 0.03, h, d, TINTS[Math.floor(rnd() * TINTS.length)])
          a += w
        }
      })
    },

    // 北墙的一排储物箱：№1–№8
    boxes(ctx, p) {
      const { THREE, mesh, std, mats, refs, level } = ctx
      mesh(ctx.boxGeo(p.sx, p.h, p.sz - 0.06), mats.locker, p.x, p.h / 2, p.z - 0.03)
      const face = p.z + p.sz / 2 - 0.06
      const doorMat = std({ color: 0x4d6671, metalness: 0.5, roughness: 0.5 })
      const steel = std({ color: 0x9a9da2, metalness: 0.9, roughness: 0.3 })
      const dark = new THREE.MeshBasicMaterial({ color: 0x030405 })
      refs.boxes = []
      for (let n = 1; n <= 8; n++) {
        const x = p.x - p.sx / 2 + n - 0.5
        mesh(new THREE.PlaneGeometry(0.86, 1.4), dark, x, 1.02, face + 0.004).castShadow = false
        const pivot = new THREE.Group()
        pivot.position.set(x - 0.45, 1.02, face + 0.03)
        level.add(pivot)
        mesh(new THREE.BoxGeometry(0.9, 1.44, 0.03), doorMat, 0.45, 0, 0, pivot)
        mesh(new THREE.BoxGeometry(0.03, 0.14, 0.03), steel, 0.8, 0, 0.03, pivot)
        mesh(new THREE.PlaneGeometry(0.3, 0.16), new THREE.MeshStandardMaterial({ map: plate(ctx, '№' + n, 0.3 / 0.16), roughness: 0.6, emissive: 0x2a2820 }), x - 0.08, 1.86, face + 0.006).castShadow = false
        const led = mesh(new THREE.BoxGeometry(0.05, 0.05, 0.02), new THREE.MeshBasicMaterial({ color: 0xff2030 }), x + 0.3, 1.86, face + 0.01)
        led.castShadow = false
        refs.boxes[n] = { pivot, led, t: -9 }
      }
      // №8：门虚掩着，里面挂着一套制服，胸牌已经别好
      const x8 = p.x - p.sx / 2 + 7.5
      mesh(new THREE.BoxGeometry(0.42, 0.72, 0.03), std({ color: 0x5a1a1c, roughness: 1 }), x8, 1.2, face - 0.002)
      mesh(new THREE.BoxGeometry(0.07, 0.035, 0.012), new THREE.MeshStandardMaterial({ color: 0xc9a44a, emissive: 0x6a5420, roughness: 0.4 }), x8 - 0.1, 1.38, face + 0.018)
    },

    // 值班柜：贴西墙的铁皮柜。做成壳，门开了能看见里面
    gunlocker(ctx, p) {
      const { THREE, mesh, std, mats, refs, level } = ctx
      const m = mats.cabinet
      const x0 = p.x - p.sx / 2
      const d = p.sx - 0.06
      mesh(new THREE.BoxGeometry(0.04, p.h, p.sz), m, x0 + 0.02, p.h / 2, p.z)
      for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(d, p.h, 0.04), m, x0 + d / 2, p.h / 2, p.z + s * (p.sz / 2 - 0.02))
      mesh(new THREE.BoxGeometry(d, 0.04, p.sz), m, x0 + d / 2, p.h - 0.02, p.z)
      mesh(new THREE.BoxGeometry(d, 0.3, p.sz), m, x0 + d / 2, 0.15, p.z)
      mesh(new THREE.BoxGeometry(0.2, 0.09, 0.3), std({ color: 0xb23a1c }), x0 + 0.3, 0.345, p.z + 0.4)
      const pivot = refs.cabDoor = new THREE.Group()
      pivot.position.set(x0 + d + 0.02, 0, p.z - p.sz / 2)
      level.add(pivot)
      mesh(new THREE.BoxGeometry(0.04, p.h - 0.34, p.sz), m, 0, 0.3 + (p.h - 0.34) / 2, p.sz / 2, pivot)
      const sign = mesh(new THREE.PlaneGeometry(0.56, 0.2), new THREE.MeshStandardMaterial({ map: plate(ctx, '值班柜', 2.8), roughness: 0.6, emissive: 0x2a2820 }), 0.023, 1.62, p.sz / 2, pivot)
      sign.rotation.y = Math.PI / 2
      sign.castShadow = false
      refs.cabLock = mesh(new THREE.BoxGeometry(0.05, 0.12, 0.09), std({ color: 0xb08a2c, metalness: 0.8, roughness: 0.35, emissive: 0x30240a }), 0.045, 1.05, p.sz - 0.12, pivot)
    },

    pillar(ctx, p) {
      const { THREE, mesh, std } = ctx
      mesh(ctx.boxGeo(p.sx, p.h, p.sz), ctx.wallMat, p.x, p.h / 2, p.z)
      for (const [y, c] of [[0.3, 0xb89a1c], [0.62, 0x16161a], [0.94, 0xb89a1c]]) mesh(new THREE.BoxGeometry(p.sx + 0.02, 0.32, p.sz + 0.02), std({ color: c, roughness: 0.8 }), p.x, y, p.z)
    },

    car: (ctx, p) => car(ctx, p, false),
    wreck: (ctx, p) => car(ctx, p, true),

    // 备用发电机：飞轮朝东，摇把插在飞轮上
    gen(ctx, p) {
      const { THREE, mesh, std, refs, level } = ctx
      const green = std({ color: 0x3d4a2c, roughness: 0.7, metalness: 0.3 })
      const dark = std({ color: 0x17181a, roughness: 0.8, metalness: 0.4 })
      mesh(new THREE.BoxGeometry(p.sx, 0.15, p.sz), dark, p.x, 0.075, p.z)
      mesh(ctx.boxGeo(p.sx - 0.2, 0.85, p.sz - 0.3), green, p.x - 0.05, 0.57, p.z)
      mesh(new THREE.CylinderGeometry(0.24, 0.24, 1.3, 14), green, p.x - 0.1, 1.1, p.z).rotation.x = Math.PI / 2
      mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.6, 8), dark, p.x - 0.3, 1.5, p.z + 0.8)
      const wheel = refs.flywheel = new THREE.Group()
      wheel.position.set(p.x + p.sx / 2 - 0.06, 0.62, p.z)
      level.add(wheel)
      mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.07, 20), dark, 0, 0, 0, wheel).rotation.z = Math.PI / 2
      mesh(new THREE.BoxGeometry(0.04, 0.06, 0.56), std({ color: 0x8a8d92, metalness: 0.9, roughness: 0.3 }), 0.05, 0, 0, wheel)
      refs.crank = new THREE.Group()
      wheel.add(refs.crank)
      const iron = std({ color: 0xa8742c, metalness: 0.7, roughness: 0.4 })
      mesh(new THREE.BoxGeometry(0.04, 0.42, 0.05), iron, 0.1, 0.19, 0, refs.crank)
      mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.2, 8), iron, 0.2, 0.38, 0, refs.crank).rotation.z = Math.PI / 2
      refs.genLamp = mesh(new THREE.SphereGeometry(0.05, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff2030 }), p.x + p.sx / 2 - 0.1, 1.08, p.z - 0.75)
      refs.genLamp.castShadow = false
      const sign = mesh(new THREE.PlaneGeometry(0.7, 0.2), new THREE.MeshStandardMaterial({ map: plate(ctx, '备用电源', 3.5, { bg: '#b89a1c' }), roughness: 0.6, emissive: 0x2a2408 }), p.x + p.sx / 2 - 0.095, 0.82, p.z + 0.62)
      sign.rotation.y = Math.PI / 2
      sign.castShadow = false
    }
  },

  things: {
    rules2: (ctx, t, grp) => sheet(ctx, grp, -Math.PI / 2, 0.21, 0.3, 0.33),
    roster(ctx, t, grp) {
      sheet(ctx, grp, 0, 0.62, 0.84, 0.17, printed(ctx, 8, 7))
      sheet(ctx, grp, 0, 0.74, 0.96, 0.18, ctx.std({ color: 0x3a2c1c, roughness: 0.9 }))
    },
    tally: (ctx, t, grp) => sheet(ctx, grp, Math.PI / 2, 0.3, 0.42, 0.17, printed(ctx, 4, 2)),
    liftnote: (ctx, t, grp) => sheet(ctx, grp, -Math.PI / 2, 0.2, 0.16, -0.12),
    shotgun(ctx, t, grp) {
      const { THREE, std } = ctx
      const steel = std({ color: 0x1b1c20, metalness: 0.75, roughness: 0.38 })
      const wood = std({ color: 0x4a3524 })
      const g = new THREE.Group()
      g.position.set(-0.4, -0.46, 0.05)
      g.rotation.z = 0.1
      const add = (geo, mat, y, z = 0) => {
        const m = new THREE.Mesh(geo, mat)
        m.position.set(0, y, z)
        m.castShadow = true
        g.add(m)
      }
      add(new THREE.CylinderGeometry(0.014, 0.014, 0.62, 8), steel, 0.47)
      add(new THREE.BoxGeometry(0.04, 0.2, 0.045), wood, 0.34, 0.03)
      add(new THREE.BoxGeometry(0.036, 0.18, 0.06), steel, 0.1)
      add(new THREE.BoxGeometry(0.034, 0.34, 0.075), wood, -0.17, -0.01)
      grp.add(g)
    },
    liftcard(ctx, t, grp) {
      const { THREE, std } = ctx
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.09, 0.06), std({ color: t.color, metalness: 0.4, roughness: 0.4, emissive: 0x12303a }))
      m.castShadow = true
      grp.add(m)
    },
    liftpanel(ctx, t, grp) {
      const { THREE, mesh, std, refs } = ctx
      mesh(new THREE.BoxGeometry(0.06, 0.5, 0.34), std({ color: 0x5c6468, metalness: 0.6 }), 0.1, 0, 0, grp)
      refs.liftScreen = mesh(new THREE.BoxGeometry(0.02, 0.12, 0.24), new THREE.MeshBasicMaterial({ color: 0x050607 }), 0.065, 0.12, 0, grp)
      refs.liftScreen.castShadow = false
      mesh(new THREE.BoxGeometry(0.02, 0.02, 0.16), new THREE.MeshBasicMaterial({ color: 0x020202 }), 0.068, -0.08, 0, grp).castShadow = false
    },
    exitramp(ctx, t, grp) {
      const { THREE } = ctx
      const m = sheet(ctx, grp, Math.PI / 2, 0.9, 0.34, 0.42, new THREE.MeshBasicMaterial({ map: plate(ctx, '出口 ↑', 0.9 / 0.34, { bg: '#0c5a2c', fg: '#d8f2e0' }) }))
      m.position.y = 0.9
    },
    radio1: (ctx, t, grp) => radio(ctx, t, grp),
    radio2: (ctx, t, grp) => radio(ctx, t, grp)
  },

  build(ctx) {
    const { THREE, mesh, std, refs, level, game } = ctx
    const T = game.ch.tune
    flush(ctx, {
      steel: std({ color: 0xffffff, metalness: 0.45, roughness: 0.6 }),
      carton: std({ map: ctx.grime('#8d7350', { stains: 5 }), roughness: 0.95 })
    })
    const steel = std({ color: 0x6a6d72, metalness: 0.8, roughness: 0.4 })
    const basic = (color) => new THREE.MeshBasicMaterial({ color })
    const flat = (w, d, mat, x, z, y = 0.011) => {
      const m = mesh(new THREE.PlaneGeometry(w, d), mat, x, y, z)
      m.rotation.x = -Math.PI / 2
      m.castShadow = false
      return m
    }

    // 吊灯：灯灭之前仓储区是有光的
    refs.workMat = basic(0xffe2b0)
    for (const [x, z] of WORK) {
      mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.5, 5), steel, x, ctx.WALL_H - 0.25, z).castShadow = false
      mesh(new THREE.ConeGeometry(0.22, 0.16, 12, 1, true), std({ color: 0x23282a, metalness: 0.6, side: THREE.DoubleSide }), x, ctx.WALL_H - 0.56, z).castShadow = false
      mesh(new THREE.SphereGeometry(0.06, 8, 6), refs.workMat, x, ctx.WALL_H - 0.62, z).castShadow = false
    }
    {
      const [x, z] = DUTY
      mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.5, 5), steel, x, ctx.WALL_H - 0.25, z).castShadow = false
      mesh(new THREE.ConeGeometry(0.26, 0.18, 12, 1, true), std({ color: 0x3a3226, metalness: 0.5, side: THREE.DoubleSide }), x, ctx.WALL_H - 0.56, z).castShadow = false
      mesh(new THREE.SphereGeometry(0.07, 8, 6), basic(0xffd9a0), x, ctx.WALL_H - 0.62, z).castShadow = false
    }
    // 章节自己的三盏机动光源：按菲比所在的位置分给吊灯、冷库灯、理货员的警示灯、车灯、货梯
    refs.pool = [0, 1, 2].map(() => {
      const l = new THREE.PointLight(0xffffff, 0, 10, 1.5)
      level.add(l)
      return l
    })
    refs.fogBase = new THREE.Color(0x020304)
    refs.fogCold = new THREE.Color(0x0a1820)
    refs.fogTo = new THREE.Color()

    // 地上的空瓶
    const glassMat = std({ color: 0x4a6a48, roughness: 0.15, metalness: 0.2, emissive: 0x0c160c })
    refs.bottles = T.BOTTLES.map(([x, z]) => mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.26, 8), glassMat, x, 0.13, z))
    // 消防铃
    refs.bells = T.BELLS.map(([x, z, y], i) => {
      const g = new THREE.Group()
      g.position.set(x, y, z)
      level.add(g)
      const dome = mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.07, 18), std({ color: 0xb01c1c, metalness: 0.5, roughness: 0.35, emissive: 0x3a0606 }), 0, 0, 0, g)
      // 第一只在东墙的西面，第二只在货梯厅北墙的南面
      if (i === 0) dome.rotation.z = Math.PI / 2
      else dome.rotation.x = Math.PI / 2
      return g
    })

    // 坡道：西头是落下的卷帘，墙上的箭头往下指；防火门边立着一块「小心地滑」
    mesh(ctx.boxGeo(0.1, ctx.WALL_H, 7.6), std({ map: ctx.grime('#62686c', { grid: 8 }), metalness: 0.6, roughness: 0.5 }), -5.78, ctx.WALL_H / 2, 4)
    const paint = std({ color: 0x8a7620, roughness: 0.9 })
    for (const x of [-2, 2.5, 7]) {
      flat(1.6, 0.16, paint, x, 4)
      flat(0.5, 0.16, paint, x + 0.62, 3.84).rotation.z = 0.7
      flat(0.5, 0.16, paint, x + 0.62, 4.16).rotation.z = -0.7
    }
    const b1 = mesh(new THREE.PlaneGeometry(1.1, 0.5), new THREE.MeshStandardMaterial({ map: plate(ctx, 'B1 仓储', 2.2, { bg: '#1c2a34', fg: '#d8d2c0' }), roughness: 0.7, emissive: 0x10181c }), 9.83, 2.55, 4)
    b1.rotation.y = -Math.PI / 2
    b1.castShadow = false
    const wet = std({ color: 0xc9a21c, roughness: 0.6, emissive: 0x2a2004 })
    for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(0.3, 0.62, 0.02), wet, 8.7, 0.3, 6.1 + s * 0.09).rotation.x = s * 0.28

    // 冷库：四条南北向的轨道、几盏冷光灯
    for (const x of RAILS) mesh(new THREE.BoxGeometry(0.06, 0.08, 13.4), steel, x, RAIL_Y, 7).castShadow = false
    refs.coldMat = basic(0x9fd0e8)
    for (const [x, z] of COLD) mesh(new THREE.BoxGeometry(0.9, 0.05, 0.14), refs.coldMat, x, ctx.WALL_H - 0.04, z).castShadow = false
    // 保温门两侧的霜
    flat(3, 2.6, new THREE.MeshBasicMaterial({ color: 0x9ab4c0, transparent: true, opacity: 0.07, depthWrite: false }), 41.6, 7, 0.013)

    // 停车场：车位线、墙上的出口箭头
    const line = std({ color: 0xa8a08a, roughness: 0.9 })
    for (let x = 12.3; x < 44; x += 2.6) {
      flat(0.1, 4.6, line, x, 37.6)
      if (x > 22.6) flat(0.1, 4.2, line, x, 26.2)
    }
    flat(31, 0.1, line, 27.6, 35.25)

    // 货梯厅：门框、门楣上的指示灯、地上的警戒线；轿厢的地面、顶和灯
    for (const z of [30.62, 33.38]) mesh(new THREE.BoxGeometry(0.3, ctx.WALL_H, 0.16), steel, 57.86, ctx.WALL_H / 2, z)
    mesh(new THREE.BoxGeometry(0.3, 0.3, 2.92), steel, 57.86, 2.62, 32)
    refs.liftLamp = mesh(new THREE.BoxGeometry(0.06, 0.16, 0.5), basic(0x200808), 57.68, 2.62, 32)
    refs.liftLamp.castShadow = false
    const sign = mesh(new THREE.PlaneGeometry(0.8, 0.28), new THREE.MeshStandardMaterial({ map: plate(ctx, '货 梯', 0.8 / 0.28, { bg: '#1c2a34', fg: '#d8d2c0' }), roughness: 0.7, emissive: 0x141c20 }), 57.7, 2.94, 32)
    sign.rotation.y = -Math.PI / 2
    sign.castShadow = false
    for (let i = 0; i < 7; i++) flat(0.22, 0.34, i % 2 ? std({ color: 0x16161a }) : std({ color: 0xb89a1c, roughness: 0.8 }), 57.3, 30.9 + i * 0.36)
    const carFloor = std({ map: ctx.grime('#4a4e52', { grid: 6 }), metalness: 0.5, roughness: 0.6 })
    flat(4, 4, carFloor, 60, 32, 0.004)
    const top = mesh(new THREE.PlaneGeometry(4, 4), carFloor, 60, ctx.WALL_H - 0.3, 32)
    top.rotation.x = Math.PI / 2
    top.castShadow = false
    refs.carLamp = mesh(new THREE.BoxGeometry(1.6, 0.04, 1.6), basic(0x050505), 60, ctx.WALL_H - 0.33, 32)
    refs.carLamp.castShadow = false
    mesh(new THREE.BoxGeometry(0.05, 0.05, 3.4), steel, 61.78, 1.0, 32)
    // 楼层键只有一颗：顶层
    mesh(new THREE.BoxGeometry(0.28, 0.6, 0.04), steel, 59, 1.3, 30.19)
    refs.topKey = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 12), basic(0x201808), 59, 1.44, 30.22)
    refs.topKey.rotation.x = Math.PI / 2
    refs.topKey.castShadow = false

    // 响动荡开的圈
    refs.rings = [0, 1, 2, 3, 4, 5].map(() => {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.985, 1, 72), new THREE.MeshBasicMaterial({ color: 0xb8c4cc, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }))
      m.rotation.x = -Math.PI / 2
      m.visible = false
      level.add(m)
      return { mesh: m, t: 9, r: 1 }
    })
    refs.loud = 0
  },

  // 换章 / 回标题：HUD 里的那一条归还
  dispose(ctx) {
    ctx?.refs?.hud?.root.remove()
  },

  update(ctx, dt) {
    const { refs, game, scene } = ctx
    const T = game.ch.tune
    const p = game.p
    const f = game.flags
    const t = ctx.time
    const room = game.roomAt(p.x, p.z)
    const lit = game.blackout <= 0

    // 敌人的装扮与警示灯
    const want = []
    let heard = -1
    for (const e of game.enemies) {
      if (e.kind !== 'stocker' && e.kind !== 'hanger' && e.kind !== 'hungstaff') continue
      const rig = scene.rigFor(e)
      if (!rig.dressed) dress(ctx, e, rig)
      if (e.kind !== 'stocker') continue
      const lv = active(e) ? levelOf(e) : -1
      const d = Math.hypot(e.x - p.x, e.z - p.z)
      const blink = lv === 2 ? (Math.sin(t * 22) > 0 ? 1 : 0.25) : lv === 1 ? 0.7 + 0.3 * Math.sin(t * 9) : 0.55 + 0.45 * Math.sin(t * 2.4 + e.x)
      rig.beacon.color.setHex(lv < 0 ? 0x1a1206 : lv === 2 ? 0xff2a14 : lv === 1 ? 0xff8a20 : 0xd9902a).multiplyScalar(lv < 0 ? 1 : blink)
      if (lv < 0) continue
      if (d < 34) heard = Math.max(heard, lv)
      if (d < 24) want.push([d - 6, e.x - Math.sin(e.yaw) * 1.5, 1.35, e.z - Math.cos(e.yaw) * 1.5, lv === 2 ? 0xff2a14 : lv === 1 ? 0xff7a20 : 0xe09030, (lv === 2 ? 7 : lv === 1 ? 4.5 : 2.6) * blink, 6.5])
    }

    // 三盏机动光源
    const bright = !f.dark && lit
    if (bright && ['R', 'S', 'C', 'D'].includes(room)) {
      for (const [x, z] of WORK) want.push([Math.hypot(x - p.x, z - p.z), x, ctx.WALL_H - 0.75, z, 0xffd9a0, 10 * (Math.sin(t * 13 + x) > 0.97 ? 0.5 : 1), 11])
    }
    if (['S', 'D'].includes(room)) want.push([Math.hypot(DUTY[0] - p.x, DUTY[1] - p.z) - 5, DUTY[0], ctx.WALL_H - 0.8, DUTY[1], 0xffc88a, 13, 12])
    if (room === 'K' && lit) for (const [x, z] of COLD) want.push([Math.hypot(x - p.x, z - p.z), x, ctx.WALL_H - 0.3, z, 0x7fb8e0, 3.4, 9.5])
    if (room === 'P') want.push([Math.hypot(T.CAR.x - p.x, T.CAR.z - p.z) - 4, T.CAR.x, 1.5, T.CAR.z + 0.25, 0xffc88a, 2.6, 5.5])
    if (f.carOn) want.push([Math.hypot(T.CAR.x - p.x, T.CAR.z - 4 - p.z) - 8, T.CAR.x, 0.7, T.CAR.z - 3.6, 0xfff2d0, 26, 16])
    const fake = game.b1.fake > 0
    if (game.stage >= 7 && room === 'L') {
      if (fake) want.push([-9, 60, 2.5, 32, 0xc8ffd0, 11 * (Math.random() < 0.9 ? 1 : 0.4), 11])
      else if (game.stage >= 8) want.push([-9, 60, 2.5, 32, 0xffe2b0, 13, 12])
      else want.push([-5, 57.3, 2.6, 32, 0xff8a20, 3 + 2.5 * Math.sin(t * 5), 7])
    }
    want.sort((a, b) => a[0] - b[0])
    refs.pool.forEach((l, i) => {
      const w = want[i]
      if (!w) return (l.intensity = 0)
      l.position.set(w[1], w[2], w[3])
      l.color.setHex(w[4])
      l.intensity = w[5]
      l.distance = w[6]
    })
    refs.workMat.color.setScalar(bright ? 1 : 0.03)
    refs.coldMat.color.setHex(0x9fd0e8).multiplyScalar(lit ? 0.55 + 0.08 * Math.sin(t * 31) : 0.02)
    // 灯灭之前，仓储区的环境光亮一档：理货员的轮廓隔着两条巷子也读得出来
    if (bright && room !== 'K' && room !== 'P' && room !== 'L') scene.hemi.intensity += 0.2
    // 停车场没通电之前也留一点底光：柱子和车的轮廓要读得出来
    // （实看过截图：+0.3 时手电光锥以外是全黑的，盖着布的那排车一辆都看不见）
    if (room === 'P' && !game.power) scene.hemi.intensity += 0.62
    // 冷库起雾；停车场空旷，雾淡一些
    const fog = scene.scene.fog
    const k = Math.min(1, dt * 2)
    fog.color.lerp(refs.fogTo.copy(room === 'K' ? refs.fogCold : refs.fogBase), k)
    fog.density += ((room === 'K' ? 0.075 : room === 'P' ? 0.046 : 0.055) - fog.density) * k

    // 储物箱：开对的那格一直开着；开错的弹开一下又自己摔上
    refs.boxes.forEach((b, n) => {
      if (!b) return
      const age = t - b.t
      let a = 0
      if (n === 8) a = 1.0
      else if (f['box' + n]) a = n === T.KEYBOX ? ease(clamp(age / 0.5)) * 1.75 : age < 0.75 ? ease(clamp(age / 0.3)) * 1.2 : Math.max(0, 1.2 - (age - 0.75) * 16)
      b.pivot.rotation.y = -a
      b.led.material.color.setHex(n === 8 ? 0x101010 : game.stage < 2 ? 0xff2030 : f['box' + n] ? 0x2a2a20 : 0x30ff70)
    })
    refs.cabDoor.rotation.y += ((f.cabOpen ? 1.9 : 0) - refs.cabDoor.rotation.y) * Math.min(1, dt * 4)
    refs.cabLock.visible = !f.cabOpen
    refs.bottles.forEach((m, i) => {
      if (!f['bt' + i] || m.userData.down) return
      m.userData.down = true
      m.rotation.set(Math.PI / 2, 0, i * 1.7)
      m.position.y = 0.04
    })
    refs.bells.forEach((g, i) => {
      const on = game.b1.bells[i] > 0
      g.scale.setScalar(on ? 1 + 0.06 * Math.sin(t * 90) : 1)
    })
    for (const id in refs.radios || {}) {
      const on = game.b1.radios.some((r) => r.id === id)
      refs.radios[id].material.color.setHex(on ? (Math.sin(t * 20) > 0 ? 0xffb040 : 0x402808) : f[id] ? 0x0c0c0c : 0x208a3a)
    }

    // 车、发电机
    refs.headMat.color.setHex(f.carOn ? 0xfff6dc : 0x1a1a18)
    refs.trunkLid.rotation.x += ((f.trunk ? -1.15 : 0) - refs.trunkLid.rotation.x) * Math.min(1, dt * 5)
    const h = game.holds.gen
    refs.crank.visible = game.power || !!h?.v || (game.has('crank') && game.stage >= 5 && room === 'P' && Math.hypot(T.GEN.x - p.x, T.GEN.z - p.z) < 2.4)
    refs.flywheel.rotation.x = game.power ? t * 19 : (h?.v || 0) * 26
    refs.genLamp.material.color.setHex(game.power ? 0x30ff70 : 0xff2030)

    // 货梯：读卡器的小屏、门楣的灯、轿厢里的灯
    const open = game.doors.LF.open
    refs.liftScreen.material.color.setHex(!game.power ? 0x050607 : game.stage >= 8 ? 0x30ff70 : game.stage === 7 ? (Math.sin(t * 4) > 0 ? 0xffa020 : 0x5a3808) : 0xc81e2e)
    refs.liftLamp.material.color.setHex(game.stage >= 8 ? 0x30ff70 : fake ? 0xc8ffd0 : game.stage === 7 ? (Math.sin(t * 5) > 0 ? 0xff8a20 : 0x3a1c04) : 0x200808)
    refs.carLamp.material.color.setHex(open ? (fake ? 0xc8ffd0 : 0xffe9c4) : 0x050505)
    refs.topKey.material.color.setHex(open && !fake ? 0xffc860 : 0x201808)

    // 响动的圈
    for (const r of refs.rings) {
      r.t += dt
      const u = r.t / 0.9
      r.mesh.visible = u < 1
      if (u >= 1) continue
      r.mesh.scale.setScalar(Math.max(0.2, r.r * (1 - (1 - u) ** 2)))
      r.mesh.material.opacity = 0.34 * (1 - u)
    }
    refs.loud = Math.max(0, refs.loud - dt * 0.8)

    // HUD：附近有理货员在干活才显示
    if (refs.hud === undefined) refs.hud = makeHud()
    const hud = refs.hud
    if (hud) {
      const on = heard >= 0 && !p.dead
      if (on !== hud.on) hud.root.style.opacity = (hud.on = on) ? 0.95 : 0
      if (on) {
        const [text, color] = HEARD[heard]
        if (text !== hud.text) {
          hud.label.textContent = hud.text = text
          hud.label.style.color = hud.bar.style.background = color
        }
        const w = Math.round(Math.max(p.running ? 0.5 : 0, refs.loud) * 20) * 5
        if (w !== hud.w) hud.bar.style.width = (hud.w = w) + '%'
      }
    }
  },

  start({ ui }) {
    // 过场里已经说过那页纸；这里接的是它前一句「像有人推着一辆车」
    ui.say('是轮子的声音。不是空调。', 'think')
  },

  // 规则事件 → 本章的声音与台词。通用反馈（拾取音、枪声…）由 main.js 先处理过了。
  event(ev, { game, scene, audio, ui, later, binding }) {
    const p = game.p
    const f = game.flags
    const refs = scene.ctx.refs
    const at = (reach) => audio.at(ev.x, ev.z, reach)
    switch (ev.type) {
      case 'din':
        ring(scene, game, ev)
        dinSound(audio, ev, later)
        if (ev.src === 'bottle' && !f.bottleSaid) {
          f.bottleSaid = true
          ui.say('碰倒了一只瓶子。它听得见。', 'think')
        }
        break
      case 'cartRoll': {
        // 那只总是卡住的轮子：它在哪儿，听这个
        const a = at(0.13)
        audio.tone(ev.fast ? 1320 : 990, 0.1, { to: ev.fast ? 1560 : 1080, type: 'triangle', vol: 0.13 * a.vol * (ev.fast ? 1.5 : 1), pan: a.pan, rev: 0.5 })
        audio.noise(0.3, { freq: 220, vol: 0.3 * a.vol, pan: a.pan, rev: 0.3 })
        break
      }
      case 'stockerHear': {
        const a = at(0.1)
        audio.noise(0.25, { type: 'bandpass', freq: 1400, q: 3, vol: 0.3 * a.vol, pan: a.pan, rev: 0.6 })
        audio.tone(ev.level === 'charge' ? 196 : 262, 0.7, { to: ev.level === 'charge' ? 98 : 196, type: 'sawtooth', cut: 900, vol: 0.2 * (0.4 + a.vol), pan: a.pan, rev: 0.7, attack: 0.02 })
        if (ev.level === 'charge') audio.sting(0.45)
        if (!f.heardTip) {
          f.heardTip = true
          ui.say('它听见了。别跑——走开，离刚才出声的地方远一点。', 'tip')
        }
        break
      }
      case 'stockerWindup': {
        const a = at()
        audio.noise(0.46, { type: 'bandpass', freq: 300, to: 1700, q: 2, vol: 0.4 * a.vol, pan: a.pan, attack: 0.3 })
        break
      }
      case 'stockerSwing': {
        const a = at()
        audio.noise(0.26, { type: 'bandpass', freq: 1900, to: 260, q: 1.4, vol: 0.5 * a.vol, pan: a.pan })
        audio.noise(0.2, { freq: 300, vol: 0.5 * a.vol, pan: a.pan, rev: 0.5, when: audio.ctx ? audio.ctx.currentTime + 0.12 : 0 })
        scene.shake(0.09 * a.vol)
        break
      }
      case 'kill':
        if (ev.kind === 'stocker') {
          audio.noise(0.7, { freq: 500, to: 120, vol: 0.6, rev: 0.7 })
          audio.tone(70, 1.2, { to: 34, type: 'sawtooth', cut: 500, vol: 0.3, rev: 0.6 })
          scene.shake(0.08)
          if (!f.stockerDown) {
            f.stockerDown = true
            ui.say('它趴在车上。车还在往前滑。', 'think')
          }
        }
        break
      case 'shot':
        if (ev.weapon === 'shotgun') {
          // 长枪的后坐：镜头多抬一截、多晃一下，枪口焰更亮
          scene.kick = 2.3
          scene.shake(0.11)
          // 枪口焰压在 150：再亮整屏都是白的，看不见它们被掀出去
          scene.flash.intensity = 150
          const n = new Set(ev.hits.filter((q) => q.enemy).map((q) => q.enemy)).size
          if (n) scene.impactPush = n > 1 ? 1.3 : 0.9
          // 泵动：退壳、上膛两声，正好落在下一枪能打之前
          later(0.34, () => audio.noise(0.05, { type: 'bandpass', freq: 1500, q: 3, vol: 0.5 }))
          later(0.36, () => audio.tone(190, 0.07, { to: 120, type: 'square', cut: 900, vol: 0.16 }))
          later(0.56, () => audio.noise(0.06, { type: 'bandpass', freq: 950, q: 3, vol: 0.6 }))
          later(0.58, () => audio.tone(150, 0.09, { to: 85, type: 'square', cut: 800, vol: 0.2 }))
        }
        break
      case 'pickup':
        if (ev.id === 'crank') ui.say('摇把。方榫上的划痕对得上。', 'think')
        break
      case 'saved':
        if (ev.id === 'signin' && !f.signSaid) {
          f.signSaid = true
          ui.say(['签到机吐出一张小票：「№8　菲比」。没有人问过名字。', '桌上那本值班记录，是周叔的字。'], 'think')
        }
        break
      case 'boxOpen':
        if (refs.boxes?.[ev.n]) refs.boxes[ev.n].t = scene.time
        audio.creak(p.x, p.z - 1, false)
        if (!ev.key) {
          later(0.8, () => {
            audio.noise(0.3, { freq: 600, vol: 0.9, rev: 0.8 })
            audio.tone(140, 0.4, { to: 60, type: 'square', cut: 700, vol: 0.3, rev: 0.6 })
            scene.shake(0.06)
          })
        }
        break
      case 'cabOpen':
        audio.noise(0.08, { type: 'bandpass', freq: 1200, q: 4, vol: 0.3 })
        audio.tone(300, 0.7, { to: 170, type: 'sawtooth', cut: 800, q: 6, vol: 0.07, rev: 0.6, attack: 0.1 })
        ui.say('一支长枪，枪带上系着一把钥匙。还有两发弹。', 'think')
        break
      case 'radioOn':
        audio.noise(0.05, { type: 'bandpass', freq: 2400, q: 4, vol: 0.3 })
        ui.say('旋钮拧到头。它会响上一阵。', 'think')
        break
      case 'bell':
        if (!f.bellSaid) {
          f.bellSaid = true
          ui.say('铃响了。它只认最响的那一处。', 'think')
        }
        break
      case 'flickWarn':
        scene.flicker(0.5)
        audio.tone(110, 0.5, { type: 'sawtooth', cut: 1200, vol: 0.07 })
        audio.noise(0.4, { type: 'highpass', freq: 5000, vol: 0.05 })
        break
      case 'railSlide': {
        const a = at(0.16)
        audio.noise(0.34, { type: 'bandpass', freq: 2500 + Math.random() * 800, q: 7, vol: 0.34 * a.vol, pan: a.pan, rev: 0.6, attack: 0.05 })
        audio.tone(90, 0.3, { type: 'square', cut: 400, vol: 0.12 * a.vol, pan: a.pan })
        break
      }
      case 'wave':
        audio.groan(p.x - 9, p.z, true)
        audio.noise(0.6, { type: 'bandpass', freq: 300, q: 2, vol: 0.25, pan: -0.5, rev: 0.7 })
        break
      case 'power':
        ui.say('灯亮了。卷帘在往上走——发电机也在吼。', 'think')
        break
      case 'scare':
        scare(ev, { game, scene, audio, ui, later, binding })
        break
    }
  }
}

function radio(ctx, t, grp) {
  const { THREE, mesh, std, refs } = ctx
  mesh(new THREE.BoxGeometry(0.28, 0.17, 0.1), std({ color: 0x2a2620, roughness: 0.6 }), 0, 0.085, 0, grp)
  mesh(new THREE.BoxGeometry(0.12, 0.1, 0.01), std({ color: 0x0c0c0c, roughness: 1 }), -0.06, 0.09, 0.052, grp)
  mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.34, 5), std({ color: 0x9a9da2, metalness: 0.9, roughness: 0.3 }), 0.11, 0.32, -0.02, grp).rotation.z = -0.35
  const led = mesh(new THREE.SphereGeometry(0.014, 6, 6), new THREE.MeshBasicMaterial({ color: 0x208a3a }), 0.08, 0.12, 0.054, grp)
  led.castShadow = false
  ;(refs.radios ||= {})[t.id] = led
}

// 各种响动自己的声音（奔跑、枪声、踢击已经有了）
function dinSound(audio, ev, later) {
  const a = audio.at(ev.x, ev.z, 0.09)
  const o = { pan: a.pan, rev: 0.6 }
  const now = audio.ctx ? audio.ctx.currentTime : 0
  switch (ev.src) {
    case 'bottle':
      audio.tone(2300, 0.22, { to: 1700, type: 'triangle', vol: 0.3 * a.vol, ...o })
      audio.noise(0.5, { type: 'highpass', freq: 3800, vol: 0.2 * a.vol, ...o })
      for (let i = 1; i < 5; i++) audio.tone(2600 - i * 130, 0.08, { type: 'triangle', vol: 0.12 * a.vol / i, when: now + i * 0.11, ...o })
      break
    case 'radio': {
      // 一段没调准的台：沙沙声里漏出半句曲子
      audio.noise(0.85, { type: 'bandpass', freq: 2100, q: 1.2, vol: 0.34 * a.vol, ...o })
      const base = [392, 440, 494, 587, 659][Math.floor(Math.random() * 5)]
      for (let i = 0; i < 3; i++) audio.tone(base * [1, 1.25, 1.5][i], 0.24, { type: 'square', cut: 1800, vol: 0.09 * a.vol, when: now + i * 0.27, ...o })
      break
    }
    case 'bell':
      for (let i = 0; i < 6; i++) {
        audio.tone(1960, 0.1, { type: 'square', cut: 5200, vol: 0.2 * a.vol, when: now + i * 0.11, ...o })
        audio.tone(2470, 0.1, { type: 'triangle', vol: 0.16 * a.vol, when: now + i * 0.11, ...o })
      }
      break
    case 'engine':
      audio.tone(52, 0.85, { to: 58, type: 'sawtooth', cut: 420, vol: 0.5 * a.vol, attack: 0.05, ...o })
      audio.noise(0.85, { freq: 260, vol: 0.4 * a.vol, attack: 0.05, ...o })
      break
    case 'gen':
      audio.tone(74, 0.85, { to: 70, type: 'square', cut: 520, vol: 0.4 * a.vol, attack: 0.03, ...o })
      for (let i = 0; i < 6; i++) audio.noise(0.06, { freq: 500, vol: 0.5 * a.vol, when: now + i * 0.13, pan: a.pan })
      break
    case 'crank':
      for (let i = 0; i < 4; i++) audio.noise(0.09, { type: 'bandpass', freq: 380, q: 2, vol: 0.7 * a.vol, when: now + i * 0.16, ...o })
      audio.tone(64, 0.7, { type: 'sawtooth', cut: 400, vol: 0.35 * a.vol, ...o })
      break
    case 'buzzer':
      audio.tone(185, 1.1, { type: 'square', cut: 1600, vol: 0.34, attack: 0.01, ...o })
      audio.tone(187, 1.1, { type: 'sawtooth', cut: 1600, vol: 0.2, attack: 0.01, ...o })
      break
  }
}

function scare(ev, { game, scene, audio, ui, later, binding }) {
  const p = game.p
  switch (ev.id) {
    case 'stocker':
      audio.sting(0.5)
      ui.say('……它推着车。车上码的不是货。', 'think')
      ui.say('理货员看不见你。走过去没事；跑、开枪、碰倒东西，它会找过来。左下角是你弄出的动静。', 'tip')
      break
    case 'post':
      ui.say('它停在收货间门口，一件一件往上码。', 'think')
      ui.say('它只认最响的那一处：拧开货架上的收音机（' + binding('interact') + '），或者开枪打响墙上的消防铃。', 'tip')
      break
    case 'ambush':
      audio.blackout()
      later(1.0, () => {
        audio.sting(1.1)
        scene.flicker(1)
        ui.say('灯。——货箱后面，有东西站起来了。', 'think', true)
        // 排在这句后面：捡枪那一下就说的话，会被上面这句顶掉
        ui.say('霰弹枪：等它们挤到跟前再打，一枪掀翻一排。弹很少——滚轮或数字键换回手枪。', 'tip')
      })
      break
    case 'cold':
      ui.say('一排一排，挂在钩子上。……别数。', 'think')
      break
    case 'coldShift':
      later(0.7, () => {
        audio.creak(p.x + 2, p.z, false)
        ui.say('手电闪了一下。刚才，它不在这一格。', 'think')
      })
      break
    case 'count':
      audio.blackout()
      later(1.2, () => {
        audio.sting(1)
        scene.flicker(0.8)
        ui.say('七、八、九……十。', 'think', true)
      })
      break
    case 'card':
      audio.blackout()
      later(1.3, () => {
        audio.sting(0.9)
        scene.flicker(0.9)
        ui.say('夹子松开的时候，钩子上是空的。', 'think', true)
        ui.say('盯着它们走。手电一闪，它们就动。', 'tip')
      })
      break
    case 'parking':
      ui.say('车位上的车都盖着布。只有一辆没有。', 'think')
      break
    case 'engine':
      audio.noise(0.9, { freq: 900, to: 200, vol: 0.5, rev: 0.5 })
      audio.tone(40, 1.1, { to: 56, type: 'sawtooth', cut: 500, vol: 0.5, attack: 0.2 })
      scene.shake(0.05)
      ui.say('发动机响了。油表的针没有动。', 'think')
      break
    case 'hall':
      if (!game.power) ui.say('货梯厅。读卡器是黑的。', 'think')
      break
    case 'fakeLift':
      audio.tone(988, 0.5, { type: 'triangle', vol: 0.2, rev: 0.7 })
      audio.tone(784, 0.8, { type: 'triangle', vol: 0.2, rev: 0.7, when: audio.ctx ? audio.ctx.currentTime + 0.4 : 0 })
      later(1.6, () => ui.say('门开了。——广播还没有响。', 'think', true))
      break
    case 'fakeGone':
      audio.noise(0.5, { freq: 300, vol: 0.7, rev: 0.8 })
      audio.tone(60, 1.6, { to: 30, vol: 0.4, rev: 0.6 })
      ui.say(ev.n ? '门合上了。进去的那两个没有再出声。' : '门合上了。里面的灯，是往下走的。', 'think')
      break
    case 'trap':
      audio.sting(1.2)
      scene.shake(0.2)
      ui.say('里面没有按钮。', 'think', true)
      break
    case 'liftArrive':
      audio.tone(988, 0.5, { type: 'triangle', vol: 0.22, rev: 0.7 })
      audio.tone(1319, 0.9, { type: 'triangle', vol: 0.22, rev: 0.7, when: audio.ctx ? audio.ctx.currentTime + 0.35 : 0 })
      break
  }
}
