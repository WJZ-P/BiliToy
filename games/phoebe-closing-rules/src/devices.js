// 可交互装置。things 里 kind: 'device' 的物件按 device（缺省用自己的 id）查处理器：
// 先查章节的 devices 表，再查全局 DEVICES。处理器是一个普通对象：
//   use(game, thing)                按下互动键
//   step?(game, thing, dt, inp)     每个模拟步（按住类装置用）
//   label?(game, thing)             动态提示文字，缺省用 thing.label
//   tryCode?/hint?(game, thing…)    密码盘（见 keypadDevice）
//   hold?                           按住进度条的显示参数（见 holdDevice）
// 下面两个工厂覆盖最常见的两类；别的装置直接在章节里写 { use() {} } 即可。
import { registerDevice } from './registry.js'

// 存档点：把生命补到下限并写检查点。thing.heal 可改下限，thing.toast 是提示文字。
registerDevice('save', {
  use(g, t) {
    g.p.hp = Math.max(g.p.hp, t.heal ?? 60)
    g.emit('saved', { id: t.id, text: t.toast })
    g.emit('checkpoint')
  }
})

// 按住互动键累积进度的装置（手拉链、摇把…）。松手回落到最近一道棘齿；进度存在 game.holds[id]。
// o: { time 拉满秒数, steps 分几段（steps-1 道棘齿）, radius, decay, text, unit,
//      active(g, t) 当前是否可拉, done(g, t) 拉满时, use?(g, t) 按一下互动键时 }
export function holdDevice(o) {
  const steps = o.steps || 1
  return {
    hold: { text: '按住', unit: '', ...o, steps },
    use: o.use,
    step(g, t, dt, inp) {
      if (!o.active(g, t)) {
        if (g.holding === t.id) g.holding = null
        return
      }
      const p = g.p
      const h = g.holds[t.id] ||= { v: 0, notch: 0 }
      const near = Math.hypot(p.x - t.x, p.z - t.z) < (o.radius || 2)
      const on = near && inp.interactHeld && !inp.aim && p.hurt <= 0 && !p.kick && p.reload <= 0 && p.heal <= 0
      if (on) g.holding = t.id
      else if (g.holding === t.id) g.holding = null
      if (on) h.v += dt / o.time
      else h.v = Math.max(h.notch / steps, h.v - dt * (o.decay ?? 0.06))
      const notch = Math.min(steps - 1, Math.floor(h.v * steps))
      if (notch > h.notch) {
        h.notch = notch
        g.emit('holdCatch', { id: t.id, notch })
      }
      if (h.v >= 1) {
        h.v = 1
        h.done = true
        g.holding = null
        o.done(g, t)
      }
    }
  }
}

// 数字密码盘。状态记在 flags：<id>Seen 看过、<id>Misses 输错次数、<id>Open 已打开。
// o: { code, title, hint(g, misses) 提示文字, wrong?(g, misses), opened?(g, t) 打开后再互动 }
export function keypadDevice(o) {
  return {
    pad: o,
    use(g, t) {
      if (g.flags[t.id + 'Open']) return o.opened?.(g, t)
      g.flags[t.id + 'Seen'] = true
      g.pad = t.id
      g.emit('keypad', { id: t.id, title: o.title, digits: o.code.length })
    },
    hint: (g, t) => o.hint(g, g.flags[t.id + 'Misses'] || 0),
    tryCode(g, t, code) {
      const f = g.flags
      if (f[t.id + 'Open']) return true
      if (code !== o.code) {
        const misses = f[t.id + 'Misses'] = (f[t.id + 'Misses'] || 0) + 1
        o.wrong?.(g, misses)
        g.emit('codeWrong', { id: t.id, misses, hint: o.hint(g, misses) })
        return false
      }
      f[t.id + 'Open'] = true
      g.emit('codeOk', { id: t.id })
      return true
    }
  }
}
