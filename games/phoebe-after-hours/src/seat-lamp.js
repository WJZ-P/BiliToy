// 白鲸百货 · 留一盏灯。Only five durable story states; no timers, inventory,
// map changes or quest flags. The desk has a duplicate print, not a lock.
const states = ['unseen', 'stamp', 'thread', 'ready', 'lit']
const clues = [
  {id:'stamp', label:'看相纸角落', text:'「台上摄影 · 散场前」。画面左边，破开的幕布透着光。'},
  {id:'thread', label:'放大扶手', text:'最后一排，照片右边紧挨过道的扶手上，缠着一圈蓝毛线。大肥鱼：「跟钥匙上那个结一样。」'}
]
const seats = ['前排', '后排'].flatMap((row, i) => [1,2,3,4].map(number =>
  Object.freeze({id:(i ? 'B' : 'A') + number, row, number})))
Object.freeze(seats)

// Audience faces north (-Z). Photo taken onstage, facing south (+Z).
// The rear aisle seat on the right of the photo is the west bench's B2.
const answer = 'B2'
const payoff = '小灯亮了。座位登记卡的背面，铅笔字挤成两行：「姐，散场了就朝我这盏走。我跟他们说，是我怕黑。」'
  + '\n大肥鱼悄悄松开了菲比的袖口。\n菲比：「……能再牵一会儿吗？我也怕黑。」'

export function validLampSave(value, progress = {}) {
  if (value === undefined || value === 'unseen') return true
  return states.includes(value) && progress?.gateOpen === true
}

export function createSeatLamp(saved = 'unseen') {
  if (!states.includes(saved)) throw new TypeError('Invalid seat lamp state')
  let state = saved

  function canUse(progress) {
    return progress?.gateOpen === true &&
      (progress.bossTriggered === false || progress.bossDead === true)
  }

  function preview(site, progress) {
    const desk = site === 'desk'
    const available = (desk || site === 'photo') && canUse(progress)
    const lit = state === 'lit'
    const ready = lit || state === 'ready'
    const details = clues.map(({id,label,text}) => ({
      id, label, text: ready || state === id ? text : null
    }))
    const count = ready ? 2 : state === 'unseen' ? 0 : 1
    const instruction = !available ? '现在不能查看。'
      : lit ? '后排 B2 的灯亮了。'
      : !ready ? '查看照片上的两处细节（' + count + '/2）。'
      : !desk ? '去检票口东墙的座灯台，给弟弟的座位留一盏灯。'
      : '面向舞台，破幕布在右边。哪盏灯旁边系着蓝毛线？'
    return {
      site, available, lit, ready, details, seats, instruction,
      title:'留一盏灯',
      intro:desk
        ? '散场服务 · 替走散的人留一盏座灯。灯台下压着一张剧场照片。'
        : '照相机里卡着一张剧场照片。背面写着：「散场别挤，等我把灯打开。」',
      payoff:lit ? payoff : null, litSeat:lit ? answer : null
    }
  }

  function choose(site, id, progress) {
    const done = (ok, feedback, justLit = false) => ({
      ok, feedback, justLit, preview:preview(site,progress)
    })
    if ((site !== 'desk' && site !== 'photo') || !canUse(progress))
      return done(false, '现在不能查看。')
    if (state === 'lit') return done(false, '这盏灯已经亮了。')
    const clue = clues.find(item => item.id === id)
    if (clue) {
      if (state === 'unseen') state = id
      else if (state !== id) state = 'ready'
      return done(true, clue.text)
    }
    if (site !== 'desk' || !seats.some(seat => seat.id === id))
      return done(false, '请在检票口东墙的座灯台上选座。')
    if (state !== 'ready') return done(false, '灯台上也有照片。先看看两处细节。')
    if (id !== answer) {
      const hint = id[0] === 'A' ? '这排离舞台太近了。蓝毛线在最后一排。'
        : id === 'B1' || id === 'B4' ? '这个座位贴着墙。毛线就在过道旁。'
        : '看一眼破幕布。相机从台上往下拍，照片的左右和座位图正好相反。'
      return done(false, hint)
    }
    state = 'lit'
    return done(true, '后排 B2 亮起了一盏小灯。', true)
  }

  return {canUse, preview, choose, checkpoint:() => state}
}
