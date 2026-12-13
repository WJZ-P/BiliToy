// 渲染层：把关卡数据搭成 Three.js 场景，并负责镜头、氛围、粒子与后期。
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { WALL, COL, R, sidePos, mulberry32 } from './level.js'
import { PHYS } from './physics.js'

export const PAL = [
  { base: '#2c4852', trim: '#3df0cf', alt: '#9dff6a', fog: '#04100f', sky: ['#0a2a2c', '#06181a', '#020808'], hemi: ['#6fe0d0', '#06100f'], hemiI: 1.8, sun: 0.3, fogD: 0.026, part: '#7ff5e0', pv: [0.1, 0.25, 0.1] },
  { base: '#5a3f30', trim: '#ff8a3c', alt: '#ffd24a', fog: '#150a05', sky: ['#3a1c0c', '#1c0d06', '#0a0402'], hemi: ['#ffb478', '#160a05'], hemiI: 1.9, sun: 0.35, fogD: 0.023, part: '#ffb060', pv: [0.2, 1.6, 0.2] },
  { base: '#3b2c63', trim: '#ff4fd8', alt: '#4fd8ff', fog: '#0e0822', sky: ['#2a1650', '#120a2a', '#06040f'], hemi: ['#c69cff', '#0c0718'], hemiI: 2.0, sun: 0.35, fogD: 0.019, part: '#ff9df0', pv: [0.15, -0.5, 0.15] },
  { base: '#68747f', trim: '#dff1ff', alt: '#ffe27a', fog: '#55637a', sky: ['#252e3c', '#55637a', '#77869a'], hemi: ['#cfdded', '#39424f'], hemiI: 2.2, sun: 1.0, fogD: 0.013, part: '#eef6ff', pv: [3, -24, 2] },
  { base: '#efe6d2', trim: '#ffc861', alt: '#7fe0ff', fog: '#ffdcb4', sky: ['#2f6fd0', '#ffd6a6', '#fff2da'], hemi: ['#fff6e2', '#e0b488'], hemiI: 2.0, sun: 2.6, fogD: 0.004, part: '#fff0c0', pv: [0.3, 0.2, 0.3] }
]

const C = (hex) => new THREE.Color(hex)
const tmpC = new THREE.Color()
const SUN_DIR = new THREE.Vector3(-0.55, 0.32, -0.77).normalize()

function canvasTex(size, draw, repeat) {
  const cv = document.createElement('canvas')
  cv.width = cv.height = size
  const g = cv.getContext('2d')
  draw(g, size)
  const t = new THREE.CanvasTexture(cv)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

// 平台贴图：底色 + 面板线，发光贴图只留边框与图案
function platMaterial(base, trim, style, rnd) {
  const S = 128
  const map = canvasTex(S, (g) => {
    g.fillStyle = base
    g.fillRect(0, 0, S, S)
    for (let i = 0; i < 260; i++) {
      g.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '0,0,0'},${0.03 + rnd() * 0.06})`
      g.fillRect(rnd() * S, rnd() * S, 2 + rnd() * 6, 1 + rnd() * 3)
    }
    g.strokeStyle = 'rgba(0,0,0,0.35)'
    g.lineWidth = 2
    g.strokeRect(14, 14, S - 28, S - 28)
    if (style === 'crumble') {
      g.strokeStyle = 'rgba(0,0,0,0.7)'
      for (let i = 0; i < 7; i++) {
        g.beginPath()
        let x = rnd() * S
        let y = rnd() * S
        g.moveTo(x, y)
        for (let k = 0; k < 5; k++) {
          x += (rnd() - 0.5) * 50
          y += (rnd() - 0.5) * 50
          g.lineTo(x, y)
        }
        g.stroke()
      }
    }
  })
  const emissiveMap = canvasTex(S, (g) => {
    g.fillStyle = '#000'
    g.fillRect(0, 0, S, S)
    g.strokeStyle = trim
    g.fillStyle = trim
    g.lineWidth = 5
    if (style === 'crumble') g.setLineDash([12, 10])
    if (style === 'move') g.setLineDash([26, 8])
    g.strokeRect(4, 4, S - 8, S - 8)
    g.setLineDash([])
    if (style === 'pad') {
      g.lineWidth = 9
      for (let i = 0; i < 3; i++) {
        g.beginPath()
        g.moveTo(28, 44 + i * 24)
        g.lineTo(64, 20 + i * 24)
        g.lineTo(100, 44 + i * 24)
        g.stroke()
      }
    } else if (style === 'corner' || style === 'goal') {
      g.lineWidth = 3
      g.beginPath()
      g.arc(64, 64, 34, 0, 7)
      g.stroke()
      g.beginPath()
      g.arc(64, 64, 22, 0, 7)
      g.stroke()
    } else if (style === 'panel') {
      for (let i = 0; i < 9; i++) g.fillRect(8, 14 + i * 12, S - 16, 2.5)
    } else if (style === 'move') {
      g.fillRect(56, 30, 16, 68)
      g.fillRect(30, 56, 68, 16)
    }
  })
  return new THREE.MeshStandardMaterial({
    map, emissiveMap, emissive: 0xffffff, emissiveIntensity: style === 'pad' ? 2.2 : 1.5,
    roughness: 0.72, metalness: 0.25
  })
}

function wallMaterial(zone, rnd) {
  const S = 512
  const p = PAL[zone]
  const lights = []
  const map = canvasTex(S, (g) => {
    g.fillStyle = p.base
    g.fillRect(0, 0, S, S)
    g.fillStyle = 'rgba(0,0,0,0.45)'
    g.fillRect(0, 0, S, S)
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(${rnd() < 0.4 ? '255,255,255' : '0,0,0'},${0.02 + rnd() * 0.07})`
      g.fillRect(rnd() * S, rnd() * S, 3 + rnd() * 30, 1 + rnd() * 5)
    }
    g.strokeStyle = 'rgba(0,0,0,0.5)'
    g.lineWidth = 3
    const n = zone === 2 ? 8 : 4
    for (let i = 0; i <= n; i++) {
      g.beginPath()
      g.moveTo(0, i * S / n)
      g.lineTo(S, i * S / n)
      g.moveTo(i * S / n, 0)
      g.lineTo(i * S / n, S)
      g.stroke()
    }
    if (zone === 1) {
      for (let i = 0; i < 4; i++) {
        const y = 40 + i * 128
        const grd = g.createLinearGradient(0, y, 0, y + 30)
        grd.addColorStop(0, '#6a4a36')
        grd.addColorStop(0.5, '#2a1a12')
        grd.addColorStop(1, '#120a06')
        g.fillStyle = grd
        g.fillRect(0, y, S, 30)
      }
    }
    const count = zone === 2 ? 46 : zone === 1 ? 10 : 16
    for (let i = 0; i < count; i++) {
      const cell = S / n
      const cx = Math.floor(rnd() * n) * cell
      const cy = Math.floor(rnd() * n) * cell
      if (zone === 2) lights.push([cx + 10, cy + 12, cell - 20, cell - 26, rnd() < 0.5 ? p.trim : rnd() < 0.6 ? p.alt : '#ffd97a'])
      else if (zone === 1) lights.push([cx + 20, cy + 84, cell - 40, 10, p.trim])
      else lights.push([cx + rnd() * cell, cy + rnd() * cell, 3 + rnd() * 5, 3 + rnd() * 5, p.trim])
    }
  }, true)
  const emissiveMap = canvasTex(S, (g) => {
    g.fillStyle = '#000'
    g.fillRect(0, 0, S, S)
    for (const [x, y, w, h, c] of lights) {
      g.fillStyle = c
      g.globalAlpha = 0.35 + rnd() * 0.65
      g.fillRect(x, y, w, h)
    }
  }, true)
  return new THREE.MeshStandardMaterial({ map, emissiveMap, emissive: 0xffffff, emissiveIntensity: zone === 2 ? 1.1 : 0.9, roughness: 0.9, metalness: 0.1 })
}

const FinalShader = {
  uniforms: { tDiffuse: { value: null }, vig: { value: 0.9 }, ab: { value: 0 }, time: { value: 0 }, grain: { value: 0.035 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float vig; uniform float ab; uniform float time; uniform float grain; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + time) * 43758.5453); }
    void main(){
      vec2 d = vUv - 0.5; float r2 = dot(d, d);
      vec2 o = d * r2 * ab;
      vec3 c = vec3(texture2D(tDiffuse, vUv + o).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - o).b);
      c *= 1.0 - vig * r2 * 1.35;
      c += (h(vUv * 800.0) - 0.5) * grain;
      gl_FragColor = vec4(c, 1.0);
    }`
}

export class World {
  constructor(sim) {
    this.sim = sim
    this.level = sim.level
    this.scene = new THREE.Scene()
    this.scene.fog = new THREE.FogExp2(0x04100f, 0.026)
    this.camera = new THREE.PerspectiveCamera(75, 16 / 9, 0.08, 2400)
    this.camera.rotation.order = 'YXZ'
    this.scene.add(this.camera)
    this.rnd = mulberry32(99)
    this.time = 0
    this.eye = PHYS.EYE
    this.bob = 0
    this.dip = 0
    this.dipV = 0
    this.roll = 0
    this.fovKick = 0
    this.shakeAmt = 0
    this.flash = 0
    this.zf = 0
    this.thunderT = 8
    this.onThunder = null
    this.dynamic = []
    this.build()
  }

  initRenderer(canvas) {
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    r.toneMapping = THREE.ACESFilmicToneMapping
    r.toneMappingExposure = 1.05
    this.renderer = r
    this.composer = new EffectComposer(r)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.7, 0.85)
    this.composer.addPass(this.bloom)
    this.finalPass = new ShaderPass(FinalShader)
    this.composer.addPass(this.finalPass)
    this.composer.addPass(new OutputPass())
    return r
  }

  applyQuality(st, w, h) {
    this.quality = st.quality
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 2)
    const pr = (st.quality === 'low' ? Math.min(1, dpr) * 0.75 : st.quality === 'mid' ? Math.min(1.25, dpr) : dpr) * st.scale
    this.renderer.setPixelRatio(pr)
    this.renderer.setSize(w, h, false)
    this.composer.setPixelRatio(pr)
    this.composer.setSize(w, h)
    this.bloom.enabled = st.bloom && st.quality !== 'low'
    this.bloom.strength = st.quality === 'high' ? 0.6 : 0.45
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.points.material.size = st.quality === 'low' ? 0.12 : 0.09
    this.points.geometry.setDrawRange(0, st.quality === 'low' ? 260 : 700)
  }

  mat(zone, kind) {
    const key = zone + kind
    if (!this.mats[key]) {
      const p = PAL[zone]
      const style = kind === 'plat' ? 'plat' : kind
      const trim = kind === 'pad' ? '#b6ff4a' : kind === 'crumble' ? '#ffb02e' : kind === 'move' ? p.alt : kind === 'goal' ? '#fff0b0' : p.trim
      this.mats[key] = platMaterial(kind === 'panel' ? '#1a2230' : p.base, trim, style, this.rnd)
      if (kind === 'panel') {
        this.mats[key].roughness = 0.3
        this.mats[key].metalness = 0.7
      }
    }
    return this.mats[key]
  }

  build() {
    const { scene, level, sim, rnd } = this
    this.mats = {}
    const box = new THREE.BoxGeometry(1, 1, 1)
    this.boxGeo = box

    // 灯光
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 1.2)
    this.sun = new THREE.DirectionalLight(0xfff0d8, 0.3)
    this.sun.position.copy(SUN_DIR).multiplyScalar(100)
    this.lamp = new THREE.PointLight(0xdffaff, 40, 26, 1.5)
    this.cpLight = new THREE.PointLight(0xffffff, 0, 26, 1.6)
    scene.add(this.hemi, this.sun, this.lamp, this.cpLight)

    // 天穹
    this.skyU = { top: { value: C('#000') }, mid: { value: C('#000') }, bot: { value: C('#000') }, sun: { value: 0 }, sunDir: { value: SUN_DIR } }
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1800, 24, 16), new THREE.ShaderMaterial({
      uniforms: this.skyU, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 bot; uniform float sun; uniform vec3 sunDir; varying vec3 vD;
        void main(){ vec3 d = normalize(vD); float h = d.y;
          vec3 c = h > 0.0 ? mix(mid, top, pow(h, 0.55)) : mix(mid, bot, pow(-h, 0.4));
          float s = max(dot(d, sunDir), 0.0);
          c += sun * (vec3(1.0,0.82,0.55) * pow(s, 12.0) * 0.5 + vec3(1.0,0.95,0.85) * pow(s, 900.0) * 6.0);
          gl_FragColor = vec4(c, 1.0); }`
    }))
    scene.add(this.sky)

    // 平台与机关
    const strut = new THREE.MeshStandardMaterial({ color: 0x14181c, roughness: 0.8, metalness: 0.5 })
    const rock = new THREE.MeshStandardMaterial({ color: 0xb8a88c, roughness: 1, flatShading: true })
    const cone = new THREE.ConeGeometry(0.6, 1, 5)
    for (const b of sim.bodies) {
      if (b.kind === 'wall' || b.kind === 'column') continue
      if (b.kind === 'floor') {
        const m = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ color: 0x0a1a1c, roughness: 0.25, metalness: 0.85, emissive: 0x031614 }))
        m.scale.set(b.sx, b.sy, b.sz)
        m.position.set(b.cx, b.cy, b.cz)
        scene.add(m)
        continue
      }
      const m = new THREE.Mesh(box, this.mat(b.zone, b.kind))
      m.scale.set(b.sx, b.sy, b.sz)
      m.position.set(b.cx, b.cy, b.cz)
      scene.add(m)
      b.mesh = m
      if (b.move || b.kind === 'crumble') this.dynamic.push(b)
      if (b.zone === 4 && b.kind !== 'panel') {
        const c = new THREE.Mesh(cone, rock)
        const hgt = 1.5 + Math.min(b.sx, b.sz) * 0.7
        c.rotation.x = Math.PI
        c.position.set(0, (-b.sy / 2 - hgt / 2) / b.sy, 0)
        c.scale.set(1, hgt / b.sy, 1)
        m.add(c)
      } else if (b.zone < 3 && b.kind === 'plat' && b.pattern !== 'lasers') {
        const len = WALL - R - b.lat - b.wid / 2
        const [x, z] = sidePos(b.side, b.u, b.lat + b.wid / 2 + len / 2)
        const s = new THREE.Mesh(box, strut)
        const alongZ = (b.side & 1) === 0
        s.scale.set(alongZ ? len : 0.3, 0.22, alongZ ? 0.3 : len)
        s.position.set(x, b.top - 0.3, z)
        scene.add(s)
      }
    }

    // 井壁与立柱：按区域分段贴图
    for (let z = 0; z < 3; z++) {
      const zn = level.zones[z]
      const y0 = z === 0 ? -1 : zn.y0
      const y1 = z === 2 ? level.rimY : zn.y1
      const h = y1 - y0
      const wm = wallMaterial(z, rnd)
      const mk = (w, rep) => {
        const g = new THREE.PlaneGeometry(w, h)
        const uv = g.attributes.uv
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * rep, uv.getY(i) * h / 11)
        return g
      }
      const gw = mk(WALL * 2, 4)
      const gc = mk(COL * 2, 1.1)
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2
        const w = new THREE.Mesh(gw, wm)
        w.position.set(Math.sin(a) * WALL, y0 + h / 2, Math.cos(a) * WALL)
        w.rotation.y = a + Math.PI
        scene.add(w)
        if (y0 < level.rimY - 8) {
          const hc = Math.min(y1, level.rimY - 8) - y0
          const c = new THREE.Mesh(gc, wm)
          c.scale.y = hc / h
          c.position.set(Math.sin(a) * COL, y0 + hc / 2, Math.cos(a) * COL)
          c.rotation.y = a
          scene.add(c)
        }
      }
    }
    // 井口外沿与立柱顶
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x59646f, roughness: 0.95 })
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2
      const m = new THREE.Mesh(box, rimMat)
      m.scale.set(WALL * 2 + 10, 3, 5)
      m.position.set(Math.sin(a) * (WALL + 2.5), level.rimY - 1.5, Math.cos(a) * (WALL + 2.5))
      m.rotation.y = a
      scene.add(m)
      const o = new THREE.Mesh(box, rimMat)
      o.scale.set(WALL * 2 + 10, level.rimY + 40, 1)
      o.position.set(Math.sin(a) * (WALL + 4.6), (level.rimY - 40) / 2 - 1.5, Math.cos(a) * (WALL + 4.6))
      o.rotation.y = a
      scene.add(o)
    }
    const cap = new THREE.Mesh(box, rimMat)
    cap.scale.set(COL * 2 + 0.6, 0.6, COL * 2 + 0.6)
    cap.position.set(0, level.rimY - 8, 0)
    scene.add(cap)

    this.buildDecor()

    // 检查点光环与终点
    const ringGeo = new THREE.TorusGeometry(1.15, 0.06, 8, 40)
    const beamGeo = new THREE.CylinderGeometry(1.05, 1.05, 16, 20, 1, true)
    const beamTex = canvasTex(64, (g, S) => {
      const grd = g.createLinearGradient(0, 0, 0, S)
      grd.addColorStop(0, 'rgba(255,255,255,0)')
      grd.addColorStop(1, 'rgba(255,255,255,0.55)')
      g.fillStyle = grd
      g.fillRect(0, 0, S, S)
    })
    this.cps = level.checkpoints.map((c, i) => {
      if (i === 0) return null
      const col = C(PAL[c.zone].trim)
      const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(0.35) }))
      ring.rotation.x = Math.PI / 2
      ring.position.set(c.x, c.y + 0.12, c.z)
      const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ map: beamTex, color: col, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }))
      beam.position.set(c.x, c.y + 8, c.z)
      scene.add(ring, beam)
      return { ring, beam, col, on: 0, active: false }
    })
    const gl = level.goal
    this.gate = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.16, 12, 64), new THREE.MeshBasicMaterial({ color: 0xfff2c0 }))
    this.gate.position.set(gl.x, gl.top + 3.6, gl.z)
    this.gateBeam = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 400, 24, 1, true), new THREE.MeshBasicMaterial({ map: beamTex, color: 0xffe2a0, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }))
    this.gateBeam.position.set(gl.x, gl.top + 200, gl.z)
    scene.add(this.gate, this.gateBeam)

    // 射线与旋臂
    const laserMat = new THREE.MeshBasicMaterial({ color: 0xff2a50 })
    const postMat = new THREE.MeshStandardMaterial({ color: 0x1a1a20, roughness: 0.5, metalness: 0.8 })
    const armMat = new THREE.MeshStandardMaterial({ color: 0x2a2a30, emissive: 0xff7a1a, emissiveIntensity: 1.6, roughness: 0.4, metalness: 0.6 })
    for (const h of sim.hazards) {
      if (h.type === 'laser') {
        const m = new THREE.Mesh(box, laserMat)
        const x = h.axis === 'x'
        m.scale.set(x ? h.half * 2 : 0.05, 0.05, x ? 0.05 : h.half * 2)
        m.position.set(h.x, h.y, h.z)
        scene.add(m)
        h.mesh = m
        for (const s of [-1, 1]) {
          const p = new THREE.Mesh(box, postMat)
          p.scale.set(0.16, 0.3, 0.16)
          p.position.set(h.x + (x ? s * h.half : 0), h.y, h.z + (x ? 0 : s * h.half))
          scene.add(p)
        }
      } else {
        const g = new THREE.Group()
        g.position.set(h.x, h.y, h.z)
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.5, 1.1, 12), postMat)
        hub.position.y = -0.2
        g.add(hub)
        for (let k = 0; k < h.arms; k++) {
          const a = k * Math.PI * 2 / h.arms
          const arm = new THREE.Mesh(box, armMat)
          arm.scale.set(h.len, 0.3, 0.3)
          arm.position.set(Math.cos(a) * h.len / 2, 0, Math.sin(a) * h.len / 2)
          arm.rotation.y = -a
          g.add(arm)
        }
        scene.add(g)
        h.mesh = g
      }
    }

    // 光屑
    this.orbMesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.2), new THREE.MeshBasicMaterial({ color: 0xffe08a }), sim.orbs.length)
    this.orbMesh.frustumCulled = false
    scene.add(this.orbMesh)
    this.dummy = new THREE.Object3D()

    // 环境粒子（跟随镜头的循环体积）
    const N = 700
    const pos = new Float32Array(N * 3)
    for (let i = 0; i < N * 3; i++) pos[i] = (rnd() - 0.5) * (i % 3 === 1 ? 24 : 36)
    const pg = new THREE.BufferGeometry()
    pg.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    this.points = new THREE.Points(pg, new THREE.PointsMaterial({ size: 0.09, color: 0xffffff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }))
    this.points.frustumCulled = false
    scene.add(this.points)

    // 爆发粒子池
    const M = 240
    this.fx = { n: M, i: 0, pos: new Float32Array(M * 3), col: new Float32Array(M * 3), vel: new Float32Array(M * 3), life: new Float32Array(M), base: new Float32Array(M * 3) }
    const fg = new THREE.BufferGeometry()
    fg.setAttribute('position', new THREE.BufferAttribute(this.fx.pos, 3))
    fg.setAttribute('color', new THREE.BufferAttribute(this.fx.col, 3))
    this.fxPoints = new THREE.Points(fg, new THREE.PointsMaterial({ size: 0.14, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }))
    this.fxPoints.frustumCulled = false
    scene.add(this.fxPoints)

    // 落点阴影
    const shTex = canvasTex(64, (g, S) => {
      const grd = g.createRadialGradient(S / 2, S / 2, 2, S / 2, S / 2, S / 2)
      grd.addColorStop(0, 'rgba(0,0,0,0.85)')
      grd.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = grd
      g.fillRect(0, 0, S, S)
    })
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false, fog: false }))
    this.shadow.rotation.x = -Math.PI / 2
    this.shadow.renderOrder = 2
    scene.add(this.shadow)

    // 云海
    const puff = canvasTex(256, (g, S) => {
      for (let i = 0; i < 60; i++) {
        const x = 40 + rnd() * (S - 80)
        const y = 40 + rnd() * (S - 80)
        const r = 18 + rnd() * 34
        const grd = g.createRadialGradient(x, y, 0, x, y, r)
        grd.addColorStop(0, 'rgba(255,255,255,0.32)')
        grd.addColorStop(1, 'rgba(255,255,255,0)')
        g.fillStyle = grd
        g.fillRect(x - r, y - r, r * 2, r * 2)
      }
    })
    this.cloudMat = new THREE.MeshBasicMaterial({ map: puff, transparent: true, opacity: 0.9, depthWrite: false, fog: false, side: THREE.DoubleSide })
    this.cloudBase = new THREE.Mesh(new THREE.CircleGeometry(1700, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.93, depthWrite: false, fog: false, side: THREE.DoubleSide }))
    this.cloudBase.rotation.x = -Math.PI / 2
    this.cloudBase.position.y = level.cloudY - 1.5
    scene.add(this.cloudBase)
    this.clouds = []
    const cg = new THREE.PlaneGeometry(1, 1)
    for (let i = 0; i < 70; i++) {
      const m = new THREE.Mesh(cg, this.cloudMat)
      const a = rnd() * Math.PI * 2
      const d = i < 14 ? rnd() * 40 : 40 + rnd() * 420
      const s = 60 + rnd() * 130
      m.scale.set(s, s, 1)
      m.rotation.x = -Math.PI / 2
      m.rotation.z = rnd() * 6
      m.position.set(Math.cos(a) * d, level.cloudY - 1 + rnd() * 3.5, Math.sin(a) * d)
      m.userData.v = 0.6 + rnd() * 1.6
      m.renderOrder = 1
      scene.add(m)
      this.clouds.push(m)
    }
  }

  buildDecor() {
    const { scene, level, rnd } = this
    const box = this.boxGeo
    const zs = level.zones
    // 沉水区：发光苔点
    const moss = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.12, 0), new THREE.MeshBasicMaterial({ color: 0x4dffd8 }), 180)
    const d = new THREE.Object3D()
    for (let i = 0; i < 180; i++) {
      const k = Math.floor(rnd() * 4)
      const t = (rnd() - 0.5) * WALL * 1.9
      const onCol = rnd() < 0.3
      const rr = onCol ? COL + 0.05 : WALL - 0.05
      const tt = onCol ? t * COL / WALL : t
      d.position.set(k % 2 ? (k === 1 ? rr : -rr) : tt, 0.3 + rnd() * rnd() * zs[0].y1, k % 2 ? tt : (k === 0 ? rr : -rr))
      d.scale.setScalar(0.5 + rnd() * 1.6)
      d.updateMatrix()
      moss.setMatrixAt(i, d.matrix)
    }
    scene.add(moss)
    // 锅炉廊：环绕管道
    const pipeMat = new THREE.MeshStandardMaterial({ color: 0x5a3a26, roughness: 0.5, metalness: 0.8 })
    const pipe = new THREE.CylinderGeometry(0.45, 0.45, WALL * 2, 10)
    for (let y = zs[1].y0 + 3; y < zs[1].y1 - 2; y += 6.5) {
      for (let k = 0; k < 4; k++) {
        const m = new THREE.Mesh(pipe, pipeMat)
        const a = k * Math.PI / 2
        m.rotation.z = Math.PI / 2
        m.rotation.y = a
        m.position.set(Math.sin(a) * (WALL - 0.6), y + (k % 2) * 1.4, Math.cos(a) * (WALL - 0.6))
        scene.add(m)
      }
    }
    // 霓虹街：招牌
    const words = ['面', '茶', '修理', '旅店', '24H', '电', '药', '酒', '当铺', '网咖', '信', '上', '钟表', '夜市', '浴', '灯']
    const cols = ['#ff4fd8', '#4fd8ff', '#ffd24a', '#7dff9a']
    for (let i = 0; i < 30; i++) {
      const word = words[i % words.length]
      const col = cols[Math.floor(rnd() * cols.length)]
      const vertical = word.length > 1 && rnd() < 0.6
      const w = vertical ? 1 : word.length
      const h = vertical ? word.length : 1
      const tex = canvasTex(128, (g) => {
        g.canvas.width = 128 * w
        g.canvas.height = 128 * h
        g.fillStyle = 'rgba(0,0,0,0.75)'
        g.fillRect(0, 0, 128 * w, 128 * h)
        g.strokeStyle = col
        g.lineWidth = 6
        g.strokeRect(6, 6, 128 * w - 12, 128 * h - 12)
        g.fillStyle = col
        g.font = '900 84px "Microsoft YaHei","PingFang SC",sans-serif'
        g.textAlign = 'center'
        g.textBaseline = 'middle'
        const chars = word === '24H' ? [word] : [...word]
        if (word === '24H') g.font = '900 60px sans-serif'
        chars.forEach((ch, n) => g.fillText(ch, vertical ? 64 : (word === '24H' ? 64 * w : 64 + n * 128), vertical ? 64 + n * 128 : 68))
      })
      const s = 1.3 + rnd() * 1.2
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w * s, h * s), new THREE.MeshBasicMaterial({ map: tex, transparent: true }))
      const k = Math.floor(rnd() * 4)
      const onCol = rnd() < 0.4
      const rr = (onCol ? COL : WALL) + (onCol ? 0.12 : -0.12)
      const t = (rnd() - 0.5) * (onCol ? COL : WALL) * 1.7
      const a = k * Math.PI / 2
      m.position.set(Math.sin(a) * rr + Math.cos(a) * t, zs[2].y0 + 2 + rnd() * (level.rimY - 10 - zs[2].y0), Math.cos(a) * rr - Math.sin(a) * t)
      m.rotation.y = onCol ? a : a + Math.PI
      scene.add(m)
    }
    // 风口：悬浮残骸；云上：远处浮岛
    const debris = new THREE.MeshStandardMaterial({ color: 0x4b5560, roughness: 1, flatShading: true })
    const stone = new THREE.MeshStandardMaterial({ color: 0xe6dcc6, roughness: 1, flatShading: true })
    const cone = new THREE.ConeGeometry(0.7, 1, 6)
    for (let i = 0; i < 70; i++) {
      const sky = i >= 34
      const a = rnd() * Math.PI * 2
      const dist = sky ? 60 + rnd() * 420 : 34 + rnd() * 70
      const y = sky ? level.cloudY + 6 + rnd() * 90 : zs[3].y0 - 6 + rnd() * 26
      const s = sky ? 6 + rnd() * 30 : 1.5 + rnd() * 6
      const m = new THREE.Mesh(sky ? cone : box, sky ? stone : debris)
      m.position.set(Math.cos(a) * dist, y, Math.sin(a) * dist)
      if (sky) {
        m.scale.set(s, s * (0.8 + rnd()), s)
        m.rotation.x = Math.PI
        const top = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.12, 6), new THREE.MeshStandardMaterial({ color: 0xa8c88a, roughness: 1 }))
        top.position.y = -0.5
        m.add(top)
      } else {
        m.scale.set(s, s * (0.2 + rnd() * 0.5), s * (0.4 + rnd()))
        m.rotation.set(rnd(), rnd() * 6, rnd())
      }
      m.userData.bob = rnd() * 6
      scene.add(m)
    }
  }

  burst(x, y, z, n, color, speed = 3, up = 1) {
    const f = this.fx
    tmpC.set(color)
    for (let k = 0; k < n; k++) {
      const i = f.i = (f.i + 1) % f.n
      f.pos[i * 3] = x
      f.pos[i * 3 + 1] = y
      f.pos[i * 3 + 2] = z
      const a = Math.random() * 6.283
      const e = Math.random() * speed
      f.vel[i * 3] = Math.cos(a) * e
      f.vel[i * 3 + 1] = (Math.random() * 1.2 - 0.2) * speed * up
      f.vel[i * 3 + 2] = Math.sin(a) * e
      f.base[i * 3] = tmpC.r
      f.base[i * 3 + 1] = tmpC.g
      f.base[i * 3 + 2] = tmpC.b
      f.life[i] = 0.5 + Math.random() * 0.5
    }
  }

  shake(a) {
    this.shakeAmt = Math.max(this.shakeAmt, a)
  }

  activateCheckpoint(i, instant) {
    const c = this.cps[i]
    if (!c) return
    c.active = true
    if (instant) c.on = 1
    const cp = this.level.checkpoints[i]
    this.cpLight.position.set(cp.x, cp.y + 2, cp.z)
    this.cpLight.color.copy(c.col)
    this.cpLight.intensity = 40
  }

  resetCheckpoints(upTo) {
    this.cps.forEach((c, i) => {
      if (!c) return
      c.active = i <= upTo
      c.on = c.active ? 1 : 0
    })
    if (upTo > 0) this.activateCheckpoint(upTo, true)
    else this.cpLight.intensity = 0
  }

  // 氛围：按高度在相邻区域色板间过渡
  atmosphere(y, dt) {
    const zs = this.level.zones
    let zi = 0
    for (let i = zs.length - 1; i >= 0; i--) if (y >= zs[i].y0 - 6) { zi = i; break }
    let f = zi
    if (zi > 0) {
      const k = Math.min(1, Math.max(0, (y - (zs[zi].y0 - 6)) / 8))
      f = zi - 1 + k * k * (3 - 2 * k)
    }
    this.zf = f
    const a = PAL[Math.floor(f)]
    const b = PAL[Math.min(PAL.length - 1, Math.floor(f) + 1)]
    const k = f - Math.floor(f)
    const lerp = (x, yv) => x + (yv - x) * k
    const fog = this.scene.fog
    fog.color.set(a.fog).lerp(tmpC.set(b.fog), k)
    let dens = lerp(a.fogD, b.fogD)
    const cd = Math.abs(y + 1.2 - this.level.cloudY)
    if (cd < 7) {
      const w = 1 - cd / 7
      dens += w * w * 0.16
      fog.color.lerp(tmpC.set(y + 1.2 > this.level.cloudY ? '#fff4e2' : '#8e99a8'), w)
    }
    fog.density = dens
    for (const [key, idx] of [['top', 0], ['mid', 1], ['bot', 2]]) this.skyU[key].value.set(a.sky[idx]).lerp(tmpC.set(b.sky[idx]), k)
    if (y + 1.2 < this.level.cloudY) this.skyU.bot.value.copy(fog.color)
    this.skyU.sun.value = Math.max(0, f - 3.3) / 0.7
    this.hemi.color.set(a.hemi[0]).lerp(tmpC.set(b.hemi[0]), k)
    this.hemi.groundColor.set(a.hemi[1]).lerp(tmpC.set(b.hemi[1]), k)
    this.flash = Math.max(0, this.flash - dt * 3.5)
    this.hemi.intensity = lerp(a.hemiI, b.hemiI) + this.flash * 5
    this.sun.intensity = lerp(a.sun, b.sun)
    this.lamp.intensity = 40 * Math.max(0.15, 1 - Math.max(0, f - 2.4))
    this.points.material.color.set(a.part).lerp(tmpC.set(b.part), k)
    this.pv = [lerp(a.pv[0], b.pv[0]), lerp(a.pv[1], b.pv[1]), lerp(a.pv[2], b.pv[2])]
    const above = y + 1.2 > this.level.cloudY
    this.cloudMat.color.set(above ? '#f4e6cf' : '#5d6978')
    this.cloudBase.material.color.set(above ? '#d9cdb8' : '#4d5866')
    // 雷暴
    if (f > 2.6 && f < 3.7) {
      this.thunderT -= dt
      if (this.thunderT <= 0) {
        this.thunderT = 7 + Math.random() * 9
        this.flash = 1
        if (this.onThunder) this.onThunder()
      }
    }
  }

  update(dt, st, view) {
    const { sim } = this
    const p = sim.p
    this.time += dt
    const t = this.time
    for (const b of this.dynamic) {
      const m = b.mesh
      if (b.kind === 'crumble') {
        if (b.state === 'shake') m.position.set(b.cx + (Math.random() - 0.5) * 0.09, b.cy + (Math.random() - 0.5) * 0.05, b.cz + (Math.random() - 0.5) * 0.09)
        else if (b.state === 'fall') {
          m.position.set(b.cx, b.cy - b.fall * b.fall * 13, b.cz)
          m.visible = b.fall < 1.4
        } else {
          m.visible = true
          m.position.set(b.cx, b.cy, b.cz)
        }
      } else m.position.set(b.cx, b.cy, b.cz)
    }
    for (const h of sim.hazards) {
      if (h.type === 'laser') h.mesh.visible = h.on
      else h.mesh.rotation.y = -h.angle
    }
    const d = this.dummy
    sim.orbs.forEach((o, i) => {
      d.position.set(o.x, o.y + Math.sin(t * 2 + i) * 0.12, o.z)
      d.rotation.y = t * 1.5 + i
      d.scale.setScalar(o.taken ? 0 : 1)
      d.updateMatrix()
      this.orbMesh.setMatrixAt(i, d.matrix)
    })
    this.orbMesh.instanceMatrix.needsUpdate = true
    for (const c of this.cps) {
      if (!c) continue
      c.on += ((c.active ? 1 : 0) - c.on) * Math.min(1, dt * 4)
      c.ring.material.color.copy(c.col).multiplyScalar(0.35 + c.on * 0.9 + Math.sin(t * 3) * 0.08)
      c.beam.material.opacity = c.on * 0.4
      c.ring.scale.setScalar(1 + (1 - c.on) * Math.sin(t * 2) * 0.04)
    }
    this.cpLight.intensity += (18 - this.cpLight.intensity) * Math.min(1, dt) * (this.cpLight.intensity > 1 ? 1 : 0)
    this.gate.rotation.y = t * 0.4
    for (const key in this.mats) if (key.endsWith('pad')) this.mats[key].emissiveIntensity = 2 + Math.sin(t * 6) * 0.7

    const cam = this.camera
    if (view) {
      cam.position.set(view.x, view.y, view.z)
      cam.rotation.set(view.pitch, view.yaw, view.roll || 0)
      cam.fov += ((view.fov || 75) - cam.fov) * Math.min(1, dt * 3)
    } else this.updateCamera(dt, st)
    cam.updateProjectionMatrix()
    this.atmosphere(cam.position.y - 1.2, dt)
    this.sky.position.copy(cam.position)
    this.lamp.position.copy(cam.position)

    // 环境粒子循环
    const pa = this.points.geometry.attributes.position
    const arr = pa.array
    const w = sim.wind
    const vx = this.pv[0] + w.dx * w.s * 16
    const vz = this.pv[2] + w.dz * w.s * 16
    const cx = cam.position.x
    const cy = cam.position.y
    const cz = cam.position.z
    for (let i = 0; i < arr.length; i += 3) {
      const j = i * 0.37
      arr[i] += (vx * Math.sin(j + t * 0.3)) * dt + (w.s > 0.05 ? w.dx * w.s * 16 * dt : 0)
      arr[i + 1] += this.pv[1] * (0.6 + (j % 1) * 0.8) * dt
      arr[i + 2] += (vz * Math.cos(j * 1.3 + t * 0.3)) * dt + (w.s > 0.05 ? w.dz * w.s * 16 * dt : 0)
      if (arr[i] - cx > 18) arr[i] -= 36
      else if (arr[i] - cx < -18) arr[i] += 36
      if (arr[i + 1] - cy > 12) arr[i + 1] -= 24
      else if (arr[i + 1] - cy < -12) arr[i + 1] += 24
      if (arr[i + 2] - cz > 18) arr[i + 2] -= 36
      else if (arr[i + 2] - cz < -18) arr[i + 2] += 36
    }
    pa.needsUpdate = true

    const f = this.fx
    for (let i = 0; i < f.n; i++) {
      if (f.life[i] <= 0) continue
      f.life[i] -= dt
      const l = Math.max(0, f.life[i])
      f.vel[i * 3 + 1] -= 6 * dt
      for (let k = 0; k < 3; k++) {
        f.pos[i * 3 + k] += f.vel[i * 3 + k] * dt
        f.col[i * 3 + k] = f.base[i * 3 + k] * Math.min(1, l * 2.5)
      }
    }
    this.fxPoints.geometry.attributes.position.needsUpdate = true
    this.fxPoints.geometry.attributes.color.needsUpdate = true

    for (const c of this.clouds) {
      c.position.x += c.userData.v * dt
      if (c.position.x > 460) c.position.x -= 920
    }

    // 落点阴影
    const gy = sim.groundBelow(p.x, p.y, p.z)
    const sh = this.shadow
    sh.visible = !view && gy > -100 && p.y - gy < 14
    if (sh.visible) {
      const hgt = p.y - gy
      sh.position.set(p.x, gy + 0.03, p.z)
      sh.scale.setScalar(1 + hgt * 0.12)
      sh.material.opacity = Math.max(0.25, 0.9 - hgt * 0.05)
    }
  }

  updateCamera(dt, st) {
    const p = this.sim.p
    const cam = this.camera
    const eyeT = p.sliding ? PHYS.SLIDE_EYE : PHYS.EYE
    this.eye += (eyeT - this.eye) * Math.min(1, dt * 14)
    // 落地下沉弹簧
    this.dipV += (-this.dip * 180 - this.dipV * 16) * dt
    this.dip += this.dipV * dt
    const bobOn = st.bob && p.ground && !p.sliding && p.speed > 1
    if (bobOn) this.bob += p.speed * dt * 1.25
    const bobA = bobOn ? Math.min(1, p.speed / 9) : 0
    this.bobAmt = (this.bobAmt || 0) + (bobA - (this.bobAmt || 0)) * Math.min(1, dt * 8)
    const by = Math.sin(this.bob * 2) * 0.045 * this.bobAmt
    const bx = Math.cos(this.bob) * 0.03 * this.bobAmt
    let sx = 0
    let sy = 0
    if (this.shakeAmt > 0.001 && st.shake) {
      sx = (Math.random() - 0.5) * this.shakeAmt
      sy = (Math.random() - 0.5) * this.shakeAmt
    }
    this.shakeAmt *= Math.max(0, 1 - dt * 7)
    const rx = Math.cos(p.yaw)
    const rz = -Math.sin(p.yaw)
    cam.position.set(p.x + rx * (bx + sx), p.y + this.eye + by + this.dip + sy, p.z + rz * (bx + sx))
    let rollT = 0
    if (p.wall) rollT = -(p.wall.nx * rx + p.wall.nz * rz) * 0.2
    else if (p.sliding) rollT = 0.05
    this.roll += (rollT - this.roll) * Math.min(1, dt * 9)
    cam.rotation.set(p.pitch + this.dip * 0.25, p.yaw, this.roll)
    this.fovKick *= Math.max(0, 1 - dt * 2.5)
    const sp = Math.max(0, Math.min(1, (p.speed - 6.5) / 5))
    const fovT = st.fov + (st.fovFx ? sp * 9 + this.fovKick + (p.wall ? 4 : 0) : 0)
    cam.fov += (fovT - cam.fov) * Math.min(1, dt * 7)
  }

  landDip(impact) {
    this.dipV -= Math.min(2.6, impact * 0.13)
  }

  render(st) {
    if (this.quality === 'low') {
      this.renderer.render(this.scene, this.camera)
      return
    }
    const u = this.finalPass.uniforms
    u.time.value = this.time % 10
    const sp = Math.max(0, Math.min(1, (this.sim.p.speed - 8) / 5))
    u.ab.value = st.fovFx ? 0.02 + sp * 0.07 : 0
    this.composer.render()
  }
}
