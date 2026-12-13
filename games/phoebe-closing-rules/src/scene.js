// 渲染层：闭店后的百货。几乎全黑，主光源是菲比手里的手电（带阴影），其余只有应急红灯。
// 手电、粒子、菲比这些跟着镜头走的东西只建一次（buildCore）；房间、道具、门、敌人随章节重建（buildLevel）。
// 章节专属的模型由章节的 view 钩子自己搭，这里不认识任何具体章节。
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { KIT } from './three-kit.js'
import { WALL_H, buildWalls, rayBoxes, bounds } from './map.js'
import { Rig } from './rig.js'
import { CFG, KINDS, WEAPONS } from './registry.js'

const rnd = (() => {
  let a = 20117
  return () => {
    a = (a * 1664525 + 1013904223) >>> 0
    return a / 4294967296
  }
})()

function tex(size, draw, rep) {
  const cv = document.createElement('canvas')
  cv.width = cv.height = size
  draw(cv.getContext('2d'), size)
  const t = new THREE.CanvasTexture(cv)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 4
  if (rep) t.repeat.set(rep, rep)
  return t
}

// 带污渍的表面：底色、噪点、水渍与划痕
function grime(base, opts = {}) {
  return tex(256, (g, S) => {
    g.fillStyle = base
    g.fillRect(0, 0, S, S)
    for (let i = 0; i < 1400; i++) {
      g.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},${rnd() * 0.07})`
      g.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 5, 1 + rnd() * 5)
    }
    for (let i = 0; i < (opts.stains ?? 9); i++) {
      const x = rnd() * S
      const y = rnd() * S
      const r = 14 + rnd() * 46
      const grd = g.createRadialGradient(x, y, 2, x, y, r)
      grd.addColorStop(0, `rgba(${opts.stain || '12,8,6'},${0.2 + rnd() * 0.3})`)
      grd.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = grd
      g.fillRect(x - r, y - r, r * 2, r * 2)
    }
    if (opts.grid) {
      g.strokeStyle = 'rgba(0,0,0,0.5)'
      g.lineWidth = 2
      for (let i = 0; i <= opts.grid; i++) {
        g.beginPath()
        g.moveTo(i * S / opts.grid, 0)
        g.lineTo(i * S / opts.grid, S)
        g.moveTo(0, i * S / opts.grid)
        g.lineTo(S, i * S / opts.grid)
        g.stroke()
      }
    }
    if (opts.drips) {
      for (let i = 0; i < 14; i++) {
        const x = rnd() * S
        const grd = g.createLinearGradient(0, 0, 0, 60 + rnd() * 150)
        grd.addColorStop(0, 'rgba(20,14,10,0.5)')
        grd.addColorStop(1, 'rgba(20,14,10,0)')
        g.fillStyle = grd
        g.fillRect(x, 0, 2 + rnd() * 5, 220)
      }
      g.fillStyle = 'rgba(30,40,46,0.55)'
      g.fillRect(0, S * 0.66, S, S * 0.34)
      g.fillStyle = 'rgba(0,0,0,0.6)'
      g.fillRect(0, S * 0.66, S, 3)
    }
    if (opts.extra) opts.extra(g, S)
  })
}

// 让盒子的 UV 按真实尺寸平铺
function boxGeo(sx, sy, sz, tile = 2.4) {
  const g = new THREE.BoxGeometry(sx, sy, sz)
  const uv = g.attributes.uv
  const dims = [[sz, sy], [sz, sy], [sx, sz], [sx, sz], [sx, sy], [sx, sy]]
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) uv.setXY(f * 4 + i, uv.getX(f * 4 + i) * dims[f][0] / tile, uv.getY(f * 4 + i) * dims[f][1] / tile)
  return g
}

const FinalShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, fear: { value: 0 }, hurt: { value: 0 }, grain: { value: 0.07 }, low: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float time, fear, hurt, grain, low; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + time * 7.0) * 43758.5453); }
    void main(){
      vec2 d = vUv - 0.5; float r2 = dot(d, d);
      // 色差只留一点镜头味：旧值 0.035 在画面边角把鞋、裙摆和帽檐都描出红绿蓝三道边。
      // 恐惧那一项也压低（旧值 0.035）：敌人贴近时正是举枪的时候，白帽檐就在左下角，色散会把它描成彩虹
      vec2 o = d * r2 * (0.006 + fear * 0.006 + hurt * 0.16);
      vec3 c = vec3(texture2D(tDiffuse, vUv + o).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - o).b);
      float g = dot(c, vec3(0.3, 0.59, 0.11));
      c = mix(vec3(g), c, 0.72 - low * 0.4);
      c *= vec3(0.94, 1.0, 1.04);
      // 暗角：四角留四成亮度（旧值 1.9 几乎压到全黑，手电照不到的半个画面就没了）
      c *= max(0.0, 1.0 - r2 * (1.15 + fear * 0.9));
      c += vec3(0.5, 0.0, 0.0) * r2 * (hurt * 2.2 + low * (0.5 + 0.3 * sin(time * 5.0)));
      // 这一步还在线性空间：同样幅度的噪点在暗部换算到屏幕上要亮得多，所以暗处只给三成
      c += (h(vUv * 700.0) - 0.5) * grain * (0.3 + 0.7 * smoothstep(0.0, 0.2, dot(c, vec3(0.3, 0.59, 0.11))));
      gl_FragColor = vec4(c, 1.0);
    }`
}

export class Scene3D {
  constructor(game) {
    this.game = game
    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(0x000000)
    this.scene.fog = new THREE.FogExp2(0x020304, 0.055)
    this.camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.08, 80)
    this.camera.rotation.order = 'YXZ'
    this.time = 0
    this.shakeAmt = 0
    this.flickerT = 0
    this.kick = 0
    this.impactPush = 0
    this.powerK = 0
    this.powerT = 0
    this.fear = 0
    this.hurtK = 0
    this.dist = 1.9
    // 越肩镜头的当前状态：实际右移量、枢轴高度、手电与准星的交汇距离；fade 是菲比的淡出量（材质共用这一个 uniform）
    this.side = 0.6
    this.pivotY = 1.3
    this.focus = 6
    this.swing = 0
    // 背后的墙把镜头挤近时的状态：squeeze 是挤掉的比例（0 没挤，1 贴在她身上），lift 是为此抬高的量，
    // wallDist 是只算墙体的镜头距离（俯仰时地面 / 天花的限位不算进来，决定她要不要隐藏）
    this.squeeze = 0
    this.lift = 0
    this.wallDist = 2
    this.fade = { value: 1 }
    // 菲比的整体亮度（同样是全部材质共用的 uniform）：举枪时压暗
    this.dim = { value: 1 }
    this.dir = new THREE.Vector3()
    this.origin = new THREE.Vector3()
    this.barrelReach = new THREE.Vector3()
    this.tmp = new THREE.Vector3()
    this.rigs = new Map()
    this.items = {}
    this.doorMeshes = {}
    // 跨章节复用的材质与贴图：换章只重建几何，不重烤贴图
    this.shared = {}
    this.sharedMats = new Set()
    this.buildLevel()
    this.buildCore()
  }

  share(key, make) {
    if (!this.shared[key]) {
      this.shared[key] = make()
      this.sharedMats.add(this.shared[key])
    }
    return this.shared[key]
  }

  // 闪光贴图：拾取物、枪口焰、激光点共用
  glint() {
    return this.share('glint', () => new THREE.SpriteMaterial({ map: tex(64, (g, S) => {
      const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2)
      grd.addColorStop(0, 'rgba(255,255,255,1)')
      grd.addColorStop(0.2, 'rgba(255,240,200,0.35)')
      grd.addColorStop(1, 'rgba(255,240,200,0)')
      g.fillStyle = grd
      g.fillRect(0, 0, S, S)
    }), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }))
  }

  initRenderer(canvas) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    r.toneMapping = THREE.ACESFilmicToneMapping
    r.toneMappingExposure = 1.15
    r.shadowMap.enabled = true
    r.shadowMap.type = THREE.PCFSoftShadowMap
    this.composer = new EffectComposer(r)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.26, 0.6, 0.9)
    this.composer.addPass(this.bloom)
    this.final = new ShaderPass(FinalShader)
    this.composer.addPass(this.final)
    this.composer.addPass(new OutputPass())
  }

  applyQuality(st, w, h) {
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 2)
    const pr = (st.quality === 'low' ? 0.7 : st.quality === 'mid' ? Math.min(1.25, dpr) : dpr) * st.scale
    this.renderer.setPixelRatio(pr)
    this.renderer.setSize(w, h, false)
    this.composer.setPixelRatio(pr)
    this.composer.setSize(w, h)
    this.bloom.enabled = st.quality !== 'low'
    const size = st.quality === 'low' ? 512 : st.quality === 'mid' ? 1024 : 2048
    if (this.torch.shadow.mapSize.x !== size) {
      this.torch.shadow.mapSize.set(size, size)
      if (this.torch.shadow.map) {
        this.torch.shadow.map.dispose()
        this.torch.shadow.map = null
      }
    }
    this.final.uniforms.grain.value = st.grain ? 0.06 : 0.012
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  // 当前章节的场景：地面、墙、道具、门、可互动物、灯位、浮尘与敌人骨骼。换章或回标题时整组重建。
  buildLevel() {
    const { scene, game } = this
    // 上一章在场景之外留下的东西（挂在 HUD 里的节点之类）由它自己收走
    this.ch?.view?.dispose?.(this.ctx)
    const ch = this.ch = game.ch
    // 雾是全场景共用的：章节的 view.update 可以每帧改它（顶层灯火通明），换章时先回到默认的黑
    scene.fog.color.set(0x020304)
    scene.fog.density = 0.055
    if (this.level) {
      scene.remove(this.level)
      this.level.traverse((o) => {
        // Sprite 的几何体是 three 内部全局共用的，不归我们释放
        if (o.geometry && !o.isSprite) o.geometry.dispose()
        for (const m of [].concat(o.material || [])) {
          if (this.sharedMats.has(m)) continue
          if (m.map) m.map.dispose()
          m.dispose()
        }
      })
    }
    const level = this.level = new THREE.Group()
    scene.add(level)
    this.rigs.clear()
    this.items = {}
    this.doorMeshes = {}
    this.refs = {}
    this.saveLights = []
    const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.9, ...o })
    const mesh = (geo, mat, x, y, z, parent = level) => {
      const m = new THREE.Mesh(geo, mat)
      m.position.set(x, y, z)
      m.castShadow = m.receiveShadow = true
      parent.add(m)
      return m
    }
    // 材质
    const floors = this.share('floors', () => ({
      tile: std({ map: grime('#7d8483', { grid: 4, stain: '40,10,8' }), roughness: 0.45 }),
      carpet: std({ map: grime('#3a2226', { stains: 14 }), roughness: 1 }),
      concrete: std({ map: grime('#55585a', { stains: 16, stain: '5,5,5' }), roughness: 0.8 })
    }))
    const wallMat = this.share('wall', () => std({ map: grime('#8f8a7c', { drips: true }) }))
    const ceilMat = this.share('ceil', () => std({ map: grime('#26282a', { grid: 2 }), roughness: 1 }))
    const mats = this.share('props', () => ({
      locker: std({ map: grime('#3f5560', { grid: 3 }), metalness: 0.5, roughness: 0.55 }),
      bench: std({ color: 0x5b3d26 }), crate: std({ map: grime('#6b5335', { grid: 2 }) }),
      cart: std({ color: 0x4a4d52, metalness: 0.7, roughness: 0.4 }), desk: std({ color: 0x3b3027 }),
      shelf: std({ map: grime('#2a2c30', { extra: (g, S) => {
        for (let r = 0; r < 4; r++) for (let i = 0; i < 9; i++) {
          g.fillStyle = ['#8a2f3a', '#2f6a8a', '#b79a3a', '#4d8a56', '#7a4d8a', '#c9c2b0'][Math.floor(rnd() * 6)]
          g.fillRect(6 + i * 28, 14 + r * 62, 22, 40 + rnd() * 10)
        }
      } }) }),
      podium: std({ color: 0xcfc9bc, roughness: 0.5 }), counter: std({ color: 0x2c2523, roughness: 0.6 }),
      stall: std({ color: 0x6a5a5e }), case: std({ color: 0x1c1c20, roughness: 0.4 }),
      cabinet: std({ map: grime('#565d5f', { grid: 2 }), metalness: 0.5, roughness: 0.6 }), rack: std({ color: 0x8a8d92, metalness: 0.9, roughness: 0.3 })
    }))
    for (const group of [floors, mats]) for (const k in group) this.sharedMats.add(group[k])
    // 章节的 view 钩子拿到的工具箱。ctx.THREE 是 three-kit.js 列出的那一部分，不是整个命名空间
    // （整个传出去打包器就没法摇树）；章节要用清单外的类，去那里补，或自己从 'three' 具名导入
    const box = (p) => mesh(boxGeo(p.sx, p.h, p.sz, p.type === 'shelf' ? 1.9 : 2), mats[p.type] || mats.crate, p.x, p.h / 2, p.z)
    const ctx = this.ctx = { THREE: KIT, scene: this, game, level, refs: this.refs, mesh, std, box, tex, grime, boxGeo, mats, floors, wallMat, WALL_H }
    const view = ch.view || {}
    const area = bounds(ch)
    // 地面、天花、墙
    for (const r of ch.rooms) {
      // 套在大房间里的小间共用大房间的地面；outside 的地面由章节自己搭
      if (r.inner || r.outside) continue
      const w = r.x1 - r.x0
      const d = r.z1 - r.z0
      const g = new THREE.PlaneGeometry(w, d)
      const uv = g.attributes.uv
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 3, uv.getY(i) * d / 3)
      const f = mesh(g, floors[r.floor] || floors.concrete, (r.x0 + r.x1) / 2, 0, (r.z0 + r.z1) / 2)
      f.rotation.x = -Math.PI / 2
      f.castShadow = false
    }
    const aw = area.x1 - area.x0
    const ad = area.z1 - area.z0
    const cg = new THREE.PlaneGeometry(aw, ad)
    for (let i = 0; i < cg.attributes.uv.count; i++) cg.attributes.uv.setXY(i, cg.attributes.uv.getX(i) * aw * 12 / 46, cg.attributes.uv.getY(i) * ad / 4)
    const ceil = mesh(cg, ceilMat, (area.x0 + area.x1) / 2, WALL_H, (area.z0 + area.z1) / 2)
    ceil.rotation.x = Math.PI / 2
    ceil.castShadow = false
    const walls = buildWalls(ch)
    for (const b of walls.solid) mesh(boxGeo(b.x1 - b.x0, WALL_H, b.z1 - b.z0), wallMat, (b.x0 + b.x1) / 2, WALL_H / 2, (b.z0 + b.z1) / 2)
    for (const b of walls.lintels) mesh(boxGeo(b.x1 - b.x0, 0.9, b.z1 - b.z0), wallMat, (b.x0 + b.x1) / 2, WALL_H - 0.45, (b.z0 + b.z1) / 2)

    // 道具
    const cloths = [0x6e1f2b, 0x23364a, 0xb9b2a2, 0x1c1c1e, 0x54603d, 0x7a5a2c].map((c) => std({ color: c, roughness: 1 }))
    for (const p of ch.props) {
      if (view.props?.[p.type]) view.props[p.type](ctx, p)
      else if (p.type === 'rack') {
        const long = Math.max(p.sx, p.sz)
        const alongX = p.sx > p.sz
        mesh(new THREE.BoxGeometry(alongX ? long : 0.05, 0.05, alongX ? 0.05 : long), mats.rack, p.x, p.h, p.z)
        for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(0.05, p.h, 0.05), mats.rack, p.x + (alongX ? s * long / 2 : 0), p.h / 2, p.z + (alongX ? 0 : s * long / 2))
        for (let i = 0; i < 7; i++) {
          const o = -long / 2 + 0.25 + i * (long - 0.5) / 6
          const hh = 0.7 + rnd() * 0.5
          const c = mesh(new THREE.BoxGeometry(alongX ? 0.09 : 0.46, hh, alongX ? 0.46 : 0.09), cloths[Math.floor(rnd() * 6)], p.x + (alongX ? o : 0), p.h - 0.08 - hh / 2, p.z + (alongX ? 0 : o))
          c.rotation.y = (rnd() - 0.5) * 0.25
        }
      } else if (p.type === 'plush') {
        for (let i = 0; i < 16; i++) {
          const s = 0.18 + rnd() * 0.22
          mesh(new THREE.SphereGeometry(s, 8, 6), std({ color: [0xc98a9a, 0x8aa9c9, 0xc9c18a, 0x9ac98a, 0xd8d0c4][i % 5], roughness: 1 }), p.x + (rnd() - 0.5) * p.sx, s * 0.8 + rnd() * 0.3, p.z + (rnd() - 0.5) * p.sz)
        }
      } else box(p)
    }
    // 血迹与拖痕
    const blood = this.share('blood', () => new THREE.MeshBasicMaterial({ map: tex(128, (g, S) => {
      for (let i = 0; i < 26; i++) {
        const x = S / 2 + (rnd() - 0.5) * S * 0.7
        const y = S / 2 + (rnd() - 0.5) * S * 0.7
        const r = 4 + rnd() * 22
        const grd = g.createRadialGradient(x, y, 0, x, y, r)
        grd.addColorStop(0, 'rgba(60,4,6,0.9)')
        grd.addColorStop(1, 'rgba(40,0,0,0)')
        g.fillStyle = grd
        g.fillRect(x - r, y - r, r * 2, r * 2)
      }
    }), transparent: true, depthWrite: false, color: 0x886060 }))
    for (const [x, z, s] of ch.decals || []) {
      const d = new THREE.Mesh(new THREE.PlaneGeometry(s, s), blood)
      d.rotation.x = -Math.PI / 2
      d.rotation.z = rnd() * 6
      d.position.set(x, 0.012, z)
      level.add(d)
    }

    // 门
    const doorMat = this.share('door', () => std({ map: grime('#4b3d35', { grid: 1 }), roughness: 0.6 }))
    const shutMat = this.share('shutter', () => std({ map: grime('#62686c', { grid: 8 }), metalness: 0.6, roughness: 0.5 }))
    for (const id in game.doors) {
      const d = game.doors[id]
      const pivot = new THREE.Group()
      const h = d.shutter ? WALL_H : 2.3
      const along = d.axis === 'x' ? 'z' : 'x'
      const leaf = mesh(new THREE.BoxGeometry(d.axis === 'x' ? 0.07 : d.w, h, d.axis === 'x' ? d.w : 0.07), d.shutter ? shutMat : doorMat, 0, h / 2, 0, pivot)
      leaf.position[along] = d.shutter ? 0 : d.w / 2
      pivot.position.set(d.axis === 'x' ? d.at : d.pos, 0, d.axis === 'x' ? d.pos : d.at)
      if (!d.shutter) pivot.position[along] -= d.w / 2
      level.add(pivot)
      const led = mesh(new THREE.BoxGeometry(d.axis === 'x' ? 0.42 : 0.08, 0.12, d.axis === 'x' ? 0.08 : 0.42), new THREE.MeshBasicMaterial({ color: 0xff2030 }), 0, 1.25, 0)
      led.position.set(d.axis === 'x' ? d.at : d.pos + d.w / 2 + 0.25, 1.25, d.axis === 'x' ? d.pos + d.w / 2 + 0.25 : d.at)
      led.castShadow = false
      led.visible = !!d.lock
      this.doorMeshes[id] = { pivot, leaf, led }
    }

    // 可拾取物：小物件 + 微弱闪光，保证在黑暗里找得到
    const glint = this.glint()
    // 造型按 model 取；不写就按种类猜：文档是纸，弹药是盒，绷带是卷，其余拾取物是一张小卡片，装置默认不另画
    const MODELS = {
      none: () => null,
      paper: () => new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.01, 0.3), std({ color: 0xd8d2c0, emissive: 0x15140f })),
      ammo: () => new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.09), std({ color: 0x8a2a1c })),
      shell: () => new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.12), std({ color: 0xb23a1c })),
      band: () => new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.09, 12), std({ color: 0xe8e2d4 })),
      pistol: () => new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.04, 0.12), std({ color: 0x16171b, metalness: 0.7, roughness: 0.35 })),
      shotgun: () => new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.05, 0.09), std({ color: 0x1b1c20, metalness: 0.7, roughness: 0.4 })),
      clock: () => new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.4, 0.3), new THREE.MeshStandardMaterial({ color: 0x30343a, emissive: 0x1e6a3a, emissiveIntensity: 0.9 })),
      panel: () => new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.1, 0.16), std({ color: 0x5c6468, metalness: 0.6 })),
      chain: () => new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.4, 6), std({ color: 0x9a9da2, metalness: 0.9, roughness: 0.3 })),
      card: (t) => new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.012, 0.14), std({ color: t.color ?? 0xb99a3a, metalness: 0.5 }))
    }
    for (const t of ch.things) {
      const grp = new THREE.Group()
      grp.position.set(t.x, t.y, t.z)
      grp.rotation.y = t.rot || 0
      const model = t.model || (t.kind === 'note' ? 'paper' : t.kind === 'device' ? 'none' : t.ammo ? (t.ammoType === 'shell' ? 'shell' : 'ammo') : t.band ? 'band' : t.weapon && MODELS[t.weapon] ? t.weapon : 'card')
      if (view.things?.[t.id]) view.things[t.id](ctx, t, grp)
      else {
        const m = (MODELS[model] || MODELS.card)(t)
        if (m) {
          m.castShadow = true
          grp.add(m)
        }
      }
      if (t.glint ?? (t.kind !== 'device' && model !== 'none')) {
        const s = new THREE.Sprite(glint)
        s.scale.setScalar(0.22)
        s.position.y = 0.08
        grp.add(s)
        grp.userData.glint = s
      }
      level.add(grp)
      this.items[t.id] = grp
    }

    // 灯：吊灯灯管（通电后才亮）、应急红灯
    this.tubeMat = new THREE.MeshBasicMaterial({ color: 0x050607 })
    for (const [x, z] of ch.lamps || []) {
      const m = mesh(new THREE.BoxGeometry(1.5, 0.06, 0.22), this.tubeMat, x, WALL_H - 0.05, z)
      m.castShadow = m.receiveShadow = false
    }
    const redMat = new THREE.MeshBasicMaterial({ color: 0xff1a22 })
    for (const [x, z] of ch.emergency || []) {
      const m = mesh(new THREE.BoxGeometry(0.3, 0.12, 0.3), redMat, x, 2.6, z)
      m.castShadow = m.receiveShadow = false
    }
    // 存档点上方留一盏不随总闸熄灭的小灯。稳定的暖光和外面的红灯构成路标。
    for (const t of ch.things) {
      if (t.device !== 'save') continue
      const [ox, oz] = t.light || [0, 0]
      mesh(new THREE.BoxGeometry(0.18, 0.08, 0.42), new THREE.MeshBasicMaterial({ color: 0xffcf91 }), t.x, t.y + 0.5, t.z)
      const l = new THREE.PointLight(0xffc28a, 9, 5.5, 1.6)
      l.position.set(t.x + ox, t.y + 0.48, t.z + oz)
      level.add(l)
      this.saveLights.push(l)
    }
    // 浮尘固定在场景里（铺满整层楼，缓慢飘动），只有落进手电光锥才显形
    const dust = new Float32Array(Math.min(4000, Math.round(aw * ad * 2400 / 1472)) * 3)
    for (let i = 0; i < dust.length; i += 3) dust.set([area.x0 + rnd() * aw, 0.1 + rnd() * 3, area.z0 + rnd() * ad], i)
    const dg = new THREE.BufferGeometry()
    dg.setAttribute('position', new THREE.BufferAttribute(dust, 3))
    this.dust = new THREE.Points(dg, this.share('dust', () => new THREE.ShaderMaterial({
      uniforms: { uPos: { value: new THREE.Vector3() }, uDir: { value: new THREE.Vector3(0, 0, -1) }, uK: { value: 1 }, uTime: { value: 0 }, uSize: { value: 30 } },
      vertexShader: `
        uniform vec3 uPos; uniform vec3 uDir; uniform float uK, uTime, uSize; varying float vA;
        void main(){
          vec3 p = position;
          p.x += sin(uTime * 0.21 + position.z * 3.1) * 0.12;
          p.y += sin(uTime * 0.17 + position.x * 2.3) * 0.10;
          p.z += cos(uTime * 0.19 + position.y * 4.0) * 0.12;
          vec3 d = p - uPos;
          float dist = length(d);
          float c = dot(d / max(dist, 0.001), uDir);
          vA = smoothstep(0.87, 0.96, c) * (1.0 - smoothstep(2.0, 11.0, dist)) * smoothstep(0.25, 0.9, dist) * uK;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = uSize / max(-mv.z, 0.3);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: 'varying float vA; void main(){ float r = length(gl_PointCoord - 0.5); gl_FragColor = vec4(1.0, 0.95, 0.82, vA * smoothstep(0.5, 0.1, r) * 0.5); }',
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    })))
    this.dust.frustumCulled = false
    level.add(this.dust)
    // 本章专属的模型
    view.build?.(ctx)
    for (const e of game.enemies) this.rigFor(e)
  }

  // 敌人骨骼按需创建：章节脚本中途生成的敌人第一次出现时才建
  rigFor(e) {
    let rig = this.rigs.get(e.id)
    if (!rig) {
      const K = KINDS[e.kind]
      rig = new Rig(K.rig || e.kind, e.h, K.look)
      this.level.add(rig.root)
      this.rigs.set(e.id, rig)
    }
    return rig
  }

  // 不随章节变的东西：真实光源、手电、枪口焰、激光、粒子、掉落物池、菲比
  buildCore() {
    const { scene } = this
    const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.9, ...o })
    const glint = this.glint()
    this.redLights = [0, 1, 2].map(() => {
      const l = new THREE.PointLight(0xff2020, 0, 8, 1.8)
      scene.add(l)
      return l
    })
    this.lampLights = [0, 1, 2].map(() => {
      const l = new THREE.PointLight(0xdfeaff, 0, 15, 1.6)
      scene.add(l)
      return l
    })
    this.hemi = new THREE.HemisphereLight(0x64788c, 0x2a2022, 0.34)
    scene.add(this.hemi)

    // 手电：带阴影的聚光灯 + 一圈淡淡的体积光锥
    // 衰减放平（1.5 → 1.0）、基础亮度相应调低：两米内不再把人形烧成一片白，十米外反而比原来亮
    const torch = this.torch = new THREE.SpotLight(0xfff0d0, 28, 30, 0.5, 0.6, 1)
    torch.castShadow = true
    torch.shadow.camera.near = 0.25
    torch.shadow.camera.far = 30
    torch.shadow.bias = -0.0015
    torch.shadow.normalBias = 0.02
    scene.add(torch, torch.target)
    // 冷色补光：挂在她头顶上方而不是镜头上，光锥外三四米内的轮廓读得出来，贴墙时也不会把镜头边的墙面照成一片灰蓝
    this.fill = new THREE.PointLight(0x8fa3b8, 2.4, 9, 1.4)
    scene.add(this.fill)
    // 光锥沿长度衰减到零，侧壁越接近切线越淡：等亮度的锥面会在远端留下一圈硬边灰盘
    this.cone = new THREE.Mesh(new THREE.ConeGeometry(2.6, 9, 28, 1, true), new THREE.ShaderMaterial({
      uniforms: { uK: { value: 1 } },
      vertexShader: `
        varying float vT; varying vec3 vN; varying vec3 vV;
        void main(){
          vT = position.z / 9.0;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vN = normalMatrix * normal;
          vV = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform float uK; varying float vT; varying vec3 vN; varying vec3 vV;
        void main(){
          float rim = abs(dot(normalize(vN), normalize(vV)));
          float a = smoothstep(0.0, 0.22, vT) * pow(1.0 - vT, 1.6) * smoothstep(0.0, 0.55, rim);
          gl_FragColor = vec4(vec3(1.0, 0.87, 0.63) * a * 0.034 * uK, 1.0);
        }`,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide
    }))
    this.cone.geometry.translate(0, -4.5, 0)
    this.cone.geometry.rotateX(-Math.PI / 2)
    scene.add(this.cone)
    this.flash = new THREE.PointLight(0xffc880, 0, 16, 1.5)
    scene.add(this.flash)
    this.flashSprite = new THREE.Sprite(glint.clone())
    this.flashSprite.material.color.set(0xffd9a0)
    this.flashSprite.visible = false
    scene.add(this.flashSprite)

    // 激光瞄准
    this.laser = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]), new THREE.LineBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0.5, fog: false }))
    this.laser.frustumCulled = false
    this.dot = new THREE.Sprite(glint.clone())
    this.dot.material.color.set(0xff2020)
    this.dot.material.depthTest = true
    scene.add(this.laser, this.dot)

    // 碎屑粒子
    const N = 160
    this.fx = { n: N, i: 0, pos: new Float32Array(N * 3), vel: new Float32Array(N * 3), col: new Float32Array(N * 3), base: new Float32Array(N * 3), life: new Float32Array(N) }
    const fg = new THREE.BufferGeometry()
    fg.setAttribute('position', new THREE.BufferAttribute(this.fx.pos, 3))
    fg.setAttribute('color', new THREE.BufferAttribute(this.fx.col, 3))
    this.fxPoints = new THREE.Points(fg, new THREE.PointsMaterial({ size: 0.052, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
    this.fxPoints.frustumCulled = false
    scene.add(this.fxPoints)
    // 大片裂壳靠轮廓与翻滚辨认，小屑仍走原来的点粒子；连续击碎也不增加绘制批次。
    this.shards = Array.from({ length: 48 }, () => ({
      pos: new THREE.Vector3(), vel: new THREE.Vector3(), size: new THREE.Vector3(),
      spin: new THREE.Vector3(), age: 0, life: 0
    }))
    this.shardCursor = 0
    this.shardPose = new THREE.Object3D()
    this.shells = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1), std({ color: 0xe6dfcd, emissive: 0x433b32, emissiveIntensity: 0.5, roughness: 0.48 }), this.shards.length)
    this.shells.count = 0
    this.shells.frustumCulled = false
    this.shells.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    scene.add(this.shells)
    this.dropPool = [0, 1, 2, 3, 4, 5].map(() => {
      const grp = new THREE.Group()
      const ammo = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.09), std({ color: 0x8a2a1c }))
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.09, 12), std({ color: 0xe8e2d4 }))
      const s = new THREE.Sprite(glint)
      s.scale.setScalar(0.3)
      s.position.y = 0.1
      grp.add(ammo, band, s)
      grp.visible = false
      scene.add(grp)
      return { grp, ammo, band }
    })
    // 角色
    this.phoebe = new Rig('phoebe')
    for (const m of this.phoebe.meshes) m.castShadow = false
    scene.add(this.phoebe.root)
    // 长枪：挂在手枪的握把上，借用同一套持枪姿势；拿的是长枪时才显示
    const steel = std({ color: 0x1b1c20, metalness: 0.75, roughness: 0.38 })
    this.longGun = new THREE.Group()
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.34, 8), steel)
    barrel.rotation.x = Math.PI / 2
    barrel.position.set(0, 0.008, -0.27)
    const pump = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.12), std({ color: 0x4a3524 }))
    pump.position.set(0, -0.016, -0.2)
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.05, 0.16), std({ color: 0x4a3524 }))
    stock.position.set(0, -0.02, 0.1)
    this.longGun.add(barrel, pump, stock)
    this.longGun.visible = false
    this.phoebe.gun.add(this.longGun)
    // 镜头被墙挤到她身边时逐像素抖动丢弃，而不是让镜头钻进头发里。
    // 不用半透明：帽子、头发、双面布料层层叠着，透明排序会乱，还能看穿到头壳里面。
    const faded = new Set()
    this.phoebe.root.traverse((o) => {
      for (const m of [].concat(o.material || [])) {
        if (faded.has(m)) continue
        faded.add(m)
        m.onBeforeCompile = (sh) => {
          sh.uniforms.uFade = this.fade
          sh.uniforms.uDim = this.dim
          // 4×4 有序抖动：规则的细网点，比噪声函数那种斜纹干净
          sh.fragmentShader = sh.fragmentShader.replace('void main() {', `uniform float uFade;
uniform float uDim;
float fadeB2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
void main() {
	if (uFade < 0.999 && fadeB2(0.5 * gl_FragCoord.xy) * 0.25 + fadeB2(gl_FragCoord.xy) + 0.03 >= uFade) discard;`)
          // 她一身白：打卡机的小灯、通电后的吊灯、贴墙时自己手电的反光都能把帽子烧成一团泛光的白。
          // 亮度过了 0.55 就压缩（上限约 0.95，低于泛光阈值）：暗处的样子不变，亮处也还看得出帽子的形状。
          sh.fragmentShader = sh.fragmentShader.replace('#include <tonemapping_fragment>', `float phL = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
	if (phL > 0.55) gl_FragColor.rgb *= (0.55 + (phL - 0.55) / (1.0 + (phL - 0.55) * 2.5)) / phL;
	gl_FragColor.rgb *= uDim;
	#include <tonemapping_fragment>`)
        }
      }
    })
  }

  burst(x, y, z, n, color, speed = 2.5) {
    const f = this.fx
    const c = new THREE.Color(color)
    for (let k = 0; k < n; k++) {
      const i = f.i = (f.i + 1) % f.n
      f.pos.set([x, y, z], i * 3)
      f.vel.set([(Math.random() - 0.5) * speed, Math.random() * speed * 0.8, (Math.random() - 0.5) * speed], i * 3)
      f.base.set([c.r, c.g, c.b], i * 3)
      f.col.set([c.r, c.g, c.b], i * 3)
      f.life[i] = 0.4 + Math.random() * 0.5
    }
  }

  shake(a) { this.shakeAmt = Math.max(this.shakeAmt, a) }
  flicker(t) { this.flickerT = Math.max(this.flickerT, t) }

  kickImpact({ x, z, count }) {
    this.impactPush = count > 1 ? 1.2 : 1
    this.shake(0.055)
    this.burst(x, 0.65, z, 10, 0xceab89, 2.5)
  }

  shatter({ x, z, id }) {
    const rig = this.rigs.get(id)
    const bones = [rig.head, rig.chest, rig.hips, rig.armL.elbow, rig.armR.elbow, rig.legL.knee, rig.legR.knee]
    rig.root.position.set(x, 0, z)
    for (let i = 0; i < 21; i++) {
      const s = this.shards[this.shardCursor++ % this.shards.length]
      bones[i % bones.length].getWorldPosition(s.pos)
      s.pos.x += (rnd() - 0.5) * 0.16
      s.pos.z += (rnd() - 0.5) * 0.14
      s.vel.set((s.pos.x - x) * 3 + rnd() - 0.5, 0.7 + rnd() * 1.6, (s.pos.z - z) * 3 + rnd() - 0.5)
      s.spin.set(rnd() * 15 - 7, 3 + rnd() * 8, rnd() * 12 - 6)
      s.size.set(0.06 + rnd() * 0.07, 0.07 + rnd() * 0.12, 0.027 + rnd() * 0.02)
      s.life = 1.8 + rnd() * 0.65
      s.age = 0
    }
    this.burst(x, 1.05, z, 24, 0xffe6cc, 3.6)
    this.updateShards(0)
    this.shake(0.045)
  }

  updateShards(dt) {
    let n = 0
    const o = this.shardPose
    for (const s of this.shards) {
      if (s.age >= s.life) continue
      s.age += dt
      s.vel.y -= 8.4 * dt
      s.pos.addScaledVector(s.vel, dt)
      if (s.pos.y < 0.04) {
        s.pos.y = 0.04
        s.vel.multiplyScalar(0.55)
        s.vel.y *= -0.52
        s.spin.multiplyScalar(0.72)
      }
      o.position.copy(s.pos)
      o.rotation.set(s.age * s.spin.x, s.age * s.spin.y, s.age * s.spin.z)
      o.scale.copy(s.size).multiplyScalar(Math.min(1, Math.max(0, s.life - s.age) * 3.5))
      o.updateMatrix()
      this.shells.setMatrixAt(n++, o.matrix)
    }
    this.shells.count = n
    if (n) this.shells.instanceMatrix.needsUpdate = true
  }

  // hits: 霰弹一次击发的全部弹丸；不给就只按 hit 放一处
  muzzle(hit, hits) {
    this.flash.intensity = 120
    this.flashSprite.visible = true
    this.flashSprite.scale.setScalar(0.5 + Math.random() * 0.3)
    this.kick = 1
    this.phoebe.recoil = 1
    this.shake(0.035)
    const many = hits && hits.length > 1
    for (const h of many ? hits : [hit]) {
      if (!h || !Number.isFinite(h.t)) continue
      const blood = !!KINDS[h.kind]?.blood
      this.burst(h.x, h.y, h.z, many ? 4 : blood && h.zone === 'head' ? 22 : 10, blood ? 0xac4033 : h.kind === 'wall' ? 0xb9b2a0 : 0xe9e5dc, blood ? 2 : 3)
    }
  }

  // 先从肩后找准星，再让枪口瞄向同一点。镜头能绕过的货架边，子弹仍要从枪口通过。
  aimRay() {
    const eye = this.camera.position
    const dir = this.camera.getWorldDirection(this.dir)
    const h = this.game.trace(eye.x, eye.y, eye.z, dir.x, dir.y, dir.z)
    this.phoebe.muzzle.getWorldPosition(this.origin)
    // 靠墙时前伸的手可能穿过墙面，射线起点必须仍留在墙的近侧。
    const p = this.game.p
    const reach = this.barrelReach.set(this.origin.x - p.x, 0, this.origin.z - p.z)
    const d = reach.length()
    if (d > 0.001) {
      reach.divideScalar(d)
      const limit = rayBoxes(p.x, this.origin.y, p.z, reach.x, 0, reach.z, this.game.blockers, d)
      if (limit < d) this.origin.addScaledVector(reach, Math.max(0, limit - 0.012) - d)
    }
    dir.set(h.x, h.y, h.z).sub(this.origin)
    // 命中敌人的高度，取的是射线在水平面上离它身体轴线最近的那一点。枪口比镜头低、又偏在另一侧：
    // 同样指向准星下的那一点，子弹自己的「最近点」却可能早到或晚到一二十厘米。平时仰角小，差不出什么；
    // 对着贴到面前的大个子（店长）仰角很陡，高度能差出十几厘米，准星压着头却记成躯干。
    // 水平方向不动，只修仰角：让子弹在它自己的最近点上正好到达准星所指的高度。
    const e = h.enemy
    if (e && !KINDS[e.kind].prone?.(e)) {
      const flat = Math.hypot(dir.x, dir.z)
      const along = flat > 0.001 ? ((e.x - this.origin.x) * dir.x + (e.z - this.origin.z) * dir.z) / flat : 0
      if (along > 0.25) dir.y *= Math.max(0.6, Math.min(1.6, flat / along))
    }
    dir.normalize()
    return [this.origin.x, this.origin.y, this.origin.z, this.dir.x, this.dir.y, this.dir.z]
  }

  // view: 标题画面等固定机位；cam: {yaw,pitch}
  update(dt, st, cam, view) {
    const { game } = this
    // 换了章节（或回到标题）：场景整组重建
    if (game.ch !== this.ch) this.buildLevel()
    const ch = this.ch
    const p = game.p
    const W = WEAPONS[p.weapon]
    if (this.lastPlayer && this.lastPlayer !== p) {
      this.impactPush = this.kick = this.shakeAmt = this.fear = this.flash.intensity = 0
      for (const s of this.shards) s.life = 0
      this.fx.life.fill(0)
      this.fx.col.fill(0)
    }
    this.lastPlayer = p
    this.time += dt
    const t = this.time

    // 角色
    const ph = this.phoebe
    ph.root.position.set(p.x, 0, p.z)
    ph.root.rotation.y = p.yaw
    let turn = p.yaw - (this.lastYaw ?? p.yaw)
    turn = Math.atan2(Math.sin(turn), Math.cos(turn)) / Math.max(dt, 0.001)
    this.lastYaw = p.yaw
    const freeYaw = (!view && cam.freeYaw) || 0
    this.deadT = p.dead ? (this.deadT || 0) + dt : 0
    ph.updatePhoebe(dt, {
      fwd: p.fwd, side: p.side, aim: p.aim, pitch: cam.pitch, gun: !!W, hp: p.hp,
      reload: p.reload > 0 ? 1 - p.reload / W.reload : 0, empty: !!W && p.mag === 0, heal: p.heal > 0 ? 1 - p.heal / CFG.HEAL : 0,
      kick: p.kick > 0 ? 1 - p.kick / CFG.KICK_TIME : 0, kickContact: CFG.KICK_CONTACT / CFG.KICK_TIME,
      hurt: p.hurt, hoist: !!game.holding, dead: this.deadT, fear: this.fear, look: freeYaw, turn
    })
    this.longGun.visible = !!W?.long
    let near = 99
    for (const e of game.enemies) {
      const K = KINDS[e.kind]
      const rig = this.rigFor(e)
      rig.root.visible = K.shown ? K.shown(e) : e.state !== 'hidden'
      rig.root.position.set(e.x, K.lift ? K.lift(e) : 0, e.z)
      rig.root.rotation.y = e.yaw
      K.pose?.(rig, dt, e, game)
      const threat = K.threat ? K.threat(e) : e.state === 'hidden' || e.state === 'dead' ? 0 : 1
      if (threat) near = Math.min(near, Math.hypot(e.x - p.x, e.z - p.z) * threat)
    }
    this.near = near
    const quiet = game.sheltered()
    const fearT = quiet ? 0 : Math.max(0, Math.min(1, 1.15 - near / 9)) * (game.blackout > 0 ? 1.4 : 1)
    this.fear += (fearT - this.fear) * Math.min(1, dt * (fearT > this.fear ? 3 : 0.6))
    this.hurtK = Math.max(p.hurt * 2, this.hurtK - dt * 2)

    // 门与物件
    for (const id in game.doors) {
      const d = game.doors[id]
      const m = this.doorMeshes[id]
      const k = d.t * d.t * (3 - 2 * d.t)
      if (d.shutter) m.leaf.position.y = WALL_H / 2 + k * (WALL_H - 0.25)
      else m.pivot.rotation.y = (d.axis === 'x' ? -1 : 1) * k * 1.75
      m.led.material.color.set(d.locked ? 0xff2030 : 0x30ff70)
    }
    for (const thing of ch.things) {
      const g = this.items[thing.id]
      g.visible = game.thingActive(thing)
      if (g.userData.glint) g.userData.glint.material.opacity = 0.25 + 0.35 * Math.max(0, Math.sin(t * 2.2 + g.position.x))
    }
    this.dropPool.forEach((d, i) => {
      const q = game.drops[i]
      d.grp.visible = !!q
      if (!q) return
      d.grp.position.set(q.x, 0.05, q.z)
      d.ammo.visible = !!q.ammo
      d.band.visible = !!q.band
    })

    // 镜头
    const c = this.camera
    if (view) {
      c.position.set(view.x, view.y, view.z)
      c.rotation.set(view.pitch, view.yaw, 0)
      c.fov = 55
    } else {
      const aim = p.aim
      // 踢击时身体正对目标，目标正好被她的头挡住：出腿的半秒镜头向右后方荡开，从侧后看这一脚
      const swingT = p.kick > 0 && !p.dead ? 1 : 0
      this.swing += (swingT - this.swing) * Math.min(1, dt * (swingT ? 14 : 5))
      // 自由视角：镜头绕着菲比转，身体朝向不变
      const yaw = cam.yaw + freeYaw + this.swing * 0.45
      const pitch = Math.max(-1.05, Math.min(1.05, cam.pitch + (cam.freePitch || 0)))
      const cy = Math.cos(yaw)
      const sy = Math.sin(yaw)
      const cp = Math.cos(pitch)
      const fx = -sy * cp
      const fy = Math.sin(pitch)
      const fz = -cy * cp
      // 菲比是三头身：连帽高约 1.1 米，帽檐宽 0.7 米。枢轴若落在她身上（旧值高 1.0、右移 0.33），
      // 画面正中就是后脑勺。枢轴放到帽檐右上方的空处：她留在画面左下，准星前方是空的。
      // 举枪时再往右上让开（旧值右移 +0.16、抬高 +0.07）：镜头拉近以后帽子会涨到占住整个左下角、压在血条上，
      // 往外往上挪到只剩帽顶一条边留在角上。准星不受影响：子弹始终从枪口打向镜头中心线上的那一点（aimRay）
      const sideWant = 0.6 + aim * 0.3
      const sideT = Math.max(0, Math.min(sideWant, rayBoxes(p.x, 1.2, p.z, cy, 0, -sy, game.blockers, 2) - 0.24))
      // 遇墙立即收，离墙才柔和放开（与下面的距离同一个规矩）
      const off = this.side = Math.min(sideT, this.side + (sideT - this.side) * Math.min(1, dt * 7))
      // 右边被墙挤掉多少，镜头就抬高多少：从肩后看改成越过帽顶看
      const baseY = 1.3 + aim * 0.14 + (1 - off / sideWant) * 0.2 - (p.dead ? Math.min(0.5, this.deadT) : 0)
      const px = p.x + cy * off
      const pz = p.z - sy * off
      const want = 2.0 - aim * 0.7 + (p.running ? 0.25 : 0)
      // 三根探针（正后方 + 左右各偏 0.18 米）：贴着墙滑行时近裁剪面的角不会切进墙里。
      // 探针从没抬高的枢轴出发：障碍都是落地的盒子，低处过得去，抬高以后的那条线也过得去
      let hit = Infinity
      for (let s = -1; s <= 1; s++) {
        const wx = -fx * want + cy * s * 0.18
        const wy = -fy * want
        const wz = -fz * want - sy * s * 0.18
        const wl = Math.hypot(wx, wy, wz)
        hit = Math.min(hit, rayBoxes(px, baseY, pz, wx / wl, wy / wl, wz / wl, game.blockers, wl + 0.3))
      }
      // 背后有墙，镜头退不开：越挤越近，帽子就涨满左下角；贴到墙上时镜头落在她肩旁，成了一米三高的第一人称，
      // 两米多的店长站到面前只看得见一截肚子。所以挤掉多少距离，就把镜头往上抬多少、视野放宽多少：
      // 改成越过帽顶往前看，她滑到画面底边以下，近处的大个子也装得进画面。
      // 只按墙体算，不看敌人：敌人贴脸时镜头不为它让位，否则只会被越推越靠前。
      // 准星不受影响：镜头在哪、朝哪，子弹就打向那条中心线上的点（aimRay 读的是镜头的实际位置）。
      const wall = Math.max(0.08, Math.min(want, hit - 0.25))
      const sq = this.squeeze = 1 - wall / want
      const ease = (a, b, v) => {
        const k = Math.max(0, Math.min(1, (v - a) / (b - a)))
        return k * k * (3 - 2 * k)
      }
      // 抬高先到位（挤掉一半距离时抬满 0.45 米），放宽视野靠后：离墙一米多是常事，那时不该老有视野在呼吸。
      // 举枪时只抬 0.25 米：抬高是把准星线整条往上平移，边瞄边退到墙上时抬太多，原本压在胸口的准星会飘过头顶
      this.lift += ((0.45 - aim * 0.2) * ease(0, 0.5, sq) - this.lift) * Math.min(1, dt * 8)
      // 遇墙立即收，离墙才柔和放开；下面决定她要不要隐藏
      this.wallDist = Math.min(wall, this.wallDist + (wall - this.wallDist) * Math.min(1, dt * 6))
      const py = this.pivotY = Math.min(1.95, baseY + this.lift)
      let dist = wall
      if (-fy > 0.001) dist = Math.min(dist, (WALL_H - 0.2 - py) / -fy)
      if (fy > 0.001) dist = Math.min(dist, (py - 0.15) / fy)
      dist = Math.max(0.08, dist)
      // 遇墙立即收镜头，离墙才柔和拉远。体术冲镜只缩短距离，不向后推入墙内。
      this.dist = Math.min(dist, this.dist + (dist - this.dist) * Math.min(1, dt * 6))
      this.kick *= Math.exp(-dt * 13)
      this.impactPush *= Math.exp(-dt * 8.5)
      const push = st.shake ? this.impactPush : 0
      const boom = Math.max(0.08, this.dist - push * 0.23)
      const sh = st.shake ? this.shakeAmt : 0
      c.position.set(px - fx * boom + Math.sin(t * 91) * sh * 0.4, py - fy * boom + Math.sin(t * 77) * sh * 0.4, pz - fz * boom)
      const sway = (1 - p.aimFocus * 0.8) * (1 + this.fear * 2)
      c.rotation.set(pitch + this.kick * 0.049 - push * 0.012 + Math.sin(t * 1.7) * 0.0035 * sway, yaw - this.kick * 0.007 + Math.sin(t * 0.93) * 0.003 * sway, (p.side || 0) * -0.006)
      // 举枪只收 12 度（旧值 17）：视野越窄她在画面里越大，帽檐又会挤到准星旁边
      // 被墙挤近时放宽，最多 10 度（见上面 squeeze 的说明）
      const fovT = st.fov - aim * 12 + (p.running ? 5 : 0) + 10 * ease(0.15, 0.8, sq)
      c.fov += (fovT - c.fov) * Math.min(1, dt * 9)
      this.shakeAmt *= Math.max(0, 1 - dt * 6)
    }
    // 镜头离她的头不到 1.1 米就开始淡出，贴到 0.65 米以内整个隐藏（墙角里镜头只能缩到她头顶）
    const headD = view ? 9 : Math.hypot(c.position.x - p.x, c.position.y - 0.88, c.position.z - p.z)
    // 另一条按镜头被墙挤到多近算：镜头抬高以后离头反而远了，上面那条不再触发，可是她就在镜头正下方，
    // 一低头就是一顶占掉半个画面的帽子。0.6 米以内整个隐藏；过渡段留得很窄（到 0.85 米），
    // 因为半透的网点过了后期的色差会泛紫，不能让它在画面里久留
    const wallK = view ? 1 : Math.max(0, Math.min(1, (this.wallDist - 0.6) / 0.25))
    const fadeK = Math.min(wallK, Math.max(0, Math.min(1, (headD - 0.65) / 0.45)))
    this.fade.value = fadeK * fadeK * (3 - 2 * fadeK)
    // 举枪时她只剩帽顶留在左下角，正垫在血条底下：压暗成一个剪影。
    // 不用抖动淡出：半透的网点过了后期的色差会各通道错位，整顶帽子泛紫
    this.dim.value = 1 - (view ? 0 : p.aim) * 0.86
    ph.root.visible = this.fade.value > 0.03
    c.updateProjectionMatrix()
    c.updateMatrixWorld()

    // 手电：从左手灯头射出，朝镜头准星方向；黑屏和惊吓时闪烁
    const ty = view ? p.yaw : cam.yaw
    const tp = view ? -0.05 : cam.pitch
    this.dir.set(-Math.sin(ty) * Math.cos(tp), Math.sin(tp), -Math.cos(ty) * Math.cos(tp))
    ph.lens.getWorldPosition(this.tmp)
    this.torch.position.copy(this.tmp)
    if (view) this.torch.target.position.copy(this.tmp).addScaledVector(this.dir, 10)
    else {
      // 灯头在她左手（离地半米），准星线在右上方 0.8 米开外：两者平行的话光斑永远落在准星左下。
      // 让手电对准准星线上的一点；这一点取准星打到的第一样东西（墙、货架或敌人）的距离，缓动以免扫过门框时光柱乱跳。
      const ox = p.x + Math.cos(ty) * this.side
      const oz = p.z - Math.sin(ty) * this.side
      const far = Math.max(1.8, Math.min(9, game.trace(ox, this.pivotY, oz, this.dir.x, this.dir.y, this.dir.z).t))
      this.focus += (far - this.focus) * Math.min(1, dt * 5)
      this.torch.target.position.set(ox, this.pivotY, oz).addScaledVector(this.dir, this.focus)
      this.dir.copy(this.torch.target.position).sub(this.tmp).normalize()
    }
    this.flickerT = Math.max(0, this.flickerT - dt)
    let k = 1
    if (game.blackout > 0.25) k = 0
    else if (game.blackout > 0 || this.flickerT > 0) k = Math.random() < 0.5 ? 0.15 : 1
    else if (this.fear > 0.75 && Math.random() < 0.02) k = 0.4
    // 玩家自己关了手电
    if (p.lamp === false) k = 0
    if (view) k =0.9 + Math.sin(t * 13) * 0.1 * (Math.sin(t * 0.7) > 0.8 ? 1 : 0)
    this.torch.intensity = 28 * k
    this.cone.material.uniforms.uK.value = k
    this.cone.position.copy(this.tmp)
    this.cone.lookAt(this.torch.target.position)
    if (view) {
      this.fill.position.copy(c.position)
      this.fill.position.y += 0.25
    } else this.fill.position.set(p.x + (c.position.x - p.x) * 0.3, 2.3, p.z + (c.position.z - p.z) * 0.3)
    this.fill.intensity = view ? 5 : 2.4 * (0.45 + k * 0.55)
    const du = this.dust.material.uniforms
    du.uPos.value.copy(this.tmp)
    du.uDir.value.copy(this.dir)
    du.uK.value = k
    du.uTime.value = t

    // 枪口焰与激光
    this.flash.intensity = Math.max(0, this.flash.intensity - dt * 1600)
    if (this.flash.intensity <= 0) this.flashSprite.visible = false
    ph.muzzle.getWorldPosition(this.tmp)
    this.flash.position.copy(this.tmp)
    this.flashSprite.position.copy(this.tmp)
    const showLaser = !view && !!W && p.aim > 0.6 && p.reload <= 0 && p.kick <= 0 && p.heal <= 0 && !p.dead
    this.laser.visible = this.dot.visible = showLaser
    if (!showLaser) this.aimKind = null
    if (showLaser) {
      const r = this.aimRay()
      const h = game.trace(...r)
      const pos = this.laser.geometry.attributes.position
      pos.setXYZ(0, r[0], r[1], r[2])
      pos.setXYZ(1, h.x, h.y, h.z)
      pos.needsUpdate = true
      // 敌人的瞄准代理落在身体轴上，光点应贴近外表面而非被胸口遮掉。
      this.dot.position.set(h.x, h.y, h.z).addScaledVector(this.dir, -Math.min(h.t, h.enemy ? h.zone === 'head' ? 0.15 : 0.27 : 0.018))
      this.dot.scale.setScalar((0.055 + Math.min(20, h.t) * 0.009) * (1.3 - p.aimFocus * 0.3))
      this.dot.material.color.set(h.enemy ? 0xffa26c : 0xff4240)
      this.laser.material.opacity = 0.24 + p.aimFocus * 0.34
      this.aimKind = h.enemy ? h.zone : null
    }

    // 通电：先全亮三秒，再一盏盏灭回应急红；steadyLight 的章节（顶层）灯一直亮着
    if (game.power) this.powerT += dt
    else this.powerT = 0
    const on = !game.power ? 0 : ch.steadyLight ? 1 : (this.powerT < 3 ? 1 : Math.max(0.07, 1 - (this.powerT - 3) / 2.5) * (Math.random() < 0.9 ? 1 : 0.3))
    this.powerK = on
    this.tubeMat.color.setScalar(0.02 + on * 1.1)
    this.hemi.intensity = (game.blackout > 0 ? 0.045 : quiet ? 0.42 : 0.34) + on * 0.5
    const nearest = (list, lights, intensity, y) => {
      const s = list.map((q) => [Math.hypot(q[0] - p.x, q[1] - p.z), q]).sort((a, b) => a[0] - b[0])
      lights.forEach((l, i) => {
        // 灯位不足三处的小章节：多出来的光源关掉
        if (!s[i]) return (l.intensity = 0)
        l.position.set(s[i][1][0], y, s[i][1][1])
        l.intensity = intensity * (i === 0 && Math.sin(t * 17 + i) > 0.96 ? 0.3 : 1)
      })
    }
    nearest(ch.emergency || [], this.redLights, 2.2 + Math.sin(t * 3) * 0.3, 2.5)
    nearest(ch.lamps || [], this.lampLights, on * 14, WALL_H - 0.3)
    // 本章专属模型的每帧更新（放在最后：可以改写上面算好的通用灯光）
    this.ctx.time = t
    ch.view?.update?.(this.ctx, dt)

    // 粒子
    this.updateShards(dt)
    const f = this.fx
    for (let i = 0; i < f.n; i++) {
      if (f.life[i] <= 0) continue
      f.life[i] -= dt
      f.vel[i * 3 + 1] -= 9 * dt
      for (let q = 0; q < 3; q++) {
        f.pos[i * 3 + q] += f.vel[i * 3 + q] * dt
        f.col[i * 3 + q] = f.base[i * 3 + q] * Math.min(1, Math.max(0, f.life[i]) * 3)
      }
      if (f.pos[i * 3 + 1] < 0.02) f.pos[i * 3 + 1] = 0.02
    }
    this.fxPoints.geometry.attributes.position.needsUpdate = true
    this.fxPoints.geometry.attributes.color.needsUpdate = true
  }

  render() {
    const u = this.final.uniforms
    u.time.value = this.time % 100
    u.fear.value = this.fear
    u.hurt.value = Math.min(1, this.hurtK)
    u.low.value = this.game.p.hp < 35 ? 1 - this.game.p.hp / 35 : 0
    this.composer.render()
  }
}
