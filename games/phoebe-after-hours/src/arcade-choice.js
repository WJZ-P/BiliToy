// 最后一枚 · the machine is already in free service mode. One deliberate,
// deterministic choice per run. No wallet, inventory, random roll or timer.
export const NURSE_HEAL = 25
export const RECORDER_SECONDS = 1.2

const states = ['unused', 'nurse', 'recorder', 'played']

// Existing v1 saves have no arcadeChoice field. A running boss fight is
// never a checkpoint, so an already played recording requires a cleared boss.
export function validArcadeSave(value, progress = {}) {
  if (value === undefined || value === 'unused') return true
  return states.includes(value) && progress.gateOpen === true &&
    (value !== 'played' || progress.bossDead === true)
}

export function createArcadeChoice(saved = 'unused') {
  if (!states.includes(saved)) throw new TypeError('Invalid arcade choice')
  let state = saved

  function canUse(gateOpen, bossTriggered) {
    return state === 'unused' && gateOpen === true && bossTriggered === false
  }

  // Read-only. Recompute on confirm, not from a potentially stale button.
  function preview({gateOpen, bossTriggered, hp, maxHp = 100} = {}) {
    const available = canUse(gateOpen, bossTriggered) &&
      Number.isSafeInteger(hp) && Number.isSafeInteger(maxHp) && hp > 0 && hp <= maxHp
    return {
      available,
      heal: available ? Math.min(NURSE_HEAL, maxHp - hp) : 0,
      extraSeconds: available ? RECORDER_SECONDS : 0
    }
  }

  function choose(id, context) {
    if (id === 'cancel') return {ok:false, reason:'cancelled'}
    const offer = preview(context)
    if (!offer.available) return {ok:false, reason:'unavailable'}
    if (id !== 'nurse' && id !== 'recorder') return {ok:false, reason:'invalid'}
    if (id === 'nurse' && !offer.heal) return {ok:false, reason:'full'}
    state = id
    const heal = id === 'nurse' ? offer.heal : 0
    return {ok:true, heal, feedback:heal
      ? '护士鲸轻轻响了两声。体力 +' + heal
      : '录音鲸记住了你的声音。第二阶段第一次红圈预警延长 ' + RECORDER_SECONDS + ' 秒。'}
  }

  // Only invoke at the instant a real floor cue is emitted, never in a
  // preview, phase-change animation, animation tick or cooldown check.
  function takeWarningBonus(phase) {
    if (phase !== 2 || state !== 'recorder') return 0
    state = 'played'
    return RECORDER_SECONDS
  }

  return {canUse, preview, choose, takeWarningBonus, checkpoint:() => state}
}
