// 跨章走查：新游戏 → 第一章 → 过场 → 第二章 → 第三章 → 结局 A，再从章节选择进第三章走结局 B。
// 章节内部用本章的 debug() 摆到最后一个阶段来加速；章与章之间（出口、过场、标题卡、继承、存档、刷新后继续、
// 倒下重来、暂停、设置、章节选择）全部走真实的界面和按键。
//
//   node tools/shots.mjs run tools/flows/full.mjs --snap --port 5198 --profile integ --clean
//
// 截图输出 .shots/flow_NN_*.png，继承 / 存档的核对结果打印在终端（「不符」开头的行就是问题）。
export default async function ({ s, P, sleep, W, H, url }) {
  let n = 0
  const shot = (name) => s.shot(String(++n).padStart(2, '0') + '_' + name)
  const bad = []
  const check = (ok, what, detail) => {
    console.log((ok ? '  ok   ' : '  不符 ') + what + (detail !== undefined ? '　' + JSON.stringify(detail) : ''))
    if (!ok) bad.push(what)
  }
  const KEY = 'phoebe-closing-rules:v1'
  const stored = () => s.ev(`JSON.parse(localStorage.getItem(${JSON.stringify(KEY)}) || '{}')`)
  const info = () => P(`return {
    state: A.state, screen: S.screen(), ch: g.ch.id, stage: g.stage, hp: p.hp, bands: p.bands, weapon: p.weapon,
    weapons: JSON.parse(JSON.stringify(p.weapons)), ammo: { ...p.ammo }, items: Object.keys(p.items).filter((k) => p.items[k]),
    read: [...g.read], archive: g.archive, rank: +g.rank.toFixed(2), x: +p.x.toFixed(2), z: +p.z.toFixed(2), dead: p.dead, ended: g.ended
  }`)
  const screen = () => s.ev('__shot.screen()')
  const waitState = async (name, ms = 15000) => {
    for (let t = 0; t < ms; t += 100) {
      if (await P('return A.state') === name) return true
      await sleep(100)
    }
    console.log('  不符 等不到状态 ' + name + '（现在是 ' + await P('return A.state') + '）')
    bad.push('等不到状态 ' + name)
    return false
  }
  // 无头浏览器里指针锁定不一定给：没锁上就走游戏自己的回退（pointerlockerror → 不锁定的鼠标视角）
  const control = async () => {
    await sleep(500)
    let st = await s.status()
    if (st.lockTip) {
      await s.click(W / 2, H / 2)
      await sleep(700)
      st = await s.status()
    }
    if (st.lockTip) {
      await s.ev("document.dispatchEvent(new Event('pointerlockerror'))")
      await sleep(300)
    }
  }
  // 过场：等每句打完字，记下全文，再按空格翻页。shots: 要截图的句子序号
  const story = async (tag, shots = [0]) => {
    const lines = []
    for (let i = 0; i < 40; i++) {
      if (!(await screen() || '').includes('story')) break
      let last = null
      for (let k = 0; k < 40; k++) {
        const cur = await s.ev("document.querySelector('.introbox .line')?.textContent ?? null")
        if (cur !== null && cur === last && cur.length) break
        last = cur
        await sleep(220)
      }
      const who = await s.ev("document.querySelector('.introbox .who')?.textContent ?? ''")
      lines.push((who ? who + '：' : '') + last)
      if (shots.includes(i)) await shot(tag + '-story' + i)
      await s.press('Space')
      await sleep(200)
    }
    console.log('[' + tag + ' 过场]\n    ' + lines.join('\n    '))
    return lines
  }
  const card = async (tag) => {
    await s.waitScreen((c) => c.includes('card'), 4000)
    await sleep(1300)
    const text = await s.ev("document.querySelector('.cardbox')?.innerText.replace(/\\n+/g, ' / ') ?? null")
    console.log('[' + tag + ' 标题卡] ' + text)
    await shot(tag + '-card')
    await s.waitScreen((c) => !c.includes('card'), 6000)
  }
  const walk = async (key, ms) => {
    await s.keyDown(key)
    await sleep(ms)
    await s.keyUp(key)
  }
  // s.load 会清空异常记录：刷新之前先把已有的收起来，最后一起报
  const errors = []
  const reload = async () => {
    errors.push(...s.errors)
    await s.load(url)
  }
  // 页面里自己记「状态 | 界面」的变化时刻：标题卡停了多久、过场有没有被跳过，看这条时间线
  const TIMELINE = `(() => { const log = globalThis.__tl = []; let last = ''; const tick = () => { const st = __dbg.state + '|' + document.getElementById('screen').className.replace('on ', ''); if (st !== last) { last = st; log.push([Math.round(performance.now()), st]) } requestAnimationFrame(tick) }; tick() })()`
  const timeline = async (tag) => {
    const tl = await s.ev('globalThis.__tl ? __tl.splice(0) : []')
    console.log('[' + tag + ' 时间线] ' + tl.map(([t, st], i) => st + (tl[i + 1] ? ' ' + ((tl[i + 1][0] - t) / 1000).toFixed(1) + 's' : '')).join(' → '))
    return tl
  }
  const boot = async () => {
    await s.ev(TIMELINE)
    await s.clickSel('#bootBtn')
    await s.waitScreen((c) => c.includes('title'))
    await sleep(1200)
  }
  const menuText = () => s.ev("[...document.querySelectorAll('#screen .menu button')].map((b) => b.innerText.replace(/\\s+/g, ' ').trim())")
  const titleText = () => s.ev("document.querySelector('.titlebox')?.innerText.replace(/\\n+/g, ' / ') ?? null")
  // 倒下 → 死亡页 → 回到上一次记录
  const dieAndRetry = async (tag) => {
    const before = await info()
    await P(`g.god = false; p.invuln = 0; g.hurt(9999, p.x + 1, p.z, 'hollow')`)
    check(!!(await s.waitScreen((c) => c.includes('death'), 6000)), tag + ' 倒下后出现死亡页')
    await sleep(1700)
    await shot(tag + '-death')
    await s.clickSel('#screen button', '回到上一次记录')
    await waitState('play', 5000)
    await control()
    await sleep(600)
    const after = await info()
    check(after.ch === before.ch && !after.dead && after.hp > 0, tag + ' 倒下后回到本章的记录', { ch: after.ch, stage: after.stage, hp: after.hp, x: after.x, z: after.z })
    await shot(tag + '-retry')
    return after
  }

  // ================= 启动页、标题页、设置、说明 =================
  await shot('boot')
  await boot()
  await shot('title-fresh')
  console.log('[标题页·全新] ' + await titleText() + ' | ' + JSON.stringify(await menuText()))
  check(!(await menuText()).some((t) => /继续|章节选择/.test(t)), '全新存档的标题页没有「继续」和「章节选择」')
  await s.clickSel('#screen button', '设置')
  await sleep(400)
  await s.clickSel('#screen .tabs i', '声音')
  await sleep(300)
  await shot('settings-sound')
  check(await s.ev("[...document.querySelectorAll('#screen .row span')].some((e) => e.textContent.includes('语音'))"), '设置 · 声音页有语音音量')
  await s.clickSel('#screen .tabs i', '按键')
  await sleep(300)
  await shot('settings-keys')
  check(await s.ev("[...document.querySelectorAll('#screen .row')].some((e) => e.textContent.includes('手电') && e.textContent.includes('F'))"), '设置 · 按键页有手电开关 F')
  await s.clickSel('#screen .tabs i', '操作')
  await s.clickSel('#screen button', '完成')
  await sleep(300)
  await s.clickSel('#screen button', '说明')
  await sleep(400)
  await shot('about')
  await s.press('Escape')
  await sleep(300)

  // ================= 新游戏 → 第一章 =================
  await s.clickSel('#screen button', '新游戏')
  await s.waitScreen((c) => c.includes('story'), 4000)
  await story('ch1', [0, 1])
  await card('ch1')
  await waitState('play')
  await control()
  await sleep(900)
  await shot('ch1-start')
  let st = await stored()
  check(st.save && st.save.chapter === 'ch1', '第一章开头自动存了起点', st.save && { chapter: st.save.chapter, stage: st.save.stage })

  // 暂停、暂停里的背包与设置
  await s.press('Escape')
  await sleep(500)
  await shot('ch1-pause')
  check(await P('return A.state') === 'pause', 'Esc 进暂停')
  await s.clickSel('#screen button', '设置')
  await sleep(300)
  await s.press('Escape')
  await sleep(300)
  check((await screen()).includes('pause'), '暂停 → 设置 → Esc 回到暂停')
  await s.press('Escape')
  await waitState('play', 3000)
  await control()

  // 真的读一份文档、真的打一次卡，然后刷新页面看「继续」
  await P(`S.place(5, 5.3, 5, 4.3)`)
  await sleep(500)
  await s.press('KeyE')
  await sleep(600)
  check((await screen()).includes('note'), '按 E 打开《夜班守则》')
  await s.press('Escape')
  await waitState('play', 3000)
  await control()
  await P(`S.place(8.9, 6.4, 9.6, 6.4)`)
  await sleep(500)
  await shot('ch1-clock-prompt')
  await s.press('KeyE')
  await sleep(700)
  st = await stored()
  check(st.save && Math.abs(st.save.p.x - 8.9) < 0.3 && st.save.read.includes('rules'), '打卡机存档带位置和已读文档', st.save && { x: st.save.p.x, read: st.save.read })
  await reload()
  await boot()
  await shot('title-continue-ch1')
  console.log('[标题页·第一章途中] ' + JSON.stringify(await menuText()))
  await s.clickSel('#screen button', '继续')
  await waitState('play')
  await control()
  await sleep(700)
  let a = await info()
  check(a.ch === 'ch1' && Math.abs(a.x - 8.9) < 0.3 && a.read.includes('rules'), '刷新后「继续」回到打卡的位置', { ch: a.ch, x: a.x, z: a.z, read: a.read })
  await shot('ch1-continued')

  // 更衣室是安全屋，不会受伤：先挪到员工通道再倒下
  await P(`S.place(14, 4, 20, 4)`)
  await sleep(300)
  await dieAndRetry('ch1')

  // 摆到最后一个阶段，改成一身认得出来的状态，自己走出卸货口
  await P(`g.ch.debug(g, 6); g.god = true; p.hp = 63; p.bands = 2; p.weapons.pistol.mag = 5; p.ammo.pistol = 11; g.read.add('guard'); g.rank = 6.4; S.place(44.6, 28, 48, 28)`)
  await sleep(900)
  await shot('ch1-exit-open')
  const c1 = await info()
  await s.keyDown('KeyW')
  for (let i = 0; i < 40 && !(await P('return g.ended')); i++) await sleep(100)
  await s.keyUp('KeyW')
  check(await P('return g.ended'), '走出卸货口，第一章结束')
  await P('g.god = false')
  await sleep(1200)
  await shot('ch1-exit-fade')
  await s.waitScreen((c) => c.includes('story'), 6000)
  const l12 = await story('ch1to2', [0, 2, 5])
  check(l12.length === 8, '第一章收尾 5 句 + 第二章开场 3 句', l12.length)
  await card('ch2')
  await waitState('play')
  let tl = await timeline('ch1 → ch2')
  const cardTime = (tl) => { const i = tl.findIndex((e) => e[1].startsWith('card')); return i >= 0 && tl[i + 1] ? (tl[i + 1][0] - tl[i][0]) / 1000 : 0 }
  check(cardTime(tl) > 2.5, '第二章标题卡停留超过 2.5 秒', cardTime(tl))
  await control()
  await sleep(1200)
  await shot('ch2-start')
  a = await info()
  check(a.ch === 'ch2' && a.hp === 63 && a.bands === 2 && a.weapons.pistol?.mag === 5 && a.ammo.pistol === 11 && a.items.includes('badge') && !a.items.includes('key'),
    '第二章继承：生命 63、绷带 2、弹匣 5、备弹 11、工牌（钥匙留下）', { hp: a.hp, bands: a.bands, weapons: a.weapons, ammo: a.ammo, items: a.items })
  check(JSON.stringify(a.archive.ch1 || []) === JSON.stringify(c1.read) && Math.abs(a.rank - c1.rank) < 0.6, '第二章继承：已读文档与 rank', { archive: a.archive, rank: a.rank, was: c1.rank })
  st = await stored()
  check(st.save?.chapter === 'ch2' && st.progress.unlocked.includes('ch2') && !!st.progress.starts.ch2, '第二章起点已存档、已解锁、章节选择有继承记录', { save: st.save?.chapter, unlocked: st.progress.unlocked })

  // 背包里翻得到上一章的文档
  await s.press('Tab')
  await sleep(500)
  await shot('ch2-bag')
  await s.clickSel('#screen .tabs i', '文档')
  await sleep(300)
  await shot('ch2-bag-docs')
  await s.clickSel('#screen .doclist button')
  await sleep(400)
  check((await screen()).includes('note'), '第二章的背包里能打开第一章的文档')
  await s.press('Escape')
  await sleep(300)
  await s.clickSel('#screen .tabs i', '物品')
  await s.press('Escape')
  await waitState('play', 3000)
  await control()

  // 刷新 → 标题页（继续 + 章节选择）→ 章节选择的锁定状态 → 继续
  await reload()
  await boot()
  await shot('title-continue-ch2')
  console.log('[标题页·第二章途中] ' + await titleText() + ' | ' + JSON.stringify(await menuText()))
  await s.clickSel('#screen button', '章节选择')
  await sleep(400)
  await shot('chapters-ch3-locked')
  console.log('[章节选择·到过第二章] ' + JSON.stringify(await menuText()))
  await s.press('Escape')
  await sleep(300)
  await s.clickSel('#screen button', '继续')
  await waitState('play')
  await control()
  await sleep(700)
  a = await info()
  check(a.ch === 'ch2' && a.hp === 63 && a.bands === 2 && a.ammo.pistol === 11 && (a.archive.ch1 || []).length === c1.read.length, '刷新后「继续」第二章，状态原样', { ch: a.ch, hp: a.hp, ammo: a.ammo, archive: a.archive })

  await dieAndRetry('ch2')

  await P(`g.ch.debug(g, 8); g.god = true; p.hp = 71; p.bands = 1; p.ammo.shell = 3; p.ammo.pistol = 9; S.place(56.6, 32, 60, 32)`)
  await sleep(900)
  await shot('ch2-lift-open')
  const c2 = await info()
  await s.keyDown('KeyW')
  for (let i = 0; i < 50 && !(await P('return g.ended')); i++) await sleep(100)
  await s.keyUp('KeyW')
  check(await P('return g.ended'), '走进货梯，第二章结束')
  await P('g.god = false')
  await s.waitScreen((c) => c.includes('story'), 6000)
  await story('ch2to3', [0, 3])
  await card('ch3')
  await waitState('play')
  tl = await timeline('ch2 → ch3')
  check(cardTime(tl) > 2.5, '第三章标题卡停留超过 2.5 秒', cardTime(tl))
  await control()
  await sleep(1500)
  await shot('ch3-start')
  a = await info()
  check(a.ch === 'ch3' && a.hp === 71 && a.bands === 1 && a.weapons.shotgun && a.ammo.shell === 3 && a.ammo.pistol === 9 && a.weapon === c2.weapon && a.items.includes('badge'),
    '第三章继承：生命 71、绷带 1、霰弹枪、霰弹 3、手枪弹 9、工牌', { hp: a.hp, bands: a.bands, weapon: a.weapon, weapons: a.weapons, ammo: a.ammo, items: a.items })
  check((a.archive.ch1 || []).length === c1.read.length && (a.archive.ch2 || []).length === c2.read.length, '第三章继承：前两章的已读文档', a.archive)
  st = await stored()
  check(st.save?.chapter === 'ch3' && st.progress.unlocked.length === 3, '第三章起点已存档、三章都解锁', { save: st.save?.chapter, unlocked: st.progress.unlocked })

  await reload()
  await boot()
  await s.clickSel('#screen button', '继续')
  await waitState('play')
  await control()
  await sleep(700)
  a = await info()
  check(a.ch === 'ch3' && a.hp === 71 && a.ammo.shell === 3, '刷新后「继续」第三章', { ch: a.ch, hp: a.hp, ammo: a.ammo })
  await dieAndRetry('ch3')

  // 结局 A：按住拉下总闸
  const ending = async (which, tag, deaths) => {
    await P(`g.ch.debug(g, 8); g.god = true; ${which === 'A' ? 'S.place(45, 7.1, 45, 6.05)' : 'S.place(49, 6.9, 49, 5.8)'}`)
    await sleep(900)
    await shot(tag + '-choice')
    console.log('[' + tag + '] 提示：' + await P('return g.prompt && g.prompt.label') + '　目标：' + await P('return g.objective()'))
    await s.keyDown('KeyE')
    for (let i = 0; i < 50 && !(await P('return !!g.flags.ending')); i++) await sleep(100)
    await s.keyUp('KeyE')
    check(await P('return g.flags.ending') === which, '按住之后进入结局 ' + which)
    await sleep(3000)
    await shot(tag + '-scene3s')
    await sleep(5000)
    await shot(tag + '-scene8s')
    await s.waitScreen((c) => c.includes('story'), 12000)
    await P('g.god = false')
    await story(tag, [0, 4])
    await s.waitScreen((c) => c.includes('results'), 6000)
    await sleep(900)
    await shot(tag + '-results')
    const res = await s.ev("document.querySelector('.results')?.innerText.replace(/\\n+/g, ' / ')")
    console.log('[' + tag + ' 结算] ' + res)
    check(res.includes('倒下 ' + deaths + ' 次'), tag + ' 结算页的倒下次数是 ' + deaths)
    await timeline(tag)
    await s.clickSel('#screen button', '返回标题')
    await s.waitScreen((c) => c.includes('title'), 4000)
    await sleep(1300)
    await shot(tag + '-title')
    console.log('[' + tag + ' 之后的标题页] ' + await titleText() + ' | ' + JSON.stringify(await menuText()))
  }
  await ending('A', 'endA', 3)
  st = await stored()
  check(st.save === null && st.progress.endings.includes('A'), '结局 A 之后存档清空、记下结局', { save: st.save, endings: st.progress.endings, voice: st.progress.voice })
  check(!(await menuText()).some((t) => /继续/.test(t)), '通关后的标题页没有「继续」')

  // 章节选择 → 第三章（沿用抵达时的继承记录）→ 结局 B
  await s.clickSel('#screen button', '章节选择')
  await sleep(400)
  await shot('chapters-all')
  console.log('[章节选择·通关后] ' + JSON.stringify(await menuText()))
  await s.clickSel('#screen button', '第三章')
  await s.waitScreen((c) => /story|card/.test(c), 5000)
  await story('select-ch3', [])
  await s.waitScreen((c) => !c.includes('card'), 8000)
  await waitState('play')
  await control()
  await sleep(1000)
  a = await info()
  check(a.ch === 'ch3' && a.hp === 71 && a.ammo.shell === 3 && (a.archive.ch1 || []).length === c1.read.length, '章节选择进第三章：沿用抵达时的状态', { hp: a.hp, ammo: a.ammo, archive: a.archive })
  await ending('B', 'endB', 2)
  st = await stored()
  check(st.progress.endings.includes('B') && st.progress.voice === 'phoebe', '结局 B 之后记下结局与播音人', { endings: st.progress.endings, voice: st.progress.voice })

  // 章节选择 → 第一章：重玩已经读过文档的章节
  await s.clickSel('#screen button', '章节选择')
  await sleep(300)
  await s.clickSel('#screen button', '第一章')
  await s.waitScreen((c) => /story|card/.test(c), 5000)
  await s.press('Escape')
  await s.waitScreen((c) => !/story|card/.test(c), 8000)
  await waitState('play')
  await control()
  await sleep(800)
  a = await info()
  check(a.ch === 'ch1' && a.hp === 100 && !a.weapon, '章节选择进第一章：没有继承记录，空手开始', { hp: a.hp, weapon: a.weapon, items: a.items })
  await shot('select-ch1-start')
  await s.press('Escape')
  await sleep(400)
  await s.clickSel('#screen button', '返回标题')
  await sleep(1200)

  // 手机 UA 的启动页
  await s.page.send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' })
  await reload()
  await shot('boot-mobile')
  check(await s.ev("!!document.querySelector('.bootbox .mobile')"), '手机 UA 的启动页有「请用电脑打开」')
  errors.push(...s.errors)
  s.errors.length = 0
  s.errors.push(...errors)

  console.log(bad.length ? '[flow] 有 ' + bad.length + ' 项不符：\n  ' + bad.join('\n  ') : '[flow] 全部核对通过')
}
