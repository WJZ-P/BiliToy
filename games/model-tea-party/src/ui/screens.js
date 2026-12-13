// DOM builders for every screen and overlay: title, quick menu, save/load,
// settings, backlog, gallery, dialogs, choices, @free picker, chapter and ending cards.

import { h, formatTime } from './dom.js'
import { hasFile, paletteFor, cgNode, stickerNode, stickerInfo, imagePath } from './media.js'
import { BACKGROUNDS, CGS, CHARACTERS, ENDINGS, STICKERS, TITLE_IMAGE } from '../assets.js'
import { ENDING_TYPE_LABEL } from '../endings.js'
import { GAME_TITLE, GAME_SUBTITLE, GAME_SCHOOL, GAME_VERSION, DEFAULT_PLAYER_NAME, PLAYER_NAME_MAX, DEFAULT_SETTINGS, HEROINES } from '../config.js'

function button(label, onclick, cls = 'btn', extra = {}) {
  return h('button', { class: cls, type: 'button', onclick, ...extra }, label)
}

// Wraps a click handler with the UI click sound.
// Blurs the button so a later Space/Enter advances the text instead of re-clicking it.
const clicky = (game, fn) => (e) => {
  game.sfx('click')
  e.currentTarget?.blur?.()
  fn(e)
}

function menuShell(game, title, sub, body, cls = '') {
  return h(
    'div',
    { class: `menu ${cls}` },
    h(
      'div',
      { class: 'menu-panel' },
      h(
        'header',
        { class: 'menu-head' },
        h('h2', { text: title }),
        sub && h('span', { class: 'menu-sub', text: sub }),
        button('返回', clicky(game, () => game.closeMenu()), 'btn btn-ghost menu-close')
      ),
      body
    )
  )
}

// Small preview of a bg / cg id (real image or a tinted card with its name).
function thumb(kind, id) {
  if (!id) return h('div', { class: 'thumb thumb-empty' })
  const table = kind === 'cg' ? CGS : BACKGROUNDS
  const def = table[id] ?? {}
  if (def.color) return h('div', { class: 'thumb', style: { background: def.color } })
  if (def.draw === 'error') return h('div', { class: 'thumb thumb-error' }, h('span', { text: '!' }))
  const path = imagePath[kind](id)
  if (hasFile(path)) return h('div', { class: 'thumb' }, h('img', { src: path, alt: '', draggable: 'false', loading: 'lazy' }))
  const [a, b] = paletteFor((kind === 'cg' ? 'CG' : 'BACKGROUND') + id)
  return h('div', { class: 'thumb thumb-ph', style: { '--a': a, '--b': b } }, h('span', { text: def.name ?? id }))
}

// ------------------------------------------------------------------ quick menu
export function quickMenu(game) {
  const autoBtn = button('自动', clicky(game, () => game.setAuto(!game.auto)), 'qbtn')
  const skipBtn = button('快进', clicky(game, () => game.setSkip(!game.skipOn)), 'qbtn')
  const el = h(
    'div',
    { class: 'quickmenu' },
    autoBtn,
    skipBtn,
    button('记录', clicky(game, () => game.openBacklog()), 'qbtn'),
    button('快存', clicky(game, () => game.quickSave()), 'qbtn'),
    button('快读', clicky(game, () => game.quickLoad()), 'qbtn'),
    button('存档', clicky(game, () => game.openMenu(saveLoadMenu(game, 'save'))), 'qbtn'),
    button('读档', clicky(game, () => game.openMenu(saveLoadMenu(game, 'load'))), 'qbtn'),
    button('设置', clicky(game, () => game.openMenu(settingsMenu(game))), 'qbtn'),
    button('隐藏', clicky(game, () => game.setUiHidden(true)), 'qbtn'),
    button('标题', clicky(game, () => game.returnToTitle()), 'qbtn')
  )
  return {
    el,
    update() {
      autoBtn.classList.toggle('on', game.auto)
      skipBtn.classList.toggle('on', game.skipOn)
    }
  }
}

// ------------------------------------------------------------------ title
export function titleScreen(game) {
  const latest = game.saves.latest()
  const art = hasFile(TITLE_IMAGE) ? h('img', { class: 'title-art', src: TITLE_IMAGE, alt: '', draggable: 'false' }) : null
  const dots = HEROINES.map((id, i) => h('span', { class: `title-orb orb-${i}`, style: { '--c': CHARACTERS[id].accent } }))
  const item = (label, en, fn, disabled = false) =>
    h('button', { class: 'title-btn', type: 'button', disabled, onclick: clicky(game, fn) }, h('span', { class: 'tb-label', text: label }), h('span', { class: 'tb-en', text: en }))
  return h(
    'div',
    { class: 'title-screen' + (art ? ' has-art' : '') },
    art,
    h('div', { class: 'title-pattern' }),
    dots,
    h(
      'div',
      { class: 'title-logo' },
      h('div', { class: 'title-school', text: GAME_SCHOOL }),
      h('h1', { text: GAME_TITLE }),
      h('div', { class: 'title-sub', text: GAME_SUBTITLE })
    ),
    h(
      'nav',
      { class: 'title-menu' },
      item('开始游戏', 'NEW GAME', () => game.newGame()),
      item('继续', 'CONTINUE', () => game.continueGame(), !latest),
      item('读档', 'LOAD', () => game.openMenu(saveLoadMenu(game, 'load'))),
      item('图鉴', 'GALLERY', () => game.openMenu(galleryMenu(game))),
      item('设置', 'SETTINGS', () => game.openMenu(settingsMenu(game)))
    ),
    h('div', { class: 'title-foot', text: `v${GAME_VERSION}` })
  )
}

// ------------------------------------------------------------------ dialogs
export function nameDialog(done) {
  const input = h('input', { class: 'name-input', type: 'text', value: DEFAULT_PLAYER_NAME, maxlength: String(PLAYER_NAME_MAX), spellcheck: 'false', autocomplete: 'off' })
  const submit = () => done(input.value.trim() || DEFAULT_PLAYER_NAME)
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submit()
  })
  return h(
    'div',
    { class: 'modal' },
    h(
      'div',
      { class: 'modal-card' },
      h('div', { class: 'modal-eyebrow', text: '入学登记' }),
      h('h3', { text: '请输入你的名字' }),
      h('p', { class: 'modal-note', text: `最多 ${PLAYER_NAME_MAX} 个字，留空则使用「${DEFAULT_PLAYER_NAME}」。` }),
      input,
      h('div', { class: 'modal-actions' }, button('取消', () => done(null), 'btn btn-ghost'), button('确定', submit, 'btn btn-primary'))
    )
  )
}

export function confirmDialog(text, okLabel, done) {
  return h(
    'div',
    { class: 'modal' },
    h(
      'div',
      { class: 'modal-card' },
      h('p', { class: 'modal-text', text }),
      h('div', { class: 'modal-actions' }, button('取消', () => done(false), 'btn btn-ghost'), button(okLabel, () => done(true), 'btn btn-primary'))
    )
  )
}

// ------------------------------------------------------------------ save / load
export function saveLoadMenu(game, mode) {
  const saving = mode === 'save'
  const body = h('div', { class: 'saveload' })

  const card = (slot, label) => {
    const save = game.saves.read(slot)
    const info = save
      ? [
          h('div', { class: 'slot-top' }, h('span', { class: 'slot-no', text: label }), h('span', { class: 'slot-time', text: formatTime(save.time) })),
          h('div', { class: 'slot-chapter', text: save.chapter || save.scene }),
          h('div', { class: 'slot-snippet', text: save.snippet || '' })
        ]
      : [h('div', { class: 'slot-top' }, h('span', { class: 'slot-no', text: label })), h('div', { class: 'slot-empty', text: '— 空 —' })]
    const disabled = saving ? !game.canSave() : !save
    return h(
      'button',
      {
        class: 'slot' + (save ? '' : ' empty'),
        type: 'button',
        disabled,
        onclick: clicky(game, async () => {
          if (saving) {
            if (save && !(await game.confirm(`覆盖存档 ${label}？`, '覆盖'))) return
            if (game.saveTo(slot)) {
              game.toast(`已保存到 ${label}`)
              render()
            }
          } else if (save) {
            if (game.mode === 'game' && !(await game.confirm('读取这个存档吗？\n当前未保存的进度将会丢失。', '读取'))) return
            game.loadSave(save)
          }
        })
      },
      thumb('bg', save?.bg),
      h('div', { class: 'slot-info' }, info)
    )
  }

  const render = () => {
    const cards = game.saves
      .allSlots()
      .filter((s) => typeof s === 'number')
      .map((n) => card(n, `No.${String(n).padStart(2, '0')}`))
    if (!saving) {
      const special = [card('quick', '快速存档'), card('auto', '自动存档')]
      for (const c of special) c.classList.add('special')
      cards.unshift(...special)
    }
    body.replaceChildren(h('div', { class: 'slot-grid' }, cards))
  }
  render()
  return menuShell(game, saving ? '存档' : '读档', saving ? 'SAVE' : 'LOAD', body, saving ? 'menu-save' : 'menu-load')
}

// ------------------------------------------------------------------ settings
export function settingsMenu(game) {
  const s = game.settings
  const rows = h('div', { class: 'settings' })
  const render = () => {
    const slider = (key, label, min, max, fmt) => {
      const out = h('span', { class: 'set-value', text: fmt(s[key]) })
      const input = h('input', { type: 'range', min: String(min), max: String(max), step: '1', value: String(s[key]) })
      const paint = () => input.style.setProperty('--p', `${((s[key] - min) / (max - min)) * 100}%`)
      input.addEventListener('input', () => {
        game.updateSettings({ [key]: Number(input.value) })
        out.textContent = fmt(s[key])
        paint()
      })
      if (key === 'sfxVolume') input.addEventListener('change', () => game.sfx('pop'))
      paint()
      return h('div', { class: 'set-row' }, h('label', { class: 'set-label', text: label }), input, out)
    }
    const seg = (key, label, options) =>
      h(
        'div',
        { class: 'set-row' },
        h('label', { class: 'set-label', text: label }),
        h(
          'div',
          { class: 'seg' },
          options.map(([value, text]) =>
            button(
              text,
              clicky(game, () => {
                game.updateSettings({ [key]: value })
                render()
              }),
              'seg-btn' + (s[key] === value ? ' on' : '')
            )
          )
        )
      )
    rows.replaceChildren(
      slider('textSpeed', '文字速度', 1, 10, (v) => (v === 10 ? '瞬间' : String(v))),
      slider('autoSpeed', '自动速度', 1, 10, String),
      slider('bgmVolume', '音乐音量', 0, 100, String),
      slider('sfxVolume', '音效音量', 0, 100, String),
      seg('skipMode', '快进范围', [
        ['read', '仅已读文本'],
        ['all', '全部文本']
      ]),
      h(
        'div',
        { class: 'set-foot' },
        h('span', { class: 'set-hint', text: '按住 Ctrl 快进 · 右键隐藏文本框 · 滚轮上翻查看记录' }),
        button(
          '恢复默认',
          clicky(game, () => {
            game.updateSettings({ ...DEFAULT_SETTINGS })
            render()
          }),
          'btn btn-ghost'
        )
      )
    )
  }
  render()
  return menuShell(game, '设置', 'SETTINGS', rows, 'menu-settings')
}

// ------------------------------------------------------------------ backlog
export function backlogMenu(game) {
  const list = h(
    'div',
    { class: 'backlog' },
    game.backlog.length
      ? game.backlog.map((e) =>
          e.choice
            ? h('div', { class: 'log-choice', text: `▸ ${e.text}` })
            : h(
                'div',
                { class: 'log-entry' + (e.name ? '' : ' narration'), style: { '--name-color': e.color || '#8a7a8e' } },
                h('div', { class: 'log-name', text: e.name ? e.name + (e.tag ? `（${e.tag}）` : '') : '' }),
                h('div', { class: 'log-text', text: e.text })
              )
        )
      : h('div', { class: 'log-empty', text: '还没有对话记录。' })
  )
  list.addEventListener(
    'wheel',
    (e) => {
      if (e.deltaY > 0 && list.scrollTop + list.clientHeight >= list.scrollHeight - 2) game.closeMenu()
    },
    { passive: true }
  )
  requestAnimationFrame(() => (list.scrollTop = list.scrollHeight))
  return menuShell(game, '对话记录', 'BACKLOG', list, 'menu-backlog')
}

// ------------------------------------------------------------------ gallery
export function galleryMenu(game) {
  const tabs = [
    ['cg', 'CG 鉴赏'],
    ['endings', '结局'],
    ['stickers', '大肥鱼表情包']
  ]
  let current = 'cg'
  const tabBar = h('div', { class: 'tabs' })
  const content = h('div', { class: 'gallery-content' })
  const g = game.global

  const viewer = (node, caption) => {
    const el = h('div', { class: 'cg-viewer', onclick: () => el.remove() }, h('div', { class: 'cg-viewer-img' }, node), h('div', { class: 'cg-viewer-cap', text: caption }))
    content.closest('.menu').append(el)
  }

  const render = () => {
    tabBar.replaceChildren(
      ...tabs.map(([id, label]) =>
        button(
          label,
          clicky(game, () => {
            current = id
            render()
          }),
          'tab' + (current === id ? ' on' : '')
        )
      )
    )
    if (current === 'cg') {
      const ids = Object.keys(CGS)
      const seen = ids.filter((id) => g.cgs.has(id)).length
      content.replaceChildren(
        h('div', { class: 'gallery-count', text: `已收集 ${seen} / ${ids.length}` }),
        h(
          'div',
          { class: 'cg-grid' },
          ids.map((id) =>
            g.cgs.has(id)
              ? h('button', { class: 'cg-item', type: 'button', onclick: clicky(game, () => viewer(cgNode(id), CGS[id].name ?? id)) }, thumb('cg', id), h('span', { class: 'cg-name', text: CGS[id].name ?? id }))
              : h('div', { class: 'cg-item locked' }, h('div', { class: 'thumb thumb-locked' }, h('span', { text: '？？？' })), h('span', { class: 'cg-name', text: '？？？' }))
          )
        )
      )
    } else if (current === 'endings') {
      const ids = Object.keys(ENDINGS)
      const seen = ids.filter((id) => g.endings.has(id)).length
      content.replaceChildren(
        h('div', { class: 'gallery-count', text: `已达成 ${seen} / ${ids.length}` }),
        h(
          'div',
          { class: 'ending-list' },
          ids.map((id, i) => {
            const e = ENDINGS[id]
            const open = g.endings.has(id)
            return h(
              'div',
              { class: `ending-row ${open ? 'type-' + e.type : 'locked'}` },
              h('span', { class: 'ending-no', text: String(i + 1).padStart(2, '0') }),
              h('span', { class: 'ending-badge', text: open ? ENDING_TYPE_LABEL[e.type] ?? '' : '？？？' }),
              h('div', { class: 'ending-text' }, h('div', { class: 'ending-name', text: open ? `《${e.name}》` : '？？？' }), h('div', { class: 'ending-desc', text: open ? e.desc : '尚未达成' }))
            )
          })
        )
      )
    } else {
      const all = Object.entries(STICKERS).flatMap(([who, set]) => Object.keys(set).map((expr) => [who, expr]))
      const seen = all.filter(([w, e]) => g.stickers.has(`${w}/${e}`)).length
      content.replaceChildren(
        h('div', { class: 'gallery-count', text: `已收集 ${seen} / ${all.length}` }),
        h(
          'div',
          { class: 'sticker-grid' },
          all.map(([who, expr]) =>
            g.stickers.has(`${who}/${expr}`)
              ? h('div', { class: 'sticker-item' }, h('div', { class: 'sticker-img' }, stickerNode(who, expr)), h('span', { class: 'sticker-name', text: stickerInfo(who, expr).name }))
              : h('div', { class: 'sticker-item locked' }, h('div', { class: 'sticker-img sticker-locked' }, h('span', { text: '?' })), h('span', { class: 'sticker-name', text: '？？？' }))
          )
        )
      )
    }
  }
  render()
  return menuShell(game, '图鉴', 'GALLERY', h('div', { class: 'gallery' }, tabBar, content), 'menu-gallery')
}

// ------------------------------------------------------------------ in-game overlays
export function choiceMenu(options, choose) {
  return h(
    'div',
    { class: 'choice-layer' },
    h(
      'div',
      { class: 'choice-list' },
      options.map((o, i) => h('button', { class: 'choice', type: 'button', style: { '--i': String(i) }, onclick: () => choose(i) }, h('span', { class: 'choice-no', text: String(i + 1) }), h('span', { class: 'choice-text', text: o.text })))
    )
  )
}

export function freeMenu(ev, choose) {
  return h(
    'div',
    { class: 'free-layer' },
    h('div', { class: 'free-head' }, h('div', { class: 'free-eyebrow', text: 'FREE TIME' }), h('h2', { text: ev.title || '放学后，去哪里呢？' })),
    h(
      'div',
      { class: 'free-cards' },
      ev.options.map((o, i) => {
        const first = CHARACTERS[o.who[0]]
        return h(
          'button',
          { class: 'free-card' + (o.who.length ? '' : ' nobody'), type: 'button', style: { '--accent': first?.accent ?? '#ece6ee', '--color': first?.color ?? '#9a8c98', '--i': String(i) }, onclick: () => choose(i) },
          h('span', { class: 'free-no', text: String(i + 1) }),
          h('span', { class: 'free-place', text: o.place }),
          h('span', { class: 'free-rule' }),
          h(
            'span',
            { class: 'free-who' },
            o.who.length
              ? o.who.map((w) => h('span', { class: 'who-chip', style: { '--c': CHARACTERS[w]?.color, '--a': CHARACTERS[w]?.accent } }, h('i'), CHARACTERS[w]?.name ?? w))
              : h('span', { class: 'who-none', text: '空无一人' })
          )
        )
      })
    )
  )
}

export function chapterCard(text) {
  return h('div', { class: 'chapter-card' }, h('div', { class: 'chapter-band' }, h('span', { class: 'chapter-deco', text: '✦  CHAPTER  ✦' }), h('h2', { text }), h('span', { class: 'chapter-line' })))
}

export function endingCard(id, e) {
  return h(
    'div',
    { class: `ending-card type-${e?.type ?? 'normal'}` },
    h(
      'div',
      { class: 'ending-inner' },
      h('div', { class: 'ending-type', text: ENDING_TYPE_LABEL[e?.type] ?? 'END' }),
      h('h2', { text: `《${e?.name ?? id}》` }),
      e?.desc && h('p', { text: e.desc }),
      h('div', { class: 'ending-hint', text: '点击返回标题' })
    )
  )
}
