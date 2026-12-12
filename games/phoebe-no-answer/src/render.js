// 3/4 pixel scene. World units are ground-plane pixels; actors are anchored at their feet.
import { surface, box, glow, pavement, seed, wallSprite } from './render-scene.js'

const TAU = Math.PI * 2
const gold = '#ffcf78', cyan = '#91e3de', red = '#fb8176', ink = '#09121d'
const clamp = (v, min, max) => Math.min(max, Math.max(min, v))
const round = Math.round
const byFeet = (a, b) => a.y - b.y
const matches = (obj, candidate) => candidate === obj || (obj.id != null && candidate?.id === obj.id)

function ring(c, x, y, r, color, fraction = 1) {
  c.strokeStyle = color
  c.beginPath()
  c.arc(x, y, r, -Math.PI / 2, TAU * fraction - Math.PI / 2)
  c.stroke()
}

function diamond(c, x, y, color, active) {
  const r = active ? 5 : 3
  for (let j = -r; j <= r; j++) {
    const dx = r - Math.abs(j)
    box(c, ink, x - dx - 1, y + j, 2 * dx + 3, 1)
    box(c, color, x - dx, y + j, 2 * dx + 1, 1)
    if (dx > 1) box(c, ink, x - dx + 2, y + j, 2 * dx - 3, 1)
  }
}

function lightCone() {
  const c = surface(133, 98)
  // Fade on all sides; the light only touches the floor underneath walls.
  c.beginPath()
  c.moveTo(0, 45); c.lineTo(132, 0); c.lineTo(132, 98); c.lineTo(0, 53)
  c.closePath(); c.clip()
  glow(c, '#f8e0ad', 45, 49, 87, 43, .125)
  glow(c, '#ffe4ac', 8, 49, 48, 20, .1)
  return c.canvas
}

function haze(w, h) {
  const c = surface(w, h)
  c.translate(w / 2, h / 2)
  c.scale(w / 2, h / 2)
  const g = c.createRadialGradient(0, 0, .22, 0, 0, 1.45)
  g.addColorStop(0, '#07101b00')
  g.addColorStop(.55, '#060f1b12')
  g.addColorStop(1, '#030817ad')
  c.fillStyle = g
  c.fillRect(-1, -1, 2, 2)
  return c.canvas
}


function prop(c, obj) {
  const x = round(obj.x), y = round(obj.y)
  box(c, '#050f1999', x - 12, y - 2, 25, 5)
  if (obj.kind === 'exit') {
    box(c, ink, x - 2, y - 36, 5, 36)
    box(c, '#73888a', x - 1, y - 35, 2, 32)
    box(c, ink, x - 15, y - 38, 31, 16)
    box(c, '#25585b', x - 14, y - 37, 29, 13)
    box(c, cyan, x - 13, y - 36, 27, 1)
    c.font = 'bold 8px monospace'; c.fillStyle = '#cff9e6'
    c.fillText('EXIT', x - 10, y - 27)
    return 38
  }
  if (obj.kind === 'loot') {
    box(c, ink, x - 9, y - 11, 19, 12)
    box(c, '#69574a', x - 8, y - 10, 17, 9)
    box(c, '#b99e76', x - 8, y - 10, 17, 4)
    box(c, ink, x - 3, y - 13, 7, 2)
    box(c, gold, x - 1, y - 7, 3, 3)
    return 11
  }
  if (obj.kind === 'clue') {
    box(c, ink, x - 7, y - 8, 15, 10)
    box(c, '#d9d1b4', x - 6, y - 8, 12, 8)
    box(c, '#534651', x - 4, y - 6, 7, 1)
    box(c, '#69505a', x - 4, y - 4, 5, 1)
    box(c, '#ae5e54', x + 3, y - 2, 2, 2)
    return 9
  }
  const tower = obj.kind === 'relay'
  box(c, ink, x - 11, y - 25, 22, 26)
  box(c, '#405663', x - 10, y - 24, 20, 21)
  box(c, '#182632', x - 9, y - 21, 18, 12)
  box(c, '#498684', x - 8, y - 20, 16, 10)
  box(c, '#a7f1cb', x - 6, y - 17, 10, 1)
  box(c, '#a7f1cb', x - 6, y - 14, 7, 1)
  box(c, gold, x + 4, y - 7, 3, 2)
  box(c, '#71808a', x - 7, y - (tower ? 54 : 31), 2, tower ? 30 : 7)
  if (tower) {
    for (let j = 0; j < 3; j++) box(c, '#738d99', x - 15, y - 47 + j * 5, 18, 1)
    box(c, red, x - 8, y - 55, 4, 4)
  }
  return tower ? 55 : 31
}

function drawProp(c, obj, state, time) {
  const focus = matches(obj, state.target), goal = matches(obj, state.goal)
  const x = round(obj.x), y = round(obj.y)
  const color = goal || focus ? gold : obj.kind === 'clue' ? '#f1e3cd' : cyan
  const height = prop(c, obj)
  if (state.mode !== 'field' || (obj.kind === 'objective' && !goal)) return
  if (focus) {
    for (const side of [-1, 1]) {
      const edge = x + side * 16
      box(c, gold, edge, y - 9, 1, 13)
      box(c, gold, edge - (side > 0 ? 5 : 0), y + 4, 6, 1)
    }
  }
  diamond(c, x, y - height - 10 + round(Math.sin(time * 2.5)), color, goal || focus)
}

function fallbackActor(c, human, x, y, sign) {
  const coat = human ? '#e2a344' : '#333247', rim = human ? '#f6ce73' : '#707a95'
  box(c, ink, x - 6, y - 18, 12, 12)
  box(c, ink, x - 4, y - 10, 3, 10)
  box(c, ink, x + 2, y - 9, 3, 8)
  box(c, coat, x - 6, y - 22, 13, 12)
  box(c, rim, x - 5, y - 29, 10, 11)
  box(c, coat, x - 3, y - 31, 6, 4)
  box(c, ink, x - 4 + 2 * sign, y - 26, 8, 6)
  box(c, human ? gold : red, x + sign, y - 24, 2, 1)
}

function actor(c, atlas, entity, human, time, still) {
  const x = round(entity.x), y = round(entity.y), angle = entity.angle || 0
  const sign = Math.cos(angle) < 0 ? -1 : 1, back = Math.sin(angle) < -.1
  const moving = !still && (human ? entity.moving : entity.phase === 'chase')
  const walk = moving ? Math.sin(time * (human ? 14 : 11) + (human ? 0 : x * .015)) : 0
  const size = human ? 38 : entity.type === 'brute' ? 47 : entity.type === 'runner' ? 31 : 35
  const h = size - round(Math.abs(walk) * 1.5)
  box(c, '#02091666', x - 12, y - 3, 24, 5)
  box(c, '#03081495', x - 9, y - 2, 18, 5)
  if (atlas) {
    c.save()
    c.translate(x, y); c.scale(sign, 1)
    c.drawImage(atlas, back ? 128 : 0, human ? 0 : 128, 128, 128, -round(size / 2), -h + 1, size, h)
    c.restore()
  } else fallbackActor(c, human, x, y, sign)
  if (human) {
    const handX = x + sign * 10, handY = y - round(h * (back ? .61 : .47))
    box(c, '#ffedaf', handX - 1, handY, 3, 2)
    if (entity.dash > 0) box(c, cyan, x - 6, y + 3, 12, 1)
  } else {
    const tone = entity.type === 'howler' ? '#e699ca' : entity.type === 'runner' ? '#ffc788' : red
    if (!back) box(c, tone, x + sign * 4 - 1, y - round(h * .79), 2, 1)
    if (entity.phase === 'tell' || entity.hit > 0 || entity.type === 'howler') {
      box(c, ink, x - 9, y - h - 4, 18, 3)
      box(c, tone, x - 8, y - h - 3, Math.ceil(16 * entity.hp / entity.maxHp), 1)
    }
  }
}

function groundWarning(c, e) {
  const ratio = clamp(1 - e.timer / e.tell, 0, 1)
  const x = round(e.x), y = round(e.y), color = e.type === 'howler' ? '#e699ca' : red
  ring(c, x, y, e.range, color + 'aa')
  c.fillStyle = color + '18'; c.fill()
  c.lineWidth = 2
  ring(c, x, y, e.range - 2, color, ratio)
  c.lineWidth = 1
}

function effect(c, e) {
  const a = clamp(e.life / e.duration, 0, 1)
  const x = round(e.x), y = round(e.y)
  c.globalAlpha = a
  if (e.type === 'shot') {
    c.strokeStyle = '#ffe6ae'
    c.beginPath(); c.moveTo(x, y - 12); c.lineTo(round(e.x2), round(e.y2) - 12); c.stroke()
  } else if (e.type === 'hit') {
    for (let i = 0; i < 5; i++) {
      const d = 3 + (1 - a) * 12
      box(c, i % 2 ? '#ebc88e' : red, x + Math.sin(i * 2.4) * d, y - 12 + Math.cos(i * 2.4) * d, 2, 2)
    }
  } else if (e.type === 'noise' || e.type === 'alert') {
    ring(c, x, y, (e.r || 36) * (1 - a), e.type === 'noise' ? '#adced557' : '#f8807288')
  }
  c.globalAlpha = 1
}

function guide(c, goal, p, cx, cy, w, h) {
  if (!goal || !Number.isFinite(goal.x) || !Number.isFinite(goal.y)) return
  const x = goal.x - cx, y = goal.y - cy
  if (x > 16 && x < w - 16 && y > 49 && y < h - 22) return
  const px = p.x - cx, py = p.y - cy
  const theta = Math.atan2(y - py, x - px)
  const dx = Math.cos(theta), dy = Math.sin(theta)
  const edge = Math.min(((dx < 0 ? 17 : w - 17) - px) / dx, ((dy < 0 ? 56 : h - 53) - py) / dy)
  if (!(edge > 0)) return
  c.save()
  c.translate(round(px + edge * dx), round(py + edge * dy))
  c.rotate(theta)
  for (let i = -5; i <= 5; i++) {
    const offset = -Math.abs(i)
    box(c, ink, offset - 3, i, 5, 1)
    box(c, gold, offset - 2, i, 3, 1)
  }
  c.restore()
}

function coordinate(position, world, view) {
  // Keep the character clear of the HUD even when pressed against the map boundary.
  const pad = Math.min(76, round(view * .22))
  if (world < view) return round((world - view) / 2)
  return round(clamp(position - view / 2, Math.min(0, position - pad), Math.max(world - view, position + pad - view)))
}

export function createRenderer(canvas) {
  const c = canvas.getContext('2d', { alpha: false })
  let cx = 0, cy = 0, w = 0, h = 0, rect, vignette, ground, currentMap
  let still = false, disposed = false, lastState = null, walls = [], pixels = 0, frame = 0
  const queue = [], cone = lightCone(), rand = seed(1729)
  const rain = Array.from({ length: 88 }, () => ({
    u: rand(1000) / 1000, v: rand(1000) / 1000, speed: 143 + rand(135), length: 3 + rand(6)
  }))
  const chars = new Image(), city = new Image()
  let atlas = null, streets = null
  function refresh() {
    // Menus are single-frame. Refresh them once when a sprite has decoded.
    if (!disposed && lastState && lastState.mode !== 'field') draw(lastState)
  }
  chars.onload = () => { atlas = chars; refresh() }
  city.onload = () => {
    streets = city
    for (const wall of walls) wall.image = null
    pixels = 0
    refresh()
  }
  chars.src = './art/characters.png'
  city.src = './art/streets.png'

  function resize() {
    rect = canvas.getBoundingClientRect()
    const aspect = Math.max(1, rect.width) / Math.max(1, rect.height)
    // A 4K/DPR-3 desktop never pays for a 4K backing store. Preserve the CSS aspect.
    const scale = Math.min(1, 832 / (360 * aspect), 560 / 360)
    h = Math.max(1, round(Math.min(560, Math.max(360, 430 / aspect)) * scale))
    w = Math.max(1, round(h * aspect))
    if (canvas.width !== w || canvas.height !== h || !vignette) {
      canvas.width = w; canvas.height = h
      c.imageSmoothingEnabled = false
      vignette = haze(w, h)
    }
  }
  resize()

  function screenToWorld(clientX, clientY) {
    return {
      x: cx + (clientX - rect.left) * w / Math.max(1, rect.width),
      y: cy + (clientY - rect.top) * h / Math.max(1, rect.height)
    }
  }

  function enter(map) {
    currentMap = map
    ground = pavement(map.id)
    pixels = 0
    walls = map.walls.map(([x, top, width, depth], index) => {
      const visual = map.visuals?.[index]
      return { index, x, top, width, depth, y: top + depth, rise: visual?.height ?? 16,
        kind: visual?.kind ?? 'building', wall: true, image: null, seen: 0 }
    })
  }

  function paintWall(wall, p) {
    if (!wall.image) {
      wall.image = wallSprite(wall, currentMap, streets)
      pixels += wall.image.width * wall.image.height
    }
    wall.seen = frame
    const top = wall.top - wall.rise
    const hidden = p.x > wall.x - 10 && p.x < wall.x + wall.width + 10 && p.y > top - 2 && p.y < wall.y
    if (hidden) c.globalAlpha = .38
    c.drawImage(wall.image, wall.x - 24, top - 16)
    if (hidden) c.globalAlpha = 1
  }

  function draw(state, nowMs = 0) {
    if (disposed || document.hidden || !state?.map || !state.player) return
    lastState = state
    const { map, player: p } = state
    if (map !== currentMap) enter(map)
    const [mw, mh] = map.size
    const time = still ? 0 : state.time ?? nowMs / 1000
    frame++
    cx = coordinate(state.mode === 'hub' ? p.x - w * .12 : p.x, mw, w)
    cy = coordinate(state.mode === 'hub' ? p.y - 84 : p.y - 12, mh, h)
    const right = cx + w, bottom = cy + h
    c.setTransform(1, 0, 0, 1, -cx, -cy)
    for (let x = Math.floor(cx / ground.width) * ground.width; x < right; x += ground.width) {
      for (let y = Math.floor(cy / ground.height) * ground.height; y < bottom; y += ground.height) {
        c.drawImage(ground, x, y)
      }
    }
    if (state.broadcasting && state.defense && state.goal) {
      const tone = state.defense.near ? cyan : gold
      ring(c, state.goal.x, state.goal.y, state.defense.range, tone + 'cf')
      c.fillStyle = tone + '12'; c.fill()
    }
    if (map.id !== 'laundry') {
      c.save()
      c.translate(round(p.x), round(p.y - 3)); c.rotate(p.angle || 0)
      c.drawImage(cone, 1, -49)
      c.restore()
    }
    if (cx < 0) box(c, '#06121dd9', cx, cy, -cx, h)
    if (cy < 0) box(c, '#06121dd9', cx, cy, w, -cy)
    if (right > mw) box(c, '#06121dd9', mw, cy, right - mw, h)
    if (bottom > mh) box(c, '#06121dd9', cx, mh, w, bottom - mh)
    queue.length = 0
    for (const wall of walls) {
      if (wall.x + wall.width + 24 >= cx && wall.x - 24 < right && wall.y + 84 >= cy && wall.top - wall.rise - 16 < bottom)
        queue.push(wall)
    }
    for (const obj of state.objects || []) {
      if (!obj.used && obj.x > cx - 20 && obj.x < right + 20 && obj.y > cy - 12 && obj.y < bottom + 72) queue.push(obj)
    }
    for (const e of state.enemies || []) {
      if (e.hp <= 0) continue
      if (e.phase === 'tell') groundWarning(c, e)
      if (e.x > cx - 26 && e.x < right + 26 && e.y > cy - 8 && e.y < bottom + 56) queue.push(e)
    }
    queue.push(p)
    queue.sort(byFeet)
    for (const entry of queue) {
      if (entry.wall) paintWall(entry, p)
      else if (entry === p || !entry.kind) actor(c, atlas, entry, entry === p, time, still)
      else drawProp(c, entry, state, time)
    }
    // Bound the active map's sprite cache. Off-camera scenery can be rebuilt on demand.
    if (pixels > 3000000) for (const wall of walls) {
      if (!wall.image || wall.seen >= frame - 2) continue
      pixels -= wall.image.width * wall.image.height
      wall.image = null
      if (pixels <= 2300000) break
    }
    for (const e of state.effects || []) effect(c, e)
    c.setTransform(1, 0, 0, 1, 0, 0)
    if (map.id !== 'laundry' && !still) {
      c.fillStyle = '#b2dbe13b'
      for (const r of rain) {
        const x = Math.floor(((r.u * w - time * 32 - cx * .18) % w + w) % w)
        const y = Math.floor(((r.v * h + time * r.speed - cy * .18) % h + h) % h)
        c.fillRect(x, y, 1, r.length >> 1)
        c.fillRect(x - 1, y + (r.length >> 1), 1, r.length >> 1)
      }
    }
    c.drawImage(vignette, 0, 0)
    if (state.mode === 'field') guide(c, state.goal, p, cx, cy, w, h)
  }

  function destroy() {
    disposed = true
    chars.onload = city.onload = null
    queue.length = walls.length = 0
    currentMap = lastState = ground = vignette = atlas = streets = null
  }
  return { draw, screenToWorld, toWorld: screenToWorld, resize, destroy, dispose: destroy,
    setReducedMotion(value) { still = !!value } }
}
