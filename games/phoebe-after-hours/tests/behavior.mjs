// Only the throwaway Vite server created by tests/smoke.mjs installs this
// helper. It runs isolated simulations AFTER the keyboard route, never in it.
import assert from 'node:assert/strict'

function isolatedSamples(){
  const samples={}
  for(const name of ['lurcher','stalker','crawler','sprinter','heavy','shell','twitcher','screamer','bellows','mimic']){
    start()
    for(const e of agents)retire(e)
    const e=deploy(name,[0,1.4],'isolated-sample',true)
    const actions=new Set(), startZ=e.pos.z
    let dx=0,firstHeight=0,hiddenAtDistance=false
    for(let i=0;i<53;i++){
      clock+=.05
      enemies(.05)
      if(!i){
        firstHeight=e.actor.getHitVolumes()[0].center.y
        hiddenAtDistance=e.hidden
      }
      actions.add(e.action)
      dx=Math.max(dx,Math.abs(e.pos.x))
    }
    samples[name]={actions:[...actions],dx,forward:e.pos.z-startZ,hiddenAtDistance,firstHeight}
    if(name==='mimic'){
      // A second sample, closer than the sleeper's normal detection distance.
      retire(e)
      const close=deploy(name,[0,2.7],'isolated-close',false)
      enemies(.05)
      samples.mimic.wokeUp=!close.hidden
    }
  }
  start()
  return samples
}

export const behaviorPlugin={
  name:'after-hours-test-encounters', apply:'serve',
  transform(source,id){
    if(!id.split('?')[0].replaceAll('\\','/').endsWith('/src/main.js'))return
    return source+'\nif(testing) window.__QA_BEHAVIOR__ = '+isolatedSamples.toString()+';'
  }
}

export async function checkBehaviors(page){
  const s=await page.evaluate(()=>window.__QA_BEHAVIOR__())
  assert(s.lurcher.forward>1 && s.lurcher.actions.includes('follow'))
  assert(s.crawler.firstHeight<.9 && s.crawler.forward>0)
  assert(s.heavy.forward<s.lurcher.forward && s.heavy.firstHeight>s.lurcher.firstHeight)
  assert(!s.stalker.hiddenAtDistance && s.mimic.hiddenAtDistance && s.mimic.wokeUp)
  assert(s.twitcher.dx>s.lurcher.dx+.02,'Sidestepping missing')
  assert(s.sprinter.actions.includes('rush')&&s.sprinter.actions.includes('sprint'))
  assert(s.screamer.actions.includes('call'))
  console.log('PASS: isolated live behavior loops for pursuit, crawl, weight, wake ranges, sidestep, sprint and call.')
}
