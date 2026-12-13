// 章节目录与懒加载。章节正文各自一个文件，进到那一章才 import（Vite 会拆成独立的块，Node 测试里同样可用）。
// 目录里只放标题页和章节选择要用的那一点信息，免得为了列个菜单就把三章都读进来。
import { registerKind, registerWeapon, registerAmmo } from '../registry.js'

export const CHAPTERS = [
  { id: 'ch1', kicker: '第一章', title: '闭店', load: () => import('./ch1.js') },
  { id: 'ch2', kicker: '第二章', title: '负一层', load: () => import('./ch2.js') },
  { id: 'ch3', kicker: '第三章', title: '营业中', load: () => import('./ch3.js') }
]
export const FIRST = CHAPTERS[0].id

const loaded = {}

export const chapterInfo = (id) => CHAPTERS.find((c) => c.id === id) || null

// 已经载入过的章节（同步）。背包里翻别的章节的文档时用。
export const getChapter = (id) => loaded[id] || null

// 载入章节并把它自带的敌人种类 / 武器 / 弹药登记进注册表（装置是章节内部的，按 ch.devices 查）。
// 章节不存在、文件还没写、或者加载出错时返回 null —— 调用方据此停在「未完待续」，而不是报错。
export async function loadChapter(id) {
  if (loaded[id]) return loaded[id]
  const info = chapterInfo(id)
  if (!info) return null
  try {
    const ch = (await info.load()).default
    if (!ch || ch.id !== id) return null
    for (const k in ch.kinds || {}) registerKind(k, ch.kinds[k])
    for (const k in ch.weapons || {}) registerWeapon(k, ch.weapons[k])
    for (const k in ch.ammo || {}) registerAmmo(k, ch.ammo[k])
    ch.kicker ??= info.kicker
    ch.title ??= info.title
    return (loaded[id] = ch)
  } catch (err) {
    console.warn('章节载入失败：' + id, err)
    return null
  }
}

// 这一章在全部文档里的位置：{ ch, id } → 文档正文
export function noteOf(chId, id) {
  return loaded[chId]?.notes?.[id] || null
}
