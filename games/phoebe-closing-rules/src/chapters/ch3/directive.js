// 广播指令（第三章的核心规则，Node 可测）：广播直接对「顾客」下命令，红绿灯式。
//   stop 「请所有顾客停止走动」：生效期间不许走（转视角、举枪、开枪、踢都不算走）
//   eyes 「请顾客闭上眼睛」：整层熄灯，生效期间手电必须关着——亮着的，算睁着
// 一条指令分两段：warn 预告（叮咚 + 念词 + HUD），on 生效。违反不即死：发 violation 事件，
// 后果由章节脚本决定（教学区只吓一下；回廊里店长下台；店长战里指令当场作废）。
// 状态挂在 g.dir 上，不进存档：读档回来指令已经过去了。

// 预告时长跟着录音走：百货自己播的先「叮咚」（LEAD 秒）再念词，念完的那一刻生效；
// 老周替菲比念的不敲叮咚，开口就算，留给人站定的时间短得多。
export const LEAD = 1.7
const WARN = { store: { stop: 5, eyes: 4.6 }, zhou: { stop: 2.2, eyes: 2.2 } }
// 宽限：松开方向键后还会滑一小步；关手电也要给一个反应时间
const GRACE = { stop: 0.28, eyes: 0.6 }
const REARM = 1.6

// kind: 'stop' | 'eyes'；len: 生效秒数；src: 'store' 百货自己播的 | 'zhou' 老周替菲比念的
export function announce(g, kind, len, src = 'store') {
  if (g.dir || g.p.dead || g.ended) return false
  g.dir = { kind, len, src, phase: 'warn', warn: (WARN[src] || WARN.store)[kind], t: 0, viol: 0, cool: 0, count: 0 }
  g.emit('directive', { kind, phase: 'warn', src, len })
  return true
}

export const directive = (g, kind) => g.dir && g.dir.phase === 'on' && (!kind || g.dir.kind === kind) ? g.dir : null

// how: 'end' 正常结束 | 'broken' 被违反打断 | 'cut' 脚本收走（不出声）
export function endDirective(g, how = 'end') {
  const d = g.dir
  if (!d) return
  g.dir = null
  // 「闭上眼睛」是整层一起黑的：结束时把灯还回来
  if (d.kind === 'eyes' && d.phase === 'on') g.power = true
  g.emit('directive', { kind: d.kind, phase: how, src: d.src, clean: d.count === 0, was: d.phase })
}

// 每步（玩家移动之后）调用。onViolation(g, d) 由章节给。
export function stepDirective(g, dt, inp, onViolation) {
  const d = g.dir
  if (!d) return
  const p = g.p
  d.t += dt
  if (d.phase === 'warn') {
    if (d.t < d.warn) return
    d.phase = 'on'
    d.t = 0
    if (d.kind === 'eyes') g.power = false
    g.emit('directive', { kind: d.kind, phase: 'on', src: d.src, len: d.len })
    return
  }
  d.cool = Math.max(0, d.cool - dt)
  // 被打退的那一下不算自己走的；按住类装置本来就把人钉在原地
  const breaking = d.kind === 'stop'
    ? (inp.mx !== 0 || inp.mz !== 0) && p.speed > 0.3 && p.hurt <= 0 && !g.holding
    : p.lamp !== false && g.blackout <= 0
  d.breaking = breaking
  d.viol = breaking ? d.viol + dt : Math.max(0, d.viol - dt * 2)
  if (breaking && d.viol > GRACE[d.kind] && d.cool <= 0) {
    d.viol = 0
    d.cool = REARM
    d.count++
    g.emit('violation', { kind: d.kind, n: d.count, src: d.src })
    onViolation(g, d)
  }
  if (g.dir === d && d.t >= d.len) endDirective(g)
}

// HUD 提示条：{light} 由界面层换成当前键位
export function directiveHud(g) {
  const d = g.dir
  if (!d) return null
  const stop = d.kind === 'stop'
  if (d.phase === 'warn') {
    // 叮咚响着的时候还不知道它要念哪一条
    if (d.src === 'store' && d.t < LEAD) return { kind: 'warn', v: d.t / d.warn, text: '广播　·　请注意' }
    return { kind: 'warn', v: d.t / d.warn, text: stop ? '广播　·　准备停下' : '广播　·　准备关掉手电 [{light}]' }
  }
  const v = 1 - d.t / d.len
  if (stop) return { kind: d.breaking ? 'bad' : 'stop', v, text: '停止走动' }
  return { kind: d.breaking ? 'bad' : 'eyes', v, text: d.breaking ? '闭上眼睛　·　按 {light} 关掉手电' : '闭上眼睛' }
}
