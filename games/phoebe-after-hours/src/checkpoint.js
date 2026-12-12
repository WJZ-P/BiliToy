import { createInventory } from './inventory.js'
import { validArcadeSave } from './arcade-choice.js'
import { validLampSave } from './seat-lamp.js'

// One chapter, one local slot. A milestone stores the NEXT objective; only a
// continuous prefix of the quest can be restored. A boss fight is never a save.
export const CHECKPOINT_KEY='after-hours.chapter1.checkpoint.v1'
const stages=['panel','archive','locker','tank','shutter','door','office','pump',
  'return','arcade','arenaApproach','boss','seal','escape']
const flags=['power','frameFound','hasKey','rescued','shutterSeen','doorSeen','officeSeen',
  'pumpKey','gateOpen','arcadeSeen','bossTriggered','bossDead','seal']
const stops={
  entry:   ['南门 · 入场','spawn',['panel']],
  power:   ['西侧配电箱 · 已通电','panel',['archive']],
  rescue:  ['水族展厅 · 已救出大肥鱼','tank',['shutter']],
  refuge:  ['余晖补给站','keeper',['panel','archive','locker','tank','shutter','door','pump','return','arcade','arenaApproach','seal','escape']],
  pump:    ['北侧泵房 · 已取钥匙','pump',['return']],
  gate:    ['货运闸门 · 已开启','door',['arcade']],
  theatre: ['潮汐剧场 · 检票口','arenaApproach',['arenaApproach']],
  curtain: ['潮汐剧场 · 谢幕','seal',['seal']],
  ticket:  ['潮汐剧场 · 已取凭证','seal',['escape']]
}

function decode(raw,supplyCount,entryCount){
  if(!raw||raw.length>16384)return null
  try{
    const row=JSON.parse(raw)
    if(row?.version!==1||typeof row.point!=='string'||!Object.hasOwn(stops,row.point))return null
    const [label,marker,allowed]=stops[row.point]
    if(!allowed.includes(row.stage)||!Number.isSafeInteger(row.savedAt)||row.savedAt<=0||
      row.savedAt>8640000000000000||!Number.isSafeInteger(row.seconds)||row.seconds<0||
      !Number.isInteger(row.hp)||row.hp<1||row.hp>100||!row.inventory||
      !Array.isArray(row.grabbed)||row.grabbed.length!==supplyCount||
      !row.grabbed.every(x=>typeof x==='boolean')||
      !Array.isArray(row.entryPending)||row.entryPending.length!==entryCount||
      !row.entryPending.every(x=>typeof x==='boolean'))return null
    const n=stages.indexOf(row.stage)
    if(n<0)return null
    const progress=Object.fromEntries(flags.map((key,i)=>[key,i<n]))
    if(!validArcadeSave(row.arcadeChoice,progress)||!validLampSave(row.seatLamp,progress))return null
    return {point:row.point,marker,label,stage:row.stage,seconds:row.seconds,savedAt:row.savedAt,
      hp:row.hp,grabbed:row.grabbed,entryPending:row.entryPending,arcadeChoice:row.arcadeChoice??'unused',seatLamp:row.seatLamp??'unseen',progress,inv:createInventory(row.inventory)}
  }catch{return null}
}

export function createCheckpointStore(supplyCount,{entryCount=2,key=CHECKPOINT_KEY,storage=()=>localStorage}={}){
  let raw=null,persistent=false
  try{raw=storage().getItem(key);persistent=true}catch{/* Storage disabled by the host. */}
  const load=()=>decode(raw,supplyCount,entryCount)
  function summary(){
    const data=load()
    if(!data)return null
    const {label,seconds,savedAt}=data
    return {label,seconds,savedAt,persistent}
  }
  function save({point,stage,seconds,hp,grabbed,entryPending,inventory,arcadeChoice,seatLamp}){
    const next=JSON.stringify({version:1,point,stage,seconds:Math.floor(seconds),hp,grabbed,entryPending,
      inventory,arcadeChoice,seatLamp,savedAt:Date.now()})
    if(!decode(next,supplyCount,entryCount))return false
    raw=next
    // Write one complete record. Quota or storage denial must not stop play.
    try{storage().setItem(key,next);persistent=true}catch{persistent=false}
    return true
  }
  function clear(){
    raw=null
    try{storage().removeItem(key)}catch{persistent=false}
  }
  return {load,summary,save,clear}
}
