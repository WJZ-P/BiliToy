// 第三章的画面与声音（只在浏览器里跑；three 由渲染层从 ctx 递进来，这里不 import）。
// 这一层的吓人之处是「太正常」：灯全亮、放着商场音乐、指示牌一块不缺。
// 所以平时把雾和环境光调亮；广播说「闭上眼睛」的那几秒整层熄灯，才回到前两章的黑。
import { LINES, BELLS, enemies } from './map.js'

const mtof = (m) => 440 * 2 ** ((m - 69) / 12)
const BRIGHT = [0x7f8587, 0.018]
const DARK = [0x020304, 0.055]
// 整层的「亮」：环境光给得克制，靠下面换上的浅色墙地把屋子托亮（光给多了白的东西先过曝）
const AMBIENT = 0.8
// 店长战各阶段前厅顶灯暗掉的比例（下标是阶段）
const PHASE_DIM = [0, 0, 0.42, 0.68]

// 声音只能从事件回调里拿到；每帧要用的（商场音乐）在这里留一个引用
let A = null

// 广播里立刻开口的句子：不叮咚、不等，字幕跟着录音时长走
function speakNow(c, id) {
  const [style, text] = LINES[id]
  const info = c.audio.voice?.info?.(id)
  c.audio.speak?.(id)
  if (info && style === 'pa') c.audio.duckFor?.(info.duration)
  c.ui.say(text, style, true, info?.duration || 0)
}

// 商场音乐：四小节的电梯爵士，一直循环。广播一开口它就停——这是最早的预告
const CHORDS = [[48, 64, 67, 71], [45, 64, 67, 72], [50, 65, 69, 72], [43, 62, 65, 71]]
function muzak(audio, step) {
  const o = { dest: audio.music, rev: 0.5, cut: 1900 }
  const [bass, a, b, c] = CHORDS[(step >> 3) % 4]
  const i = step % 8
  if (i === 0 || i === 5) audio.tone(mtof(bass), 0.5, { ...o, type: 'triangle', vol: 0.05 })
  if (i === 2 || i === 6) for (const n of [a, b]) audio.tone(mtof(n), 0.32, { ...o, type: 'triangle', vol: 0.022 })
  if (i === 3) audio.tone(mtof(c), 0.5, { ...o, vol: 0.03 })
  if (i % 2 === 1) audio.noise(0.04, { type: 'highpass', freq: 6000, vol: 0.008, dest: audio.music })
  if (i === 4 || (i === 7 && (step >> 3) % 2)) audio.tone(mtof([c + 12, b + 12, a + 12][(step >> 2) % 3]), 0.42, { ...o, vol: 0.028 })
}

export const view = {
  props: {
    pillar(ctx, p) {
      const { THREE, mesh, std } = ctx
      const mat = ctx.refs.pillarMat ||= std({ color: 0xc9c2b4, roughness: 0.55 })
      mesh(new THREE.BoxGeometry(p.sx, p.h, p.sz), mat, p.x, p.h / 2, p.z)
      mesh(new THREE.BoxGeometry(p.sx + 0.14, 0.16, p.sz + 0.14), ctx.mats.case, p.x, 0.08, p.z)
      mesh(new THREE.BoxGeometry(p.sx + 0.14, 0.12, p.sz + 0.14), ctx.mats.case, p.x, p.h - 0.06, p.z)
    },
    // 售货亭：卷帘拉下来了，招牌还亮着
    kiosk(ctx, p) {
      const { THREE, mesh, std, refs } = ctx
      const n = refs.kiosks = (refs.kiosks || 0) + 1
      const body = std({ color: [0xb9a58c, 0x8fa3a8, 0xb79aa0, 0x9aa88c][n % 4], roughness: 0.7 })
      mesh(new THREE.BoxGeometry(p.sx, p.h - 0.3, p.sz), body, p.x, (p.h - 0.3) / 2, p.z)
      mesh(new THREE.BoxGeometry(p.sx + 0.3, 0.3, p.sz + 0.3), ctx.mats.case, p.x, p.h - 0.15, p.z)
      for (const s of [-1, 1]) {
        const shut = mesh(new THREE.BoxGeometry(p.sx - 0.5, 1.0, 0.04), ctx.mats.rack, p.x, 1.45, p.z + s * (p.sz / 2 + 0.01))
        shut.castShadow = false
        const sign = mesh(new THREE.BoxGeometry(p.sx - 0.3, 0.24, 0.05), new THREE.MeshBasicMaterial({ color: [0xffd9a0, 0xbfe6ff, 0xffc4d0, 0xd8f5b0][n % 4] }), p.x, p.h - 0.15, p.z + s * (p.sz / 2 + 0.16))
        sign.castShadow = false
        ;(refs.glow ||= []).push(sign.material)
      }
    },
    planter(ctx, p) {
      const { THREE, mesh, std, refs } = ctx
      const leaf = refs.leafMat ||= std({ color: 0x2f5d3a, roughness: 0.8 })
      mesh(new THREE.BoxGeometry(p.sx, 0.5, p.sz), ctx.mats.podium, p.x, 0.25, p.z)
      const n = Math.max(2, Math.round(Math.max(p.sx, p.sz) / 0.6))
      for (let i = 0; i < n; i++) {
        const k = n === 1 ? 0 : i / (n - 1) - 0.5
        const r = 0.26 + (i % 2) * 0.07
        const m = mesh(new THREE.IcosahedronGeometry(r, 1), leaf, p.x + (p.sx > p.sz ? k * (p.sx - 0.5) : 0), 0.5 + r * 0.9 + (i % 3) * 0.08, p.z + (p.sx > p.sz ? 0 : k * (p.sz - 0.5)))
        m.scale.y = 1.25
      }
    },
    // 播音台：一长条调音台，两只话筒，两个座位
    console(ctx, p) {
      const { THREE, mesh, std, refs, tex } = ctx
      mesh(new THREE.BoxGeometry(p.sx, p.h, p.sz), ctx.mats.case, p.x, p.h / 2, p.z)
      const panel = mesh(new THREE.BoxGeometry(p.sx - 0.3, 0.05, 0.6), std({
        color: 0x2a2d33, roughness: 0.5,
        emissiveMap: tex(128, (g, S) => {
          g.fillStyle = '#000'
          g.fillRect(0, 0, S, S)
          for (let x = 0; x < 16; x++) for (let y = 0; y < 5; y++) {
            g.fillStyle = ['#ff3b30', '#ffd35a', '#5aff8a', '#5ab4ff'][(x * 7 + y * 3) % 4]
            if ((x * 5 + y * 11) % 3) g.fillRect(x * 8 + 2, y * 24 + 8, 3, 3)
          }
        }),
        emissive: 0xffffff, emissiveIntensity: 0.9
      }), p.x, p.h + 0.12, p.z - 0.2)
      panel.rotation.x = 0.5
      refs.panel = panel.material
      const steel = std({ color: 0x1b1c20, metalness: 0.7, roughness: 0.4 })
      for (const x of [47, 49]) {
        const arm = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 6), steel, x, p.h + 0.18, p.z + 0.36)
        arm.rotation.x = 0.5
        const head = mesh(new THREE.CapsuleGeometry(0.035, 0.07, 4, 8), steel, x, p.h + 0.38, p.z + 0.5)
        head.rotation.x = 1.2
      }
      // 话筒上的红灯：亮着就是还在播
      const led = () => new THREE.MeshBasicMaterial({ color: 0xff2a1c })
      refs.onAir = [mesh(new THREE.SphereGeometry(0.02, 8, 6), led(), 47, p.h + 0.47, p.z + 0.47).material]
      // 桌下的总闸
      mesh(new THREE.BoxGeometry(0.3, 0.4, 0.1), ctx.mats.cabinet, 45, 0.35, p.z + p.sz / 2 + 0.05)
      refs.lever = mesh(new THREE.BoxGeometry(0.06, 0.24, 0.06), std({ color: 0xb01c1c, roughness: 0.4 }), 45, 0.46, p.z + p.sz / 2 + 0.13)
    }
  },

  build(ctx) {
    const { THREE, mesh, std, refs, tex, level, game, WALL_H } = ctx
    refs.glow ||= []
    refs.bells = {}
    const basic = (color) => new THREE.MeshBasicMaterial({ color })
    const flat = (m) => {
      m.castShadow = m.receiveShadow = false
      return m
    }
    // 指示牌：face 是牌面朝向（n 朝北 / s 朝南 / e 朝东 / w 朝西）
    const sign = (text, w, h, x, y, z, face, bg = '#1c2b36', fg = '#ece6d4', lit = true) => {
      const map = tex(512, (g, S) => {
        g.fillStyle = bg
        g.fillRect(0, 0, S, S)
        g.fillStyle = fg
        g.textAlign = 'center'
        g.textBaseline = 'middle'
        g.translate(S / 2, S / 2)
        // 画布是方的，牌子是长的：字先压扁，贴上去正好
        g.scale(h / w, 1)
        g.font = `bold ${Math.floor(Math.min(S * 0.6, S * (w / h) * 0.84 / text.length))}px "Microsoft YaHei", "PingFang SC", sans-serif`
        g.fillText(text, 0, 12)
      })
      const mat = new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide })
      const m = flat(mesh(new THREE.PlaneGeometry(w, h), mat, x, y, z))
      m.rotation.y = { s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 }[face]
      if (lit) refs.glow.push(mat)
      return m
    }
    // 环境光：整层的「亮」主要靠它，随 g.power 开关
    refs.amb = new THREE.AmbientLight(0xf2f0ea, 0)
    level.add(refs.amb)
    // 店长战后两个阶段前厅里的应急红光（平时不亮）
    refs.alarm = new THREE.PointLight(0xff3a24, 0, 24, 1.5)
    refs.alarm.position.set(47, WALL_H - 0.5, 23)
    level.add(refs.alarm)
    refs.k = game.power ? 1 : 0
    // 天花上的灯板
    refs.panelMat = basic(0xffffff)
    for (const [x, z] of game.ch.lamps) flat(mesh(new THREE.BoxGeometry(2.4, 0.03, 1.2), refs.panelMat, x, WALL_H - 0.02, z))

    // 货梯：门已经合上了，楼层灯还亮着
    const steel = std({ color: 0x8a9096, metalness: 0.8, roughness: 0.35 })
    for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(0.06, 2.3, 0.88), steel, 0.2, 1.15, 4.5 + s * 0.45)
    mesh(new THREE.BoxGeometry(0.1, 0.16, 2.1), ctx.mats.case, 0.22, 2.38, 4.5)
    refs.glow.push(flat(mesh(new THREE.BoxGeometry(0.03, 0.1, 0.3), basic(0xffb347), 0.29, 2.38, 4.5)).material)
    sign('顶层　·　行政 / 广播', 2.6, 0.36, 9.82, 2.55, 4.5, 'w')

    // 办公区：每张桌子一把椅子、一台亮着的屏幕；南墙上是在岗表
    const chairMat = std({ color: 0x2b2f36, roughness: 0.8 })
    const chair = (x, z, yaw) => {
      const g = new THREE.Group()
      g.position.set(x, 0, z)
      g.rotation.y = yaw
      level.add(g)
      mesh(new THREE.BoxGeometry(0.46, 0.06, 0.46), chairMat, 0, 0.38, 0.02, g)
      mesh(new THREE.BoxGeometry(0.44, 0.5, 0.05), chairMat, 0, 0.7, 0.25, g)
      mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.36, 6), ctx.mats.rack, 0, 0.18, 0.02, g)
      mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.03, 10), ctx.mats.rack, 0, 0.015, 0.02, g)
    }
    refs.screenMat = basic(0xb7cbd8)
    for (const e of enemies) {
      if (e.kind !== 'clerk') continue
      chair(e.x, e.z, e.yaw)
      const s = e.yaw ? 1 : -1
      flat(mesh(new THREE.BoxGeometry(0.56, 0.36, 0.04), refs.screenMat, e.x, 1.02, e.z + s * 1.12))
      mesh(new THREE.BoxGeometry(0.08, 0.14, 0.08), ctx.mats.case, e.x, 0.84, e.z + s * 1.14)
      mesh(new THREE.BoxGeometry(0.42, 0.02, 0.15), ctx.mats.case, e.x, 0.79, e.z + s * 0.8)
    }
    const board = flat(mesh(new THREE.PlaneGeometry(1.3, 0.9), new THREE.MeshBasicMaterial({
      map: tex(256, (g, S) => {
        g.fillStyle = '#e9e4d6'
        g.fillRect(0, 0, S, S)
        g.fillStyle = '#26323b'
        g.fillRect(0, 0, S, 44)
        g.fillStyle = '#3b3b3b'
        for (let r = 0; r < 4; r++) {
          g.fillRect(18, 70 + r * 44, 46, 10)
          g.fillRect(86, 70 + r * 44, 60, 10)
          g.fillRect(170, 70 + r * 44, r === 3 ? 62 : 40, 10)
        }
        g.fillStyle = '#9a1c1c'
        g.fillRect(14, 70 + 3 * 44 - 8, S - 28, 2)
      })
    }), 17, 1.55, 12.82))
    board.rotation.y = Math.PI
    refs.glow.push(board.material)
    sign('人事部', 1.2, 0.36, 29.82, 2.52, 6.5, 'w')
    sign('中庭回廊　·　广播室', 2.6, 0.36, 20, 2.55, 12.82, 'n')

    // 人事部：没有拨号盘的电话，线接在广播分线盒上；档案柜上的密码盘
    mesh(new THREE.BoxGeometry(0.26, 0.07, 0.2), ctx.mats.case, 37, 0.82, 3.25)
    mesh(new THREE.BoxGeometry(0.07, 0.05, 0.24), ctx.mats.case, 36.93, 0.88, 3.25).rotation.y = 0.2
    refs.phoneLed = flat(mesh(new THREE.BoxGeometry(0.03, 0.02, 0.03), basic(0xff2a1c), 37.08, 0.865, 3.2)).material
    mesh(new THREE.BoxGeometry(0.1, 0.3, 0.4), ctx.mats.cabinet, 39.78, 0.4, 5.4)
    const cable = mesh(new THREE.BoxGeometry(3.3, 0.025, 0.025), ctx.mats.case, 38.4, 0.015, 4.5)
    cable.rotation.y = -Math.atan2(5.4 - 3.7, 39.7 - 37.1)
    refs.cabLed = flat(mesh(new THREE.BoxGeometry(0.12, 0.16, 0.03), basic(0xc81e2e), 33.2, 1.2, 11.83)).material

    // 回廊：横幅、服务台、登记机
    for (const z of [17.4, 28.6]) for (const face of ['s', 'n']) {
      sign('营业中', 3.2, 0.8, 20, 2.62, z + (face === 's' ? 0.02 : -0.02), face, '#8c1a22', '#f4ecd8').material.side = THREE.FrontSide
    }
    sign('服务台　·　访客登记', 3, 0.4, 4, 2.5, 32.82, 'n')
    mesh(new THREE.BoxGeometry(0.34, 0.16, 0.26), ctx.mats.cabinet, 3.3, 1.13, 30.6)
    refs.regLed = flat(mesh(new THREE.BoxGeometry(0.05, 0.03, 0.02), basic(0x30ff70), 3.3, 1.19, 30.46)).material
    sign('前厅　→', 1.6, 0.36, 39.82, 2.6, 19.4, 'w')

    // 前厅：三只呼叫铃、广播室门头
    // 整套贴着墙面做薄（突出不到 10 厘米）：镜头贴墙时离墙面 25 厘米，原先那只伸出来四十厘米的铃会把镜头吞进去。
    // 铃本身小，远处靠头顶那块亮着的牌子找：能按是亮的，没复位是暗的。
    const brass = std({ color: 0xc9a44a, metalness: 0.8, roughness: 0.3 })
    refs.bellSigns = {}
    for (const id of BELLS) {
      const t = game.thing(id)
      // 所在墙面的位置与朝屋里的法线
      const [nx, nz] = t.x < 41 ? [1, 0] : t.x > 53 ? [-1, 0] : [0, -1]
      const grp = new THREE.Group()
      grp.position.set(nx ? (nx > 0 ? 40.16 : 53.84) : t.x, t.y, nz ? 30.84 : t.z)
      grp.rotation.y = Math.atan2(nx, nz)
      level.add(grp)
      mesh(new THREE.BoxGeometry(0.4, 0.5, 0.03), ctx.mats.case, 0, 0, 0.015, grp)
      mesh(new THREE.SphereGeometry(0.095, 16, 10), brass, 0, 0.04, 0.045, grp).scale.z = 0.5
      mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.03, 10), ctx.mats.rack, 0, 0.04, 0.095, grp).rotation.x = Math.PI / 2
      refs.bells[id] = flat(mesh(new THREE.SphereGeometry(0.034, 10, 8), basic(0x222222), 0, -0.16, 0.04, grp)).material
      refs.bellSigns[id] = sign('呼叫铃', 0.84, 0.3, grp.position.x + nx * 0.014, 2.02, grp.position.z + nz * 0.014, nx > 0 ? 'e' : nx < 0 ? 'w' : 'n', '#c9a02c', '#1c1505', false).material
    }
    sign('广播室', 1.2, 0.36, 50.5, 2.52, 15.18, 's')
    refs.onAirSign = sign('播音中', 0.8, 0.3, 51.9, 2.52, 15.18, 's', '#b01414', '#ffe9e0', false).material

    // 广播室：两把椅子（一把空着）、墙上的工牌机
    chair(47, 6.7, 0)
    chair(49, 6.7, 0)
    mesh(new THREE.BoxGeometry(0.12, 0.8, 0.56), ctx.mats.cabinet, 40.24, 1.4, 9)
    const card = std({ color: 0xd8d2c0, roughness: 0.6 })
    for (let i = 1; i < 4; i++) mesh(new THREE.BoxGeometry(0.02, 0.1, 0.07), card, 40.32, 1.62 - i * 0.16, 9 + (i % 2 ? 0.1 : -0.12))
    refs.punchCard = mesh(new THREE.BoxGeometry(0.02, 0.1, 0.07), std({ color: 0x9a0c1c, emissive: 0x9a0c1c, emissiveIntensity: 0.8 }), 40.32, 1.62, 9)
    refs.plaster = std({ color: 0xe9e5dc, roughness: 0.5 })

    // 「太正常」：通用的墙、地、天花是前两章那种带水渍的旧料，灯再亮也像废楼。
    // 这一层换成干净的商场料子——只换本章网格上的引用，共用材质本身不动，换章时跟着这一组一起销毁。
    const { grime } = ctx
    const seams = (g, S) => {
      // 墙板的竖缝；贴图在墙上按 2.4 米平铺，高度方向对不齐，所以不画横线
      g.fillStyle = 'rgba(60,54,44,0.16)'
      for (const x of [0, S / 2]) g.fillRect(x, 0, 2, S)
    }
    // 砖缝、天花龙骨：通用的 grid 是半透明的黑线，放在浅色料子上像铁栅栏；这里自己画细一点、浅一点
    const lines = (n, color) => (g, S) => {
      g.fillStyle = color
      for (let i = 0; i < n; i++) {
        g.fillRect(i * S / n, 0, 2, S)
        g.fillRect(0, i * S / n, S, 2)
      }
    }
    const clean = {
      wall: std({ map: grime('#d8d2c3', { stains: 0, extra: seams }), roughness: 0.9 }),
      tile: std({ map: grime('#cbc6b8', { stains: 1, stain: '110,100,84', extra: lines(4, 'rgba(70,64,54,0.32)') }), roughness: 0.34 }),
      carpet: std({ map: grime('#5b6470', { stains: 3, stain: '34,38,46' }), roughness: 1 }),
      ceil: std({ map: grime('#b4b6b2', { stains: 0, extra: lines(2, 'rgba(60,62,62,0.3)') }), roughness: 1 })
    }
    level.traverse((o) => {
      if (!o.isMesh) return
      if (o.material === ctx.wallMat) o.material = clean.wall
      else if (o.material === ctx.floors.tile) o.material = clean.tile
      else if (o.material === ctx.floors.carpet) o.material = clean.carpet
      else if (o.geometry.type === 'PlaneGeometry' && Math.abs(o.position.y - WALL_H) < 0.001 && o.rotation.x > 1) {
        // 天花：铺满整层的那一张
        clean.ceil.map.repeat.copy(o.material.map.repeat)
        o.material = clean.ceil
      }
    })
    A = null
  },

  update(ctx, dt) {
    const { refs, game, scene, time } = ctx
    const f = game.flags
    const p = game.p
    // 亮与黑：通着电就是白天一样的商场；「闭上眼睛」和结局 A 的那几秒回到全黑
    const k = refs.k += ((game.power ? 1 : 0) - refs.k) * Math.min(1, dt * 7)
    const fog = scene.scene.fog
    fog.color.setHex(DARK[0]).lerp(refs.fogBright ||= new ctx.THREE.Color(BRIGHT[0]), k)
    fog.density = DARK[1] + (BRIGHT[1] - DARK[1]) * k
    // 店长战：每换一个阶段，前厅的顶灯暗一截，最后只剩应急红光和手里的手电 —— 场地自己在说「快到头了」。
    // 暗下来的是环境光，手电相应亮回去：他的姿势（压低身子、抬手）照样看得清
    const boss = game.manager
    const want = game.c3.fight && boss.boss ? PHASE_DIM[boss.phase] || 0 : 0
    const dim = refs.dim = (refs.dim || 0) + (want - (refs.dim || 0)) * Math.min(1, dt * 1.6)
    const lit = k * (1 - dim)
    refs.amb.intensity = AMBIENT * lit
    scene.hemi.intensity = (scene.hemi.intensity + 0.25 * k) * (1 - dim * 0.55)
    for (const l of scene.lampLights) l.intensity *= 1 - dim
    refs.alarm.intensity = k * Math.max(0, dim - 0.3) * 30 * (0.8 + 0.2 * Math.sin(time * 3.1))
    // 灯亮着的时候手电和她头顶的补光只是点缀：照黑屋子的亮度打在白帽子、白柱子上会烧成一片
    scene.torch.intensity *= 1 - 0.62 * lit
    scene.fill.intensity *= 1 - 0.85 * lit
    scene.cone.material.uniforms.uK.value *= 1 - 0.75 * lit
    refs.panelMat.color.setScalar(0.02 + 0.8 * lit)
    for (const m of refs.glow) m.color.setScalar(0.12 + 0.88 * k)
    refs.screenMat.color.setRGB(0.72 * k + 0.04, 0.8 * k + 0.05, 0.85 * k + 0.06)

    // 小灯
    refs.phoneLed.color.setHex(!f.tape && Math.sin(time * 6) > 0 ? 0xff2a1c : 0x2a0808)
    refs.cabLed.color.setHex(f.cabinetOpen ? 0x30ff70 : 0xc81e2e)
    refs.regLed.color.setHex(game.stage === 3 ? (Math.sin(time * 5) > 0 ? 0x30ff70 : 0x0a3016) : 0x30ff70)
    const live = f.ending !== 'A'
    refs.onAirSign.color.setScalar(live ? 0.8 + 0.2 * Math.sin(time * 2.2) : 0.06)
    for (const m of refs.onAir) m.color.setHex(live ? 0xff2a1c : 0x1a0504)
    refs.panel.emissiveIntensity = live ? 0.9 : 0
    refs.lever.position.y = f.ending === 'A' ? 0.26 : 0.46
    refs.punchCard.visible = game.stage < 7
    const c3 = game.c3
    for (const id of BELLS) {
      const ready = !!c3?.fight && !(c3.bells[id] > 0 || c3.bellCd > 0 || game.dir)
      refs.bells[id].color.setHex(!c3?.fight ? 0x222222 : !ready ? 0x5a1010 : Math.sin(time * 7) > -0.3 ? 0x40ff80 : 0x104020)
      // 牌子：平时跟着整层的灯；打起来以后，能按的那几块亮着，没复位的暗下去
      refs.bellSigns[id].color.setScalar((c3?.fight && !ready ? 0.22 : 1) * (0.2 + 0.8 * k))
    }

    // 骨骼上的零碎：顾客手里的购物袋、老周白掉的半边身子
    for (const e of game.enemies) {
      const rig = scene.rigs.get(e.id)
      if (!rig) continue
      if (e.kind.startsWith('shopper') && !rig.dressed) {
        rig.dressed = true
        const n = Number(e.id.slice(1))
        if (n % 2) {
          const bag = new ctx.THREE.Mesh(new ctx.THREE.BoxGeometry(0.22, 0.26, 0.09), ctx.std({ color: [0xf2ead8, 0x8c1a22, 0x23364a][n % 3], roughness: 0.8 }))
          bag.position.y = -0.2
          bag.castShadow = true
          rig.armR.hand.add(bag)
        }
      }
      if (e.kind === 'zhou') dressZhou(ctx, rig, e, f.ending)
    }

    // 商场音乐
    if (!A || !A.ctx) return
    const room = game.roomAt(p.x, p.z)
    const playing = game.power && !game.dir && !c3?.fight && !f.ending && room !== 'S' && !p.dead && game.stage < 7
    if (!playing) refs.beat = null
    else if (refs.beat == null || time >= refs.beat) {
      refs.beat = Math.max(time, (refs.beat ?? time)) + 0.27
      muzak(A, refs.step = (refs.step || 0) + 1)
    }
  },

  start(c) {
    A = c.audio
    // 货梯到站
    c.audio.tone(mtof(88), 1.2, { type: 'triangle', vol: 0.12, rev: 0.8 })
    c.audio.noise(1.1, { freq: 260, to: 120, vol: 0.2, rev: 0.5, attack: 0.3 })
  },

  event(ev, c) {
    const { game, scene, audio, ui, later, binding, voice, store } = c
    const f = game.flags
    A = audio
    switch (ev.type) {
      case 'directive': {
        const stop = ev.kind === 'stop'
        if (ev.phase === 'warn') {
          if (ev.src === 'zhou') return speakNow(c, 'ch3_stop')
          const id = stop ? 'ch3_stop' : 'ch3_eyes'
          voice(id, { text: LINES[id][1], style: 'pa' })
          if (!stop && !f.tipEyes) {
            f.tipEyes = true
            // 关手电的键位横幅上已经写了；这一句排在广播字幕后面，正好落在灯刚黑的时候：说清楚黑里能做什么
            later(2, () => ui.say(`手电关着就行，摸黑可以走。广播说「可以睁开」之前别按 ${binding('light')}。`, 'tip'))
          }
        } else if (ev.phase === 'on') {
          if (stop) {
            audio.tone(140, 0.5, { to: 60, type: 'triangle', vol: 0.3, rev: 0.5 })
            if (!f.tipStop) {
              f.tipStop = true
              ui.say('别走动。转视角、举枪、开枪都不算走。', 'tip')
            }
          } else {
            audio.blackout()
            scene.shake(0.05)
          }
        } else if (ev.phase === 'end') {
          if (!stop) audio.powerOn()
          if (ev.src === 'zhou') audio.tone(520, 0.25, { type: 'triangle', vol: 0.1, rev: 0.5 })
          else if (!game.c3.fight) {
            speakNow(c, stop ? 'ch3_resume' : 'ch3_eyes_open')
            // 第一次照做以后：她明白广播是在对谁说话
            if (stop && game.stage < 3 && !f.saidObey) {
              f.saidObey = true
              later(4.4, () => ui.say(ev.clean ? '……它是在跟我说话。' : '它们在看我有没有照做。', 'think'))
            } else if (stop && f.resumed && !f.saidShop) {
              f.saidShop = true
              // 它们两秒多以后才迈第一步：这一句要赶在那之前后脚到，所以插队
              later(2, () => ui.say('「请继续购物」。……它们听见了。盯住离得最近的。', 'think', true))
            }
          }
        } else if (ev.phase === 'broken' && ev.src === 'zhou') {
          audio.noise(0.3, { type: 'bandpass', freq: 1800, q: 3, vol: 0.3 })
          ui.say('周叔的那一句，断了。', 'think', true)
        } else if (ev.phase === 'cut' && !stop && ev.was === 'on') audio.powerOn()
        break
      }
      case 'violation':
        audio.sting(0.7)
        scene.shake(0.08)
        break
      case 'paNow':
        speakNow(c, ev.id)
        break
      case 'tape':
        audio.beep(true)
        audio.noise(0.5, { type: 'bandpass', freq: 2400, q: 2, vol: 0.06 })
        break
      case 'scare':
        if (ev.id === 'office') ui.say('……都坐着。没有一个人回头。', 'think')
        else if (ev.id === 'stare') {
          for (const e of game.enemies) if (e.kind === 'clerk') audio.creak(e.x, e.z, false)
          scene.flicker(0.3)
        } else if (ev.id === 'corner') {
          audio.creak(31.3, 8.9, false)
          later(1.2, () => ui.say('墙角那个人不在了。……门边多了一个。', 'think'))
        } else if (ev.id === 'zhou') {
          audio.tone(mtof(57), 2.4, { type: 'triangle', vol: 0.08, rev: 1 })
        } else if (ev.id === 'punch') {
          audio.sting(1.1)
          scene.shake(0.1)
          audio.tone(55, 2.5, { to: 33, type: 'sawtooth', cut: 300, vol: 0.4, rev: 0.8, attack: 0.6 })
          ui.say('楼下一层一层地，有什么东西转过了头。', 'think', true)
        } else if (ev.id === 'door') {
          audio.sting(0.9)
          // 不配字：周叔正说着话，等字幕轮到的时候他已经让开了。只给一声
          audio.tone(mtof(40), 2.2, { type: 'sawtooth', cut: 260, vol: 0.3, rev: 0.8, attack: 0.4 })
        } else if (ev.id === 'drawer') {
          audio.noise(0.2, { freq: 500, vol: 0.4, rev: 0.5 })
          ui.say('南墙的呼叫铃底下，弹开了一只抽屉。', 'tip', true)
        }
        break
      case 'stage':
        if (ev.stage === 3) ui.say('这么多人。一个都不动。', 'think')
        else if (ev.stage === 4) {
          ui.say('卷帘在响。在东边。', 'think', true)
        } else if (ev.stage === 6) ui.say('工牌机在西墙上。', 'think')
        else if (ev.stage === 8) later(2.2, () => ui.say('碎了。里面什么都没有。', 'think'))
        break
      case 'stalkerWake':
        if (!game.manager.boss) {
          ui.say('店长从展台上下来了。', 'think', true)
          if (!f.tipHunt) {
            f.tipHunt = true
            later(2.5, () => ui.say('他只追一阵。别让他碰到，等他回台上去。', 'tip'))
          }
        }
        break
      case 'managerBack':
        audio.tone(90, 0.6, { to: 50, type: 'triangle', vol: 0.2, rev: 0.6 })
        ui.say('他回台上去了。', 'think')
        break
      case 'bell':
        audio.tone(mtof(93), 1.4, { type: 'triangle', vol: 0.22, rev: 0.9 })
        audio.tone(mtof(93) * 2.76, 0.5, { vol: 0.06, rev: 0.9 })
        break
      case 'bellDead':
        audio.noise(0.05, { type: 'bandpass', freq: 900, q: 3, vol: 0.2 })
        if (!f.tipBell) {
          f.tipBell = true
          ui.say('铃还没复位。换一只，或者等一等。', 'tip')
        }
        break
      case 'bossStart':
        audio.door(true)
        audio.sting(1.2)
        scene.shake(0.12)
        ui.say('门在身后合上了。', 'think', true)
        break
      case 'managerFrozen':
        audio.tone(300, 0.3, { to: 90, type: 'sawtooth', cut: 900, vol: 0.2, rev: 0.6 })
        if (!f.tipFrozen) {
          f.tipFrozen = true
          ui.say('他停住了。趁现在开枪——你自己也别动。', 'tip', true)
        }
        break
      case 'managerFree':
        if (ev.early) {
          audio.tone(70, 0.5, { to: 160, type: 'sawtooth', cut: 700, vol: 0.3, rev: 0.5 })
          scene.shake(0.07)
          if (!f.saidEarly) {
            f.saidEarly = true
            ui.say('他自己挣开了。……周叔念不住他了。别站着。', 'think', true)
          }
        }
        break
      case 'managerWindup':
        audio.tone(60, BOSS_WINDUP, { to: 180, type: 'sawtooth', cut: 600, vol: 0.32, rev: 0.4, attack: 0.5 })
        // 隔着半个前厅，压低身子那一下不显眼：灯跟着暗一拍；第一次再用一句话把躲法说了
        scene.flicker(0.3)
        if (!f.tipCharge) {
          f.tipCharge = true
          ui.say('他压低了身子——要撞过来。横着跑开。', 'tip', true)
        }
        break
      case 'managerCharge':
        audio.noise(0.7, { type: 'bandpass', freq: 300, to: 1400, q: 1.2, vol: 0.4, attack: 0.05 })
        break
      case 'managerCrash':
        audio.noise(0.4, { freq: 240, vol: 0.9, rev: 0.8 })
        audio.tone(70, 0.6, { to: 30, vol: 0.6, rev: 0.6 })
        scene.shake(0.2)
        scene.burst(ev.x, 1.4, ev.z, 26, 0xd8d2c4, 3.2)
        if (!f.tipCrash) {
          f.tipCrash = true
          ui.say('他撞晕了。打他。', 'tip', true)
        }
        break
      case 'managerPhase':
        audio.sting(0.9)
        scene.flicker(0.7)
        scene.shake(0.12)
        scene.burst(ev.x ?? game.manager.x, 1.6, ev.z ?? game.manager.z, 30, 0xe9e5dc, 3.4)
        break
      case 'managerKneel':
        audio.tone(200, 1.2, { to: 40, type: 'sawtooth', cut: 800, vol: 0.3, rev: 0.8 })
        scene.shake(0.1)
        ui.say(`他跪下了。走过去，按 ${binding('interact')} 踢倒他。`, 'tip', true)
        break
      case 'managerDown':
        // 碎的那一下通用层已经给了声音和顿帧；这里再压一拍：整层的灯跟着晃，碎屑从脚到头扬三层，三只铃自己响一声
        scene.shake(0.3)
        scene.flicker(0.9)
        for (const y of [0.4, 1.1, 1.8]) scene.burst(ev.x, y, ev.z, 34, 0xe9e5dc, 4.4)
        audio.noise(0.9, { freq: 200, to: 60, vol: 0.8, rev: 0.9 })
        audio.tone(48, 2.8, { to: 24, type: 'sawtooth', cut: 240, vol: 0.5, rev: 0.9 })
        later(1.0, () => {
          audio.tone(mtof(93), 2.2, { type: 'triangle', vol: 0.16, rev: 0.9 })
          audio.tone(mtof(93) * 2.76, 0.8, { vol: 0.05, rev: 0.9 })
        })
        break
      case 'ending':
        ui.clearSay()
        if (ev.ending === 'A') {
          audio.blackout()
          audio.tone(110, 3.2, { to: 28, type: 'sawtooth', cut: 500, vol: 0.3, rev: 0.9 })
          scene.shake(0.06)
        } else audio.tone(1900, 0.5, { to: 2400, vol: 0.05, rev: 0.8, attack: 0.2 })
        break
      case 'chapterEnd':
        // 标题画面记住今晚是谁在播音
        if (ev.ending) {
          store.progress.voice = ev.ending === 'B' ? 'phoebe' : 'zhou'
          store.write()
        }
        break
    }
  }
}

const BOSS_WINDUP = 0.95

// 老周：左半边已经是模特了。结局 A 以后整个人都是；结局 B 站起来的时候，颜色一点点回来
function dressZhou(ctx, rig, e, ending) {
  const { THREE, refs } = ctx
  const side = [rig.armL.shoulder, rig.legL.thigh]
  if (!rig.dressed) {
    rig.dressed = true
    rig.own = new Map()
    rig.root.traverse((o) => {
      if (o.isMesh) rig.own.set(o, o.material)
    })
    // 半张脸：贴在头上的一片白壳
    rig.shell = new THREE.Mesh(new THREE.SphereGeometry(0.1215, 16, 12, -Math.PI / 2, Math.PI), refs.plaster)
    rig.shell.position.set(0, 0.05, 0)
    rig.shell.scale.set(0.95, 1.08, 1)
    rig.head.add(rig.shell)
    rig.look = ''
  }
  const look = ending === 'A' && e.t > 1.6 ? 'all' : ending === 'B' && e.state === 'leave' && e.t > 2 ? 'none' : 'half'
  if (look === rig.look) return
  rig.look = look
  const white = new Set()
  // 制服留着：白掉的是皮肉
  if (look !== 'none') for (const b of look === 'all' ? [...side, rig.neck, rig.armR.hand] : side) b.traverse((o) => o.isMesh && white.add(o))
  for (const [o, m] of rig.own) o.material = white.has(o) ? refs.plaster : m
  rig.shell.visible = look === 'half'
}
