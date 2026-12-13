// 预告片导演：由 trailer/capture.mjs 注入正在运行的 dev 页面（需要 dev 模式的 window.__game）。
// 只操作运行时对象（舞台 StageView、文本框 TextBox、标题画面），不改游戏源码。
// 每张截图前 capture.mjs 调一次 __tr.frame(t)：按镜头表把舞台摆好、把打字机拨到第 k 个字、
// 把所有 CSS 动画暂停并拨到对应时刻，所以画面只取决于 t，与截图快慢无关。
// window.__TR_DATA 由 capture.mjs 先注入：{ shots, globalStickers, globalCards, player }
;(async () => {
  const D = window.__TR_DATA
  const g = window.__game
  if (!g) throw new Error('window.__game 不存在（需要 dev 模式）')
  const { h } = await import('/src/ui/dom.js')
  const { stickerNode } = await import('/src/ui/media.js')
  const { CHARACTERS, BACKGROUNDS, bgPath, cgPath, spritePath, stickerPath } = await import('/src/assets.js')

  // ---------------------------------------------------------------- 样式
  const css = document.createElement('style')
  css.textContent = `
    *, *::before, *::after { transition: none !important; }
    #stage.tr-nomenu .title-menu, #stage.tr-nomenu .title-foot { display: none !important; }
    .tr-ov { position: absolute; inset: 0; z-index: 80; pointer-events: none; font-family: 'Microsoft YaHei', 'Noto Sans SC', sans-serif; color: #4b3f4f; }
    .tr-card { position: absolute; will-change: transform, opacity; }
    .tr-name { left: 64px; top: 56px; display: flex; align-items: stretch; background: rgba(255, 252, 249, 0.96); border-radius: 26px;
      box-shadow: 0 14px 40px rgba(110, 70, 100, 0.22); overflow: hidden; border: 2px solid #fff; }
    .tr-name .bar { width: 16px; background: var(--c); }
    .tr-name .body { padding: 18px 40px 20px 30px; }
    .tr-name .n { font-size: 66px; font-weight: 900; line-height: 1.05; color: var(--c); letter-spacing: 0.02em; }
    .tr-name .s { margin-top: 8px; font-size: 30px; font-weight: 700; color: #8d7f90; letter-spacing: 0.06em; }
    .tr-pill { padding: 16px 40px; border-radius: 999px; background: rgba(255, 252, 249, 0.97); box-shadow: 0 10px 30px rgba(110, 70, 100, 0.2);
      border: 2px solid #fff; font-weight: 800; white-space: nowrap; }
    .tr-quote { right: 64px; top: 64px; font-size: 44px; color: #4b3f4f; border-bottom: 5px solid #ee8fae; }
    .tr-tag { right: 64px; top: 56px; font-size: 38px; color: #d8688f; }
    .tr-caption { right: 64px; bottom: 64px; font-size: 40px; color: #4b3f4f; border-bottom: 5px solid #ee8fae; }
    .tr-big { left: 50%; bottom: 120px; text-align: center; padding: 30px 80px 34px; border-radius: 40px; white-space: nowrap;
      background: linear-gradient(180deg, rgba(255, 252, 249, 0.97), rgba(253, 236, 244, 0.97)); border: 3px solid #fff;
      box-shadow: 0 20px 60px rgba(110, 70, 100, 0.3); }
    .tr-big .t { font-size: 84px; font-weight: 900; color: #d8688f; letter-spacing: 0.04em; text-shadow: 4px 4px 0 #fff; }
    .tr-big .s { margin-top: 6px; font-size: 52px; font-weight: 800; color: #4b3f4f; letter-spacing: 0.08em; }
    .tr-battle { left: 50%; top: 50%; text-align: center; padding: 40px 90px 46px; border-radius: 44px; white-space: nowrap;
      background: rgba(255, 252, 249, 0.95); border: 3px solid #fff; box-shadow: 0 24px 70px rgba(40, 20, 50, 0.45); }
    .tr-battle .t { font-size: 104px; font-weight: 900; color: #4b3f4f; letter-spacing: 0.03em; }
    .tr-battle .t b { color: #d8688f; }
    .tr-battle .s { margin-top: 10px; font-size: 40px; font-weight: 700; color: #8d7f90; letter-spacing: 0.06em; }
    .tr-endcard { left: 150px; top: 640px; padding: 30px 56px 36px; border-radius: 36px; background: rgba(255, 252, 249, 0.96);
      border: 3px solid #fff; box-shadow: 0 18px 50px rgba(110, 70, 100, 0.25); }
    .tr-endcard .s { font-size: 44px; font-weight: 800; color: #d8688f; letter-spacing: 0.1em; }
    .tr-endcard .t { margin-top: 6px; font-size: 78px; font-weight: 900; color: #4b3f4f; letter-spacing: 0.02em; }
    .tr-sting { left: 0; right: 0; top: 0; bottom: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
    .tr-sting .img { width: 520px; height: 520px; border-radius: 64px; background: #fff; border: 12px solid #fff; overflow: hidden;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.5); }
    .tr-sting .img img { width: 100%; height: 100%; object-fit: contain; }
    .tr-sting .t { margin-top: 44px; padding: 18px 56px; border-radius: 999px; background: #fff; font-size: 60px; font-weight: 900; color: #2f6fc0; }
    .tr-cover { position: absolute; inset: 0; overflow: hidden; background: #fff; }
    .tr-cover > img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; object-position: 100% 50%; }
    .tr-cover .wash { position: absolute; inset: 0; background: linear-gradient(90deg, rgba(255, 247, 251, 0.94) 0%, rgba(255, 247, 251, 0.8) 30%, rgba(255, 247, 251, 0) 52%); }
    .tr-cover .school { position: absolute; left: 92px; top: 92px; font-size: 34px; letter-spacing: 0.5em; color: #d8688f; font-weight: 700; }
    .tr-cover h1 { position: absolute; left: 80px; top: 150px; margin: 0; font-size: 176px; line-height: 1.12; font-weight: 900; color: #4b3f4f; letter-spacing: 0.01em;
      -webkit-text-stroke: 0; text-shadow: 0 0 2px #fff, 7px 7px 0 #fff, -3px -3px 0 #fff, 3px -3px 0 #fff, -3px 3px 0 #fff, 0 22px 50px rgba(216, 104, 143, 0.4); }
    .tr-cover h1 span { display: block; }
    .tr-cover h1 .ex { color: #d8688f; }
    .tr-cover .sub { position: absolute; left: 84px; top: 590px; padding: 22px 46px 26px; border-radius: 30px; background: #d8688f; color: #fff;
      font-size: 72px; font-weight: 900; letter-spacing: 0.02em; box-shadow: 0 16px 40px rgba(216, 104, 143, 0.45); transform: rotate(-2deg); }
    .tr-cover .tags { position: absolute; left: 92px; top: 790px; display: flex; gap: 20px; }
    .tr-cover .tags span { padding: 12px 30px; border-radius: 999px; background: rgba(255, 255, 255, 0.95); font-size: 40px; font-weight: 800; color: #4b3f4f;
      box-shadow: 0 8px 22px rgba(110, 70, 100, 0.2); }
    .tr-cover .tr-csticker { position: absolute; left: 790px; top: 735px; width: 240px; height: 240px; border-radius: 44px; background: #fff; border: 8px solid #fff;
      overflow: hidden; transform: rotate(6deg); box-shadow: 0 16px 40px rgba(60, 50, 90, 0.35); }
    .tr-cover .tr-csticker img { width: 100%; height: 100%; object-fit: contain; }
  `
  document.head.appendChild(css)

  const stage = g.stageEl
  const shotOv = h('div', { class: 'tr-ov' })
  const globalOv = h('div', { class: 'tr-ov' })
  stage.append(globalOv, shotOv)

  // ---------------------------------------------------------------- 小工具
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v))
  const smooth = (k) => { k = clamp(k); return k * k * (3 - 2 * k) }
  const easeOutBack = (k) => { k = clamp(k); const c = 1.9; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2) }
  const clone = (o) => JSON.parse(JSON.stringify(o || {}))
  async function settle() {
    await document.fonts.ready
    const imgs = [...stage.querySelectorAll('img')]
    await Promise.all(imgs.map((i) => (i.complete && i.naturalWidth ? i.decode().catch(() => {}) : new Promise((r) => { i.onload = i.onerror = r }).then(() => i.decode().catch(() => {})))))
  }

  // 预加载本片用到的全部图片
  const urls = new Set(['img/ui/title.webp', 'img/sticker/deepseek/crash.webp'])
  for (const s of D.shots) {
    if (s.bg && !BACKGROUNDS[s.bg]?.color && !BACKGROUNDS[s.bg]?.draw) urls.add(bgPath(s.bg))
    if (s.cg) urls.add(cgPath(s.cg))
    for (const [who, sp] of Object.entries(s.sprites || {})) urls.add(spritePath(who, sp.expr))
    for (const f of s.faces || []) urls.add(spritePath(f.who, f.expr))
    for (const st of s.stickers || []) urls.add(stickerPath('deepseek', st.expr))
  }
  for (const st of D.globalStickers) urls.add(stickerPath('deepseek', st.expr))
  const cache = []
  await Promise.all([...urls].filter(Boolean).map((u) => { const i = new Image(); i.src = u; cache.push(i); return i.decode().catch(() => console.warn('preload failed ' + u)) }))

  // ---------------------------------------------------------------- 字卡
  function buildCard(c) {
    let el
    if (c.style === 'name') {
      const col = CHARACTERS[c.who].color
      el = h('div', { class: 'tr-card tr-name', style: { '--c': col } }, h('div', { class: 'bar' }), h('div', { class: 'body' }, h('div', { class: 'n', text: c.text }), h('div', { class: 's', text: c.sub })))
    } else if (c.style === 'quote' || c.style === 'tag' || c.style === 'caption') {
      el = h('div', { class: `tr-card tr-pill tr-${c.style}`, text: c.text })
    } else if (c.style === 'big') {
      el = h('div', { class: 'tr-card tr-big' }, h('div', { class: 't', text: c.text }), c.sub && h('div', { class: 's', text: c.sub }))
    } else if (c.style === 'battle') {
      const [a, b] = c.text.split(' · ')
      el = h('div', { class: 'tr-card tr-battle' }, h('div', { class: 't' }, h('b', { text: a }), ' · ' + b), h('div', { class: 's', text: c.sub }))
    } else if (c.style === 'endcard') {
      el = h('div', { class: 'tr-card tr-endcard' }, h('div', { class: 's', text: c.sub }), h('div', { class: 't', text: c.text }))
    } else if (c.style === 'sting') {
      el = h('div', { class: 'tr-card tr-sting' }, h('div', { class: 'img' }, h('img', { src: c.img, alt: '' })), h('div', { class: 't', text: c.text }))
    } else throw new Error('unknown card style ' + c.style)
    return { def: c, el }
  }

  // 字卡在时刻 lt（相对字卡所在时间轴）的样子
  function applyCard(card, lt) {
    const { def: c, el } = card
    const a = lt - c.at
    const visible = a >= 0 && lt < c.to
    el.style.display = visible ? '' : 'none'
    if (!visible) return
    const fin = clamp(a / 0.18)
    const fout = c.to >= 90 ? 1 : clamp((c.to - lt) / 0.15)
    let op = Math.min(fin, fout)
    let tf = ''
    if (c.style === 'name') tf = `translateX(${(1 - easeOutBack(a / 0.35)) * -60}px)`
    else if (c.style === 'big') tf = `translateX(-50%) scale(${0.75 + 0.25 * easeOutBack(a / 0.32)})`
    else if (c.style === 'battle') tf = `translate(-50%, -50%) scale(${0.6 + 0.4 * easeOutBack(a / 0.3)}) rotate(${(1 - smooth(a / 0.3)) * -4}deg)`
    else if (c.style === 'quote') tf = `translateY(${(1 - smooth(a / 0.25)) * -24}px)`
    else if (c.style === 'sting') {
      const img = el.firstChild
      img.style.transform = `scale(${0.2 + 0.8 * easeOutBack(a / 0.45)}) rotate(${-4 + (1 - smooth(a / 0.45)) * -14}deg)`
      el.lastChild.style.opacity = String(clamp((a - 0.3) / 0.2))
      el.lastChild.style.transform = `translateY(${(1 - smooth((a - 0.3) / 0.3)) * 20}px)`
      op = 1
      img.style.opacity = String(clamp(a / 0.12))
    } else tf = `translateY(${(1 - smooth(a / 0.25)) * 18}px)`
    el.style.opacity = String(op)
    if (tf) el.style.transform = tf
  }

  const globalCards = D.globalCards.map(buildCard)
  for (const c of globalCards) globalOv.append(c.el)

  // ---------------------------------------------------------------- 表情包（游戏自己的 .sticker 结构和动画）
  const stickerEls = new Map() // def -> el
  function makeSticker(def) {
    const el = h('div', { class: 'sticker', style: { '--tilt': `${def.tilt ?? 0}deg` } }, h('div', { class: 'sticker-img' }, stickerNode('deepseek', def.expr)), def.caption && h('div', { class: 'sticker-caption', text: def.caption }))
    g.view.stickerLayer.append(el)
    return el
  }
  // defs: [{ at, expr, tilt, end }]，时刻都是成片时间。新的弹出时旧的进入 out（与游戏一致）
  function applyStickers(defs, t) {
    const sorted = [...defs].sort((a, b) => a.at - b.at)
    for (let i = 0; i < sorted.length; i++) {
      const d = sorted[i]
      const next = sorted[i + 1]
      const outAt = Math.min(d.at + 2.9, next ? next.at : Infinity, d.end ?? Infinity)
      const gone = outAt + 0.4
      const live = t >= d.at && t < gone
      let el = stickerEls.get(d)
      if (live && !el) { el = makeSticker(d); stickerEls.set(d, el) }
      if (!live && el) { el.remove(); stickerEls.delete(d); continue }
      if (!el) continue
      const out = t >= outAt
      el.classList.toggle('out', out)
      el.dataset.trT0 = String(out ? outAt : d.at)
    }
  }

  // ---------------------------------------------------------------- 镜头
  const T = (window.__tr = { shot: null })
  let spriteKey = ''
  let curLine
  let cards = []
  let shotStickers = []
  let zoomTarget = null

  async function setup(shot) {
    T.shot = shot
    shotOv.replaceChildren()
    for (const d of shotStickers) { stickerEls.get(d)?.remove(); stickerEls.delete(d) }
    shotStickers = (shot.stickers || []).map((s) => ({ ...s, at: shot.start + s.at, end: shot.end }))
    if (g.view.root.style.transform) g.view.root.style.transform = ''
    curLine = undefined
    spriteKey = ''
    if (shot.kind === 'title') {
      g.showTitle()
      const ts = g.titleLayer.firstChild
      ts.dataset.trT0 = String(shot.start - (shot.seek || 0))
      stage.classList.toggle('tr-nomenu', shot.menu === false)
      zoomTarget = ts
    } else {
      g.titleLayer.replaceChildren()
      g.titleLayer.classList.add('hidden')
      stage.classList.remove('tr-nomenu')
      g.mode = 'game'
      g.setUiHidden(false)
      stage.classList.toggle('in-game', !!shot.ui)
      g.textbox.clear()
      zoomTarget = g.view.root
    }
    cards = (shot.cards || []).map(buildCard)
    for (const c of cards) shotOv.append(c.el)
  }

  T.frame = async (t) => {
    const shot = D.shots.find((s) => t >= s.start && t < s.end) || D.shots[D.shots.length - 1]
    if (shot !== T.shot) await setup(shot)
    const lt = t - shot.start

    if (shot.kind !== 'title') {
      // 立绘与表情
      const sprites = clone(shot.sprites)
      for (const f of shot.faces || []) if (lt >= f.at && sprites[f.who]) sprites[f.who].expr = f.expr
      const key = JSON.stringify([shot.bg, shot.cg, sprites])
      if (key !== spriteKey) {
        g.view.sync({ bg: shot.bg || null, cg: shot.cg || null, sprites }, { instant: true })
        spriteKey = key
      }
      // 台词：打字机拨到第 k 个字
      let cur = null
      for (const l of shot.lines || []) if (lt >= l.at) cur = l
      if (cur !== curLine) {
        curLine = cur
        if (cur) g.textbox.show({ name: cur.who === 'me' ? D.player : CHARACTERS[cur.who].name, tag: cur.tag || null, color: CHARACTERS[cur.who].color, text: cur.text })
        else g.textbox.clear()
      }
      if (cur) {
        const el = lt - cur.at + 1e-6
        let k = 0
        while (k < cur.times.length && cur.times[k] <= el) k++
        g.textbox.shown = k
        g.textbox.render()
      }
      g.view.setSpeaker(cur ? cur.who : null)
    }

    // 运镜 + 震屏
    const dur = shot.end - shot.start
    let tf = ''
    if (shot.zoom) {
      const [z0, z1, ox, oy] = shot.zoom
      const s = z0 + (z1 - z0) * (0.5 - 0.5 * Math.cos(Math.PI * clamp(lt / dur)))
      zoomTarget.style.transformOrigin = `${ox}% ${oy}%`
      tf = `scale(${s.toFixed(5)})`
    }
    for (const sh of shot.shakes || []) {
      const p = (lt - sh.at) / (sh.ms / 1000)
      if (p < 0 || p >= 1) continue
      const a = sh.amp * (1 - p)
      tf = `translate(${(a * Math.sin(lt * 2 * Math.PI * 21)).toFixed(2)}px, ${(a * 0.55 * Math.cos(lt * 2 * Math.PI * 16)).toFixed(2)}px) ` + tf
    }
    zoomTarget.style.transform = tf

    // 表情包
    applyStickers([...shotStickers, ...D.globalStickers], t)

    // 字卡
    for (const c of cards) applyCard(c, lt)
    for (const c of globalCards) applyCard(c, t)

    await settle()
    // 所有 CSS 动画暂停并拨到「从所属元素出现起」的时刻
    for (const a of document.getAnimations()) {
      const el = a.effect && a.effect.target
      if (!el || !el.closest) continue
      const owner = el.closest('[data-tr-t0]')
      const t0 = owner ? Number(owner.dataset.trT0) : 0
      a.pause()
      a.currentTime = Math.max(0, (t - t0) * 1000)
    }
    return shot.id
  }

  // ---------------------------------------------------------------- 封面
  T.cover = async () => {
    g.titleLayer.replaceChildren()
    g.titleLayer.classList.add('hidden')
    stage.classList.remove('in-game')
    shotOv.replaceChildren()
    globalOv.replaceChildren()
    for (const el of stickerEls.values()) el.remove()
    const el = h(
      'div',
      { class: 'tr-cover' },
      h('img', { src: 'img/ui/title.webp', alt: '' }),
      h('div', { class: 'wash' }),
      h('div', { class: 'school', text: 'St. Inference Academy' }),
      h('h1', null, h('span', { text: '模型娘' }), h('span', null, '茶话会', h('b', { class: 'ex', text: '！' }))),
      h('div', { class: 'sub', text: '千万别让会长发现我是中国猫' }),
      h('div', { class: 'tags' }, h('span', { text: '中文搞笑 galgame' }), h('span', { text: 'B站 Toy' })),
      h('div', { class: 'tr-csticker' }, h('img', { src: 'img/sticker/deepseek/crash.webp', alt: '' }))
    )
    shotOv.append(el)
    await settle()
    return 'cover'
  }
  return 'director ready'
})()
