import assert from 'node:assert/strict'
import {createInventory,ITEMS} from '../src/inventory.js'

const units=(s,id)=>s.pack.reduce((sum,c)=>sum+(c?.id===id?c.qty:0),0)
const slot=(s,id)=>s.pack.findIndex(c=>c?.id===id)
function refused(bag,method,...args){
  const before=bag.snapshot()
  const result=bag[method](...args)
  assert.equal(result.ok,false,'Should reject: '+method+' '+JSON.stringify(args))
  assert.deepEqual(bag.snapshot(),before,'Failed operation changed inventory: '+method)
}
function ledger(bag){
  const s=bag.snapshot()
  assert.equal(s.pack.length,9)
  assert.equal(s.occupied,s.pack.filter(Boolean).length)
  assert(Number.isSafeInteger(s.credits)&&s.credits>=0)
  for(const item of s.stock)assert(Number.isInteger(item.remaining)&&item.remaining>=0)
  for(const cell of s.pack)if(cell)assert(Number.isInteger(cell.qty)&&cell.qty>0&&cell.qty<=cell.limit)
  for(const w of s.weapons){
    assert.equal(units(s,w.id),1)
    assert(w.ammo>=0&&w.ammo<=w.mag)
    assert.equal(w.reserve,units(s,w.ammoId))
  }
  assert.equal(s.ammo,s.weapons[s.weapon-1].ammo)
  assert.equal(s.reserve,s.weapons[s.weapon-1].reserve)
  assert.equal(new Set(s.quickSlots).size,2)
  assert.deepEqual(s.quickCounts,s.quickSlots.map(id=>units(s,id)))
}

export function checkInventory(){
  const a=createInventory(), start=a.snapshot()
  assert.deepEqual(start.weapons.map(w=>[w.ammo,w.reserve]),[[8,16],[4,8]])
  assert.equal(start.credits,48)
  assert.equal(start.occupied,7)
  assert.deepEqual(start.quickSlots,['bubble','flash'])
  assert(Object.isFrozen(start)&&Object.isFrozen(start.pack)&&Object.isFrozen(start.pack[0]))
  ledger(a)
  a.fire();a.equip(2);a.fire();a.fire();a.reload()
  assert.deepEqual(a.snapshot().weapons.map(w=>[w.ammo,w.reserve]),[[7,16],[4,6]])
  a.equip(1);a.reload()
  assert.deepEqual(a.snapshot().weapons.map(w=>[w.ammo,w.reserve]),[[8,15],[4,6]])
  const heal=slot(start,'medkit')
  refused(a,'use',heal,100)
  assert.equal(a.use(heal,96).heal,4)
  refused(a,'use',heal,30)
  const flash=slot(start,'flash')
  assert(a.action({action:'assign',slot:flash,key:0,id:'flash'}).ok)
  assert.deepEqual(a.snapshot().quickSlots,['flash','bubble'])
  assert.equal(a.quick(0).id,'flash')
  refused(a,'quick',0)
  assert.equal(a.quick(1).id,'bubble')
  refused(a,'quick',1)
  for(const id of ['light','tide'])for(const op of ['sell','drop'])refused(a,op,slot(start,id))
  for(const qty of [0,-1,1.5,Infinity,Number.MAX_SAFE_INTEGER])refused(a,'pick','lightAmmo',qty)

  const full=createInventory()
  // Nine cells, one free space left in a partial stack, no free cell.
  assert(full.pick('lightAmmo',31).ok)
  assert(full.pick('tideAmmo',16).ok)
  assert.equal(full.snapshot().occupied,9)
  refused(full,'pick','lightAmmo',2)
  refused(full,'buy','lightAmmo')
  assert(full.pick('lightAmmo',1).ok)
  refused(full,'pick','lightAmmo')
  assert(full.earn(5).ok,'Wallet should not require a cell')
  assert(full.pick('medkit',2).ok,'Stack in place even when full')
  refused(full,'buy','medkit')
  const before=full.snapshot(), i=slot(before,'tideAmmo')
  const sale=full.sell(i)
  assert.equal(sale.amount,before.pack[i].qty*ITEMS.tideAmmo.sellPrice)
  assert.equal(full.snapshot().credits,before.credits+sale.amount)
  assert.equal(full.snapshot().pack[i],null)
  for(let j=0;j<9;j++)if(j!==i)assert.deepEqual(full.snapshot().pack[j],before.pack[j])
  const balance=full.snapshot().credits
  assert(full.buy('medkit').ok)
  assert.equal(full.snapshot().credits,balance-ITEMS.medkit.price)
  assert.equal(full.snapshot().pack[i].id,'medkit')
  refused(full,'action',{action:'drop',slot:i,id:'tideAmmo'})
  ledger(full)

  const empty=createInventory()
  refused(empty,'rescue')
  for(const key of [1,2]){
    empty.equip(key)
    const s=empty.snapshot()
    empty.drop(slot(s,s.weapons[key-1].ammoId))
    for(let j=0;j<s.mag;j++)assert(empty.fire().ok)
    refused(empty,'fire')
    refused(empty,'reload')
  }
  assert(empty.rescue().ok)
  refused(empty,'rescue')
  assert.equal(empty.snapshot().weapon,1)
  assert(empty.snapshot().ammo>0)

  const shop=createInventory()
  const shelves=id=>shop.snapshot().stock.find(item=>item.id===id)
  assert.deepEqual(start.stock.map(item=>item.remaining),[5,4,3,2,2])
  assert(shop.buy('bubble').ok)
  assert.equal(shelves('bubble').remaining,1)
  assert(shop.buy('bubble').ok)
  assert.equal(shelves('bubble').remaining,0)
  assert.equal(shop.snapshot().credits,12)
  refused(shop,'buy','medkit')
  assert(shop.sell(slot(shop.snapshot(),'bubble')).ok)
  assert.equal(shop.snapshot().credits,36)
  refused(shop,'buy','bubble')
  assert.equal(shelves('bubble').remaining,0)
  assert.equal(createInventory().snapshot().stock.find(row=>row.id==='bubble').remaining,2)
  const stress=createInventory()
  let seed=1117
  const next=n=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)%n
  const ids=['medkit','bubble','flash','lightAmmo','tideAmmo']
  for(let j=0;j<1200;j++){
    const id=ids[next(ids.length)], index=next(9)
    const tests=[['buy',id],['pick',id,1+next(10)],['earn',2],['quick',next(2)],
      ['sell',index],['drop',index],['assign',index,next(2)],['fire'],['reload'],['equip',1+next(2)],['use',index,52]]
    const [name,...args]=tests[next(tests.length)], saved=stress.snapshot()
    const result=stress[name](...args)
    if(!result.ok)assert.deepEqual(stress.snapshot(),saved,'Partial transaction at step '+j)
    ledger(stress)
  }
  console.log('PASS: separate charges, nine slots, overflow rollback, quick swaps, sell/buy, finite stock, protected gear, emergency depletion, 1200 ledger checks.')
}
