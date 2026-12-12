// Paint once, then blit. All randomness in scenery is seeded independently of gameplay.
export function surface(width, height) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.ceil(width))
  canvas.height = Math.max(1, Math.ceil(height))
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingEnabled = false
  return ctx
}

export function seed(value) {
  let n = value | 0
  return limit => {
    n = (Math.imul(1664525, n) + 1013904223) >>> 0
    return Math.floor(n / 4294967296 * limit)
  }
}

export function box(c, color, x, y, w, h) {
  c.fillStyle = color
  c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
}

export function glow(c, color, x, y, rx, ry, opacity = 1) {
  c.save()
  c.translate(x, y)
  c.scale(rx, ry)
  c.globalAlpha *= opacity
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1)
  g.addColorStop(0, color)
  g.addColorStop(.5, color + '59')
  g.addColorStop(1, color + '00')
  c.fillStyle = g
  c.fillRect(-1, -1, 2, 2)
  c.restore()
}

const ink = '#0a131e'
const neon = ['#79e5e4', '#ff9364', '#db6690']
const crops = [[27, 10, 266, 220], [347, 10, 266, 220], [9, 284, 302, 152], [329, 300, 302, 120]]

// Shattered reflections instead of a full-screen reflection pass.
function wet(c, rand, x, y, width, color, height = 48) {
  glow(c, color, x, y + 5, width * .85, height * .8, .22)
  c.save()
  for (let i = 0; i < width * .67; i++) {
    const depth = rand(height)
    c.globalAlpha = (1 - depth / height) * (.08 + rand(5) / 10)
    box(c, color, x - width / 2 + rand(width), y + depth, 1 + rand(8), 1 + rand(2))
  }
  c.restore()
}

function drain(c, x, y) {
  box(c, '#546674', x, y, 29, 12)
  box(c, '#121e28', x, y, 28, 11)
  for (let i = 0; i < 6; i++) box(c, '#324554', x + 3 + 4 * i, y + 2, 2, 7)
}

// These are drawn only while the district's single 800 x 400 texture is made.
function courtyard(c) {
  for (let y = 0; y < 400; y += 20) {
    box(c, '#0c1d255a', 0, y, 800, 1)
    box(c, '#70918b24', 0, y + 1, 800, 1)
    for (let x = y % 40; x < 800; x += 40) box(c, '#06182356', x, y, 1, 20)
  }
  for (const x of [192, 592]) {
    box(c, '#08141b68', x, 0, 9, 400)
    for (let y = 0; y < 400; y += 8) box(c, '#44625e62', x + 1, y, 7, 6)
    for (const side of [-2, 9]) box(c, '#59868054', x + side, 0, 2, 400)
  }
  // Window reflections are displaced by the water between the paving stones.
  for (const [x, y] of [[205, 58], [616, 283]]) {
    glow(c, '#ffae72', x + 45, y + 24, 128, 86, .16)
    for (let j = 0; j < 48; j++) {
      if (j % 12 < 2) continue
      const dx = Math.floor(j * .55) + j % 3
      for (let i = 0; i < 3; i++) box(c, '#f7b88219', x + dx + i * 27, y + j, 22, 1)
    }
  }
}

function inspectionLane(c) {
  for (let y = 0; y < 400; y += 80) {
    box(c, '#0e132486', 0, y, 800, 2)
    for (let x = 0; x < 800; x += 100) {
      box(c, '#10162780', x, y, 2, 80)
      box(c, '#85849f62', x + 5, y + 5, 2, 2)
    }
  }
  for (const y of [100, 300]) {
    box(c, '#ab74cf17', 0, y - 23, 800, 46)
    for (const offset of [-23, 21]) {
      box(c, '#ba8cd673', 0, y + offset, 800, 2)
      for (let x = 0; x < 800; x += 16) {
        if (x % 400 < 300) continue
        for (let j = 0; j < 6; j++) box(c, '#c3a3c763', x + j, y + offset - 2 + j, 7, 1)
      }
    }
    c.font = 'bold 10px monospace'
    c.fillStyle = '#d4aed791'
    c.fillText('87.9  /  TX', y + 77, y + 3)
  }
  for (let i = 0; i < 800; i += 2) {
    const y = 198 + Math.round(6 * Math.sin(i * Math.PI / 100))
    box(c, '#0a1222ae', i, y, 2, 8)
    box(c, '#68618a', i, y + 1, 2, 1)
    box(c, '#593e63', i, y + 4, 2, 2)
    if (!(i % 40)) box(c, '#5a6175', i, y - 1, 3, 10)
  }
}

function road(c, id, rand) {
  // Pools from the overhead sodium lamps and the reflected glow of local signage.
  const hue = id === 'radio' ? '#d16da0' : id === 'block' ? '#75d7c3' : '#f0975c'
  glow(c, hue, 475, 195, 146, 104, .21)
  wet(c, rand, 474, 173, 26, hue, 92)
  glow(c, '#58b7ce', 112, 315, 156, 96, .14)
  wet(c, rand, 111, 297, 19, '#58b7ce', 53)
  drain(c, 476, 201)
  drain(c, 69, 276)
  for (let i = 0; i < 5; i++) {
    const x = rand(770), y = rand(374)
    for (let j = 0; j < 9; j++) {
      const px = x + rand(24), py = y + rand(22)
      box(c, '#050d1c77', px, py + 1, 5, 2)
      box(c, ['#b08f66ac', '#7a6050ae', '#677e82bd'][rand(3)], px, py, 1 + rand(5), 1 + rand(2))
    }
  }
  if (id === 'block') return courtyard(c)
  if (id === 'radio') return inspectionLane(c)
  for (let y = 2; y < 400; y += 200) {
    for (let x = 0; x < 800; x += 64) {
      if (x < 83 || x > 720) continue
      box(c, '#c7a46c54', x, y, 30, 2)
      box(c, '#111f2888', x + 13, y, 2, 1)
    }
  }
  for (let j = -48; j < 48; j += 12) {
    box(c, '#9db9b63c', 23, 200 + j, 47, 6)
    box(c, '#152535a6', 35 + (j + 48) % 31, 200 + j, 5, 2)
  }
  box(c, '#9db9b638', 78, 149, 2, 100)
  // Tire marks and scuffed paint. Leave the middle of each travel lane readable.
  for (const y of [262, 289]) {
    for (let i = 0; i < 115; i++) {
      const rise = Math.floor(i * i / 366)
      box(c, '#07152455', 326 + i * 3, y + rise, 3, 5)
      if (rand(4)) box(c, '#0b152167', 326 + i * 3, y + rise + 1, 3, 2)
    }
  }
  c.fillStyle = '#b9c7bb64'
  c.font = 'bold 16px monospace'
  c.fillText('BUS  17', 329, 366)
  box(c, '#b9c7bb55', 328, 343, 70, 2)
  box(c, '#b9c7bb55', 328, 372, 70, 2)
  for (let i = 0; i < 65; i++) box(c, '#19273783', 328 + rand(69), 343 + rand(31), rand(6), 1)
}

function laundry(c, rand) {
  const tiles = ['#30414b', '#35474f', '#2b404a', '#30454b']
  for (let y = 0; y < 520; y += 16) for (let x = 0; x < 800; x += 24) {
    box(c, tiles[rand(4)], x, y, 23, 15)
    box(c, '#8fbfae35', x, y, 23, 1)
    if (!rand(5)) box(c, '#1f343ed9', x + rand(19), y + rand(14), 2 + rand(4), 1)
    if (!(x % 96) && !(y % 64)) {
      box(c, '#142a34', x - 2, y - 3, 3, 5)
      box(c, '#142a34', x - 3, y - 2, 5, 3)
    }
  }
  for (const x of [48, 747]) box(c, '#132637af', x, 0, 5, 520)
  for (const y of [48, 472]) box(c, '#132637af', 48, y, 704, 6)
  // Weak light from the glass frontage falls across the vinyl.
  for (let i = 0; i < 3; i++) {
    for (let y = 0; y < 178; y++) {
      box(c, y % 31 === 0 ? '#0a162827' : '#edb47320', 496 + i * 60 - y * .41, 49 + y, 53, 1)
    }
  }
  glow(c, '#f1a461', 583, 159, 168, 215, .33)
  for (const x of [170, 403]) {
    glow(c, '#75ebd7', x, 132, 150, 180, .18)
    wet(c, rand, x, 151, 79, '#87d5ca')
    drain(c, x - 14, 222)
  }
  // A linen mat and a cable running from the folding counter to the radio.
  box(c, '#122b32', 346, 279, 108, 52)
  box(c, '#315457', 348, 281, 104, 48)
  for (let y = 285; y < 326; y += 3) box(c, '#172d38', 352, y, 96, 2)
  for (let i = 0; i < 117; i++) {
    const x = 401 + i, y = 177 + i * .58 + 9 * Math.sin(i * .12)
    box(c, '#101b26', x, y, 2, 3)
    box(c, '#474853', x, y, 1, 1)
  }
  for (let i = 0; i < 12; i++) {
    const x = 264 + rand(60), y = 304 + rand(24)
    box(c, '#182434', x, y, 8, 5)
    box(c, rand(2) ? '#8f988b' : '#877f6a', x, y, 7, 4)
    box(c, '#394352', x + 1, y + 1, 5, 1)
  }
}

// One world-locked texture per active district, sized to the authored street grid.
export function pavement(id) {
  const c = surface(800, id === 'laundry' ? 520 : 400), rand = seed(id.charCodeAt(0) * 271)
  if (id === 'laundry') {
    box(c, '#192735', 0, 0, 800, 520)
    laundry(c, rand)
  } else {
    const tone = id === 'radio' ? '#202333' : id === 'block' ? '#1c2d34' : '#1c2b39'
    box(c, tone, 0, 0, 800, 400)
    for (let i = 0; i < 1800; i++) {
      box(c, rand(2) ? '#090d180f' : '#6486970f', rand(800), rand(400), 2 + rand(48), 1 + rand(8))
    }
    // Old tar seams and pits under the water.
    for (let i = 0; i < 26; i++) {
      let x = rand(800), y = rand(400)
      for (let j = 0; j < 18; j++) {
        box(c, '#0f1a24af', x, y, 4, 1)
        if (!rand(4)) box(c, '#5e87945e', x, y + 1, 3, 1)
        x += rand(5) - 1
        y += rand(3)
      }
    }
    for (let i = 0; i < 24; i++) {
      const x = 44 + rand(712), y = 16 + rand(368), w = 13 + rand(34)
      for (let j = -8; j <= 8; j++) {
        const r = Math.floor(w * (1 - Math.abs(j / 9))) + rand(8)
        box(c, j === 7 ? '#48667999' : '#142332cd', x - r, y + j, r * 2 + rand(10), 1)
        if (!rand(3)) box(c, '#52839473', x - r + rand(r), y + j, rand(r), 1)
      }
    }
    road(c, id, rand)
  }
  for (let i = 0; i < 2580; i++) {
    box(c, rand(3) ? '#869cad20' : '#06121960', rand(800), rand(c.canvas.height), 1 + rand(3), 1)
  }
  return c.canvas
}

function fan(c, x, y, w, h) {
  box(c, '#0b141f99', x + 4, y + 5, w, h + 5)
  box(c, ink, x - 1, y - 1, w + 2, h + 8)
  box(c, '#252f3a', x, y + h, w, 6)
  box(c, '#52606a', x, y, w, h)
  box(c, '#8b9695', x, y, w, 1)
  for (let i = 0; i < 4; i++) box(c, '#152632', x + 3, y + 3 + i * 3, w - 6, 2)
  for (let i = 4; i < w - 2; i += 6) box(c, '#65727a', x + i, y + 2, 1, h - 3)
  box(c, '#9e7363', x + w - 8, y + h + 1, 4, 2)
}

function roof(c, w, h, rand) {
  box(c, '#101924', 0, 0, w, h)
  box(c, '#25303c', 3, 3, w - 6, h - 6)
  box(c, '#4c5e68', 0, 0, w, 2)
  box(c, '#354d5c', 0, 2, 3, h - 4)
  box(c, '#111b28', 4, 4, w - 8, 5)
  for (let x = 6; x < w - 6; x += 22) {
    box(c, '#10182575', x, 8, 1, h - 12)
    box(c, '#61758238', x + 1, 8, 1, h - 12)
  }
  for (let y = 22; y < h - 6; y += 31) box(c, '#0d19245b', 4, y, w - 8, 1)
  for (let i = 0; i < w * h / 185; i++) {
    box(c, rand(2) ? '#83afbd18' : '#0e192554', 6 + rand(w - 23), 9 + rand(h - 15), rand(14), 1 + rand(3))
  }
  if (w < 76 || h < 41) return
  // Ducts, junction boxes and vents read as rooftops rather than solid rectangles.
  const n = Math.max(1, Math.floor(w / 125))
  for (let i = 0; i < n; i++) {
    const x = Math.floor(i * w / n) + 14 + rand(Math.floor(w / n) - 60)
    const y = 12 + rand(Math.max(1, h - 44))
    box(c, '#0d1a28', x + 9, 6, 6, y)
    box(c, '#455465', x + 9, 5, 4, y)
    box(c, '#667582', x + 9, 5, 1, y)
    fan(c, x, y, 29, 16)
  }
}

// Apartments and the courtyard's low outbuilding share a brick wall and a rain gutter.
function apartments(c, w, h, rand) {
  const rows = h > 120 ? 2 : 1
  const top = h - rows * 43 - 17, cols = Math.max(2, Math.floor((w - 20) / 38))
  roof(c, w, top, rand)
  box(c, ink, 0, top, w, h - top)
  box(c, '#43353b', 2, top + 4, w - 4, h - top - 9)
  for (let y = top + 7; y < h - 8; y += 5) {
    for (let x = 4 + ((y - top) % 10 < 5 ? 5 : 0); x < w - 12; x += 11)
      box(c, rand(4) ? '#553f41' : '#624c49', x, y, 10, 4)
  }
  const lit = rand(cols)
  for (let row = 0; row < rows; row++) {
    const y = top + 13 + row * 43
    for (let i = 0; i < cols; i++) {
      const x = Math.round((w - 20) * (i + .5) / cols) - 3
      const warm = row === rows - 1 ? i === lit || !rand(4) : !rand(3)
      box(c, ink, x - 2, y - 2, 30, 32)
      box(c, warm ? '#b56644' : '#2c4650', x, y, 26, 26)
      box(c, warm ? '#f7b665' : '#46636b', x + 2, y + 2, 22, 19)
      box(c, warm ? '#ffe69c' : '#739295', x + 3, y + 3, 19, 2)
      box(c, '#192831', x + 12, y, 2, 26)
      box(c, '#172833', x, y + 7, 26, 2)
      box(c, '#85908a', x - 3, y + 27, 32, 2)
      if (rand(2)) {
        box(c, '#653d34', x + 15, y + 21, 8, 6)
        box(c, '#386660', x + 14, y + 17, 10, 5)
        box(c, '#62836e', x + 17, y + 14, 4, 5)
      }
      if (warm) {
        glow(c, '#ffab63', x + 13, y + 12, 42, 34, .31)
        if (row === rows - 1) wet(c, rand, x + 13, h + 4, 21, '#ff9a60', 38)
      }
    }
  }
  box(c, '#12262a', 0, top - 1, w, 8)
  box(c, '#587472', 0, top, w, 4)
  box(c, '#9baba0', 0, top, w, 1)
  for (const x of [4, w - 10]) {
    box(c, '#16272d', x, top + 1, 7, h - top - 4)
    box(c, '#526669', x + 1, top + 1, 4, h - top - 7)
    for (let y = top + 7; y < h - 3; y += 23) box(c, '#83908a', x, y, 6, 2)
  }
  // A short line of washing hung across the balcony.
  for (let i = 0; i < w - 14; i++) {
    const t = i / (w - 14), y = top + 6 + Math.round(32 * t * (1 - t))
    box(c, '#09131d', i + 7, y, 1, 1)
    if (i % 58 !== 17 || i + 22 > w - 14) continue
    const color = ['#b9847c', '#adb8a3', '#59798d'][rand(3)]
    box(c, color, i + 7, y + 1, 16, 5)
    box(c, color, i + 10, y + 2, 10, 12)
    box(c, '#413a4d60', i + 12, y + 4, 2, 10)
    box(c, '#ceb286', i + 11, y - 1, 2, 3)
  }
}

function station(c, w, h, rand) {
  const front = h - 68
  roof(c, w, front, rand)
  box(c, ink, 0, front - 3, w, 71)
  box(c, '#383647', 3, front + 1, w - 6, 62)
  for (let x = 7; x < w - 4; x += 9) box(c, '#222539', x, front + 2, 2, 59)
  box(c, '#736382', 1, front, w - 2, 2)
  for (let x = 10; x < w - 58; x += 69) {
    box(c, '#121824', x, front + 22, 58, 44)
    if (x % 138 === 10) {
      for (let j = 0; j < 8; j++) {
        box(c, '#454658', x + 2, front + 24 + j * 5, 54, 4)
        box(c, '#68647b', x + 2, front + 24 + j * 5, 54, 1)
      }
    } else {
      for (let column = 0; column < 3; column++) {
        const sx = x + 3 + 18 * column
        box(c, '#5f5e70', sx, front + 24, 16, 40)
        for (let row = 0; row < 5; row++) {
          const sy = front + 25 + row * 8
          box(c, '#232738', sx + 1, sy, 14, 7)
          box(c, '#535972', sx + 2, sy + 2, 6, 2)
          box(c, rand(3) ? '#af6988' : '#fbb370', sx + 11, sy + 2, 2, 2)
        }
      }
    }
    box(c, '#1b2131', x, front + 7, 58, 13)
    box(c, '#d985af', x + 3, front + 10, 52, 6)
    for (let i = 0; i < 4; i++) box(c, '#673955', x + 8 + i * 13, front + 9, 2, 9)
    glow(c, '#dc76d0', x + 28, front + 14, 44, 21, .23)
  }
  // Braced aerials are part of the static texture, not animated geometry.
  for (let x = 32; x < w - 12; x += 180) {
    for (let y = 0; y < 54; y++) {
      const span = 2 + Math.floor(y / 5), py = front - 56 + y
      box(c, ink, x - span - 1, py, 4, 1)
      box(c, ink, x + span - 1, py, 4, 1)
      box(c, '#a090ab', x - span, py, 1, 1)
      box(c, '#746990', x + span, py, 1, 1)
      box(c, '#776186', x + Math.round(Math.sin(y * Math.PI / 12) * span), py, 2, 1)
      if (!(y % 12)) box(c, '#b27789', x - span, py, 2 * span + 2, 2)
    }
    box(c, '#8899ae', x - 11, front - 39, 23, 2)
    box(c, '#8899ae', x - 9, front - 45, 19, 2)
    box(c, '#ff706e', x - 2, front - 58, 6, 4)
    glow(c, '#ff5777', x, front - 57, 15, 15, .55)
  }
  box(c, '#110f20', w - 73, front - 7, 64, 21)
  box(c, '#b56ab0', w - 70, front - 5, 58, 1)
  c.font = 'bold 11px monospace'
  c.fillStyle = '#f8b3f1'
  c.fillText('87.9 FM', w - 65, front + 9)
  wet(c, rand, w - 40, h + 2, 34, '#d478c7')
}

function storefront(c, w, h, rand, atlas) {
  const count = Math.max(1, Math.round(w / 150))
  const frontHeight = Math.min(h, Math.max(52, Math.min(128, Math.round(w / count * .77))))
  const top = h - frontHeight
  if (top > 7) roof(c, w, top + 12, rand)
  box(c, '#101924', 3, top + 5, w - 6, frontHeight - 5)
  const lit = rand(count + 1)
  for (let i = 0; i < count; i++) {
    const x = Math.round(w * i / count), width = Math.round(w * (i + 1) / count) - x
    const active = i === lit, accent = active ? neon[1] : neon[rand(3) === 0 ? 2 : 0]
    if (atlas) {
      c.drawImage(atlas, ...crops[+active], x, top, width, frontHeight)
    } else {
      box(c, '#334756', x + 2, top + 3, width - 4, frontHeight - 4)
      box(c, ink, x + 7, top + frontHeight * .38, width - 14, frontHeight * .62)
      for (let j = 6; j < frontHeight * .6; j += 5)
        box(c, active ? '#99694c' : '#304453', x + 9, h - j, width - 18, 4)
      for (let j = 6; j < width - 13; j += 10)
        box(c, j % 20 === 6 ? '#693849' : '#426066', x + j, top + frontHeight * .32, 10, 10)
    }
    // Small neon room numbers; use only Latin type that is available offline.
    if (width > 90 && (!i || !rand(3))) {
      const sy = top + Math.round(frontHeight * .32), sx = x + 8
      box(c, '#070f19', sx - 2, sy - 1, 40, 15)
      box(c, '#22313d', sx, sy, 36, 12)
      box(c, accent, sx + 1, sy + 1, 2, 10)
      box(c, accent, sx + 5, sy + 10, 29, 1)
      c.fillStyle = accent
      c.font = 'bold 8px monospace'
      c.fillText(active ? '24 H' : 'N.' + (10 + rand(80)), sx + 7, sy + 8)
      glow(c, accent, sx + 17, sy + 6, 43, 27, .22)
    }
    const lx = x + width * .5
    glow(c, accent, lx, h - frontHeight * .43, width * .56, frontHeight * .6, active ? .21 : .11)
    wet(c, rand, active ? lx : x + width * .32, h + 3, active ? width * .63 : 27, accent, active ? 69 : 35)
    box(c, '#101922', x + 3, h - 1, width - 6, 2)
  }
  if (w > 120 && top > 14) {
    // A cable sagging between two insulators, fixed to this facade.
    const y = top - 9
    for (let i = 0; i < w - 12; i++) {
      const t = i / (w - 12)
      box(c, '#050f1b', i + 6, y + 55 * t * (1 - t), 1, 2)
    }
    for (const x of [5, w - 8]) {
      box(c, ink, x, y - 7, 3, 28)
      box(c, '#537384', x, y - 5, 4, 2)
    }
  }
}

function vehicle(c, w, h, bus, atlas, rand) {
  if (atlas && w > h * .9) c.drawImage(atlas, ...crops[bus ? 2 : 3], 0, 0, w, h)
  else {
    const color = bus ? '#32585c' : '#523c56'
    box(c, ink, 0, 4, w, h - 8)
    box(c, color, 2, 1, w - 4, h - 7)
    box(c, '#5b6970', 5, 0, w - 10, 2)
    box(c, '#101b29', 4, h * .2, w - 8, h * .38)
    for (let i = 18; i < w - 10; i += 21) box(c, color, i, 1, 3, h - 6)
    for (const x of [w * .16, w * .74]) box(c, '#09111d', x, h - 11, 12, 11)
    box(c, '#ffae75', 2, h * .68, 4, 3)
  }
  if (bus || !rand(4)) {
    glow(c, '#ffa469', 4, h * .81, 25, 18, .37)
    wet(c, rand, 5, h, 18, '#f6925c', 30)
  }
}

function fence(c, w, h, z) {
  const vertical = w < h
  const n = vertical ? h - z : w
  box(c, '#0b1524ad', 1, z, w - 2, h - z)
  for (let i = 0; i < n; i += 5) {
    const x = vertical ? 2 : i, y = vertical ? i : h - z
    box(c, ink, x, y, 3, z)
    box(c, i % 30 ? '#465766' : '#8b6963', x, y, 1, z - 1)
    if (i % 30 === 0) box(c, '#9a9f95', x, y - 1, 3, 2)
  }
  for (const y of [2, z - 5]) {
    box(c, '#192937', 0, vertical ? y : h - z + y, vertical ? 5 : w, vertical ? n : 3)
    box(c, '#516879', 0, vertical ? y : h - z + y, vertical ? 1 : w, vertical ? n : 1)
  }
}

function machine(c, x, y, width, height, rand) {
  const cx = x + Math.floor(width * .46), cy = y + height - 15
  box(c, ink, x, y, width, height)
  box(c, '#64838a', x + 2, y + 1, width - 4, height - 4)
  box(c, '#809d9b', x + 2, y + 1, width - 4, height - 34)
  box(c, '#b5c9b3', x + 2, y + height - 33, width - 4, 2)
  box(c, '#2d4351', x + 3, y + height - 30, width - 6, 5)
  box(c, '#9ceac9', x + width - 10, y + height - 29, 5, 2)
  box(c, '#e4aa78', x + 5, y + height - 29, 7, 2)
  for (const [r, color] of [[11, '#a7b9b1'], [9, '#263b48'], [7, '#102537']]) {
    for (let j = -r; j < r; j++) {
      const radius = Math.round(Math.sqrt(r * r - j * j))
      box(c, color, cx - radius, cy + j, 2 * radius, 1)
    }
  }
  box(c, '#748b9a', cx - 5, cy - 4, 4, 2)
  box(c, rand(2) ? '#426785' : '#75486a', cx - 4, cy + 3, 9, 2)
  box(c, '#0d2032', cx + 10, cy - 3, 3, 6)
  wet(c, rand, cx, y + height + 1, width * .53, '#7cdbd5', 24)
}

function furniture(c, kind, w, h, z, rand) {
  if (kind === 'washer') {
    const n = Math.max(1, Math.round(w / 46))
    for (let i = 0; i < n; i++) machine(c, Math.floor(i * w / n), 0, Math.floor(w / n), h, rand)
    return
  }
  const wood = kind === 'crate' || kind === 'desk'
  box(c, '#0e1520', 0, 0, w, h)
  box(c, wood ? '#563e39' : '#293945', 2, 3, w - 4, h - 5)
  box(c, wood ? '#785848' : '#405562', 1, 1, w - 2, h - z - 1)
  box(c, wood ? '#a7795a' : '#738b8c', 1, h - z, w - 2, 2)
  if (kind === 'crate') {
    for (let i = 4; i < h - z; i += 7) box(c, '#553932', 2, i, w - 4, 1)
    for (const x of [4, w - 10]) {
      box(c, '#3e302b', x, 2, 6, h - 4)
      box(c, '#907254', x + 1, 2, 4, h - z)
      box(c, '#a79376', x + 2, 3, 2, 2)
    }
    box(c, '#c7ac75', w * .45, h * .41, 8, 6)
    box(c, '#433732', w * .45 + 1, h * .41 + 2, 5, 1)
  } else {
    for (let y = 6; y < h - z; y += 16) {
      for (let x = 5; x < w - 11; x += 11) {
        if (rand(3)) box(c, ['#ab916b', '#7d5758', '#799697'][rand(3)], x, y, 4 + rand(6), 4 + rand(4))
      }
      box(c, '#101f2b', 2, y + 9, w - 4, 2)
    }
    if (kind === 'desk' && w > 46) {
      box(c, ink, w - 36, 5, 30, 16)
      box(c, '#3b776f', w - 33, 7, 24, 10)
      box(c, '#a2efc5', w - 31, 9, 16, 1)
      box(c, '#a2efc5', w - 31, 12, 11, 1)
      glow(c, '#6beec4', w - 24, 17, 35, 29, .21)
    }
  }
}

export function wallSprite(wall, map, atlas) {
  const { width: w, depth, rise: z, kind, index } = wall
  const h = z + depth, rand = seed((index + 13) * 57119 + wall.x * 19 + wall.y * 13)
  const c = surface(w + 48, h + 100)
  c.translate(24, 16)
  if (kind === 'building' && map.id !== 'laundry') {
    box(c, '#0c1622', -10, z - 8, w + 20, depth + 19)
    box(c, '#394753', -9, z - 7, w + 18, depth + 16)
    for (let j = 0; j < w; j += 19) box(c, '#1f2e3a', j, h, 1, 9)
    for (let j = z; j < h; j += 16) box(c, '#1f2e3a', -9, j, w + 18, 1)
    box(c, '#5e6e75', -9, h + 8, w + 18, 1)
  }
  box(c, '#02091255', 6, z + 6, w + 3, depth + 2)
  box(c, '#040a1399', -1, z + 2, w + 4, depth + 1)
  if (kind === 'building') {
    if (map.id === 'laundry' || w < 72 || depth < 32) {
      box(c, ink, 0, 0, w, h)
      box(c, '#233540', 2, 1, w - 4, h - 6)
      box(c, '#3a4c54', 2, 1, w - 4, 3)
      if (w > 100) {
        for (let j = 7; j < w - 45; j += 54) {
          box(c, '#10202c', j, 6, 49, h - 17)
          box(c, '#254451', j + 3, 8, 43, h - 22)
          box(c, '#51737b', j + 4, 8, 1, h - 22)
          box(c, '#182d38', j + 24, 8, 3, h - 22)
          box(c, '#111e28', j + 2, h * .48, 45, 2)
          if (!rand(3)) box(c, '#bd8062', j + 8, h * .56, 10, 2)
        }
        box(c, '#699a9a', 0, h - 11, w, 2)
      }
    } else if (map.id === 'block') apartments(c, w, h, rand)
    else if (map.id === 'radio') station(c, w, h, rand)
    else storefront(c, w, h, rand, atlas)
  } else if (kind === 'bus' && map.id === 'block') apartments(c, w, h, rand)
  else if (kind === 'car' || kind === 'bus') vehicle(c, w, h, kind === 'bus', atlas, rand)
  else if (kind === 'fence') fence(c, w, h, z)
  else furniture(c, kind, w, h, z, rand)
  return c.canvas
}
