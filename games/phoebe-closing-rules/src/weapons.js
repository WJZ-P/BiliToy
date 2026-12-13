// 内置武器与弹药。规则层只认下面这些字段；章节可以用 registerWeapon 追加或覆盖。
//
// 武器字段：
//   slot      数字键槽位（1、2…），滚轮按槽位顺序切换
//   name / glyph / desc   HUD 与背包显示
//   ammo      弹药种类（AMMO 的键），备弹按种类独立计数
//   mag       弹仓容量
//   fireCd    两枪之间的最短间隔（秒）
//   reload    换弹时长；perRound 为真时是「每一发」的时长，逐发装填、可被开火打断
//   pellets   每次击发的弹丸数；spread 是散布半角（弧度），0 表示完全跟准星
//   dmg       每颗弹丸的伤害倍率（敌人自己按部位换算）
//   kick      开一枪丢掉多少准星收束（0..1）
//   knock     这个距离（米）以内命中会把敌人掀倒
//   splash    掀倒一只时，离它这么近（米）的同类也跟着倒、只吃两颗弹丸的伤害；不写就只倒中弹的那只
//   loud      枪声能传多远（米），给靠听觉的敌人用
//   drop      击杀随机补给：{ n, easy, spread, label }；不写就不随机掉，只能靠章节手摆
//   long      表现层用：长枪模型
import { registerWeapon, registerAmmo } from './registry.js'

registerAmmo('pistol', { name: '手枪弹药', glyph: '弹', desc: '省着用。越缺子弹，它们身上越容易翻到。' })
registerAmmo('shell', { name: '霰弹', glyph: '霰', desc: '红色的纸壳弹。数得过来的几发。' })

registerWeapon('pistol', {
  slot: 1, name: '手枪', glyph: '枪', ammo: 'pistol',
  desc: '保安的配枪。打头让它们硬直，打腿让它们跪下。',
  mag: 8, fireCd: 0.34, reload: 1.7, pellets: 1, spread: 0, dmg: 1, kick: 0.62, loud: 11,
  drop: { n: 3, easy: 2, spread: 3, label: '手枪弹药' }
})

// 第二章才发放。近距离一枪掀倒一片，远了只是擦伤；弹药不随机掉。
registerWeapon('shotgun', {
  slot: 2, name: '霰弹枪', glyph: '霰', ammo: 'shell',
  desc: '值班柜里的泵动霰弹枪。贴近了打，一枪能掀倒一片；一发一发地塞。',
  mag: 4, fireCd: 0.95, reload: 0.62, perRound: true, pellets: 8, spread: 0.085, dmg: 0.4, kick: 1, knock: 4.5, splash: 1.25, loud: 18,
  long: true
})
