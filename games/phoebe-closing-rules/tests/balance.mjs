// 难度校准：三章各一个「普通玩家」机器人（tests/bots/），固定随机种子连着打 20 局，
// 一局 = 第一章 → 第二章 → 第三章，生命、弹药、绷带和评级照常继承。
// 运行：node tests/balance.mjs            全部 20 局 + 断言
//       node tests/balance.mjs 5 ch2 -v   只跑 5 局、只看第二章、逐局打印
// 目标（断言在文件末尾）：每章都能通关、不卡死；大多数人每章倒下不超过两次；连续倒下以后评级明显放水。
// 统计结果抄在 docs/balance.md。
import assert from 'node:assert/strict'
import { loadChapter } from '../src/chapters/index.js'
import { Bot, seeded, summarize, row } from './bots/human.mjs'
import { ch1 } from './bots/ch1.mjs'
import { ch2 } from './bots/ch2.mjs'
import { ch3 } from './bots/ch3.mjs'

export const BRAINS = { ch1, ch2, ch3 }
const IDS = ['ch1', 'ch2', 'ch3']

// 一位玩家的一整局。o.human 覆盖人的参数（比如更准、更快），o.only 只跑某一章（用章节自己的默认装备开局）
export async function playAll(seed, o = {}) {
  const out = {}
  let carry = null
  for (const id of IDS) {
    if (o.only && o.only !== id) continue
    const ch = await loadChapter(id)
    const r = seeded(seed * 31 + IDS.indexOf(id), () => new Bot(ch, BRAINS[id], seed, { carry, human: o.human }).run())
    out[id] = r
    // 这一章没走完：下一章按章节选择的默认装备开局，免得一局卡住连累后面两章的数据
    carry = r.carry
  }
  return out
}

// 零弹药排查：把一局里摸到过的每个检查点都拿出来，子弹全部清零，换一位玩家从那儿打到章末。
// 任何一个走不完，就是「带着空枪读档以后哪儿也去不了」的软锁。返回走不完的那几个
export async function drySweep(seed = 1, o = {}) {
  const bad = []
  let checked = 0
  let carry = null
  for (const id of IDS) {
    const ch = await loadChapter(id)
    const first = seeded(seed * 31 + IDS.indexOf(id), () => new Bot(ch, BRAINS[id], seed, { carry }).run())
    carry = first.carry
    if (o.only && o.only !== id) continue
    for (const [i, save] of first.saves.entries()) {
      const s = JSON.parse(JSON.stringify(save))
      for (const w of Object.values(s.p.weapons || {})) w.mag = 0
      for (const k in s.p.ammo || {}) s.p.ammo[k] = 0
      s.drops = (s.drops || []).filter((d) => !d.ammo)
      const r = seeded(seed * 97 + i, () => new Bot(ch, BRAINS[id], seed + 100 + i, { save: s }).run())
      checked++
      if (o.verbose) console.log(`　　${id} 检查点 ${i}（阶段 ${save.stage}）空枪重开：${r.ok ? '通关' : r.stuck} · 倒下 ${r.deaths} · ${(r.time / 60).toFixed(1)} 分`)
      if (!r.ok) bad.push(`${id} 阶段 ${save.stage}：${r.stuck}`)
    }
  }
  return { bad, checked }
}

const main = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())
if (main) {
  const args = process.argv.slice(2)
  const n = Number(args.find((a) => /^\d+$/.test(a)) || 20)
  const only = args.find((a) => IDS.includes(a))
  const verbose = args.includes('-v')
  const runs = { ch1: [], ch2: [], ch3: [] }
  for (let seed = 1; seed <= n; seed++) {
    const r = await playAll(seed, { only })
    for (const id in r) {
      runs[id].push(r[id])
      const q = r[id]
      if (verbose) console.log(`#${seed} ${id} ${q.ok ? '通关' : '未通关 ' + q.stuck} · 倒下 ${q.deaths}${q.deathsAt.length ? '（' + q.deathsAt.join(' ') + '）' : ''} · ${(q.time / 60).toFixed(1)} 分 · 生命 ${q.hp} 绷带 ${q.bands} 手枪弹 ${q.pistol} 霰弹 ${q.shell} · 开枪 ${q.shots} 中 ${q.hits} · 受伤 ${q.dmg} · 违规 ${q.viol} · 评级 ${q.rank.toFixed(1)}`)
    }
  }
  const sum = {}
  for (const id of IDS) {
    if (!runs[id].length) continue
    sum[id] = summarize(runs[id])
    console.log(row(id, sum[id]))
    if (Object.keys(sum[id].deathsAt).length) console.log('　　倒下的地方（阶段:死因 次数）', JSON.stringify(sum[id].deathsAt))
    if (sum[id].stuck.length) console.log('　　没走完：', sum[id].stuck.join('；'))
  }
  if (n >= 20 && !only) {
    for (const id of IDS) {
      const s = sum[id]
      assert.equal(s.clear, s.n, `${id}：有人没通关 ${s.stuck.join('；')}`)
      assert.ok(s.deaths.med <= 2, `${id}：倒下次数的中位数 ${s.deaths.med} 超过 2`)
      assert.ok(s.deaths.over2 <= s.n * 0.2, `${id}：${s.deaths.over2} 局倒下超过两次`)
      assert.ok(s.deaths.avg >= 0.1, `${id}：没有人倒下过，这一章对普通玩家没有压力`)
    }
    const sweep = await drySweep(1, { verbose })
    assert.deepEqual(sweep.bad, [], '带着空枪读档以后走不完的检查点')
    console.log(`ok · balance · 零弹药从 ${sweep.checked} 个检查点重开都能通关`)
  }
}
