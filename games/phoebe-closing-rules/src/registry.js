// 注册表：通用数值 + 敌人种类 / 武器 / 弹药 / 装置。章节用它扩展玩法，通用层不需要认识具体章节。
// 这里不 import 任何别的模块，免得规则层出现循环依赖。

export const CFG = {
  R: 0.32, WALK: 2.7, RUN: 4.9, AIM: 1.25, BACK: 2.0,
  HEAL: 1.5, HEAL_HP: 45, HOLLOW_HP: 6, STALKER_STUN: 6, DT: 1 / 60,
  KICK_TIME: 0.65, KICK_CONTACT: 0.2, KICK_REACH: 2.3, WINDUP: 0.72, SWAP: 0.4,
  // 每连着倒下一次，重试时动态难度再降这么多；连着倒下两次以上，读档回来生命至少补到 RETRY_HP、身上至少有一卷绷带
  RETRY_EASE: 2, RETRY_HP: 70,
  // 店长挥中一下（一层、负一层的那位；顶层追违规的那位在章节里另写）
  STALKER_SWING: 40,
  // 所有的枪都打空了还扣扳机：从衣袋里摸出这么几发手枪弹，隔这么多秒才有下一次
  DRY_ROUNDS: 3, DRY_CD: 18
}

export const KINDS = {}
export const WEAPONS = {}
export const AMMO = {}
export const DEVICES = {}

// 同名再注册会覆盖：章节可以用 { ...KINDS.hollow, step() {} } 派生出自己的变体。
export const registerKind = (id, def) => (KINDS[id] = { ...def, id })
export const registerWeapon = (id, def) => (WEAPONS[id] = { ...def, id })
export const registerAmmo = (id, def) => (AMMO[id] = { ...def, id })
export const registerDevice = (id, def) => (DEVICES[id] = { ...def, id })

export const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b))
