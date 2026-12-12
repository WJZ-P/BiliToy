// Chapter 1 · local, deterministic bag/merchant state. The ledger never handles
// input, scene transitions or quest flags. All indices into pack / quickSlots
// are zero-based; numeric weapon keys (1, 2) are one-based.
export const BAG_SIZE = 9
export const ITEMS = Object.freeze(Object.fromEntries(Object.entries({
  light: {name:'拾光',kind:'weapon',slot:1,mag:8,ammoId:'lightAmmo',limit:1,
    description:'琥珀星灯照亮一小片夜色。每次消耗 1 枚星灯芯，光点恢复得快。'},
  tide: {name:'鲸歌',kind:'weapon',slot:2,mag:4,ammoId:'tideAmmo',limit:1,
    description:'双音共鸣让回声停留更久。每次消耗 1 枚潮音匣，威力更强，间隔也更长。'},
  lightAmmo: {name:'星灯芯',kind:'ammo',limit:24,price:12,bundle:8,sellPrice:1,
    description:'拾光专用的琥珀色光芯。装备拾光后，按 R 补能。'},
  tideAmmo: {name:'潮音匣',kind:'ammo',limit:12,price:14,bundle:4,sellPrice:2,
    description:'鲸歌专用的潮汐结晶。装备鲸歌后，按 R 补能。'},
  medkit: {name:'急救包',kind:'heal',limit:3,price:16,bundle:1,sellPrice:7,
    description:'药棉下压着一张猫咪贴纸。使用后恢复最多 35 点体力。'},
  bubble: {name:'泡泡雷',kind:'throw',limit:3,price:18,bundle:1,sellPrice:8,
    description:'泡泡破开时，附近的回声会一同受伤。用它击倒的回声不会孵化。'},
  flash: {name:'闪光弹',kind:'throw',limit:3,price:12,bundle:1,sellPrice:5,
    description:'星屑能让附近的回声短暂停顿。如果倒地的回声还在蠕动，趁它孵化前投出。'}
}).map(([id,details])=>[id,Object.freeze({id,...details})])))

const modelIds=['light','tide']
const offers=['lightAmmo','tideAmmo','medkit','bubble','flash']
const valid=n=>Number.isSafeInteger(n)&&n>0
const fail=feedback=>({ok:false,feedback})
const view=rows=>Object.freeze(rows.map(row=>row&&Object.freeze(row)))
const noRoom='背包已满，先清出一格再试。'

export function createInventory(saved){
  // Weapons are protected. One weapon occupies one cell, and only the spare
  // charges occupy stackable cells. Story keys and the wallet never use slots.
  const pack=Array(BAG_SIZE).fill(null)
  const remaining={lightAmmo:5,tideAmmo:4,medkit:3,bubble:2,flash:2}
  const quickSlots=['bubble','flash']
  const loaded={light:8,tide:4}
  let weapon=1, credits=48, cache=null
  const total=id=>pack.reduce((n,v)=>n+(v?.id===id?v.qty:0),0)
  const active=()=>ITEMS[modelIds[weapon-1]]
  const space=id=>pack.reduce((n,v)=>n+(!v?ITEMS[id].limit:v.id===id?ITEMS[id].limit-v.qty:0),0)
  function changed(feedback,fields={}){
    cache=null
    return {ok:true,feedback,...fields}
  }
  // Fill partial stacks first; no compaction so the other eight positions stay stable.
  function add(id,qty){
    for(const s of pack)if(s?.id===id&&qty>0){
      const n=Math.min(qty,ITEMS[id].limit-s.qty)
      s.qty+=n;qty-=n
    }
    for(let i=0;qty>0&&i<pack.length;i++)if(!pack[i]){
      const n=Math.min(qty,ITEMS[id].limit)
      pack[i]={id,qty:n};qty-=n
    }
  }
  function take(slot,qty){
    pack[slot].qty-=qty
    if(pack[slot].qty===0)pack[slot]=null
  }
  function consume(id,qty){
    // Empty the smallest stack first so that a free slot appears sooner.
    const indices=pack.map((s,i)=>s?.id===id?i:-1).filter(i=>i!==-1).sort((a,b)=>pack[a].qty-pack[b].qty)
    for(const i of indices){
      const n=Math.min(qty,pack[i].qty)
      take(i,n);qty-=n
      if(!qty)return
    }
  }
  const at=i=>Number.isInteger(i)&&i>=0&&i<BAG_SIZE?pack[i]:null
  function earn(qty){
    if(!valid(qty)||!Number.isSafeInteger(credits+qty))return fail('鲸币数量无效。')
    credits+=qty
    return changed(`鲸币 +${qty}`,{id:'credits',qty})
  }
  function pick(id,qty=1){
    if(id==='credits')return earn(qty)
    if(!offers.includes(id)||!valid(qty))return fail('这件物品无法拾取。')
    if(space(id)<qty)return fail(noRoom)
    add(id,qty)
    return changed(`收好 ${ITEMS[id].name} ×${qty}`,{id,qty})
  }
  function equip(slot){
    if(slot!==1&&slot!==2)return fail('没有这件装备。')
    weapon=slot
    return changed(`已装备 ${active().name}`,{id:active().id,slot})
  }
  function fire(){
    const w=active()
    if(!loaded[w.id])return fail(total(w.ammoId)?'按 R 补能':`${ITEMS[w.ammoId].name} 已用完`)
    loaded[w.id]--
    return changed('',{id:w.ammoId,qty:1,ammo:loaded[w.id]})
  }
  function reload(){
    const w=active()
    const n=Math.min(w.mag-loaded[w.id],total(w.ammoId))
    if(!n)return fail(loaded[w.id]===w.mag?'能量已满':`${ITEMS[w.ammoId].name} 不足`)
    consume(w.ammoId,n);loaded[w.id]+=n
    return changed(`${w.name} 补能 +${n}`,{id:w.ammoId,qty:n})
  }
  function rescue(){
    // The caller must gate this to a mandatory arena encounter.
    if(loaded.light||loaded.tide||total('lightAmmo')||total('tideAmmo'))return fail('仍有可用能量。')
    loaded.light=6;weapon=1
    return changed('应急供能 · 已切回拾光 +6',{id:'lightAmmo',qty:6})
  }
  function use(slot,hp,maxHp=100){
    const s=at(slot)
    if(s?.id!=='medkit')return fail('请选择急救包。')
    if(!Number.isFinite(hp)||!Number.isFinite(maxHp)||hp<0||maxHp<=hp)return fail('体力已满，无需使用。')
    const heal=Math.min(35,maxHp-hp)
    take(slot,1)
    return changed(`体力恢复 +${heal}`,{id:s.id,qty:1,heal})
  }
  function assign(slot,key){
    const s=at(slot)
    if(!s||ITEMS[s.id].kind!=='throw'||(key!==0&&key!==1))return fail('请选择要绑定的投掷物。')
    const old=quickSlots.indexOf(s.id)
    if(old>=0&&old!==key)quickSlots[old]=quickSlots[key]
    quickSlots[key]=s.id
    return changed(`${ITEMS[s.id].name} 已绑定到 ${key+3}`,{id:s.id,key})
  }
  function quick(key){
    if(key!==0&&key!==1)return fail('快捷键无效。')
    const id=quickSlots[key]
    if(!id||!total(id))return fail(`${ITEMS[id]?.name||'投掷物'} 已用完`)
    consume(id,1)
    return changed(`${ITEMS[id].name}　剩余 ${total(id)}`,{id,qty:1,key})
  }
  function drop(slot){
    const s=at(slot)
    if(!s||!offers.includes(s.id))return fail('随身装备无法丢弃。')
    pack[slot]=null
    return changed(`已丢弃 ${ITEMS[s.id].name} ×${s.qty}`,{...s,slot})
  }
  // Pack positions are independent of equipment keys, loaded charges and
  // throw bindings. Exchanging cells must not trigger an equip or reload.
  function move(slot,to){
    const source=at(slot)
    if(!source||!Number.isInteger(to)||to<0||to>=BAG_SIZE||slot===to)
      return fail('请选择另一个背包格。')
    const target=pack[to], item=ITEMS[source.id]
    if(target?.id===source.id){
      const n=Math.min(source.qty,item.limit-target.qty)
      if(n===0)return fail('目标格已叠满。')
      target.qty+=n
      take(slot,n)
      return changed(`已合并 ${item.name} ×${n}`,{slot,to,qty:n})
    }
    pack[to]=source
    pack[slot]=target
    return changed(target?`${item.name} 和 ${ITEMS[target.id].name} 已交换`:`${item.name} → 第 ${to+1} 格`,{slot,to})
  }
  function sell(slot){
    const s=at(slot)
    if(!s||!offers.includes(s.id))return fail('随身装备不可出售。')
    const amount=ITEMS[s.id].sellPrice*s.qty
    if(!Number.isSafeInteger(credits+amount))return fail('鲸币已达上限。')
    credits+=amount;pack[slot]=null
    return changed(`售出 ${ITEMS[s.id].name} ×${s.qty}　鲸币 +${amount}`,{...s,slot,amount})
  }
  function reason(id){
    const item=ITEMS[id]
    if(remaining[id]<=0)return '本次值班已售罄。'
    if(space(id)<item.bundle)return noRoom
    if(item.price>credits)return `还差 ${item.price-credits} 鲸币`
    return ''
  }
  function buy(id){
    if(!offers.includes(id))return fail('暂不出售。')
    const item=ITEMS[id], problem=reason(id)
    if(problem)return fail(problem)
    remaining[id]--;credits-=item.price
    add(id,item.bundle)
    return changed(`购入 ${item.name} ×${item.bundle}　鲸币 −${item.price}`,{id,qty:item.bundle,amount:item.price})
  }
  function action({action,slot,key,id,to}={},hp,maxHp=100){
    const s=at(slot)
    if(!s||(id&&id!==s.id))return fail('物品已变化，请重新选择。')
    switch(action){
      case 'equip': return equip(ITEMS[s.id].slot)
      case 'use': return use(slot,hp,maxHp)
      case 'assign': return assign(slot,key)
      case 'move': return move(slot,to)
      case 'drop': return drop(slot)
      case 'sell': return sell(slot)
      default: return fail('无法执行。')
    }
  }
  function snapshot(){
    if(cache)return cache
    const weapons=view(modelIds.map(id=>{
      const w=ITEMS[id]
      return {...w,owned:true,ammo:loaded[id],reserve:total(w.ammoId),equipped:w.slot===weapon}
    }))
    const w=weapons[weapon-1]
    const cells=view(pack.map((s,index)=>s&&{
      ...ITEMS[s.id],...s,index,droppable:ITEMS[s.id].kind!=='weapon',equipped:ITEMS[s.id].slot===weapon
    }))
    const stock=view(offers.map(id=>{
      const d=ITEMS[id], issue=reason(id)
      return {...d,qty:d.bundle,remaining:remaining[id],owned:total(id),available:!issue,reason:issue}
    }))
    const quickCounts=Object.freeze(quickSlots.map(total))
    cache=Object.freeze({weapon,weaponName:w.name,ammo:w.ammo,mag:w.mag,reserve:w.reserve,
      medkits:total('medkit'),weapons,pack:cells,credits,quickSlots:Object.freeze([...quickSlots]),
      quickCounts,stock,occupied:pack.filter(Boolean).length})
    return cache
  }
  // Save only ledger data. Item descriptions, prices and stack limits always
  // come from the installed game, never from browser storage.
  function checkpoint(){
    return {weapon,credits,loaded:{...loaded},remaining:{...remaining},
      quickSlots:[...quickSlots],pack:pack.map(s=>s&&{id:s.id,qty:s.qty})}
  }
  if(saved===undefined){
    add('light',1);add('tide',1);add('lightAmmo',16);add('tideAmmo',8)
    add('medkit',1);add('bubble',1);add('flash',1)
  }else{
    const count=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max
    const reject=()=>{throw new TypeError('无效的背包记录。')}
    if(!saved||![1,2].includes(saved.weapon)||!count(saved.credits,Number.MAX_SAFE_INTEGER)||
      !Array.isArray(saved.pack)||saved.pack.length!==BAG_SIZE||
      !Array.isArray(saved.quickSlots)||saved.quickSlots.length!==2||
      !quickSlots.every(id=>saved.quickSlots.includes(id)))reject()
    for(let i=0;i<BAG_SIZE;i++){
      const cell=saved.pack[i]
      if(cell===null)continue
      if(!cell||typeof cell.id!=='string'||!Object.hasOwn(ITEMS,cell.id)||
        !valid(cell.qty)||cell.qty>ITEMS[cell.id].limit)reject()
      pack[i]={id:cell.id,qty:cell.qty}
    }
    for(const id of modelIds){
      if(total(id)!==1||!count(saved.loaded?.[id],ITEMS[id].mag))reject()
      loaded[id]=saved.loaded[id]
    }
    for(const id of offers){
      if(!count(saved.remaining?.[id],remaining[id]))reject()
      remaining[id]=saved.remaining[id]
    }
    weapon=saved.weapon;credits=saved.credits
    quickSlots.splice(0,2,...saved.quickSlots)
  }
  return {snapshot,checkpoint,action,equip,fire,reload,rescue,pick,earn,use,assign,quick,drop,buy,sell}
}
