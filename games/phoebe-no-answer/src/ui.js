import './style.css'

const escape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[ch])
const count = value => Array.isArray(value) ? value.length : Number(value) || 0
const clamp = (value, max = 100) => Math.min(max, Math.max(0, Number(value) || 0))
const pad = value => String(value).padStart(2, '0')
const clock = seconds => `${pad(Math.floor(seconds / 60))}:${pad(Math.floor(seconds % 60))}`
const key = label => `<kbd>${escape(label)}</kbd>`
const signal = '<i class="na-signal" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></i>'
const action = (id, label, shortcut = '', style = '') =>
  `<button type="button" data-action="${id}" class="na-button ${style}"><span>${escape(label)}</span>${shortcut ? key(shortcut) : ''}</button>`
const back = () => action('back', '返回', 'Esc', 'na-quiet')
const nav = () => `<div class="na-nav">${key('↑')}${key('↓')} 选择 ${key('Enter')} 确认</div>`
const box = (channel, title, body, footer = '', variant = '') => `
  <section class="na-box ${variant}" role="dialog" aria-modal="true" aria-labelledby="na-title">
    <header><div class="na-channel">${signal}${escape(channel)}</div><h2 id="na-title">${escape(title)}</h2></header>
    ${body}
    ${footer ? `<footer>${footer}</footer>` : ''}
  </section>`

function titlePanel(data) {
  return `<section class="na-title-screen" aria-labelledby="na-title">
    <div class="na-title-core">
      <div class="na-tuner" aria-label="旧交通台 87.9 兆赫">${signal} FM 87.9 <i></i></div>
      <h1 id="na-title" aria-label="菲比：不要应答"><small>菲比 <b>PHOEBE</b></small><span>不要应答</span></h1>
      <div class="na-title-sub"><b>NO ANSWER</b><span>${escape(data.subtitle || '黑雨之后 · 第七天')}</span></div>
      <nav aria-label="主菜单">
        ${action('start', data.canContinue ? '继续游戏' : '开始游戏', 'Enter', 'na-primary')}
        <div class="na-title-subnav">
          ${data.canContinue ? action('reset', '重新开始') : ''}
          ${action('controls', '操作说明')}${action('settings', '设置')}
        </div>
      </nav>
    </div>${nav()}
  </section>`
}

function settingsPanel(settings) {
  const volume = Math.round(settings.volume * 100)
  const toggle = (name, label) => `<label class="na-option"><span>${label}</span>
    <input type="checkbox" data-setting="${name}" ${settings[name] ? 'checked' : ''}></label>`
  return box('接收机 / 87.9 MHz', '设置', `
    <div class="na-settings">
      <label class="na-option na-volume"><span>音乐与音效</span><output for="na-volume">${volume}%</output>
        <input id="na-volume" type="range" min="0" max="100" step="1" value="${volume}" data-setting="volume">
      </label>
      ${toggle('muted', '静音')}${toggle('reducedMotion', '减少动态效果')}
    </div>`, back())
}

function controlsPanel() {
  const controls = [
    ['移动', 'WASD', '方向键'], ['疾跑', 'Shift'], ['闪避', 'Space'],
    ['瞄准 / 发射回响', '移动鼠标', '左键'], ['互动', 'E'], ['线圈充能', 'R'],
    ['使用药品', 'Q'], ['暂停 / 返回', 'Esc']
  ]
  return box('操作 / 键盘与鼠标', '操作说明',
    `<dl class="na-controls">${controls.map(([name, ...keys]) =>
      `<div><dt>${name}</dt><dd>${keys.map(key).join(' ')}</dd></div>`).join('')}</dl>
    <p class="na-note">留意左上角的噪音。脚步越响，越容易惊动它们。</p>`, back())
}

function shelterPanel(data, records) {
  const routes = (data.options || []).map((opt, i) => {
    const label = opt.locked ? '未开放' : opt.completed ? '已完成' : '出发'
    return `<button type="button" class="na-route" data-action="stage" data-stage="${Number(opt.index ?? i)}"
      data-done="${!!opt.completed}" ${opt.locked ? 'disabled' : ''}>
      <b>${pad(i + 1)}</b><span><strong>${escape(opt.title)}</strong>
        ${opt.description ? `<small>${escape(opt.description)}</small>` : ''}</span>
      <em>${label}</em></button>`
  }).join('')
  return box('白昼自助洗衣店 / 线路图', data.title || '选择目的地', `
    <p class="na-intro">${escape(data.text)}</p>
    <nav aria-label="外出路线" class="na-routes">${routes}</nav>`,
    `${records.length ? action('records', `旧记录 · ${pad(records.length)}`, '', 'na-quiet')
      : `<span class="na-note">已收集线索 ${pad(count(data.clues))}</span>`}
    ${action('pause', '暂停', 'Esc', 'na-quiet')}`, 'na-shelter')
}

// Only in-run reading cards carry an explicit, empty choices list. Never dismiss an intro or a decision with E.
const canFoldNote = data => !data.image && Array.isArray(data.choices) && data.choices.length === 0

function terminalPanel(data) {
  const choices = data.choices || []
  const shortcut = choices.length ? 'Esc' : canFoldNote(data) ? 'E / Enter' : 'Enter'
  const art = data.image ? `<img src="${escape(data.image)}" width="896" height="504" alt="黑雨中的白昼自助洗衣店">` : ''
  const buttons = choices.map((choice, i) =>
    `<button type="button" class="na-choice" data-action="choice" data-index="${i}">
      ${key(i + 1)}<span>${escape(choice?.label ?? choice?.text ?? choice)}</span></button>`).join('')
  return box('旧交通台 / 87.9 MHz', data.title || '收到信号',
    `${art}<p class="na-copy">${escape(data.text)}</p>${buttons ? `<div class="na-choices">${buttons}</div>` : ''}`,
    action('close', data.buttonLabel || '收起', shortcut, buttons ? 'na-quiet' : 'na-primary'),
    art ? 'na-terminal na-prologue' : 'na-terminal')
}

function resultPanel(data) {
  return box(data.won ? '信号接通 / 87.9 MHz' : '信号中断 / 87.9 MHz', data.title || (data.won ? '天亮了' : '信号丢失'),
    `<p class="na-copy">${escape(data.text)}</p><p class="na-note">已收集线索 ${pad(count(data.clues))}</p>`,
    `${data.won ? '' : action('restart', data.buttonLabel || '重试', 'Enter', 'na-primary')}
     ${action('home', '回洗衣店', data.won ? 'Enter' : '', data.won ? 'na-primary' : 'na-quiet')}`, data.won ? 'na-win' : 'na-lost')
}

// Static HUD: updates only touch the text and meters that actually changed.
const hudTemplate = `
  <section class="na-vitals na-strip" aria-label="生存状态">
    <div class="na-life"><i class="na-cross" aria-hidden="true"></i><span>生命</span><b data-hud="hp"></b>
      <div class="na-bar"><i data-hud="life"></i></div></div>
    <div class="na-stat"><span>体力</span><div class="na-bar"><i data-hud="stamina" role="meter" aria-label="体力" aria-valuemin="0" aria-valuemax="100"></i></div><b data-hud="dodge"></b></div>
    <div class="na-stat na-sound"><span>噪音</span><div class="na-bar"><i data-hud="loudness"></i></div><b data-hud="noise"></b></div>
  </section>
  <section class="na-mission na-strip" aria-label="当前目标">
    <strong>${signal}<span data-hud="stage"></span><time data-hud="timer"></time></strong>
    <div data-hud="objective" aria-live="polite"></div>
    <small data-hud="carried"></small>
  </section>
  <div class="na-equipment na-strip">
    <div class="na-meds">${key('Q')} 药品 <b data-hud="meds"></b></div>
    <div class="na-mag" role="group" aria-label="回响与储备"><span data-hud="ammo"></span><small>/ <b data-hud="reserve"></b></small></div>
    <span data-hud="reload"></span>
  </div>
  <div class="na-play-help">${key('Esc')} 暂停<span>${key('Shift')} 疾跑 ${key('Space')} 闪避</span></div>
  <div class="na-prompt" data-hud="prompt" role="status" hidden>${key('E')}<span data-hud="interaction"></span></div>`

export function createUI({ onStart, onResume, onPause, onRestart, onHome, onSettings, onAction }) {
  const canvas = document.querySelector('#game')
  const root = document.createElement('div')
  root.id = 'na-ui'
  root.innerHTML = `<img class="na-cover" src="${import.meta.env.BASE_URL}art/cover.webp" alt="" fetchpriority="high" draggable="false">
    <div class="na-hud" hidden>${hudTemplate}</div>
    <div class="na-menu" hidden></div><div class="na-toast" role="status" aria-atomic="true" hidden></div>`
  ;(document.querySelector('#game-root') || document.body).append(root)
  const hud = root.querySelector('.na-hud')
  const menu = root.querySelector('.na-menu')
  const status = root.querySelector('.na-toast')
  const refs = Object.fromEntries([...hud.querySelectorAll('[data-hud]')].map(el => [el.dataset.hud, el]))
  const settings = { volume: .45, muted: false, reducedMotion: false }
  let mode = 'title', screen = 'title', data = {}, records = [], toastTimer

  function write(name, value) {
    const text = String(value ?? '')
    if (refs[name].textContent !== text) refs[name].textContent = text
  }
  function bar(name, amount) {
    const value = Math.round(clamp(amount))
    if (refs[name].style.width === value + '%') return
    refs[name].style.width = value + '%'
    if (name === 'stamina') refs[name].setAttribute('aria-valuenow', value)
  }
  function update(state) {
    if (mode !== 'play') return
    const p = state.player || state
    const hp = Math.ceil(clamp(p.hp, p.maxHp || 100))
    const life = hp / (p.maxHp || 100) * 100
    const noise = Math.round(clamp(p.noise))
    write('hp', hp)
    bar('life', life)
    bar('stamina', p.stamina ?? 100)
    write('dodge', p.dodgeCooldown > 0 ? `${p.dodgeCooldown.toFixed(1)}s` : '闪避')
    write('noise', noise)
    bar('loudness', noise)
    hud.classList.toggle('na-wounded', life <= 30)
    hud.classList.toggle('na-loud', noise >= 65)
    hud.classList.toggle('na-empty', p.ammo === 0)
    write('stage', state.stage || state.map?.name || state.map?.title || '城区')
    const timed = Number.isFinite(state.timer) && state.timer > 0
    const objective = state.objective || ''
    write('objective', timed ? objective.replace(/\s*·\s*\d+\s*秒$/, '') : objective)
    write('timer', timed ? clock(Math.ceil(state.timer)) : '')
    const carrying = count(state.carried)
    write('carried', carrying ? `随身线索 ${carrying} · 尚未存档` : '')
    write('ammo', pad(p.ammo ?? 0))
    write('reserve', pad(p.reserve ?? 0))
    write('meds', p.meds ?? 0)
    write('reload', p.reload > 0 ? `充能 ${p.reload.toFixed(1)}s` : !p.ammo && !p.reserve ? '回响耗尽' : 'R 充能')
    write('interaction', state.prompt)
    if (refs.prompt.hidden === Boolean(state.prompt)) refs.prompt.hidden = !state.prompt
  }

  function toast(text, ms = 2600) {
    clearTimeout(toastTimer)
    status.hidden = !text
    status.textContent = text || ''
    if (text) toastTimer = setTimeout(() => {
      status.hidden = true
      status.textContent = ''
    }, Math.max(600, Math.min(15000, Number(ms) || 2600)))
  }

  function panel(name) {
    switch (name) {
      case 'title': return titlePanel(data)
      case 'settings': return settingsPanel(settings)
      case 'controls': return controlsPanel()
      case 'shelter': return shelterPanel(data, records)
      case 'terminal': return terminalPanel(data)
      case 'result': return resultPanel(data)
      case 'pause': return box('暂停 / 87.9 MHz', data.title || '暂停',
        `<nav class="na-stack">${action('resume', '继续游戏', 'Esc', 'na-primary')}
          ${action('controls', '操作说明')}${action('settings', '设置')}</nav>`)
      case 'reset': return box('重新开始', '放弃当前进度？',
        '<p class="na-copy">旧的路线进度和收集记录都将清除，无法恢复。</p>',
        `${action('back', '取消', 'Esc', 'na-primary')}${action('reset-confirmed', '清除并重新开始', '', 'na-quiet')}`)
      case 'records': return box('白昼自助洗衣店 / 档案柜', '旧记录',
        `<div class="na-records">${records.map(entry =>
          `<details><summary>${escape(entry.title)}</summary><p>${escape(entry.text)}</p></details>`).join('')}</div>`, back())
      default: return ''
    }
  }

  const controls = () => [...menu.querySelectorAll('button:not(:disabled), input:not(:disabled), summary')]
  function display(name, preferred) {
    screen = name
    root.dataset.screen = name
    menu.innerHTML = panel(name)
    menu.scrollTop = 0
    const focus = (preferred && menu.querySelector(`[data-action="${preferred}"]`))
      || menu.querySelector('[data-stage][data-done="false"]:not(:disabled)')
      || controls()[0]
    focus?.focus({ preventScroll: true })
  }

  function show(next, snapshot = {}) {
    mode = next
    data = snapshot
    records = Array.isArray(data.records) ? data.records : []
    if (Number.isFinite(data.volume)) settings.volume = clamp(data.volume, 1)
    if (typeof data.muted === 'boolean') settings.muted = data.muted
    if (typeof data.reducedMotion === 'boolean') settings.reducedMotion = data.reducedMotion
    root.dataset.origin = next
    root.classList.toggle('na-reduced', settings.reducedMotion)
    const playing = next === 'play'
    hud.hidden = !playing
    menu.hidden = playing
    if (canvas) canvas.inert = !playing
    display(next)
    if (playing) update(snapshot)
  }

  function activate(button) {
    const { action, stage, index } = button.dataset
    switch (action) {
      case 'start': onStart(); break
      case 'resume': onResume(); break
      case 'pause': onPause(); break
      case 'restart': onRestart(); break
      case 'home': onHome(); break
      case 'stage': onAction('start', Number(stage)); break
      case 'choice': onAction('choice', Number(index)); break
      case 'close': case 'reset-confirmed': onAction(action); break
      case 'settings': case 'controls': case 'reset': case 'records': display(action); break
      case 'back': display(mode, screen); break
    }
  }
  menu.addEventListener('error', event => {
    if (event.target.tagName === 'IMG') event.target.hidden = true
  }, true)
  menu.addEventListener('click', event => {
    const button = event.target.closest('button[data-action]')
    if (button && !button.disabled && menu.contains(button)) activate(button)
  })
  menu.addEventListener('input', event => {
    const input = event.target
    const name = input.dataset.setting
    if (name === 'volume') {
      settings.volume = clamp(input.value) / 100
      menu.querySelector('output').textContent = `${input.value}%`
    } else if (name === 'muted' || name === 'reducedMotion') {
      settings[name] = input.checked
      root.classList.toggle('na-reduced', settings.reducedMotion)
    } else return
    onSettings?.({ ...settings })
  })

  // Main owns global keydown. Native inputs retain Space, Left/Right and Home/End.
  function handleKey(event) {
    if (mode === 'play') return false
    const code = event.code || event.key
    if (code === 'Escape') {
      event.preventDefault()
      if (event.repeat) return true
      if (screen !== mode) display(mode, screen)
      else if (screen === 'terminal') onAction('close')
      else if (screen === 'pause') onResume()
      else if (screen === 'shelter') onPause()
      else if (screen === 'result') onHome()
      return true
    }
    if (screen === 'terminal' && code === 'KeyE') {
      event.preventDefault()
      // The opening keydown belonged to play; consume its repeat events until the next fresh press.
      if (!event.repeat && canFoldNote(data)) onAction('close')
      return true
    }
    if (screen === 'terminal' && /^(Digit|Numpad)[1-9]$/.test(code)) {
      event.preventDefault()
      if (!event.repeat) menu.querySelector(`[data-index="${Number(code.at(-1)) - 1}"]`)?.click()
      return true
    }
    const items = controls(), index = items.indexOf(document.activeElement)
    const target = items[index]
    if (!items.length) return true
    if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') {
      if (target?.tagName === 'INPUT' && !event.repeat) return true
      event.preventDefault()
      if (!event.repeat) (target || items[0]).click()
    } else if (['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
      if (target?.type === 'range' && (code === 'ArrowLeft' || code === 'ArrowRight')) return true
      event.preventDefault()
      const back = code === 'ArrowUp' || code === 'ArrowLeft' || (code === 'Tab' && event.shiftKey)
      const next = index < 0 ? 0 : (index + (back ? -1 : 1) + items.length) % items.length
      items[next].focus()
    }
    return true
  }
  return {
    show, update, toast, handleKey,
    get settings() { return { ...settings } },
    destroy() { clearTimeout(toastTimer); root.remove(); if (canvas) canvas.inert = false }
  }
}
