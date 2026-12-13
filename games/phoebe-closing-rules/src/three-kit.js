// 章节画面钩子通过 ctx.THREE 取用的那部分 three。
// 以前 ctx.THREE 就是 `import * as THREE` 的整个命名空间：命名空间一旦被当成值传出去，打包器没法摇树，
// 主包因此多带了约 185 kB 用不到的代码。现在只列章节用得到的类，写法不变（THREE.BoxGeometry 照旧）。
// 章节里要用清单以外的类：在这里补一行，或者在章节文件里自己 `import { Xxx } from 'three'`。
// tests/smoke.mjs 会扫描 src/chapters 下的源码，用到了清单里没有的名字就报错。
import {
  Group, Object3D, Mesh, InstancedMesh, Sprite, Points, Line, LineSegments,
  BoxGeometry, PlaneGeometry, CylinderGeometry, SphereGeometry, CapsuleGeometry, ConeGeometry,
  RingGeometry, CircleGeometry, TorusGeometry, IcosahedronGeometry, BufferGeometry,
  BufferAttribute, Float32BufferAttribute,
  MeshBasicMaterial, MeshStandardMaterial, SpriteMaterial, PointsMaterial, LineBasicMaterial,
  CanvasTexture, Color, Vector2, Vector3, Quaternion, Euler, Matrix4, MathUtils,
  PointLight, SpotLight, AmbientLight,
  FrontSide, BackSide, DoubleSide, NormalBlending, AdditiveBlending, RepeatWrapping, SRGBColorSpace
} from 'three'

const kit = {
  Group, Object3D, Mesh, InstancedMesh, Sprite, Points, Line, LineSegments,
  BoxGeometry, PlaneGeometry, CylinderGeometry, SphereGeometry, CapsuleGeometry, ConeGeometry,
  RingGeometry, CircleGeometry, TorusGeometry, IcosahedronGeometry, BufferGeometry,
  BufferAttribute, Float32BufferAttribute,
  MeshBasicMaterial, MeshStandardMaterial, SpriteMaterial, PointsMaterial, LineBasicMaterial,
  CanvasTexture, Color, Vector2, Vector3, Quaternion, Euler, Matrix4, MathUtils,
  PointLight, SpotLight, AmbientLight,
  FrontSide, BackSide, DoubleSide, NormalBlending, AdditiveBlending, RepeatWrapping, SRGBColorSpace
}

// 取了清单里没有的名字时直接说清楚缺什么、去哪儿补，免得只看到一句「undefined is not a constructor」
export const KIT = new Proxy(kit, {
  get(t, k) {
    if (typeof k === 'string' && !(k in t) && /^[A-Z]/.test(k)) throw new Error(`ctx.THREE.${k} 不在 src/three-kit.js 的清单里：到那里补上，或在章节文件里直接从 'three' 具名导入`)
    return t[k]
  }
})
