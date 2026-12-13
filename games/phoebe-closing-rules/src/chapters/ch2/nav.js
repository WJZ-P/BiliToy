// 第二章的寻路。通用层只会「同屋直走、隔屋走门」，在十几米长的货架前会一直蹭；
// 这里把整层铺成半米一格，从目标反推一张距离场，敌人沿距离下降的方向走。
// 追同一个目标（菲比、同一处响动）的敌人共用一张场，所以每步的开销只是查表。
// 规则层模块：不碰 DOM，不 import three。
const CELL = 0.5
// 障碍向外多算这么宽：比敌人的半径略小，窄巷里仍留得出一列可走的格子
const PAD = 0.3
const NB = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]

export function createNav(g) {
  const rooms = g.ch.rooms
  const x0 = Math.min(...rooms.map((r) => r.x0))
  const z0 = Math.min(...rooms.map((r) => r.z0))
  const W = Math.ceil((Math.max(...rooms.map((r) => r.x1)) - x0) / CELL)
  const H = Math.ceil((Math.max(...rooms.map((r) => r.z1)) - z0) / CELL)
  const open = new Uint8Array(W * H)
  const queue = new Int32Array(W * H)
  const fields = new Map()
  let built = null

  const col = (x) => Math.max(0, Math.min(W - 1, Math.floor((x - x0) / CELL)))
  const row = (z) => Math.max(0, Math.min(H - 1, Math.floor((z - z0) / CELL)))
  const cx = (c) => x0 + (c % W + 0.5) * CELL
  const cz = (c) => z0 + (Math.floor(c / W) + 0.5) * CELL

  // 门开关之后 blockers 会换成新数组：以它的身份为准重建格子，并作废所有距离场
  function rebuild() {
    open.fill(0)
    for (const r of rooms) {
      for (let j = row(r.z0 + 0.01); j <= row(r.z1 - 0.01); j++) open.fill(1, j * W + col(r.x0 + 0.01), j * W + col(r.x1 - 0.01) + 1)
    }
    for (const b of g.blockers) {
      const i0 = Math.max(0, Math.ceil((b.x0 - PAD - x0) / CELL - 0.5))
      const i1 = Math.min(W - 1, Math.floor((b.x1 + PAD - x0) / CELL - 0.5))
      const j0 = Math.max(0, Math.ceil((b.z0 - PAD - z0) / CELL - 0.5))
      const j1 = Math.min(H - 1, Math.floor((b.z1 + PAD - z0) / CELL - 0.5))
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) open[j * W + i] = 0
    }
    fields.clear()
    built = g.blockers
  }

  // (x, z) 所在的格子；贴着墙站时格心会落在障碍的外扩带里，就近找一格能走的
  function cellAt(x, z) {
    const i = col(x)
    const j = row(z)
    if (open[j * W + i]) return j * W + i
    let best = -1
    let bd = Infinity
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {
      const a = i + di
      const b = j + dj
      if (a < 0 || b < 0 || a >= W || b >= H || !open[b * W + a]) continue
      const d = Math.hypot(cx(b * W + a) - x, cz(b * W + a) - z)
      if (d < bd) {
        bd = d
        best = b * W + a
      }
    }
    return best
  }

  // 斜着走不许擦过障碍的角
  const step = (c, di, dj) => {
    const i = c % W + di
    const j = Math.floor(c / W) + dj
    if (i < 0 || j < 0 || i >= W || j >= H) return -1
    const n = j * W + i
    if (!open[n]) return -1
    if (di && dj && (!open[c + di] || !open[c + dj * W])) return -1
    return n
  }

  function flood(target) {
    const dist = new Int16Array(W * H).fill(-1)
    let head = 0
    let tail = 0
    dist[target] = 0
    queue[tail++] = target
    while (head < tail) {
      const c = queue[head++]
      for (const [di, dj] of NB) {
        const n = step(c, di, dj)
        if (n < 0 || dist[n] >= 0) continue
        dist[n] = dist[c] + 1
        queue[tail++] = n
      }
    }
    return dist
  }

  // 两点之间能不能直着走过去（沿线每 0.2 米取一格）
  function clear(ax, az, bx, bz) {
    const d = Math.hypot(bx - ax, bz - az)
    const n = Math.ceil(d / 0.2)
    for (let i = 1; i <= n; i++) {
      const k = i / n
      if (!open[row(az + (bz - az) * k) * W + col(ax + (bx - ax) * k)]) return false
    }
    return true
  }

  return {
    // 从 (x, z) 去 (tx, tz) 的下一个落脚点；走不到返回 null
    next(x, z, tx, tz) {
      if (g.blockers !== built) rebuild()
      const t = cellAt(tx, tz)
      const c = cellAt(x, z)
      if (t < 0 || c < 0) return null
      let f = fields.get(t)
      if (!f) {
        // 留十来张就够：巡逻点、最近几处响动、菲比脚下
        if (fields.size >= 14) fields.delete(fields.keys().next().value)
        fields.set(t, f = flood(t))
      }
      if (f[c] < 0) return null
      if (f[c] <= 1) return [tx, tz]
      // 沿距离场往下数若干格，取最远的那个还能直线走到的：贴着格子走会走成锯齿
      let cur = c
      let best = -1
      for (let i = 0; i < 16 && f[cur] > 0; i++) {
        let nb = -1
        let nd = f[cur]
        for (const [di, dj] of NB) {
          const n = step(cur, di, dj)
          if (n >= 0 && f[n] >= 0 && f[n] < nd) {
            nd = f[n]
            nb = n
          }
        }
        if (nb < 0) break
        cur = nb
        if (i > 0 && !clear(x, z, cx(cur), cz(cur))) break
        best = cur
      }
      if (best < 0) return null
      return f[best] === 0 ? [tx, tz] : [cx(best), cz(best)]
    },
    // 能不能从一处走到另一处（测试与脚本用）
    reachable(x, z, tx, tz) {
      return !!this.next(x, z, tx, tz)
    }
  }
}
