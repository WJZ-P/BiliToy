// 几何与碰撞工具：不含任何章节数据，对「当前章节」工作。
// 坐标：x 向东，z 向南，单位米；墙高 3.2。章节数据见 src/chapters/。

export const WALL_H = 3.2

// 当前章节：Game.load() 时设置。渲染、界面直接读它；规则层内部总是显式传自己的章节，
// 这样测试里同时存在两局不同章节的 Game 也不会串。
let current = null
export function setChapter(ch) { current = ch }
export const chapter = () => current

// 道具简写：[type, cx, cz, sx, sz, h] → 对象。既是碰撞体也是手电阴影的来源。
export const defProps = (list) => list.map(([type, x, z, sx, sz, h], i) => ({ id: i, type, x, z, sx, sz, h }))

// 章节范围（不含 outside 房间）：天花、浮尘与地图视口都按它铺。
export function bounds(ch = current) {
  const b = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity }
  for (const r of ch.rooms) {
    if (r.outside) continue
    b.x0 = Math.min(b.x0, r.x0)
    b.z0 = Math.min(b.z0, r.z0)
    b.x1 = Math.max(b.x1, r.x1)
    b.z1 = Math.max(b.z1, r.z1)
  }
  return b
}

// ---------- 几何 ----------
export function doorBox(d, pad = 0) {
  const t = 0.16 + pad
  return d.axis === 'x'
    ? { x0: d.at - t, x1: d.at + t, z0: d.pos - d.w / 2, z1: d.pos + d.w / 2, h: WALL_H }
    : { x0: d.pos - d.w / 2, x1: d.pos + d.w / 2, z0: d.at - t, z1: d.at + t, h: WALL_H }
}

// 墙体实心段（门洞留空）与门楣
export function buildWalls(ch = current) {
  const solid = []
  const lintels = []
  const T = 0.16
  for (const w of ch.walls) {
    const gaps = (w.doors || []).map((id) => ch.doors[id]).sort((a, b) => a.pos - b.pos)
    let from = w.from
    const seg = (a, b, lintel) => {
      if (b - a < 0.02) return
      const box = w.axis === 'x' ? { x0: w.at - T, x1: w.at + T, z0: a, z1: b } : { x0: a, x1: b, z0: w.at - T, z1: w.at + T }
      box.h = WALL_H
      ;(lintel ? lintels : solid).push(box)
    }
    for (const d of gaps) {
      seg(from, d.pos - d.w / 2)
      seg(d.pos - d.w / 2, d.pos + d.w / 2, true)
      from = d.pos + d.w / 2
    }
    seg(from, w.to)
  }
  return { solid, lintels }
}

// 房间按数组顺序匹配：套在大房间里的小间（inner）要排在前面。
export function roomAt(x, z, ch = current) {
  for (const r of ch.rooms) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return r.id
  return null
}

export const propBox = (p) => ({ x0: p.x - p.sx / 2, x1: p.x + p.sx / 2, z0: p.z - p.sz / 2, z1: p.z + p.sz / 2, h: p.h })

// 圆与一组 AABB 的推出式碰撞，原地修改 o.x / o.z
export function collide(o, r, boxes) {
  for (const b of boxes) {
    const cx = Math.max(b.x0, Math.min(o.x, b.x1))
    const cz = Math.max(b.z0, Math.min(o.z, b.z1))
    const dx = o.x - cx
    const dz = o.z - cz
    const d2 = dx * dx + dz * dz
    if (d2 >= r * r) continue
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2)
      o.x = cx + dx / d * r
      o.z = cz + dz / d * r
    } else {
      // 圆心在盒内：沿最浅轴推出
      const l = o.x - b.x0
      const rr = b.x1 - o.x
      const t = o.z - b.z0
      const bt = b.z1 - o.z
      const m = Math.min(l, rr, t, bt)
      if (m === l) o.x = b.x0 - r
      else if (m === rr) o.x = b.x1 + r
      else if (m === t) o.z = b.z0 - r
      else o.z = b.z1 + r
    }
  }
}

// 射线与 AABB（含高度）求交，返回最近的 t，未命中返回 Infinity
export function rayBoxes(ox, oy, oz, dx, dy, dz, boxes, maxT = 60) {
  let best = Infinity
  for (const b of boxes) {
    let t0 = 0
    let t1 = maxT
    const slab = (o, d, lo, hi) => {
      if (Math.abs(d) < 1e-9) return o >= lo && o <= hi
      let a = (lo - o) / d
      let c = (hi - o) / d
      if (a > c) [a, c] = [c, a]
      t0 = Math.max(t0, a)
      t1 = Math.min(t1, c)
      return t0 <= t1
    }
    if (slab(ox, dx, b.x0, b.x1) && slab(oz, dz, b.z0, b.z1) && slab(oy, dy, 0, b.h) && t0 < best) best = t0
  }
  return best
}

// 两点之间是否有遮挡（只算够高的障碍）
export function blocked(ax, az, bx, bz, boxes, minH = 1.4) {
  const dx = bx - ax
  const dz = bz - az
  const len = Math.hypot(dx, dz)
  if (len < 1e-6) return false
  for (const b of boxes) {
    if (b.h < minH) continue
    let t0 = 0
    let t1 = 1
    let ok = true
    for (const [o, d, lo, hi] of [[ax, dx, b.x0, b.x1], [az, dz, b.z0, b.z1]]) {
      if (Math.abs(d) < 1e-9) {
        if (o < lo || o > hi) { ok = false; break }
        continue
      }
      let a = (lo - o) / d
      let c = (hi - o) / d
      if (a > c) [a, c] = [c, a]
      t0 = Math.max(t0, a)
      t1 = Math.min(t1, c)
      if (t0 > t1) { ok = false; break }
    }
    if (ok) return true
  }
  return false
}
