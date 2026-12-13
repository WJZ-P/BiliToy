// 人形骨骼与程序动画：髋、脊、胸、颈、头、肩、肘、腕、股、膝、踝共 16 个关节。
// 行走用双骨 IK 驱动：脚在支撑相贴地后移、摆动相抬起前迈；上身反向摆臂、骨盆扭转、重心起伏。
// 菲比约两头半身，短腿大头；敌人用正常比例。
import * as THREE from 'three'

const DIMS = {
  normal: { L1: 0.4, L2: 0.4, hipY: 0.86, hipW: 0.085, ankle: 0.06, UA: 0.25, FA: 0.23, drop: 0.02, ref: 1.6 },
  chibi: { L1: 0.18, L2: 0.18, hipY: 0.37, hipW: 0.058, ankle: 0.045, UA: 0.12, FA: 0.11, drop: 0.01, ref: 1, chibi: true }
}
const DOWN = new THREE.Vector3(0, -1, 0)
const X = new THREE.Vector3(1, 0, 0)
const v = new THREE.Vector3()
const qa = new THREE.Quaternion()
const qb = new THREE.Quaternion()
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x))
const lerp = (a, b, k) => a + (b - a) * k
const ease = (x) => x * x * (3 - 2 * x)

const LOOKS = {
  hollow: { skin: 0x7f8f82, top: 0x5a1a1c, sleeve: 0x6e6e68, leg: 0x23252b, boot: 0x141416, rough: 0.9 },
  // 模特：近白 + 0.22 的光滑度在手电里整个烧成发光的白人形。压成灰石膏色、表面打毛，躯干和四肢差一档明度，关节才读得出来。
  mannequin: { skin: 0x8a867c, top: 0x7f7b72, sleeve: 0x747068, leg: 0x7a766d, boot: 0x625f58, rough: 0.7 },
  stalker: { skin: 0xe9e5dc, top: 0x0c0c11, sleeve: 0x0c0c11, leg: 0x0c0c11, boot: 0x050506, rough: 0.5 }
}

// 敌人的冷色轮廓光：只在掠射角亮一圈，手电照不到时身形不至于只剩一团黑，正面仍然是暗的。
// 加在雾之前，远处的照样被雾吃掉。
const rim = (sh) => {
  sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `outgoingLight += vec3(0.36, 0.46, 0.6) * 0.1 * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 3.0);
	#include <opaque_fragment>`)
}

// 模特的八个陈列姿势：[左肩x, 左肩z, 左肘, 右肩x, 右肩z, 右肘, 头y, 头z]
const POSES = [
  [0, 0.08, 0.1, 0, -0.08, 0.1, 0, 0], [0.2, 0.5, 1.6, 0, -0.1, 0.1, 0.4, 0.1], [0, 0.1, 0.2, 1.4, -0.2, 0.5, -0.3, 0],
  [2.6, 0.2, 0.2, 0, -0.1, 0.1, 0, 0.25], [0.6, 0.3, 1.2, 0.6, -0.3, 1.2, 0, -0.2], [0, 1.2, 0.1, 0, -1.2, 0.1, 0.6, 0],
  [1.5, 0.1, 0.1, 1.5, -0.1, 0.1, 0, 0.35], [1.7, 0.25, 0.3, 1.7, -0.25, 0.3, 0, 0.5]
]

// 四种表情共用一张正面坐标纸：横向是整张脸的宽，纵向从头顶算到下巴。
// 原稿 512²：左眼连睫毛约 x97..188、y177..304，虹膜却只有约 51px 宽；
// 直接整张包球会把眼睛推到两侧。保留原稿的虹膜和嘴型，重新排五官。
function faceTexture(mode) {
  const S = 512
  const cv = document.createElement('canvas')
  cv.width = cv.height = S
  const g = cv.getContext('2d')
  const el = (x, y, rx, ry, fill) => {
    g.beginPath()
    g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
    g.fillStyle = fill
    g.fill()
  }
  const line = (pts, w, color) => {
    g.beginPath()
    g.moveTo(pts[0], pts[1])
    for (let i = 2; i < pts.length; i += 4) g.quadraticCurveTo(pts[i], pts[i + 1], pts[i + 2], pts[i + 3])
    g.lineWidth = w
    g.lineCap = g.lineJoin = 'round'
    g.strokeStyle = color
    g.stroke()
  }
  const paint = (img) => {
    g.fillStyle = '#ffe1cd'
    g.fillRect(0, 0, S, S)
    const ey = 317
    const scared = mode === 'scared'
    for (const s of [-1, 1]) {
      const x = 256 + s * 90
      // 大块柔粉腮红，压在眼睛外下缘；边界只晕开一小圈。
      g.save()
      g.translate(256 + s * 150, 366)
      g.scale(52, 31)
      const blush = g.createRadialGradient(0, 0, 0, 0, 0, 1)
      blush.addColorStop(0, '#f39e9c')
      blush.addColorStop(0.74, '#f6ada6')
      blush.addColorStop(1, 'rgba(248,172,165,0)')
      el(0, 0, 1, 1, blush)
      g.restore()

      const lash = '#4b3437'
      if (mode === 'closed') {
        line([x - 52, ey - 4, x, ey + 43, x + 52, ey - 4], 11, lash)
      } else if (mode === 'hurt') {
        line([x + s * 45, ey - 30, x + s * 7, ey - 17, x - s * 38, ey,
          x + s * 7, ey + 12, x + s * 45, ey + 31], 11, lash)
      } else {
        // 112 / 512 = 21.9% 脸宽。纵向按扁头的实际长宽比补偿，正面看近圆。
        el(x, ey, 56, 69, lash)
        const k = scared ? 0.65 : 1
        if (scared) el(x, ey + 2, 52, 64, '#fff6ec')
        const rx = 52 * k
        const ry = 64 * k
        const iris = g.createLinearGradient(0, ey - ry, 0, ey + ry)
        iris.addColorStop(0, '#423343')
        iris.addColorStop(0.48, '#635475')
        iris.addColorStop(0.54, '#8875a3')
        iris.addColorStop(1, '#bda8ce')
        el(x, ey + 2, rx, ry, iris)
        if (img) {
          // 只采虹膜，不把原稿细长的眼白、尖睫毛和第二对眉毛带进来。
          const [ix, iy, iw, ih] = scared ? [150, 232, 21, 48] : [136, 207, 40, 90]
          g.save()
          g.clip()
          g.globalAlpha = 0.32
          g.drawImage(img, s < 0 ? ix : S - ix - iw, iy, iw, ih, x - rx, ey + 2 - ry, rx * 2, ry * 2)
          g.restore()
        }
        el(x - rx * 0.18, ey - ry * 0.55, rx * 0.42, ry * 0.22, '#fff4e7')
        el(x + rx * 0.32, ey + ry * 0.59, rx * 0.19, ry * 0.13, '#d6c4e1')
      }
      const lift = scared || mode === 'hurt' ? 12 : 0
      line([x - s * 40, 226 - lift, x + s * 12, 205 - lift * 0.4, x + s * 52, 247 + lift * 0.25], 15, '#503731')
    }
    const mx = 256
    const my = 409
    if (img) {
      const mouth = scared ? [234, 343, 45, 30, 25, 23] : mode === 'hurt' ? [228, 350, 55, 15, 35, 13] : [237, 351, 39, 14, 32, 15]
      const [x, y, w, h, dw, dh] = mouth
      g.drawImage(img, x, y, w, h, mx - dw / 2, my - dh / 2, dw, dh)
    } else if (scared) el(mx, my, 10, 10, '#a45c5c')
    else if (mode === 'hurt') line([mx - 15, my, mx - 8, my - 7, mx, my, mx + 8, my + 7, mx + 15, my], 4, '#a45c5c')
    else line([mx - 13, my - 3, mx, my + 9, mx + 13, my - 3], 4, '#a45c5c')
  }
  paint(null)
  const t = new THREE.CanvasTexture(cv)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  if (typeof Image !== 'undefined') {
    const img = new Image()
    img.onload = () => {
      paint(img)
      t.needsUpdate = true
    }
    img.src = `./face_${mode}.png`
  }
  return t
}

// 有行列拓扑的曲面片，供发束和布带共用。
function panel(cols, rows, point) {
  const positions = []
  const indices = []
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      positions.push(...point(i / cols, j / rows))
      if (i === cols || j === rows) continue
      const a = j * (cols + 1) + i
      const b = a + cols + 1
      indices.push(a, a + 1, b, a + 1, b + 1, b)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

// 旋转体（裙子、披肩）：越靠下荷叶边越明显
function bell(points, ruffle = 0, waves = 10) {
  const g = new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), 48)
  if (ruffle) {
    const pos = g.attributes.position
    const y0 = points[0][1]
    const y1 = points[points.length - 1][1]
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const z = pos.getZ(i)
      const t = (pos.getY(i) - y0) / (y1 - y0)
      const k = 1 + Math.sin(Math.atan2(z, x) * waves) * ruffle * t * t
      pos.setXYZ(i, x * k, pos.getY(i), z * k)
    }
    g.computeVertexNormals()
  }
  return g
}

export class Rig {
  // look: 可选的换色（覆盖 LOOKS[kind] 的同名字段），给章节派生的敌人种类用
  constructor(kind, height, look) {
    this.kind = kind
    this.look = look
    this.phase = Math.random()
    this.t = Math.random() * 10
    this.recoil = 0
    this.amp = 0
    this.meshes = []
    const D = this.D = DIMS[kind === 'phoebe' ? 'chibi' : 'normal']
    this.root = new THREE.Group()
    this.root.scale.setScalar((height || D.ref) / D.ref)
    const joint = (parent, x, y, z) => {
      const o = new THREE.Object3D()
      o.position.set(x, y, z)
      parent.add(o)
      return o
    }
    const add = (parent, geo, material, x = 0, y = 0, z = 0) => {
      const m = new THREE.Mesh(geo, material)
      m.position.set(x, y, z)
      m.castShadow = true
      parent.add(m)
      this.meshes.push(m)
      return m
    }
    if (kind === 'phoebe') this.buildPhoebe(joint, add)
    else this.buildNormal(joint, add)
  }

  buildNormal(joint, add) {
    const { kind, D } = this
    const L = this.look ? { ...LOOKS[kind], ...this.look } : LOOKS[kind]
    // 只留材质自身一丝冷反光：仍然会被货架遮住，手电范围外还能读出脸和衣袖。
    const mat = (color, rough = L.rough) => {
      const m = new THREE.MeshStandardMaterial({ color, roughness: rough, emissive: color, emissiveIntensity: 0.028, metalness: kind === 'mannequin' ? 0.05 : 0 })
      m.onBeforeCompile = rim
      return m
    }
    const M = { skin: mat(L.skin), top: mat(L.top), sleeve: mat(L.sleeve), leg: mat(L.leg), boot: mat(L.boot) }
    const limb = (parent, len, r, material) => add(parent, new THREE.CapsuleGeometry(r, len - r * 1.2, 4, 10), material, 0, -len / 2, 0)
    const armK = kind === 'stalker' ? 1.22 : 1
    const hips = this.hips = joint(this.root, 0, D.hipY, 0)
    add(hips, new THREE.CapsuleGeometry(0.115, 0.1, 4, 10), M.leg, 0, 0.02, 0).rotation.z = Math.PI / 2
    const leg = (s) => {
      const thigh = joint(hips, s * D.hipW, -D.drop, 0)
      limb(thigh, D.L1, 0.068, M.leg)
      const knee = joint(thigh, 0, -D.L1, 0)
      limb(knee, D.L2, 0.055, M.leg)
      const ankle = joint(knee, 0, -D.L2, 0)
      add(ankle, new THREE.BoxGeometry(0.085, 0.07, 0.23), M.boot, 0, -0.025, -0.055)
      return { thigh, knee, ankle, s }
    }
    this.legL = leg(-1)
    this.legR = leg(1)
    const spine = this.spine = joint(hips, 0, 0.08, 0)
    add(spine, new THREE.CapsuleGeometry(0.105, 0.1, 4, 10), M.top, 0, 0.08, 0)
    const chest = this.chest = joint(spine, 0, 0.16, 0)
    add(chest, new THREE.CapsuleGeometry(0.125, 0.1, 4, 12), M.top, 0, 0.1, 0).scale.set(1.15, 1, 0.82)
    const neck = this.neck = joint(chest, 0, 0.23, 0)
    add(neck, new THREE.CylinderGeometry(0.04, 0.045, 0.08, 8), M.skin, 0, 0.02, 0)
    const head = this.head = joint(neck, 0, 0.1, 0)
    add(head, new THREE.SphereGeometry(0.118, 20, 16), M.skin, 0, 0.05, 0).scale.set(0.95, 1.08, 1)
    const arm = (s) => {
      const shoulder = joint(chest, s * 0.165, 0.17, 0)
      add(shoulder, new THREE.SphereGeometry(0.058, 10, 8), M.sleeve)
      limb(shoulder, D.UA * armK, 0.046, M.sleeve)
      const elbow = joint(shoulder, 0, -D.UA * armK, 0)
      limb(elbow, D.FA * armK, 0.04, M.sleeve)
      const hand = joint(elbow, 0, -D.FA * armK, 0)
      add(hand, new THREE.SphereGeometry(0.044, 8, 8), M.skin, 0, -0.03, 0).scale.set(0.8, 1.2, 1)
      return { shoulder, elbow, hand, s }
    }
    this.armL = arm(-1)
    this.armR = arm(1)
    if (kind === 'hollow') {
      const dark = mat(0x050505)
      add(head, new THREE.SphereGeometry(0.026, 8, 6), dark, -0.045, 0.07, -0.1)
      add(head, new THREE.SphereGeometry(0.026, 8, 6), dark, 0.045, 0.07, -0.1)
      add(head, new THREE.BoxGeometry(0.06, 0.035, 0.03), dark, 0, -0.01, -0.105)
      add(head, new THREE.SphereGeometry(0.122, 12, 8, 0, 6.3, 0, 1.2), mat(0x1c1a18), 0, 0.06, 0.01)
      this.badgeMat = mat(0xc9a44a, 0.4)
      add(chest, new THREE.BoxGeometry(0.07, 0.035, 0.01), this.badgeMat, -0.07, 0.14, -0.105)
    } else if (kind === 'stalker') {
      this.badgeMat = mat(0x9a0c1c, 0.5)
      add(chest, new THREE.BoxGeometry(0.04, 0.26, 0.012), this.badgeMat, 0, 0.06, -0.104)
      add(chest, new THREE.BoxGeometry(0.19, 0.05, 0.02), mat(0xdcdcdc, 0.5), 0, 0.21, -0.07)
    }
    this.pose(0)
  }

  buildPhoebe(joint, add) {
    const D = this.D
    const GLOW = 0.28
    const mat = (color, rough = 0.7, extra) => new THREE.MeshStandardMaterial({ color, roughness: rough, emissive: color, emissiveIntensity: GLOW, ...extra })
    const two = { side: THREE.DoubleSide }
    const skin = mat(0xffe1cd, 0.6)
    const cloth = mat(0xfff8ed, 0.86, two)
    const navy = mat(0x293453, 0.83, two)
    const gold = mat(0xe3bc76, 0.56, { metalness: 0.12 })
    const hair = mat(0xf6d68e, 0.85, two)
    const hairIn = mat(0xd4aa69, 0.87, two)
    const blue = mat(0x4688cb, 0.73, two)
    const ring = (parent, r, tube, material, y) => {
      const m = add(parent, new THREE.TorusGeometry(r, tube, 8, 28), material, 0, y, 0)
      m.rotation.x = Math.PI / 2
      return m
    }
    const ribbon = (width, length, depth) => panel(2, 8, (u, t) => [
      (u - 0.5) * width * (0.68 + 0.32 * t),
      -t * length + (1 - Math.abs(u * 2 - 1)) * t ** 6 * 0.023,
      depth * t + Math.sin(t * Math.PI) * depth * 0.24
    ])

    // 下半身：短腿、白袜、藏青短靴
    const hips = this.hips = joint(this.root, 0, D.hipY, 0)
    add(hips, new THREE.SphereGeometry(0.082, 20, 14), cloth).scale.set(1.05, 0.8, 0.95)
    const leg = (s) => {
      const thigh = joint(hips, s * D.hipW, -D.drop, 0)
      add(thigh, new THREE.CapsuleGeometry(0.043, D.L1 - 0.05, 6, 14), skin, 0, -D.L1 / 2, 0)
      const knee = joint(thigh, 0, -D.L1, 0)
      add(knee, new THREE.CapsuleGeometry(0.041, D.L2 - 0.05, 6, 14), cloth, 0, -D.L2 / 2, 0)
      ring(knee, 0.043, 0.008, gold, -0.025)
      add(knee, new THREE.CylinderGeometry(0.046, 0.05, 0.09, 16), navy, 0, -D.L2 + 0.05, 0)
      const ankle = joint(knee, 0, -D.L2, 0)
      add(ankle, new THREE.SphereGeometry(0.055, 18, 12), navy, 0, -0.012, -0.03).scale.set(0.95, 0.62, 1.5)
      add(ankle, new THREE.SphereGeometry(0.03, 10, 8), gold, 0, 0.004, -0.092).scale.set(1, 0.5, 0.6)
      return { thigh, knee, ankle, s }
    }
    this.legL = leg(-1)
    this.legR = leg(1)

    // 小白外套的 A 字下摆：正中开衩，仅在边缘露出深色衬里。
    const skirt = this.skirt = joint(hips, 0, 0.03, 0)
    const coat = bell([[0.076, 0.012], [0.087, -0.034], [0.116, -0.105], [0.144, -0.171], [0.151, -0.19]], 0.024, 7)
    const hem = coat.attributes.position
    for (let i = 0; i < hem.count; i++) {
      const split = clamp(1 - Math.abs(hem.getX(i)) / 0.032)
      if (hem.getZ(i) < 0) hem.setY(i, hem.getY(i) + 0.036 * split * clamp(-hem.getY(i) / 0.19) ** 4)
    }
    coat.computeVertexNormals()
    add(skirt, coat, cloth).scale.z = 0.83
    add(skirt, bell([[0.085, -0.04], [0.134, -0.16], [0.148, -0.196]], 0.024, 7), navy).scale.z = 0.82
    add(skirt, new THREE.CylinderGeometry(0.08, 0.089, 0.024, 28), navy, 0, -0.019, 0).scale.z = 0.86
    for (const s of [-1, 1]) {
      const loop = add(skirt, new THREE.SphereGeometry(0.045, 14, 10), navy, s * 0.038, -0.009, 0.08)
      loop.scale.set(1, 0.50, 0.35)
      loop.rotation.z = s * 0.22
    }
    add(skirt, new THREE.SphereGeometry(0.016, 10, 8), blue, 0, -0.009, 0.092)
    this.tails = [-1, 1].map((s) => {
      const j = joint(skirt, s * 0.027, -0.013, 0.09)
      add(j, ribbon(0.037, s < 0 ? 0.123 : 0.098, 0.043), navy)
      j.userData.s = s
      return j
    })

    // 白肩领下面绕一圈蓝围巾，两条长短不一的巾角垂在胸前。
    const spine = this.spine = joint(hips, 0, 0.03, 0)
    add(spine, new THREE.CapsuleGeometry(0.066, 0.05, 6, 16), cloth, 0, 0.04, 0)
    const chest = this.chest = joint(spine, 0, 0.08, 0)
    add(chest, new THREE.SphereGeometry(0.076, 20, 14), cloth, 0, 0.03, 0).scale.set(1.05, 0.95, 0.9)
    const cape = joint(chest, 0, 0.098, 0)
    add(cape, bell([[0.031, 0], [0.076, -0.019], [0.128, -0.057], [0.138, -0.069]], 0.018, 7), cloth).scale.z = 0.82
    add(cape, new THREE.SphereGeometry(0.077, 24, 14), blue, 0, -0.01, -0.003).scale.set(1.14, 0.43, 1)
    add(cape, ribbon(0.062, 0.185, -0.053), blue, -0.02, -0.015, -0.071).rotation.z = -0.17
    add(cape, ribbon(0.039, 0.11, -0.036), blue, 0.026, -0.015, -0.07).rotation.z = 0.37
    add(cape, new THREE.OctahedronGeometry(0.016), gold, 0, -0.019, -0.083).scale.set(0.75, 1.18, 0.45)
    const neck = this.neck = joint(chest, 0, 0.1, 0)
    add(neck, new THREE.CylinderGeometry(0.026, 0.028, 0.05, 12), skin, 0, 0.012, 0)

    // 手臂：泡泡袖 + 喇叭袖口
    const arm = (s) => {
      const shoulder = joint(chest, s * 0.11, 0.06, 0)
      add(shoulder, new THREE.SphereGeometry(0.045, 16, 12), cloth).scale.set(1, 0.9, 1)
      add(shoulder, new THREE.CapsuleGeometry(0.032, D.UA - 0.033, 4, 12), cloth, 0, -D.UA / 2, 0)
      const elbow = joint(shoulder, 0, -D.UA, 0)
      add(elbow, new THREE.CylinderGeometry(0.03, 0.047, D.FA, 18, 1, true), cloth, 0, -D.FA / 2, 0)
      add(elbow, new THREE.CylinderGeometry(0.026, 0.04, D.FA - 0.005, 14), navy, 0, -D.FA / 2, 0)
      ring(elbow, 0.047, 0.006, gold, -D.FA + 0.006)
      ring(elbow, 0.032, 0.007, navy, -0.01)
      const hand = joint(elbow, 0, -D.FA, 0)
      add(hand, new THREE.SphereGeometry(0.03, 14, 10), skin, 0, -0.018, 0).scale.set(0.9, 1.1, 1)
      return { shoulder, elbow, hand, s }
    }
    this.armL = arm(-1)
    this.armR = arm(1)

    // 短下巴、宽脸颊。前后半个头共享轮廓，正面 UV 直接由投影坐标算，
    // 而非经纬度：一厘米的脸纸在左右眼都占同样的正面宽度。
    const rx = 0.281
    const ry = 0.228
    const rz = 0.199
    const head = this.head = joint(neck, 0, 0.03, 0)
    const c = joint(head, 0, 0.2, 0)
    const skinHalf = (start, material) => {
      const geo = new THREE.SphereGeometry(1, 36, 32, start, Math.PI)
      const pos = geo.attributes.position
      const uv = geo.attributes.uv
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i)
        const cheek = 1 + 0.22 * Math.min(y, 0) ** 2
        const x = pos.getX(i) * cheek
        uv.setXY(i, 0.5 - x * 0.5, 0.5 + y * 0.5)
        pos.setXYZ(i, x * rx, y * ry, pos.getZ(i) * rz)
      }
      geo.computeVertexNormals()
      return add(c, geo, material)
    }
    this.faces = Object.fromEntries(['normal', 'closed', 'scared', 'hurt'].map((m) => [m, faceTexture(m)]))
    this.faceMat = mat(0xffffff, 0.72, { map: this.faces.normal, emissiveMap: this.faces.normal })
    skinHalf(0, skin)
    skinHalf(Math.PI, this.faceMat)
    this.faceMode = 'normal'
    this.blinkT = 2

    // 同一顶发壳从齐刘海过渡到耳后的长发。前缘基本平齐，仅留三个短短的豁口。
    const fringeAngle = (a) => {
      const notch = (at, w) => clamp(1 - Math.abs(a - at) / w)
      const front = 0.394 - 0.022 * notch(0.09, 0.06) - 0.017 * notch(-0.66, 0.06) - 0.012 * notch(0.73, 0.04)
      const side = ease(clamp((Math.abs(a) - 0.83) / 0.67))
      return Math.acos(1 - 2 * lerp(front, 0.75, side))
    }
    const hairPoint = (a, theta, pad = 0) => [
      (rx + 0.009 + pad) * Math.sin(theta) * Math.sin(a),
      (ry + 0.009 + pad) * Math.cos(theta),
      -(rz + 0.013 + pad) * Math.sin(theta) * Math.cos(a)
    ]
    const fringe = panel(80, 18, (u, t) => {
      const a = (u - 0.5) * Math.PI * 2
      const f = t === 1 ? 1 : t * 0.982 / (17 / 18)
      return hairPoint(a, fringeAngle(a) * f)
    })
    // 蜜金色的窄下缘，就像画稿里刘海的描边。
    fringe.addGroup(0, 80 * 6 * 17, 0)
    fringe.addGroup(80 * 6 * 17, 80 * 6, 1)
    add(c, fringe, [hair, hairIn])
    for (const a of [-0.62, -0.31, 0.47]) {
      add(c, panel(1, 8, (u, t) => {
        const angle = a + 0.09 * (1 - t) + (u - 0.5) * 0.038 * Math.sin(Math.PI * t)
        return hairPoint(angle, fringeAngle(angle) * (0.69 + 0.29 * t), 0.0008)
      }), hairIn)
    }

    // 后发从后脑最宽处自然垂下到腰：宽度和厚度基本不变，只在发梢略微收一点。
    this.hairBack = joint(c, 0, -0.085, 0.048)
    const sections = [
      // 半宽、从两侧到后心的弧深、侧边深度、高度（相对头心）
      [0.265, 0.190, 0.008, 0.038],
      [0.282, 0.197, 0.016, -0.035],
      [0.278, 0.196, 0.020, -0.106],
      [0.272, 0.193, 0.024, -0.165],
      [0.266, 0.189, 0.028, -0.218],
      [0.258, 0.184, 0.032, -0.274],
      [0.246, 0.176, 0.036, -0.327]
    ]
    const backPoint = (u, t, pad = 0) => {
      const row = t * (sections.length - 1)
      const i = Math.min(Math.floor(row), sections.length - 2)
      const [w, depth, z, y] = sections[i].map((n, k) => lerp(n, sections[i + 1][k], row - i))
      const a = (u - 0.5) * Math.PI
      const groove = Math.cos(a * 12 + 0.6 * t)
      const lobe = (0.015 * groove - Math.abs(a) * 0.008) * t ** 5
      return [-(w + pad) * Math.sin(a), y - this.hairBack.position.y - lobe,
        z - this.hairBack.position.z + Math.cos(a) * (depth + pad + 0.004 * groove)]
    }
    add(this.hairBack, panel(40, sections.length - 1, backPoint), hair)
    // 越肩视角能看见顺着收束方向的细发线，在没有直射灯时也读得出分缕。
    for (const u of [0.24, 0.43, 0.72]) {
      add(this.hairBack, panel(1, 12, (s, t) => backPoint(
        u + 0.018 * t + (s - 0.5) * 0.012 * Math.sin(t * Math.PI),
        0.27 + 0.69 * t, 0.0018
      )), hairIn)
    }

    // 两束直鬓发保留自己的两节弹簧；截面扁、末端收尖，不是长胶囊。
    this.strands = []
    for (const s of [-1, 1]) {
      const a = joint(c, s * 0.245, -0.012, -0.111)
      const lock = (parent, shape, offset) => {
        const geo = new THREE.LatheGeometry(shape.map(([w, y]) => new THREE.Vector2(w, y)), 16)
        const p = geo.attributes.position
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i) + s * offset * clamp(-p.getY(i) / 0.11)
          p.setXYZ(i, x, p.getY(i), p.getZ(i) * 0.58)
        }
        geo.computeVertexNormals()
        add(parent, geo, hair)
      }
      lock(a, [[0.028, -0.133], [0.041, -0.075], [0.044, -0.005], [0.026, 0.026], [0, 0.039]], 0.002)
      const tip = joint(a, s * 0.002, -0.126, 0)
      lock(tip, [[0, -0.108], [0.013, -0.098], [0.032, -0.064], [0.035, -0.016], [0.029, 0.007]], -0.023)
      this.strands.push({ a, tip, gain: 0.72, ph: s * 1.6 })
    }
    // 从没有发夹的帽沿下翻出一小绺翘发，沿用原来的呆毛动画节点。
    this.ahoge = joint(c, ...hairPoint(1.10, 1.18, 0.002))
    add(this.ahoge, panel(2, 10, (u, t) => [
      0.066 * t,
      -0.032 * Math.sin(t * Math.PI * 0.87) - 0.012 * t + (u - 0.5) * 0.032 * (1 - t),
      -0.012 * t - 0.003 * Math.sin(u * Math.PI)
    ]), hair)

    // 白帽不是圆盘：帽冠先鼓起再收顶，软帽檐向前翘、向两侧落，下面镶藏青边。
    const hat = joint(c, 0, 0.132, 0.009)
    hat.rotation.set(0.085, 0, -0.055)
    const hatPiece = (profile, material) => {
      const geo = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 56)
      const p = geo.attributes.position
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i)
        const z = p.getZ(i)
        const r = Math.hypot(x, z) || 1
        const brim = clamp((r - 0.225) / 0.11)
        const y = p.getY(i) - brim * (0.016 * z / r + 0.027 * (x / r) ** 2)
        p.setXYZ(i, x * 1.05 + 0.09 * Math.max(y, 0), y, z * 0.86)
      }
      geo.computeVertexNormals()
      return add(hat, geo, material)
    }
    hatPiece([[0.181, 0.01], [0.255, -0.004], [0.314, -0.017], [0.329, -0.015], [0.334, -0.006]], navy)
    hatPiece([[0.334, -0.006], [0.331, 0.002], [0.316, 0.009], [0.274, 0.018], [0.223, 0.035], [0.186, 0.038]], cloth)
    hatPiece([[0.224, 0.015], [0.247, 0.040], [0.244, 0.062], [0.217, 0.094],
      [0.172, 0.12], [0.11, 0.139], [0.052, 0.146], [0, 0.148]], cloth)
    hatPiece([[0.239, 0.028], [0.248, 0.04], [0.247, 0.056]], navy)
    const bow = joint(hat, 0.085, 0.048, 0.199)
    bow.rotation.y = 0.32
    for (const s of [-1, 1]) {
      const loop = add(bow, new THREE.SphereGeometry(0.036, 14, 10), navy, s * 0.032, 0, 0)
      loop.scale.set(1.08, 0.58, 0.27)
      loop.rotation.z = s * 0.27
    }
    add(bow, new THREE.OctahedronGeometry(0.015), blue, 0, 0, 0.012)

    // 模型朝 -Z；她的左鬓（正面看到的右边）是局部 -X。
    const clip = joint(c, ...hairPoint(-0.80, 1.22, 0.009))
    clip.rotation.order = 'YXZ'
    clip.rotation.set(0.27, 0.72, 0.36)
    for (const [w, h] of [[0.061, 0.022], [0.022, 0.076]]) {
      add(clip, new THREE.BoxGeometry(w, h, 0.011), navy)
      add(clip, new THREE.BoxGeometry(w - 0.007, h - 0.007, 0.006), blue, 0, 0, -0.007)
    }

    // 右手手枪、左手手电
    const steel = mat(0x16171b, 0.35, { metalness: 0.6 })
    const gun = this.gun = new THREE.Group()
    this.slide = add(gun, new THREE.BoxGeometry(0.024, 0.038, 0.14), steel, 0, 0, -0.05)
    add(gun, new THREE.BoxGeometry(0.022, 0.07, 0.034), steel, 0, -0.045, 0.008).rotation.x = 0.25
    this.magazine = add(gun, new THREE.BoxGeometry(0.02, 0.055, 0.03), mat(0x747982), 0, -0.056, 0.003)
    gun.position.set(0, -0.04, -0.015)
    gun.rotation.x = -Math.PI / 2
    this.muzzle = joint(gun, 0, 0.005, -0.13)
    this.armR.hand.add(gun)
    gun.visible = false
    const torch = this.torch = new THREE.Group()
    add(torch, new THREE.CylinderGeometry(0.017, 0.015, 0.11, 12), steel).rotation.x = Math.PI / 2
    add(torch, new THREE.CylinderGeometry(0.025, 0.019, 0.03, 14), new THREE.MeshBasicMaterial({ color: 0x8f8a78 }), 0, 0, -0.068).rotation.x = Math.PI / 2
    torch.position.set(0, -0.035, -0.015)
    torch.rotation.x = -Math.PI / 2
    this.lens = joint(torch, 0, 0, -0.09)
    this.armL.hand.add(torch)
    this.spring = { x: 0, vx: 0, z: 0, vz: 0, y: 0, vy: 0 }
    // 构造态和第一帧都以鞋底着地，不挪髋高，也不缩短 IK 的两根腿骨。
    for (const leg of [this.legL, this.legR]) this.solveLeg(leg, leg.s * D.hipW, D.ankle - D.hipY, 0, 0)
  }

  pose(i) {
    const p = POSES[i % POSES.length]
    this.armL.shoulder.rotation.set(p[0], 0, -p[1])
    this.armL.elbow.rotation.set(p[2], 0, 0)
    this.armR.shoulder.rotation.set(p[3], 0, -p[4])
    this.armR.elbow.rotation.set(p[5], 0, 0)
    this.head.rotation.set(0, p[6], p[7])
    this.poseId = i
  }

  // 双骨 IK：把踝关节放到髋坐标系下的 (tx,ty,tz)，膝盖朝前弯；pitch 为脚掌俯仰
  solveLeg(leg, tx, ty, tz, pitch) {
    const { L1, L2, hipW, drop } = this.D
    v.set(tx - leg.s * hipW, ty + drop, tz)
    const d = clamp(v.length(), (L1 + L2) * 0.18, L1 + L2 - 0.004)
    v.normalize()
    const a = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1))
    const k = Math.acos(clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1))
    leg.thigh.quaternion.setFromUnitVectors(DOWN, v).multiply(qa.setFromAxisAngle(X, a))
    leg.knee.quaternion.setFromAxisAngle(X, -(Math.PI - k))
    qb.copy(leg.thigh.quaternion).multiply(leg.knee.quaternion).invert()
    leg.ankle.quaternion.copy(qb).multiply(qa.setFromAxisAngle(X, pitch))
  }

  // 行走循环。fwd/side 为本地速度（米/秒），o 调整步态
  locomote(dt, fwd, side, o = {}) {
    const D = this.D
    const speed = Math.hypot(fwd, side)
    const amp = this.amp = lerp(this.amp, clamp(speed / 0.9), Math.min(1, dt * 8))
    const run = clamp((speed - 3) / 1.8)
    let duty, stepLen, lift, bob
    if (D.chibi) {
      // 腿短：走得快时靠腾空小跳来赶路，步频快、蹦蹦跳跳
      duty = lerp(0.56, 0.2, clamp((speed - 0.8) / 3.6))
      stepLen = 0.36
      lift = 0.07 + run * 0.05
      bob = 0.016 + clamp((speed - 1.5) / 3) * 0.022
    } else {
      const cycle = (o.cycle || 1.3) + run * 0.75
      duty = (o.duty || 0.6) - run * 0.18
      stepLen = cycle * duty
      lift = 0.085 + run * 0.12
      bob = 0.02
    }
    if (speed > 0.05) this.phase = (this.phase + dt * speed * duty / (stepLen * this.root.scale.y)) % 1
    const n = speed > 0.05 ? 1 / speed : 0
    const lx = side * n
    const lz = -fwd * n
    const ph = this.phase * Math.PI * 2
    const drop = (o.crouch || 0) + run * 0.03 * (D.chibi ? 0.4 : 1)
    this.hips.position.set(Math.sin(ph) * bob * 0.8 * amp, D.hipY - drop - Math.cos(ph * 2) * bob * amp - bob * 0.4, 0)
    this.hips.rotation.set(0, Math.sin(ph) * (0.13 + run * 0.1) * amp * (fwd >= 0 ? 1 : -1), Math.cos(ph) * 0.035 * amp)
    const hy = this.hips.position.y
    for (const leg of [this.legL, this.legR]) {
      const q = (this.phase + (leg.s < 0 ? 0 : 0.5)) % 1
      const drag = o.drag && leg.s > 0 ? 0.35 : 1
      let along, up = 0, pitch = 0
      if (q < duty) {
        const u = q / duty
        along = (0.5 - u) * stepLen
        pitch = u < 0.15 ? 0.3 * (1 - u / 0.15) : u > 0.75 ? -(u - 0.75) / 0.25 * 0.55 : 0
      } else {
        const u = (q - duty) / (1 - duty)
        along = (-0.5 + ease(u)) * stepLen
        up = Math.sin(Math.PI * u) * lift * drag
        pitch = lerp(-0.55, 0.3, u)
      }
      along *= amp * drag
      this.solveLeg(leg, leg.s * D.hipW * 0.85 + lx * along - this.hips.position.x, -(hy - D.ankle) + up * amp, lz * along, pitch * amp * (fwd >= -0.1 ? 1 : 0.3))
    }
    return { ph, amp, run }
  }

  // ---------- 菲比 ----------
  // a: {fwd, side, aim, pitch, gun, reload(0..1), heal, kick(0..1), hurt, hp, hoist, dead(秒), fear, look(自由视角偏航), turn(转身角速度)}
  updatePhoebe(dt, a) {
    this.t += dt
    const t = this.t
    const u = this.D.L1 / 0.4
    this.recoil = Math.max(0, this.recoil - dt * 7)
    const { ph, amp, run } = this.locomote(dt, a.fwd, a.side, { crouch: (a.aim * 0.05 + (a.hp < 30 ? 0.04 : 0)) * u })
    const { armL, armR, spine, chest, head, hips } = this
    const still = 1 - amp
    const sw = Math.cos(ph) * amp
    const breath = Math.sin(t * (1.5 + a.fear * 2.5 + run * 3))
    const tr = a.fear * 0.014
    const jit = () => (Math.random() - 0.5) * tr
    hips.position.x += Math.sin(t * 0.9) * 0.006 * still
    hips.rotation.z += Math.sin(t * 0.9) * 0.03 * still
    spine.rotation.set(-(0.03 + run * 0.2 + a.aim * 0.07) - a.hurt * 0.7 + this.recoil * 0.06, -hips.rotation.y * 0.6, -hips.rotation.z * 0.8)
    chest.rotation.set(a.pitch * 0.3 * a.aim, -hips.rotation.y * 0.9 - a.aim * 0.22, 0)
    chest.scale.set(1, 1 + breath * 0.012, 1 + breath * 0.03)
    head.rotation.set(
      a.pitch * 0.45 + a.hurt * 0.5 + Math.sin(ph * 2) * 0.045 * amp + run * 0.12,
      still * (1 - a.aim) * Math.sin(t * 0.45) * 0.25 * (0.4 + a.fear) + a.aim * 0.2,
      Math.sin(t * 0.7) * 0.06 * still - a.side * 0.03 + jit() * 2
    )
    // 右臂：自然摆动 / 低位持枪 / 举枪瞄准
    const g = a.gun ? 1 : 0
    let rsx = lerp(sw * 0.75, 0.3 + sw * 0.15, g)
    let rex = lerp(0.25 + Math.max(0, sw) * 0.5, 0.75, g)
    let rsy = 0
    rsx = lerp(rsx, Math.PI / 2 + a.pitch + this.recoil * 0.35, a.aim)
    rex = lerp(rex, 0.08 + this.recoil * 0.4, a.aim)
    rsy = lerp(rsy, 0.3, a.aim)
    // 左臂：前举手电；瞄准时托在枪下
    let lsx = 0.72 - sw * 0.08 + breath * 0.012
    let lex = 0.95
    let lsy = -0.12
    lsx = lerp(lsx, Math.PI / 2 + a.pitch - 0.12, a.aim)
    lex = lerp(lex, 0.42, a.aim)
    lsy = lerp(lsy, -0.5, a.aim)
    if (a.reload > 0) {
      // 换弹：枪口上扬，左手下探取弹匣再推入
      const r = a.reload
      // 中段持续把握把转向镜头；.55 的推入恰好对应规则层第二声卡榫。
      const k = ease(clamp(r / 0.16)) * (1 - ease(clamp((r - 0.82) / 0.18)))
      rsx = lerp(rsx, 0.95, k)
      rex = lerp(rex, 1.45, k)
      rsy = lerp(rsy, 0.45, k)
      const dip = Math.sin(Math.PI * clamp((r - 0.08) / 0.47))
      lsx = lerp(lsx, 0.9 - dip * 0.9, k)
      lex = lerp(lex, 1.5 - dip * 0.9, k)
      lsy = lerp(lsy, -0.5, k)
    }
    const r = a.reload
    const slideBack = a.empty || (r > 0 && r < 0.82) ? 1 : this.recoil
    this.slide.position.z = -0.05 + 0.024 * slideBack
    this.magazine.position.y = -0.056 - 0.085 * Math.sin(Math.PI * clamp((r - 0.10) / 0.45))
    this.gun.rotation.z = 0.75 * ease(clamp(r / 0.18)) * (1 - ease(clamp((r - 0.82) / 0.18)))
    if (a.heal > 0) {
      const k = Math.sin(Math.PI * a.heal)
      rsx = lerp(rsx, 0.7, k); rex = lerp(rex, 1.7, k); rsy = lerp(rsy, 0.7, k)
      lsx = lerp(lsx, 0.6, k); lex = lerp(lex, 1.5 + Math.sin(t * 14) * 0.12, k); lsy = lerp(lsy, -0.6, k)
    }
    if (a.hoist) {
      const s = Math.sin(t * 5)
      rsx = 2.3 + s * 0.6; rex = 0.5 - s * 0.3; lsx = 2.3 - s * 0.6; lex = 0.5 + s * 0.3
      spine.rotation.x = -0.1 + s * 0.05
    }
    armR.shoulder.rotation.set(rsx + jit(), 0, 0.16 - rsy)
    armR.elbow.rotation.set(rex, 0, 0)
    armL.shoulder.rotation.set(lsx + jit(), 0, -0.16 - lsy)
    armL.elbow.rotation.set(lex, 0, 0)
    if (a.kick > 0) {
      // 支撑脚先压实、抱膝，再在规则的命中帧蹬直；收腿慢于出腿。
      const contact = a.kickContact
      const load = ease(clamp(a.kick / (contact * 0.65)))
      const thrust = ease(clamp((a.kick - contact * 0.65) / (contact * 0.35)))
      const back = 1 - ease(clamp((a.kick - contact - 0.05) / (1 - contact - 0.05)))
      const knee = load * back
      const foot = thrust * back
      hips.rotation.y += -0.24 * knee + 0.53 * foot
      this.solveLeg(this.legR, this.D.hipW, -(hips.position.y - this.D.ankle) + (0.39 * knee + 0.16 * foot) * u, -(0.08 * knee + 0.65 * foot) * u, -0.12 * knee + 0.52 * foot)
      spine.rotation.x += 0.43 * foot - 0.15 * knee
      armR.shoulder.rotation.x = lerp(armR.shoulder.rotation.x, -0.55, knee)
      armL.shoulder.rotation.z -= 0.75 * knee
    }
    if (a.dead > 0) {
      // 倒下：先跪，再向前扑倒
      const k1 = ease(clamp(a.dead / 0.6))
      const k2 = ease(clamp((a.dead - 0.45) / 0.8))
      hips.position.y = lerp(hips.position.y, 0.3 * u, k1) - k2 * 0.12 * u
      hips.rotation.x = -1.45 * k2
      this.solveLeg(this.legL, -this.D.hipW, (-0.3 + k2 * 0.2) * u, (0.25 + k2 * 0.3) * u, -1.2)
      this.solveLeg(this.legR, this.D.hipW, (-0.3 + k2 * 0.2) * u, (0.35 + k2 * 0.3) * u, -1.2)
      armR.shoulder.rotation.x = lerp(rsx, 2.6, k2)
      armL.shoulder.rotation.x = lerp(lsx, 2.9, k2)
      head.rotation.set(0.5 * k1 - 0.9 * k2, 0.5 * k2, 0)
    } else hips.rotation.x = 0

    // 表情：眨眼、害怕、吃痛
    this.blinkT -= dt
    if (this.blinkT < -0.11) this.blinkT = 1.2 + Math.random() * 3.5
    const mode = a.dead > 0.3 ? 'closed' : a.hurt > 0 ? 'hurt' : this.blinkT < 0 ? 'closed' : a.fear > 0.6 ? 'scared' : 'normal'
    if (mode !== this.faceMode) {
      this.faceMode = mode
      this.faceMat.map = this.faceMat.emissiveMap = this.faces[mode]
    }
    // 鬓发、后发、衣带和下摆各有不同的跟随幅度。
    const sp = this.spring
    const step = (key, vel, target, k, c) => {
      sp[vel] += ((target - sp[key]) * k - sp[vel] * c) * dt
      sp[key] = clamp(sp[key] + sp[vel] * dt, -1.2, 1.2)
    }
    const hop = Math.sin(ph * 2) * amp
    step('x', 'vx', a.fwd * 0.085 + hop * 0.07 + run * 0.15, 70, 8)
    step('z', 'vz', -a.side * 0.1 + clamp(a.turn || 0, -6, 6) * 0.07, 60, 7)
    step('y', 'vy', hop * 0.5 + a.hurt, 160, 9)
    const hx = head.rotation.x + spine.rotation.x
    for (const s of this.strands) {
      const wob = Math.sin(t * 1.7 + s.ph) * 0.025
      s.a.rotation.set(clamp((-sp.x - hx * 0.5) * s.gain + wob, -0.44, 0.34), 0, clamp(sp.z * s.gain, -0.25, 0.25))
      s.tip.rotation.set(clamp(-sp.x * 0.65 - sp.vx * 0.02 + wob, -0.38, 0.33), 0, clamp(sp.z * 0.6 + sp.vz * 0.02, -0.22, 0.22))
    }
    this.hairBack.rotation.set(clamp(-sp.x * 0.36 - hx * 0.48, -0.28, 0.23), 0, clamp(sp.z * 0.35 - head.rotation.z * 0.4, -0.17, 0.17))
    // 抬头时后脑往下压，发尾在颈后稍微收拢，不随帽子一起扎进腰结。
    this.hairBack.scale.y = 1 - 0.21 * clamp(head.rotation.x + chest.rotation.x + Math.max(0, spine.rotation.x))
    this.ahoge.rotation.set(-sp.x * 0.24, 0, sp.y * 0.28 + Math.sin(t * 2.3) * 0.045)
    for (const j of this.tails) j.rotation.set(-0.10 - sp.x * 0.65 - Math.abs(hop) * 0.07, 0, j.userData.s * 0.25 + sp.z * 0.58)
    this.skirt.rotation.set(Math.sin(ph) * 0.06 * amp + sp.x * 0.25, 0, Math.cos(ph) * 0.05 * amp + sp.z * 0.4)
    this.skirt.scale.set(1 + sp.y * 0.05, 1 - sp.y * 0.04, 1 + sp.y * 0.05)
    this.gun.visible = !!a.gun
  }

  // ---------- 空壳 ----------
  updateHollow(dt, e) {
    this.t += dt
    const t = this.t
    const D = this.D
    const { armL, armR, spine, chest, head, hips } = this
    const chasing = e.state === 'chase' || e.state === 'lunge' || e.state === 'windup'
    const { ph, amp } = this.locomote(dt, e.speed || 0, 0, { cycle: 0.95, duty: 0.68, drag: true, crouch: 0.06 })
    const lurch = Math.sin(ph) * 0.12 * amp
    let lean = 0.3 + lurch
    let reach = chasing ? 1.15 : 0.1
    let headZ = 0.42 + Math.sin(t * 1.3) * 0.08 + (Math.sin(t * 9.1) > 0.93 ? 0.3 : 0)
    const wind = e.state === 'windup' ? ease(clamp(e.t / 0.46)) : 0
    this.badgeMat.emissiveIntensity = 0.05 + wind * 0.9
    if (e.state === 'windup') { lean = 0.22 - wind * 0.58; reach = 1.1 + wind * 1.18; headZ *= 1 - wind }
    if (e.state === 'lunge') { lean = 0.75; reach = 1.5 }
    if (e.state === 'stagger') { lean = -0.30 * (1 - ease(clamp((e.t - 0.98) / 0.47))); reach = -0.4; headZ = -0.3 }
    spine.rotation.set(-lean, Math.sin(ph) * 0.1 * amp, lurch * 0.6)
    chest.rotation.set(-lean * 0.4, 0, 0)
    head.rotation.set(0.25 - (chasing ? 0.45 : 0), Math.sin(t * 0.7) * 0.2, headZ)
    armL.shoulder.rotation.set(reach + Math.sin(t * 2.1) * 0.15, -0.15, 0.08)
    armR.shoulder.rotation.set(reach * 0.8 + Math.cos(t * 1.7) * 0.18, 0.15, -0.08)
    armL.elbow.rotation.set(0.35 + Math.sin(t * 3) * 0.1, 0, 0)
    armR.elbow.rotation.set(0.5, 0, 0)
    hips.rotation.x = 0
    let sit = 0
    let lie = 0
    if (e.state === 'dormant') sit = 1
    else if (e.state === 'rise') sit = 1 - ease(clamp(e.t / 1.6))
    else if (e.state === 'kneel') sit = 0.60 * (0.25 + 0.75 * ease(clamp(e.t / 0.14))) * (1 - ease(clamp((e.t - 1.86) / 0.44)))
    else if (e.state === 'down') lie = (0.12 + 0.88 * ease(clamp(e.t / 0.32))) * (1 - ease(clamp((e.t - 2.25) / 0.35)))
    else if (e.state === 'dead') lie = ease(clamp(e.t / 0.5))
    if (sit > 0) {
      hips.position.y = lerp(hips.position.y, 0.2, sit)
      this.solveLeg(this.legL, -D.hipW, lerp(-(hips.position.y - D.ankle), -0.12, sit), -0.62 * sit, 0)
      this.solveLeg(this.legR, D.hipW * 1.6, lerp(-(hips.position.y - D.ankle), -0.14, sit), -0.45 * sit, 0)
      spine.rotation.x = lerp(spine.rotation.x, -0.55, sit)
      head.rotation.x = lerp(head.rotation.x, 0.7, sit)
      armL.shoulder.rotation.x = lerp(armL.shoulder.rotation.x, 0.2, sit)
      armR.shoulder.rotation.x = lerp(armR.shoulder.rotation.x, 0.3, sit)
    }
    if (lie > 0) {
      hips.position.y = lerp(hips.position.y, 0.14, lie)
      hips.rotation.x = 1.5 * lie
      this.solveLeg(this.legL, -D.hipW * 1.5, -0.72, -0.08, 0.6)
      this.solveLeg(this.legR, D.hipW * 1.8, -0.66, 0.1, 0.6)
      spine.rotation.set(0.05, 0, 0.1 * lie)
      head.rotation.set(-0.2, 0.6 * lie, 0)
      armL.shoulder.rotation.set(-0.4 * lie, 0, 1.1 * lie)
      armR.shoulder.rotation.set(-0.2 * lie, 0, -0.9 * lie)
    }
    // 以同一射线算出的左右侧传给骨架。命中帧已是最大形变，顿帧内也能认出打中了哪里。
    const k = (1 - clamp((e.hitAge ?? 1) / 0.36)) ** 2
    const s = e.hitSide || 1
    if (e.hitZone === 'head') {
      head.rotation.x += 0.92 * k
      head.rotation.y += s * 0.85 * k
      chest.rotation.x += k * 0.21
    } else if (e.hitZone === 'arm') {
      const arm = s < 0 ? armL : armR
      arm.shoulder.rotation.z += s * 1.18 * k
      arm.elbow.rotation.x += 0.95 * k
      chest.rotation.y += s * 0.38 * k
    } else if (e.hitZone === 'leg' && lie === 0 && (k > 0 || sit > 0)) {
      hips.rotation.z -= s * 0.28 * k
      spine.rotation.x -= 0.53 * k
      const leg = s < 0 ? this.legL : this.legR
      this.solveLeg(leg, s * D.hipW, -(hips.position.y - D.ankle) + 0.16 * (sit + k), 0.32 * (sit + k), -0.55 * k)
    } else if (e.hitZone === 'body') {
      chest.rotation.x -= 0.49 * k
      armR.shoulder.rotation.z += 0.35 * k
    }
    armR.shoulder.rotation.z += wind * 0.70
    chest.rotation.y -= wind * 0.45
    hips.position.y -= wind * 0.07
  }

  // ---------- 模特 / 店长 ----------
  updateMannequin(e) {
    if (this.poseId !== e.pose) this.pose(e.pose)
  }

  updateStalker(dt, e) {
    this.t += dt
    const { armL, armR, spine, head, hips } = this
    if (e.state === 'dormant') {
      // 重试时沿用原骨架；展台上的店长必须回到陈列姿势。
      this.locomote(0, 0, 0)
      this.hips.rotation.set(0, 0, 0)
      this.spine.rotation.set(0, 0, 0)
      this.pose(0)
      this.badgeMat.emissiveIntensity = 0.04
      return
    }
    const { ph, amp } = this.locomote(dt, e.speed || 0, 0, { cycle: 1.9, duty: 0.62 })
    hips.rotation.y *= 0.3
    let lean = 0.06
    let rs = 0.05
    let tilt = 0.32 + Math.sin(this.t * 0.6) * 0.05
    if (e.state === 'wake') tilt = 0.5 * ease(clamp(e.t / 2.5))
    if (e.state === 'swing') {
      const up = ease(clamp(e.t / 0.35))
      const down = ease(clamp((e.t - 0.48) / 0.14))
      rs = lerp(2.9 * up, 0.5, down)
      lean = lerp(-0.2 * up, 0.45, down)
    }
    this.badgeMat.emissiveIntensity = e.state === 'swing' && e.t < 0.58 ? 0.95 : 0.06
    if (e.state === 'stagger') lean = -0.5 * Math.sin(Math.PI * clamp(e.t / 1.7))
    spine.rotation.set(-lean, 0, 0)
    head.rotation.set(-0.1, 0, tilt)
    armR.shoulder.rotation.set(rs + Math.cos(ph) * 0.04 * amp, 0, -0.06)
    armL.shoulder.rotation.set(-Math.cos(ph) * 0.04 * amp, 0, 0.06)
    armR.elbow.rotation.set(0.05, 0, 0)
    armL.elbow.rotation.set(0.05, 0, 0)
  }
}
