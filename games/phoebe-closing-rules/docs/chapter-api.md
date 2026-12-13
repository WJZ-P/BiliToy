# 章节接口

写一章 = 写一个文件 `src/chapters/<id>.js`，默认导出一个对象。通用代码（`game.js` / `scene.js` / `ui.js` / `main.js` / `enemies.js` / `devices.js` / `weapons.js`）不需要改；需要的新敌人、新装置、新武器都从章节文件里登记。三章都是写满的例子：`src/chapters/ch1.js` 单文件；`ch2.js`、`ch3.js` 把敌人种类、寻路、画面拆到同名子目录（`ch2/kinds.js`、`ch2/view.js` 等）。

章节目录在 `src/chapters/index.js` 的 `CHAPTERS`，三章都已登记，按需 `import()`。

坐标：x 向东、z 向南，单位米；`yaw = 0` 面朝 -z（北），`-Math.PI / 2` 面朝 +x（东）。墙高 3.2。

## 1. 数据字段

| 字段 | 说明 |
| --- | --- |
| `id` `kicker` `title` `mapTitle` | 章节号、标题卡小字 / 大字、地图页标题 |
| `next` | 下一章 id；最后一章写 `null` |
| `placeholder` | 占位章节标记：结算页显示「未完待续」。写完正式内容后删掉 |
| `rooms` | `[{ id, name, x0, z0, x1, z1, floor: 'tile' \| 'carpet' \| 'concrete', safe?, inner?, outside? }]`。`safe` 房间里不受伤、音乐变安静；`inner` 是套在大房间里的小间（不另铺地面；在数组里要排在大房间前面，判定按数组顺序）；`outside` 不铺地面天花、不上地图（自己在 `view.build` 里搭） |
| `walls` | `[{ axis: 'x' \| 'z', at, from, to, doors?: [门 id] }]`。`axis: 'x'` 是 x = at 的一道南北向墙，from/to 是 z 范围。门洞按 `doors` 自动挖 |
| `doors` | `{ id: { axis, at, pos, w, rooms: [a, b], lock, label, shutter?, lockText? } }`。`lock` 为 `null` 不锁；写物品 id 时带着那件物品就能开；写别的名字则只能由脚本 `g.doors[id].locked = false` 解开 |
| `lockText` | `{ 锁名: '锁着时的台词' }`，门自己的 `lockText` 优先 |
| `props` | `defProps([[type, cx, cz, sx, sz, h], …])`（`import { defProps } from '../map.js'`）。碰撞体 + 手电阴影；高于 1.4 的挡视线。内置造型 type：`locker bench crate cart desk shelf podium counter stall case cabinet rack plush`，其余当木箱画 |
| `things` | 可互动物件，见下 |
| `notes` | `{ id: { title, body: [段落…] } }`，与 `kind: 'note'` 的物件同 id |
| `items` | `{ id: { glyph, name, desc } }`，钥匙类物品在背包里的样子 |
| `enemies` | `[{ id?, kind, x, z, yaw, …种类参数 }]`，见第 4 节 |
| `lamps` `emergency` `decals` | `[[x, z]]` 吊灯、`[[x, z]]` 应急红灯、`[[x, z, 尺寸]]` 血迹 |
| `start` | `{ x, z, yaw }` 出生点 |
| `loadout` | 不经上一章直接进来（调试跳转、章节选择没有继承记录）时的装备，格式同继承记录：`{ hp, bands, weapon, weapons: { pistol: { mag } }, ammo: { pistol: n }, items? }` |
| `carryItems` | 带去下一章的钥匙类物品 id；其余钥匙留在本章 |
| `power` `steadyLight` | 开局就通电；灯光不闪回应急红 |
| `objectives` | 按 `g.stage` 取的目标文字（或写 `objective(g)`） |
| `intro` `outro` | 过场：`[[说话人, 文本, 语音 id?], …]`，说话人为空串是旁白。第三项可选，该句出现时播放那条语音（见 3.1）。`outro` 在本章结束后、下一章 `intro` 之前播 |
| `pa` | `{ id: [音节数, 低沉?, [字幕…], 语音 id?] }`，由 `g.emit('pa', { id })` 触发。有语音 id 就播录音，没有或缺失时用合成音节 |
| `titleView` | 只有第一章用：标题画面的机位 |

### things

```js
{ id, kind: 'note' | 'item' | 'device', x, z, y, label,
  stage,        // 到这个阶段才出现
  hidden(g),    // 返回真则暂时不存在
  model, rot, color, glint }   // 造型：paper ammo shell band pistol shotgun clock panel chain card none
```

- `item`：`ammo: n`（`ammoType` 缺省 `'pistol'`）、`band: n`、`weapon: 'shotgun'`（可同时带 `ammo`，弹种跟武器走）、`item: true`（钥匙类，记进 `g.p.items[id]`，用 `g.has(id)` 查）。
- `device`：处理器按 `device` 字段（缺省用自己的 id）先查本章 `devices`，再查全局。内置 `device: 'save'` 是存档点（可写 `toast`、`heal`、`light: [dx, dz]`）。

## 2. 规则钩子（Node 可测；不许碰 DOM、不许 import three）

| 钩子 | 时机 |
| --- | --- |
| `setup(g)` | 每次进入 / 重置本章，敌人生成之后、读档之前 |
| `restore(g, save)` | 读档之后。敌人不存位置：在这里按 `g.stage` 和 `g.flags` 把该醒的叫醒 |
| `snapshot(g)` | 返回要额外存档的字段（并进快照） |
| `triggers(g, once, room)` | 每步。`once(key, 条件, fn)` 每个 key 只触发一次，记在 `g.flags` 里随存档走 |
| `playerStep(g, dt, inp)` | 每步，玩家移动之后、敌人行动之前 |
| `on: { 事件名(g, ev) }` | 规则事件发出的那一刻同步调用，见第 3 节 |
| `objectiveTarget(g)` | 当前目标的物件 / 门 id，地图上画圈 |
| `objective(g)` | 目标文字；不写就用 `objectives[g.stage]` |
| `sheltered(g, roomId)` | 这个房间此刻是否是喘息点（`safe` 房间不用写） |
| `ownDry(g)` | 返回真 = 这一段打空以后的补给由章节自己管，通用的「衣袋里最后几发」（`CFG.DRY_ROUNDS`）不给。见 `docs/balance.md` |
| `navTarget(g, x, z, tx, tz)` | 接管敌人寻路：返回下一个落脚点 `[x, z]`，或 `null`（走不到）；不写、或返回 `undefined` 时走通用的房间图。同一间屋里也要绕障碍的地图用它（第二章的货架迷宫：`src/chapters/ch2/nav.js`） |
| `debug(g, stage)` | `__dbg.goto(章, 阶段)` 时把状态直接摆到那个阶段（发装备、开门、传送） |
| `choiceStage` | 最后一章可选。通关时没存下结局前检查点（旧存档）时，「回到最后的选择」用这一章的起点装备 + `debug(g, choiceStage)` 把场景摆到选结局前 |
| `bossBar(g)` | 每帧。返回 `{ name, v, marks, state }` 就在屏幕顶部正中显示头目血条：`v` 是 0～1 的剩余血量，`marks` 是换阶段刻度（0～1 数组），`state` 是名字右边的一行小字。返回空则收起 |
| `hud(g)` | 每帧。返回 `{ kind, text }` 就在屏幕上方显示一条横幅（`kind`：`warn stop eyes bad hint`，对应 `#notice` 的样式），返回空则收起。`text` 里的 `{light}` 这类 `{动作名}` 会换成玩家当前绑定的按键 |
| `epilogue(g, ending)` | 最后一章：`g.finish({ ending })` 之后、结算页之前播的过场，返回 `[[说话人, 文字, 语音 id?]]` |
| `results(g, ending)` | 最后一章：返回结算页的 `{ kicker, title, lines: [] }` |

常用的 `g`：

```js
g.stage / g.setStage(n)      // 进阶段：自动存检查点、发 stage 事件
g.flags                      // 随存档走的标记
g.p                          // 玩家：x z yaw hp bands weapon weapons ammo items mag reserve（后两个是当前武器的读写口）
g.has(id) / g.thing(id) / g.enemy(id) / g.doors[id] / g.room(id) / g.roomAt(x, z)
g.giveWeapon(id, mag?) / g.addAmmo(type, n) / g.equip(id)
g.spawn({ kind, x, z, … })   // 中途生成敌人
g.openDoor(id) / g.hurt(dmg, fromX, fromZ, kind) / g.kill(e) / g.noise(x, z, r, src)
g.emit(type, data)           // 发事件（say / scare / pa / checkpoint …）
g.power / g.blackout         // 通电；blackout 秒数内手电熄灭
g.p.lamp                     // 手电开着没有（玩家按 F 切换，发 lamp { on }）；读档、重置后总是开着
g.finish()                   // 本章结束；最后一章 g.finish({ ending: 'A' })
```

继承：`g.carry()` 带走生命（下一章至少 50）、绷带、全部武器与弹药、已读文档、rank、`carryItems`。章节不用自己处理。

## 3. 事件

规则层只 `emit`，`main.js` 做通用反馈（拾取音、枪声、受击……），然后交给本章 `view.event`。章节的 `on` 表在 emit 当时同步执行，适合写「拿到工牌 → 进阶段」这类脚本。

| 事件 | 数据 | 事件 | 数据 |
| --- | --- | --- | --- |
| `pickup` | `id, label, weapon?` | `note` | `id, first` |
| `stage` | `stage` | `checkpoint` | — |
| `door` | `id, shutter` | `locked` / `unlock` | `id, text` / `id, lock` |
| `shot` | `hit, hits, weapon` | `hit` | `id, kind, zone, bodyZone, x, y, z` |
| `kill` | `id, kind, x, z` | `kick` | `id, x, z, count` |
| `hurt` / `death` | `dmg, kind` / `kind` | `step` | `run, room, floor` |
| `weapon` | `id` | `reload` | `phase, weapon` |
| `keypad` / `codeOk` / `codeWrong` | `id…` | `holdCatch` | `id, notch` |
| `saved` | `id, text` | `chapterEnd` | `chapter, next, ending?` |
| `lamp` | `on` | | |

章节可以自己发的通用事件：`say { text, who: 'think' \| 'tip' \| 'pa' }`、`pa { id }`、`voice { id, sub, delay }`（见 3.1）、`scare { id }`（无通用反馈，留给 `view.event`）、`checkpoint`、`power`（合闸音 + 震动）。内置敌人还会发 `rise groan windup creak grab shatter nearMiss stalkerWake stalkerStep stalkerSwing stalkerStagger`。

### 3.1 语音 `voice`

```js
g.emit('voice', { id: 'ch2_signin' })               // 规则层（Node 里只是一条普通事件，不报错）
g.emit('voice', { id: 'ch3_zhou_1', delay: 1.5 })   // delay 秒后再开口（随游戏时间走，暂停时不计）
g.emit('voice', { id: 'ph_breathe', sub: false })   // 只出声，字幕自己另行处理
c.voice('ph_seven', { text: '七个。跟本子上写的一样。' })  // view 钩子里同样的功能，不经过事件队列
```

- `id` 是 `public/voice/manifest.json` 的键（台词源表 `tools/voice/lines.json`，改词后由 `tools/voice/build.py` 重新合成）。
- `sub` 默认为真：按角色样式显示 manifest 里的字幕（`broadcast*` → 广播、`phoebe` → 自语、`zhou` → 周叔、`*_phone` / `*_voicemail` / `hr_tape` → 听筒），插队显示，停留时长跟随语音时长。可选 `text`（字符串或数组）覆盖字幕文本，`style` 覆盖样式。
- 广播类（manifest `channel: 'pa'`）自动加叮咚提示音、压低配乐与环境底噪（ducking），约 1.7 秒后开口，并送进混响。
- 同一通道（`pa` / `phone` / `zhou` / `phoebe`）同时只播一条，新的淡出旧的。换章、读档、回标题会掐掉还没说完的。
- 语音文件缺失、解码失败、浏览器没有 AudioContext 时静默退回纯字幕。设置里「语音」音量为 0 即只看字幕。

## 4. 敌人

内置种类（`src/enemies.js`）与摆位参数：

- `hollow` 空壳：`stage`（最早苏醒阶段）、`wake: 'near'`（靠近或枪声唤醒，否则由脚本把 `state` 设成 `'chase'`）、`dist`、`state`、`hp`。
- `mannequin` 模特：看着不动。`to: [x, z]`（`arrangeMannequins(g)` 之后的站位）、`extra`（起初不在场）、`rooms`（只在菲比位于这些房间时逼近）、`pace`、`pack`（同时行动的数量）。
- `stalker` 店长：打不死只能打停。`pace`、`need`、`podium`；`state: 'dormant'` 起步，脚本叫醒。

新种类写在章节的 `kinds` 表里，载入时自动登记；可以从内置的派生：

```js
import { KINDS } from '../registry.js'
export default {
  kinds: {
    crawler: {
      ...KINDS.hollow, look: { skin: 0x40484a },      // rig: 用哪套骨骼（hollow | mannequin | stalker），look 换色
      spawn: (def) => ({ ...KINDS.hollow.spawn(def), h: 0.9, hp: 4 }),
      step(g, e, dt, view) { /* 每步行为 */ },
      hit(g, e, hit, effect) { /* hit: { zone, power, knock }；effect(zone) 发命中反馈 */ }
    }
  }
}
```

字段全表见 `enemies.js` 文件头：`spawn step hit hear prone low arms kickable kicked chasing deathLine`（规则）与 `rig look blood pose shown lift threat`（表现）。约定状态名：`hidden` 不渲染不结算、`dead`、`dormant`。可用 `g.moveToward(e, tx, tz, speed, dt)`、`g.canSee(ax, az, bx, bz)`、`g.hurt(…)`。

## 5. 装置

```js
import { holdDevice, keypadDevice } from '../devices.js'
devices: {
  lever: { use(g, t) { g.power = true; g.emit('power'); g.setStage(3) }, label: (g, t) => '拉下电闸' },
  safe: keypadDevice({ code: '0412', title: '保险柜', hint: (g, misses) => '提示文字', opened: (g, t) => {} }),
  crank: holdDevice({ time: 6, steps: 3, text: '按住 E 摇', active: (g, t) => g.stage === 4, done: (g, t) => g.setStage(5) })
}
```

- 普通装置：`use(g, t)`；可选 `label(g, t)` 动态提示、`step(g, t, dt, inp)` 每步。
- `keypadDevice`：状态在 `g.flags.<id>Seen / <id>Misses / <id>Open`；界面是通用的。
- `holdDevice`：进度在 `g.holds[id] = { v, notch, done }`，松手回落到最近一道棘齿，HUD 进度条自动显示。

## 6. 武器

内置 `pistol`（槽 1）、`shotgun`（槽 2，弹种 `shell`，8 颗弹丸、逐发装填、4.5 米内掀倒、不随机掉弹药）。数字键与滚轮切换、HUD、背包、存档、继承都是通用的。发枪只需摆一个物件：

```js
{ id: 'shotgun', kind: 'item', weapon: 'shotgun', ammo: 4, x, z, y, label: '霰弹枪' }
{ id: 'shells1', kind: 'item', ammo: 2, ammoType: 'shell', x, z, y, label: '霰弹' }
```

新武器 / 新弹种写在章节的 `weapons` / `ammo` 表里，字段见 `src/weapons.js` 文件头。

## 7. 画面与台词（只在浏览器里跑）

`view` 里的钩子从参数拿 three：`const { THREE, mesh, std } = ctx`，然后照常写 `new THREE.BoxGeometry(...)`。

`ctx.THREE` **不是整个 three 命名空间**，而是 `src/three-kit.js` 里列出的那一部分（几何体、材质、灯、向量、常用常量）。整个命名空间当成值传出去，打包器没法摇树，主包会多出约 180 kB。用到清单以外的类有两种办法：在 `src/three-kit.js` 的导入和 `kit` 对象里各补一个名字；或者在章节的画面文件里自己 `import { TubeGeometry } from 'three'`（只许具名导入，不要 `import * as THREE` 再把它传给别人）。取了清单里没有的名字会立刻抛出带名字的错误；`tests/smoke.mjs` 也会扫描 `src/chapters/` 的源码核对。规则钩子所在的文件仍然不要 import three。

| 钩子 | 说明 |
| --- | --- |
| `view.build(ctx)` | 搭本章专属模型。`ctx: { THREE, game, level, refs, mesh, std, box, tex, grime, boxGeo, mats, floors, wallMat, WALL_H }`；`mesh(geo, mat, x, y, z)` 自动加进本章的组（换章时整组销毁），要在 `update` 里用的对象存进 `refs` |
| `view.update(ctx, dt)` | 每帧；`ctx.time` 是累计秒 |
| `view.props[type](ctx, p)` | 替换某种道具的造型；`ctx.box(p)` 是默认盒子 |
| `view.things[id](ctx, t, grp)` | 替换某个物件的造型，往 `grp` 里加 |
| `view.event(ev, c)` | 规则事件 → 本章的声音和台词。`c: { game, scene, audio, ui, store, later, binding, voice }`；`voice(id, opts)` 同 3.1；`ui.say(text 或 [text…], 'think' \| 'tip' \| 'pa', 插队?)`、`later(秒, fn)`、`binding('interact')` 取键名、`audio.sting / creak / tone / noise…`、`scene.flicker(n) / shake(n)` |
| `view.start(c)` | 从章节起点开始游玩的那一刻（读档不触发） |
| `view.dispose(ctx)` | 换章、场景重建之前调用：收走本章挂在场景之外的东西（HUD 里的节点之类）。`level` 组里的模型不用管 |

## 8. 测试

每章一个文件 `tests/<id>.mjs`，用 `tests/helpers.mjs`：

```js
import assert from 'node:assert/strict'
import { Game } from '../src/game.js'
import { loadChapter } from '../src/chapters/index.js'
import { drive, checkChapter, idle, away, watching, dt } from './helpers.mjs'

const ch = await loadChapter('ch2')
checkChapter(ch)                       // 数据自洽：门挂在墙上、物件在房间里、敌人没嵌墙、装置有处理器…
const t = drive(new Game(ch))          // 用 ch.loadout 开局；new Game(ch, { carry }) / { save } 同理
t.use('memo', [3, 2.2])                // 站到这里、面向物件、确认提示、按互动
t.advance(60, { mz: -1 })              // 推进 60 步，按住前进
assert.equal(t.count('note'), 1)
t.use('lift', [8.8, 4])
assert.equal(t.last('chapterEnd').next, 'ch3')
console.log('ok · ch2')
```

每条规则都要有断言：阶段推进、每个装置、每种新敌人的行为、存读档（`new Game(ch, { save: JSON.parse(JSON.stringify(g.snapshot())) })` 后状态一致）、`debug(g, stage)` 每个阶段可继续跑。`node tests/core.mjs`、`node tests/smoke.mjs`、`npx vite build` 必须保持通过。

## 9. 调试

dev 模式或 URL 带 `?debug` 时有 `globalThis.__dbg = { game, scene, audio, ui, store, input, state, goto(chapterId, stage), look(yaw, pitch) }`。`await __dbg.goto('ch2', 3)` 直接进第二章第 3 阶段（用 `loadout` + 本章 `debug()`），不写本地存档。游玩中依次按 `w j z n b` 切换无敌。
