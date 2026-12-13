// 举枪机位与「指哪打哪」的回归：摆一只站着的空壳，分别在近、远两个距离把准星压到头 / 身 / 腿上开枪，
// 核对三件事：镜头中心射线打到的部位、子弹（从枪口出发）打到的部位、规则层 hit 事件报的部位三者一致，
// 并把子弹落点投回屏幕，看它离准星几个像素。另外截举枪前后、俯仰、贴墙几张图看主角占了画面多少。
//
//   node tools/shots.mjs run tools/flows/aim.mjs --profile integ --prefix aim
export default async function ({ s, P, sleep, W, H }) {
  const bad = []
  const shot = (name) => s.shot(name)
  await s.clickSel('#bootBtn')
  await s.waitScreen((c) => c.includes('title'))
  await P(`await A.goto('ch1', 2); S.hook(); g.god = true`)
  await sleep(600)
  await s.ev("document.dispatchEvent(new Event('pointerlockerror'))")
  const foe = (x, z) => P(`const e = S.enemy('h2'); Object.assign(e, { state: 'recover', t: -600, x: ${x}, z: ${z}, hp: 999, yaw: S.yawTo(${x}, ${z}, p.x, p.z) }); for (const o of g.enemies) if (o !== e && o.kind === 'hollow') o.state = 'hidden'`)
  const aimDown = () => s.mouse_('mousePressed', 'right', W / 2, H / 2, 1)
  const aimUp = () => s.mouse_('mouseReleased', 'right', W / 2, H / 2, 1)
  // 菲比（帽子 + 头）在画面里占的包围盒，像素
  const box = () => P(`
    const sc = A.scene, cam = sc.camera, v = sc.tmp.clone(), b = { x0: 9e9, y0: 9e9, x1: -9e9, y1: -9e9 }
    sc.phoebe.head.updateWorldMatrix(true, true)
    sc.phoebe.head.traverse((o) => { if (!o.geometry) return; o.geometry.computeBoundingSphere(); const c = o.geometry.boundingSphere; for (const d of [[0,0,0],[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]) { v.set(c.center.x + d[0] * c.radius, c.center.y + d[1] * c.radius, c.center.z + d[2] * c.radius).applyMatrix4(o.matrixWorld).project(cam); if (v.z > 1) continue; const x = (v.x + 1) / 2 * ${W}, y = (1 - v.y) / 2 * ${H}; b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y) } })
    return { x0: Math.round(b.x0), y0: Math.round(b.y0), x1: Math.round(b.x1), y1: Math.round(b.y1), fade: +sc.fade.value.toFixed(2), visible: sc.phoebe.root.visible }`)
  // 把准星压到世界坐标 (x, y, z)：镜头在肩后，朝向要迭代几次才对得上
  const point = async (x, y, z) => {
    for (let i = 0; i < 8; i++) {
      await P(`const c = A.scene.camera.position, dx = ${x} - c.x, dy = ${y} - c.y, dz = ${z} - c.z; A.look(Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz)))`)
      await sleep(120)
    }
    await sleep(350)
  }
  const fire = async (label, want) => {
    const before = await P(`
      const sc = A.scene, cam = sc.camera, d = cam.getWorldDirection(sc.tmp.clone())
      const eye = g.trace(cam.position.x, cam.position.y, cam.position.z, d.x, d.y, d.z)
      const r = sc.aimRay(), b = g.trace(...r)
      const v = sc.tmp.clone().set(b.x, b.y, b.z).project(cam)
      return { eye: eye.enemy ? eye.zone : eye.kind, bullet: b.enemy ? b.zone : b.kind, hud: sc.aimKind, px: +Math.hypot(v.x * ${W} / 2, v.y * ${H} / 2).toFixed(1), aim: +p.aim.toFixed(2) }`)
    const t0 = await s.ev('performance.now()')
    await s.mouse_('mousePressed', 'left', W / 2, H / 2, 1)
    await sleep(50)
    await s.mouse_('mouseReleased', 'left', W / 2, H / 2, 1)
    await sleep(350)
    const hit = (await s.ev(`__shot.since(${t0})`)).find((e) => e.type === 'hit')
    const zone = hit ? hit.bodyZone || hit.zone : 'miss'
    const ok = before.eye === want && before.bullet === want && zone === want && before.px < 6
    console.log((ok ? '  ok   ' : '  不符 ') + label + '　准星下=' + before.eye + ' 子弹=' + before.bullet + ' HUD=' + before.hud + ' 命中事件=' + zone + ' 落点离准星 ' + before.px + 'px')
    if (!ok) bad.push(label)
    await sleep(500)
  }

  for (const [tag, px, pz, ex, ez] of [['near', 36.6, 14.5, 39.6, 14.5], ['far', 33.2, 14.2, 40.2, 14.5]]) {
    await P(`S.place(${px}, ${pz}, ${ex}, ${ez})`)
    await foe(ex, ez)
    await sleep(900)
    if (tag === 'near') {
      await shot('idle')
      console.log('[不举枪] 帽子与头的包围盒 ' + JSON.stringify(await box()))
    }
    await aimDown()
    await sleep(800)
    await shot(tag)
    console.log('[举枪 ' + tag + '] 帽子与头的包围盒 ' + JSON.stringify(await box()))
    const h = await P(`return S.enemy('h2').h`)
    for (const [zone, y] of [['head', h - 0.14], ['body', h * 0.68], ['leg', h * 0.22]]) {
      // 上一枪会让它后仰、跪下或走过来：每一枪之前都摆回原位站好
      await foe(ex, ez)
      await sleep(400)
      await point(ex, y, ez)
      if (tag === 'near' && zone === 'head') await shot('near-head')
      await fire(tag + ' ' + zone, zone)
    }
    await aimUp()
    await sleep(400)
  }
  // 俯仰与贴墙：只看图
  await P(`S.place(36.6, 14.5, 39.6, 14.5)`)
  await foe(39.6, 14.5)
  await aimDown()
  await sleep(500)
  for (const [name, pitch] of [['down', -0.55], ['up', 0.45]]) {
    await P(`A.look(p.yaw, ${pitch})`)
    await sleep(700)
    await shot(name)
    console.log('[举枪 ' + name + '] ' + JSON.stringify(await box()))
  }
  await aimUp()
  // 右手贴墙、背后贴墙
  await P(`S.place(27.0, 12, 27.0, 20)`)
  await aimDown()
  await sleep(800)
  await shot('wall-right')
  console.log('[举枪 右侧贴墙] ' + JSON.stringify(await box()))
  await aimUp()
  await P(`S.place(44.5, 12.5, 30, 12.5)`)
  await sleep(600)
  await shot('wall-back-idle')
  await aimDown()
  await sleep(800)
  await shot('wall-back')
  console.log('[举枪 背后贴墙] ' + JSON.stringify(await box()))
  await aimUp()
  // 通电后的亮处：帽子不该烧成一团白
  await P(`S.power(); S.place(42, 28.6, 46, 28.6)`)
  await sleep(4200)
  await shot('lit')
  await P(`S.place(8.9, 6.4, 9.6, 6.4)`)
  await sleep(900)
  await shot('savelamp')
  console.log(bad.length ? '[aim] 有 ' + bad.length + ' 项不符：' + bad.join('、') : '[aim] 准星、子弹、命中事件全部一致')
}
