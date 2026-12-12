import './ui.css'
import {mountWeaponPreview} from './weapons.js'
import {BAG_SIZE,ITEMS} from './inventory.js'
import {pages, journal, archive, storyPage, hasOrder071} from './story.js'
import {musicCredits} from './music.js'

const portraits = import.meta.glob('./ui-art/phoebe-armory.webp', {eager:true,query:'?url',import:'default'})
const armory = Object.values(portraits)[0]
const cover=Object.values(import.meta.glob('./ui-art/chapter-cover.webp',{eager:true,query:'?url',import:'default'}))[0]
const afterglow=Object.values(import.meta.glob('./ui-art/afterglow.webp',{eager:true,query:'?url',import:'default'}))[0]
const order071=Object.values(import.meta.glob('./ui-art/order-071.webp',{eager:true,query:'?url',import:'default'}))[0]
const whaleCharms=Object.values(import.meta.glob('./ui-art/whale-charms.webp',{eager:true,query:'?url',import:'default'}))[0]
const lastRow=Object.values(import.meta.glob('./ui-art/last-row.webp',{eager:true,query:'?url',import:'default'}))[0]
for(const url of [cover,armory].filter(Boolean)){
  const poster=new Image()
  poster.src=url
  poster.decode?.().catch(()=>{})
}
const defaults = Object.freeze({
  volume:.65, musicVolume:.35, sensitivity:1, quality:1, invertY:false,
  reducedMotion:window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
})
const storageKey = 'after-hours.options.v1'
function loadSettings(){
  const out={...defaults}
  try {
    const s = JSON.parse(localStorage.getItem(storageKey) || '{}')
    for(const [field,lo,hi] of [['volume',0,1],['musicVolume',0,1],['sensitivity',.30,2.50],['quality',.65,1]]) {
      if(Number.isFinite(s[field]))out[field]=Math.max(lo,Math.min(hi,s[field]))
    }
    for (const field of ['invertY','reducedMotion']) if(typeof s[field]==='boolean')out[field]=s[field]
  } catch { /* Restricted storage: keep session settings in memory. */ }
  return out
}
const keys=[
  ['W A S D','走动'],['Shift','奔跑'],['Alt / V + 鼠标','环视角色'],['方向键','转动视角'],
  ['左键','射击'],['右键','瞄准'],['1 / 2 或滚轮','切换装备'],['R','补充能量'],
  ['E','交互 / 拾取'],['Tab','随行背包'],['M','楼层地图'],['Esc','暂停 / 返回'],
  ['3 / 4','投掷 · 背包内绑定'],['J','背包内查看手记'],
  ['拖放 / Shift + 方向键','背包内移动、交换或叠放'],['Delete','丢弃整组（需确认）']
]
const controls='<div class="ah-controls">'+[0,2,4,5,8,9,10,11].map(i=>`<span><b>${keys[i][0]}</b> ${keys[i][1]}</span>`).join('')+'</div>'
const pad=n=>String(Math.max(0,Math.ceil(Number(n)||0))).padStart(2,'0')
const html=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const labelTime=t=>`${pad(Math.floor((t||0)/60))}:${pad(Math.floor((t||0)%60))}`
function icon(name) {
  const paths={
    '1':'<path d="m8 24 9-10h29l5 5-4 11H29l-6 10H12l5-13H8z"/><path d="m32 16 2 5 5 2-5 1-2 5-2-5-4-1 4-2ZM13 21h5m4 9h4"/>',
    '2':'<path d="m7 21 10-8h30l5 5-7 4H24L18 27H8zm15 3h25l4 4-6 6H29l-7 8h-9l4-12z"/><circle cx="35" cy="17.5" r="2"/><circle cx="35" cy="29" r="2"/>',
    'medkit':'<rect x="8" y="15" width="43" height="28" rx="5"/><path d="M22 15V9h15v6m-10 7h6v4h5v6h-5v5h-6v-5h-5v-6h5zM15 16v26m29-26v26"/>',
    'ammo':'<path d="m12 13 6-4h25l5 4v26l-6 4H18l-6-4zm1 5h34m-34 17h34M23 9V5h14v4"/><path d="m32 20-9 9h6l-1 5 9-9h-6z" fill="currentColor"/>',
    'note':'<path d="M13 45V10h26l8 8v27zM39 10v10h8M20 19h11M20 36h18m-18-9h4l2-4 4 9 4-8 2 3h4"/>',
    'whale':'<path d="M6 25c0-7 7-12 16-12 12 0 16 10 23 10l4-9 8-3-3 12 3 6q-5 1-10-2C44 42 24 49 10 36q-4-4-4-11zm0 2c6 4 11 4 17 2m-8 1v8m7-8v11m-4-21h1m8-13 4-5m-1 7 7-2m-13 0-3-5"/>'
  }
  return `<svg viewBox="0 0 60 50" class="ah-symbol" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${paths[name]||paths.whale}</svg>`
}

export function createUI({onStart,onRestart,onResume,onContinue,getCheckpoint,onSettingsChange,onInventoryAction,onMerchantBuy,onGiftChoose,onLampChoose,onArchiveSelect,onArchiveCommit}={}) {
  const ui = document.getElementById('ui') || document.body.appendChild(document.createElement('div'))
  ui.id='ui'
  ui.innerHTML=`<div class="ah-hud" hidden>
    <div class="ah-hurt"></div>
    <div class="ah-boss" hidden><div><strong></strong><span></span></div><div class="ah-boss-track"><i></i></div></div>
    <div class="ah-danger" role="status" aria-atomic="true"></div>
    <div class="ah-guide"><div class="ah-kicker"><i></i>白鲸百货　/　01</div><strong class="ah-objective"></strong><div class="ah-code"></div><span class="ah-feedback" role="status" aria-atomic="true"></span></div>
    <div class="ah-vitals"><div><b>＋</b><span class="ah-hp"></span><small>HP</small></div><div class="ah-track"><i></i></div>
      <div class="ah-baghint"><kbd>Tab</kbd> 背包 <span></span></div></div>
    <div class="ah-mag"><div class="ah-load"><b></b><span></span></div><small></small></div><div class="ah-quickbar"></div>
    <div class="ah-reticle" hidden aria-hidden="true">
      <svg viewBox="-18 -18 36 36" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round">
        <g class="ah-meter"><path d="M-13 0h5M8 0h5M0 8v5M0-13v5"/></g>
        <circle class="ah-point" r="1.8" fill="currentColor" stroke="#050d16" stroke-width=".65"/>
        <path class="ah-crit-aim" d="M-5-6l5-5 5 5M-5 6l5 5 5-5"/>
        <path class="ah-impact" stroke-width="2.25" d="M-12-12l6 6M6 6l6 6M12-12L6-6M-6 6l-6 6"/>
      </svg>
      <span class="ah-hit-value"></span>
    </div>
    <div class="ah-notice"><div class="ah-prompt" role="status" aria-atomic="true"></div></div>
  </div><section class="ah-panel" role="dialog" aria-modal="true" hidden></section>`
  const q=s=>ui.querySelector(s)
  const f=Object.fromEntries(['hud','panel','guide','boss','quickbar','reticle','objective','code','prompt','feedback','hp','mag','hurt','track'].map(s=>[s,q('.ah-'+s)]))
  const hitValue=q('.ah-hit-value')
  const track=f.track.firstElementChild, count=q('.ah-load b'), reserve=count.nextElementSibling
  const medLabel=q('.ah-baghint span'), slotLabel=q('.ah-mag small'), panel=f.panel
  const snapshot={}, settings=loadSettings()
  const bossTitle=q('.ah-boss strong'),bossHp=q('.ah-boss span'),bossFill=q('.ah-boss-track i'),danger=q('.ah-danger')
  let lastSlot=0,pending=null,selling=false,offerSlot=-1,product='lightAmmo',lastQuick=''
  let dragging=null, dropTarget=null, renderObserver=null, lastCooldown=0
  let previousHp=Infinity, active='', sub='root', selected=0, preview=null, storageOK=true
  ui.classList.toggle('ah-still',settings.reducedMotion)
  const getSettings=()=>({...settings})
  function saveSettings(update) {
    Object.assign(settings,update)
    ui.classList.toggle('ah-still',settings.reducedMotion)
    try { localStorage.setItem(storageKey,JSON.stringify(settings)); storageOK=true } catch {storageOK=false}
    onSettingsChange?.(getSettings())
    const msg=q('.ah-autosave')
    if(msg)put(msg,storageOK?'已保存至此浏览器':'当前仅在本次游戏内有效')
  }
  function put(el,val){ const next=String(val??'');if(el.textContent!==next)el.textContent=next }
  function setPrompt(value){
    const text=String(value??'')
    if(f.prompt.textContent===text)return
    const match=/^([ER])(\s+.+)$/s.exec(text)
    if(!match){put(f.prompt,text);return}
    const key=document.createElement('kbd')
    key.textContent=match[1]
    f.prompt.replaceChildren(key,match[2])
  }
  function syncReticle(s){
    const visible=!!s.showReticle&&!s.orbit
    if(f.reticle.hidden===visible)f.reticle.hidden=!visible
    if(!visible)return
    const part=s.targetPart||'', hit=s.hitPart||''
    if(f.reticle.dataset.target!==part)f.reticle.dataset.target=part
    if(f.reticle.dataset.hit!==hit)f.reticle.dataset.hit=hit
    if(hit)put(hitValue,`${hit==='head'?'暴击 ':''}−${s.hitAmount||1}`)
    else if(hitValue.textContent)put(hitValue,'')
  }
  function syncField(s){
    const b=s.boss, visible=!!b&&b.alive!==false&&!b.dead&&b.hp>0&&b.maxHp>0
    if(f.boss.hidden===visible)f.boss.hidden=!visible
    if(visible){
      const ratio=Math.max(0,Math.min(100,100*b.hp/b.maxHp))
      const stage=b.phase==null?'':Number.isFinite(b.phase)?` · 阶段 ${b.phase}`:` · ${b.phase}`
      put(bossTitle,b.name+stage)
      put(bossHp,`${Math.ceil(b.hp)} / ${Math.ceil(b.maxHp)}`)
      const width=ratio+'%'
      if(bossFill.style.width!==width)bossFill.style.width=width
    }
    put(danger,s.danger||'')
    if(s.quickSlots&&s.quickCounts){
      const token=s.quickSlots.join('/')+':'+s.quickCounts.join('/')
      if(token!==lastQuick){
        lastQuick=token
        f.quickbar.innerHTML=s.quickSlots.map((id,k)=>`<span class="${s.quickCounts[k]?'':'ah-dry'}">
          <kbd>${k+3}</kbd>${packIcon(id)}<b>×${s.quickCounts[k]}</b><em>${ITEMS[id]?.name||'未绑定'}</em></span>`).join('')
      }
      // Both quick slots share this cooldown. Only update at tenth-second
      // boundaries, and leave the HUD rule static when throwing is available.
      const cooldown=Math.ceil((s.quickDelay||0)*10)
      if(cooldown!==lastCooldown){
        lastCooldown=cooldown
        if(cooldown>0)f.quickbar.dataset.wait=`冷却 ${(cooldown/10).toFixed(1)} s`
        else delete f.quickbar.dataset.wait
      }
    }
  }
  function setHUD(s={}) {
    syncReticle(s);syncField(s)
    Object.assign(snapshot,s)
    if(s.hp!=null) {
      const hp=Math.max(0,Math.min(s.hp,s.maxHp||100))
      if(hp !== previousHp) {
        put(f.hp,pad(hp));track.style.width=(100*hp/(s.maxHp||100))+'%'
        f.hud.classList.toggle('ah-critical',hp<=(s.maxHp||100)*.3)
        if(hp<previousHp && previousHp!==Infinity && !settings.reducedMotion)f.hurt.animate?.([{opacity:.88},{opacity:0}],{duration:480})
        previousHp=hp
      }
    }
    if(s.ammo!=null){put(count,pad(s.ammo));f.mag.classList.toggle('ah-low',s.ammo<=2)}
    if(s.reserve!=null)put(reserve,' / '+pad(s.reserve))
    if(s.medkits!=null)put(medLabel,'＋ '+s.medkits)
    const held=snapshot.weapons?.[snapshot.weapon-1], other=snapshot.weapons?.[2-snapshot.weapon]
    if(held){
      const hint=held.ammo||held.reserve?'R 补能':other?.ammo||other?.reserve?'滚轮换装':'能量耗尽'
      put(slotLabel,`${held.name} · ${ITEMS[held.ammoId].name}　${hint}`)
    }
    if('prompt' in s)setPrompt(s.prompt)
    for(const k of ['objective','code','feedback'])if(k in s)put(f[k],s[k])
    f.hud.classList.toggle('ah-aim',!!s.aiming)
    f.hud.classList.toggle('ah-orbit',!!s.orbit)
  }
  function releasePanelResources(){
    if(preview){preview.dispose();preview=null}
    renderObserver?.disconnect();renderObserver=null
    clearDrag()
  }
  function hidePanel(){
    f.reticle.hidden=true;pending=null
    releasePanelResources();active='';sub='root';panel.hidden=true;panel.replaceChildren();f.hud.hidden=false
  }
  function focus(target) { (q(target)||q('.ah-panel button:not(:disabled)'))?.focus({preventScroll:true}) }
  const a=(cmd,name,more='')=>`<button type="button" data-action="${cmd}" ${more}>${name}</button>`
  // Checkpoint metadata is read only as a menu opens. Storage can be
  // unavailable or invalid; neither situation should block a new game.
  function readCheckpoint(){
    if(typeof onContinue!=='function')return null
    try{
      const save=getCheckpoint?.()
      return typeof save?.label==='string'&&save.label.trim()?save:null
    }catch{return null}
  }
  function checkpointLine(save){
    if(!save)return ''
    const time=Number.isFinite(save.seconds)&&save.seconds>=0?
      `<time aria-label="游戏时长">${labelTime(save.seconds)}</time>`:''
    const ephemeral=save.persistent===false?'<small>仅本次页面有效，刷新后将丢失</small>':''
    return `<div class="ah-last-save"><b>检查点</b><span>${html(save.label)}</span>${time}${ephemeral}</div>`
  }
  const summary=()=>`<div class="ah-mission">
    <div class="ah-cap"><i></i> 当前目标</div>
    <strong>${html(snapshot.objective||'查明求救信号的来源')}</strong>
    ${snapshot.code?`<span>${html(snapshot.code)}</span>`:''}
  </div>`
  const top=title=>`<header class="ah-rail"><h2>${title}</h2><span>白鲸百货 <i></i> 01F</span><time aria-label="本局时长">${labelTime(snapshot.seconds)}</time>${a('back','×','class="ah-x" aria-label="返回"')}</header>`
  function present(name,inner,primary) {
    releasePanelResources()
    const browsing=(active==='inventory'||active==='merchant'||active==='lamp')&&!!q('.ah-case')
    sub=name;panel.dataset.sub=sub
    panel.innerHTML=`<div class="ah-case">${inner}</div>`
    if(browsing)q('.ah-case').style.animation='none'
    panel.setAttribute('aria-label',q('.ah-case h2')?.textContent||'暂停')
    focus(primary)
  }
  function pauseMenu(primary='resume') {
    present('root',`${top('暂停探索')}
      <div class="ah-pausegrid">
        <nav aria-label="暂停菜单" class="ah-pause-nav">
          ${a('resume','继续探索<span>⟶</span>','class="ah-action"')}
          ${a('settings','游戏设置 <span>02</span>')}
          ${a('controls','操作指南 <span>03</span>')}
          ${a('credits','音乐署名 <span>04</span>')}
          ${a('confirm','重新开始 <span>05</span>')}
        </nav>
        <div class="ah-chapter">
          <div class="ah-whale">${icon('whale')}</div>
          <div class="ah-cap">第一章  /  AFTER HOURS</div>
          <p>闭店之后</p>${summary()}${checkpointLine(readCheckpoint())}
        </div>
      </div>
      <footer class="ah-legend"><span><kbd>↑</kbd><kbd>↓</kbd> 选择</span><span><kbd>Enter</kbd> 确定</span><span><kbd>Esc</kbd> 继续</span></footer>`, `[data-action="${primary}"]`)
  }
  function settingsMenu(primary='volume') {
    const format=(field,v)=>field==='sensitivity'?(v/100).toFixed(2)+'×':Math.round(v)+'%'
    const range=(id,title,lo,hi,step)=>{
      const val=Math.round(settings[id]*100),fill=(val-lo)/(hi-lo)*100
      return `<label class="ah-opt"><span>${title}</span>
        <input type="range" aria-label="${title}" data-setting="${id}" min="${lo}" max="${hi}" step="${step}" value="${val}" style="--fill:${fill}%">
        <output>${format(id,val)}</output></label>`
    }
    const check=(id,title)=>`<label class="ah-opt ah-toggle">
      <span>${title}</span><input data-setting="${id}" type="checkbox" aria-label="${title}" role="switch" ${settings[id]?'checked':''}>
      <output>${settings[id]?'开启':'关闭'}</output></label>`
    present('settings',`${top('游戏设置')}
      <div class="ah-settings">
        ${range('volume','主音量',0,100,1)}
        ${range('musicVolume','背景音乐',0,100,5)}
        ${range('sensitivity','鼠标灵敏度',30,250,5)}
        ${range('quality','渲染比例',65,100,5)}
        <div class="ah-render-info" hidden></div>
        ${check('invertY','反转垂直视角')}
        ${check('reducedMotion','减少镜头晃动和过场动效')}
      </div>
      <footer class="ah-legend"><span class="ah-autosave" aria-live="polite">${storageOK?'调整后自动保存':'当前仅在本次游戏内有效'}</span>
      ${a('reset','恢复默认')}${a('back','返回 <kbd>Esc</kbd>')}</footer>`,primary==='reset'?'[data-action="reset"]':`[data-setting="${primary}"]`)
    const surface=document.querySelector('canvas#game, #game canvas'), info=q('.ah-render-info')
    if(surface){
      const report=()=>{
        const {renderPath,fpsLimit}=surface.dataset
        const label=renderPath==='software'?'软件渲染（CPU）':renderPath==='hardware-likely'?'可能使用硬件加速':'加速状态未知 · 节能'
        put(info,`WebGL 2 · ${label} · ${surface.width} × ${surface.height}${fpsLimit?' · 上限 '+fpsLimit+' FPS':''}`)
        info.classList.toggle('ah-software',renderPath==='software')
        info.hidden=false
      }
      report()
      renderObserver=new MutationObserver(report)
      renderObserver.observe(surface,{attributes:true,attributeFilter:['width','height','data-render-path','data-fps-limit']})
    }
    for(const el of panel.querySelectorAll('input'))el.oninput=()=>{
      const key=el.dataset.setting,toggle=el.type==='checkbox'
      const value=toggle?el.checked:el.valueAsNumber/100
      saveSettings({[key]:value})
      put(el.nextElementSibling,toggle?(value?'开启':'关闭'):format(key,el.valueAsNumber))
      if(!toggle)el.style.setProperty('--fill',`${(el.valueAsNumber-Number(el.min))/(Number(el.max)-Number(el.min))*100}%`)
    }
  }
  function controlsMenu(){
    present('controls',`${top('操作指南')}
      <dl class="ah-bindings">${keys.map(([key,action])=>`<div><dt>${action}</dt><dd><kbd>${key}</kbd></dd></div>`).join('')}</dl>
      <footer class="ah-legend"><span>无法锁定鼠标时，可用方向键调整视角。</span>${a('back','返回 <kbd>Esc</kbd>')}</footer>`,'.ah-legend [data-action="back"]')
  }
  function creditsMenu(){
    present('credits',`${top('音乐署名')}<p class="ah-credits" tabindex="0"></p>
      <footer class="ah-legend"><span>白鲸百货　/　原曲与许可</span>${a('back','返回 <kbd>Esc</kbd>')}</footer>`,'.ah-legend [data-action="back"]')
    put(q('.ah-credits'),musicCredits)
  }
  function confirmMenu(){
    present('confirm',`${top('重新开始？')}<div class="ah-confirm">
      <div class="ah-cap">本局进度将重置</div><p>从商场入口重新出发？</p>
      <span>${readCheckpoint()?'当前检查点和本局进度将被重置。':'本局的补给、供电和救援进度不会保留。'}游戏设置不受影响。</span>
      <div>${a('back','取消 <kbd>Esc</kbd>')}${a('restart','确认重开')}</div>
      </div>`,'.ah-confirm [data-action="back"]')
  }
  function handleEscape(){
    if(active==='lamp'){onResume?.();return true}
    if(active==='gift'){chooseGift('cancel');return true}
    if(sub==='fresh'){setFreshConfirm(false);return true}
    if(pending){cancelTrade();return true}
    if(active!=='pause'||sub==='root')return false
    pauseMenu(sub);return true
  }
  function packTitle(name){
    return `<header class="ah-rail"><h2>${name}</h2>
      <div class="ah-occupancy ${snapshot.occupied===BAG_SIZE?'ah-full':''}">背包 <b>${snapshot.occupied} / ${BAG_SIZE}</b></div>
      <div class="ah-wallet">${icon('whale')} <strong>${snapshot.credits}</strong> 鲸币</div>
      ${a('back','×','class="ah-x" aria-label="返回"')}</header>`
  }
  function confirmTrade(action,slot){
    const s=snapshot.pack[slot]
    if(!s?.droppable)return
    const drop=action==='drop'
    pending={action,slot,id:s.id}
    const title=drop?'丢弃整组？':'出售整组？'
    present('trade',`${top(title)}
      <div class="ah-confirm ah-trade">
        ${packIcon(s.id)}
        <p>${s.name}　×${s.qty}</p><span>${drop?'丢弃后无法撤销。先确认不会用到它。':`售出后可获得 ${s.qty*s.sellPrice} 鲸币。`}</span>
        <div>${a('cancelTrade','取消 <kbd>Esc</kbd>')}${a(drop?'confirmDrop':'confirmSell',drop?'确认丢弃':'确认出售')}</div>
      </div>`, '[data-action="cancelTrade"]')
  }
  function cancelTrade(){
    pending=null
    if(active==='merchant')merchant();else inventory()
  }
  function applyTrade(action,slot=selected,key){
    const id=snapshot.pack[slot]?.id
    if(pending&&(pending.id!==id||pending.slot!==slot)){cancelTrade();return}
    pending=null
    const r=action==='buy'?onMerchantBuy?.(product):onInventoryAction?.({action,slot,key,id})
    if(r?.snapshot)Object.assign(snapshot,r.snapshot)
    const msg=r?.feedback||'暂时无法操作。'
    if(active==='merchant')merchant(msg)
    else if(active==='inventory')inventory(msg)
  }
  function packNote(){
    const [name,body]=journal(snapshot)
    const keys=[]
    if(snapshot.hasKey)keys.push('展缸钥匙')
    if(snapshot.pumpKey||snapshot.hasPumpKey)keys.push('货运钥匙')
    if(snapshot.seal||snapshot.hasSeal)keys.push('离场凭证')
    return {name,body,keys}
  }
  function notePreview(name){
    if(!order071||!name.startsWith('071'))return icon('note')
    const side=hasOrder071(snapshot)?'both':snapshot.grabbed?.[3]?'left':snapshot.grabbed?.[4]?'right':''
    if(!side)return icon('note')
    const caption={left:'第 071 号订单的左半张存根',right:'第 071 号订单的右半张取货联',both:'第 071 号订单的两联拼在一起，纸上画着三只小纸袋。'}
    return `<img class="ah-order-paper" src="${order071}" data-side="${side}" draggable="false" alt="${caption[side]}">`
  }
  function inventory(msg=''){
    const {hp=100,maxHp=100,pack,quickSlots,quickCounts}=snapshot
    const {name,body,keys}=packNote()
    const item=pack[selected],note=selected===-1
    const columns=pack.map((s,i)=>{
      const id=s?.id||'empty',bound=quickSlots.indexOf(id)
      const tag=s?.kind==='weapon'?`<kbd>${s.slot}</kbd>`:bound>=0?`<kbd>${bound+3}</kbd>`:''
      const tool=s?.kind==='weapon'?snapshot.weapons[s.slot-1]:null
      const count=tool?`${tool.ammo} / ${tool.reserve}`:s?`${s.qty} / ${s.limit}`:''
      const amount=tool?`已装 ${tool.ammo}，备用 ${tool.reserve}`:count
      return `<button type="button" data-slot="${i}" data-item="${id}" draggable="${!!s}" aria-pressed="${i===selected}" aria-label="第 ${i+1} 格，${s?.name||'空位'} ${amount}${s?.equipped?'，已装备':''}">
        ${s?`${tag}${s.equipped?'<i>已装备</i>':''}${packIcon(id)}
        <span>${s.name}</span><small>${count}</small>`:`<b>${pad(i+1)}</b>`}</button>`
    }).join('')
    const bindings=quickSlots.map((id,i)=>`<span><kbd>${i+3}</kbd> ${ITEMS[id]?.name||'未绑定'} <b>×${quickCounts[i]}</b></span>`).join('')
    const gear=item?.kind==='weapon', weapon=gear?snapshot.weapons[item.slot-1]:null
    const detail=note?body:item?.description||'拾取新物品时，相同物品会先叠放到未满的一格。'
    const text=note?'调查手记':item?.name||'空位'
    const meta=note?name:gear?`${ITEMS[item.ammoId].name} · 备用 ${weapon.reserve}`:item?`本格 ${item.qty} / ${item.limit}`:'尚未使用'
    const caption=note?'随身记录 · 不占格':gear?'拖动 · 旋转查看':item?`每格上限 ${item.limit}`:''
    const full=hp>=maxHp
    let buttons=''
    if(gear){
      buttons=`<div class="ah-energy">已装 <b>${weapon.ammo}</b> / ${weapon.mag}</div>`+
        a('equip',item.equipped?'当前装备':`装备${item.name}`,item.equipped?'disabled':'')
    }else if(item){
      buttons=a('drop','丢弃','class="ah-discard"')
      if(item.kind==='heal')buttons+=a('use',full?'体力已满':'使用急救包',full?'disabled':'')
      if(item.kind==='throw')buttons+=[0,1].map(i=>a('assign',`${quickSlots[i]===item.id?'已绑':'绑定'} ${i+3}`,`data-bind="${i}" ${quickSlots[i]===item.id?'disabled':''}`)).join('')
    }else if(note)buttons=`<div class="ah-note-keys">${keys.length?keys.map(k=>`<span>${k}</span>`).join(''):'剧情道具单独保管，不占背包格。'}</div>`
    const legend=html(msg)||(snapshot.occupied===BAG_SIZE?'背包已满 · 同类物品仍可叠放':
      item?.kind==='throw'?'按 <kbd>3</kbd> / <kbd>4</kbd> 交换快捷键　·　探索时按对应键投掷':
      '<kbd>方向键</kbd> 选格　<kbd>Enter</kbd> 操作　拖放或 <kbd>Shift</kbd> + 方向键移格')
    present('root',`${packTitle('随行背包')}<div class="ah-pack">
      <aside class="ah-dossier">
        <div class="ah-relic">${armory?`<img alt="菲比的帆布背包与两件星灯装备" src="${armory}">`:''}</div>
        <div class="ah-ident">菲比 <small>PHOEBE</small></div>
        <div class="ah-health" style="--life:${Math.max(0,Math.min(100,100*hp/maxHp))}%">体力 <strong>${pad(hp)} / ${maxHp}</strong></div>
        ${summary()}
        <button type="button" class="ah-note-btn" data-item="note" aria-pressed="${note}">${icon('note')}调查手记 <kbd>J</kbd></button>
      </aside>
      <div class="ah-pack-main">
        <nav class="ah-grid9" aria-label="九格随行背包">${columns}</nav>
        <div class="ah-binds">${bindings}</div>
        <button type="button" class="ah-note-compact" data-action="note" aria-pressed="${note}">调查手记 <kbd>J</kbd>　·　体力 ${pad(hp)} / ${maxHp}</button>
      </div>
      <article class="ah-inspect">
        <div class="ah-cap"><i></i>${note?'随身档案':`物品栏　 /　 ${pad(selected+1)}`}</div>
        <div class="ah-study">${gear?'<canvas class="ah-rig" aria-label="装备预览"></canvas>':item?packIcon(item.id):note?notePreview(name):'<b class="ah-empty">＋</b>'}
          <span>${caption}</span></div>
        <div class="ah-itemname"><strong>${text}</strong><small>${meta}</small></div>
        <p>${html(detail)}</p>
        <section class="ah-detailrow">${buttons}</section>
      </article></div>
      <footer class="ah-legend"><span class="ah-flash" role="status">${legend}</span>
        ${a('resume','继续探索 <kbd>Tab</kbd>')}</footer>`,note?'[data-item=note]':`[data-slot="${selected}"]`)
    if(note&&q('.ah-note-compact').getClientRects().length)focus('.ah-note-compact')
    if(gear){
      const canvas=q('.ah-rig')
      try {preview=mountWeaponPreview(canvas);preview.show(item.slot)}
      catch {releasePanelResources();canvas.outerHTML=packIcon(item.id);put(q('.ah-study span'),'')}
    }
  }
  // Dragging only records a local source. A cancelled drag, or one released
  // over the floor, never discards an item or touches the inventory ledger.
  function clearDrag(){
    dragging?.cell.classList.remove('ah-drag-source')
    dropTarget?.classList.remove('ah-drag-target')
    dragging=dropTarget=null
  }
  function moveCell(slot,to){
    const id=snapshot.pack[slot]?.id
    if(!id||to===slot)return
    const r=onInventoryAction?.({action:'move',slot,id,to})
    if(r?.snapshot){
      Object.assign(snapshot,r.snapshot)
      // Follow the stack only if it moved. A full destination is a no-op.
      selected=snapshot.pack[to]?.id===id && snapshot.pack[slot]?.id!==id?to:slot
    }
    inventory(r?.feedback||'暂时无法移动。')
  }
  panel.addEventListener('dragstart',e=>{
    if(active!=='inventory')return
    const cell=e.target.closest('[data-slot]'), slot=Number(cell?.dataset.slot)
    if(pending||!snapshot.pack[slot]||!e.dataTransfer){e.preventDefault();return}
    dragging={cell,slot}
    e.dataTransfer.effectAllowed='move'
    e.dataTransfer.setData('text/plain','')
    cell.classList.add('ah-drag-source')
  })
  panel.addEventListener('dragover',e=>{
    if(!dragging)return
    const cell=e.target.closest('[data-slot]')
    if(dropTarget!==cell){
      dropTarget?.classList.remove('ah-drag-target')
      dropTarget=cell
      if(cell!==dragging.cell)cell?.classList.add('ah-drag-target')
    }
    if(!cell||cell===dragging.cell)return
    e.preventDefault()
    e.dataTransfer.dropEffect='move'
  })
  panel.addEventListener('dragleave',e=>{
    if(dropTarget && !dropTarget.contains(e.relatedTarget)){
      dropTarget.classList.remove('ah-drag-target')
      dropTarget=null
    }
  })
  panel.addEventListener('drop',e=>{
    if(!dragging)return
    e.preventDefault()
    const slot=dragging.slot, cell=e.target.closest('[data-slot]')
    clearDrag()
    if(cell)moveCell(slot,Number(cell.dataset.slot))
  })
  panel.addEventListener('dragend',clearDrag)
  function merchant(msg=''){
    const list=selling?snapshot.pack.filter(s=>s?.droppable):snapshot.stock
    const row=list.find(s=>selling?s.index===offerSlot:s.id===product)||list[0]
    if(selling)offerSlot=row?.index??-1;else product=row?.id
    const rows=list.map(s=>{
      const amount=selling?s.sellPrice*s.qty:s.price
      const left=selling?`第 ${s.index+1} 格`:`余 ${s.remaining} 份`
      return `<button type="button" ${selling?`data-sale="${s.index}"`:`data-product="${s.id}"`} aria-pressed="${s===row}">${packIcon(s.id)}
        <span>${s.name} ×${s.qty}<small>${left}</small></span><strong>${amount} 鲸币</strong></button>`
    }).join('')
    const price=row&&(selling?row.sellPrice*row.qty:row.price)
    const notice=!row?'没有可出售的物品。':selling?`整组出售后余额：${snapshot.credits+price} 鲸币`:row.reason||
      `持有 ${row.owned} → ${row.owned+row.qty}　·　购买后余 ${snapshot.credits-price} 鲸币`
    const selection=row?selling?`[data-sale="${offerSlot}"]`:`[data-product="${product}"]`:'[data-action=shopBuy]'
    present('root',`${packTitle('余晖补给站')}<div class="ah-shop">
      <aside class="ah-keeper"><div class="ah-keeper-art">${afterglow?`<img src="${afterglow}" alt="余晖在补给柜台后等你。">`:'余晖补给站'}</div>
        <div class="ah-cap"><i></i> 值班商人</div>
        <p>“还没打烊。水退之前，<br>够用就好。”</p></aside>
      <div class="ah-catalog">
        <div class="ah-switcher">${a('shopBuy','购买',`aria-pressed="${!selling}"`)}${a('shopSell','出售',`aria-pressed="${selling}"`)}</div>
        <nav class="ah-offers" aria-label="${selling?'可出售的物品':'补给清单'}">${rows||'<p>没有可出售的物品。</p>'}</nav>
      </div>
      <article class="ah-inspect">
        <div class="ah-cap"><i></i>${selling?'回收':'补给'}　 /　 ${row?pad(list.indexOf(row)+1):'—'}</div>
        <div class="ah-study">${row?packIcon(row.id):icon('whale')}<span>${row?`每格上限 ${row.limit}`:''}</span></div>
        <div class="ah-itemname"><strong>${row?.name||'暂无物品'}</strong><small>${row?`×${row.qty}`:''}</small></div>
        <p>${row?.description||'装备与剧情物品由你随身保管。'}</p>
        <div class="ah-shop-warning">${notice}</div>
        <section class="ah-detailrow">${row?a(selling?'sell':'buy',`${selling?'售出':'购买'}　${price} 鲸币`,!selling&&!row.available?'disabled':''):''}</section>
      </article>
      </div><footer class="ah-legend">
      <span class="ah-flash" role="status">${html(msg)||'<kbd>←</kbd><kbd>→</kbd> 买卖　<kbd>↑</kbd><kbd>↓</kbd> 选择　<kbd>Enter</kbd> 前往操作'}</span>
      ${a('back','离开 <kbd>Esc</kbd>')}</footer>`,selection)
    q(selection)?.scrollIntoView?.({block:'nearest'})
  }
  function toggleJournal(){
    if(selected===-1)selected=lastSlot
    else {lastSlot=selected;selected=-1}
    inventory()
  }
  function handlePackClick(btn,e){
    const d=btn.dataset
    if(d.slot!=null){
      if(selected!==Number(d.slot)){selected=Number(d.slot);inventory()}
      else if(e.detail===0)focusOperation()
      return
    }
    if(d.item==='note'||d.action==='note'){toggleJournal();return}
    if(d.product||d.sale!=null){
      const current=d.product?product===d.product:offerSlot===Number(d.sale)
      if(current&&e.detail===0){focusOperation();return}
      if(d.product)product=d.product;else offerSlot=Number(d.sale)
      merchant();return
    }
    switch(d.action){
      case 'assign':applyTrade('assign',selected,Number(d.bind));break
      case 'equip':case 'use':case 'buy':applyTrade(d.action);break
      case 'drop':confirmTrade('drop',selected);break
      case 'sell':confirmTrade('sell',offerSlot);break
      case 'cancelTrade':cancelTrade();break
      case 'confirmDrop':case 'confirmSell':if(pending)applyTrade(pending.action,pending.slot);break
      case 'shopBuy':case 'shopSell':selling=d.action==='shopSell';merchant();break
      case 'resume':case 'back':
        if(!handleEscape()){hidePanel();onResume?.()}
        break
    }
  }
  function focusOperation(){
    const op=q('.ah-detailrow button:not(:disabled):not(.ah-discard)')
    const fallback=q('.ah-detailrow .ah-discard')
    ;(op||fallback)?.focus({preventScroll:true})
  }
  function handleTradeKey(e){
    const from=e.target, bag=active==='inventory'
    if(e.ctrlKey||e.altKey||e.metaKey||e.isComposing)return
    if(pending&&e.key==='Escape'){
      e.preventDefault();e.stopPropagation();cancelTrade();return
    }
    if(e.key==='Escape'||(bag&&e.key==='Tab'&&!pending))return
    if(e.key==='Tab'){
      e.preventDefault();e.stopPropagation()
      const buttons=[...panel.querySelectorAll('button:not(:disabled)')], n=buttons.length
      buttons[(buttons.indexOf(from)+(e.shiftKey?-1:1)+n)%n]?.focus()
      return
    }
    if(e.key==='Enter'||e.code==='Space'){
      e.stopPropagation();if(e.repeat)e.preventDefault()
      return
    }
    if(pending){
      if(e.key.startsWith('Arrow')){
        e.preventDefault();e.stopPropagation()
        focus(from.dataset.action==='cancelTrade'?'.ah-trade button:last-child':'[data-action=cancelTrade]')
      }
      return
    }
    if(bag&&e.code==='KeyJ'){
      e.preventDefault();e.stopPropagation()
      if(!e.repeat){toggleJournal()}
      return
    }
    if(bag&&e.code==='Delete'&&snapshot.pack[selected]?.droppable){
      e.preventDefault();e.stopPropagation();if(!e.repeat)confirmTrade('drop',selected)
      return
    }
    if(bag&&/^(Digit|Numpad)[34]$/.test(e.code)&&snapshot.pack[selected]?.kind==='throw'){
      e.preventDefault();e.stopPropagation()
      if(!e.repeat)applyTrade('assign',selected,Number(e.code.slice(-1))-3)
      return
    }
    if(!e.key.startsWith('Arrow'))return
    e.preventDefault();e.stopPropagation()
    const forward=e.key==='ArrowRight'||e.key==='ArrowDown'
    const horizontal=e.key==='ArrowLeft'||e.key==='ArrowRight'
    if(bag){
      if(from.closest('.ah-detailrow')){
        const ops=[...panel.querySelectorAll('.ah-detailrow button:not(:disabled)')]
        if(horizontal&&ops.length>1)ops[(ops.indexOf(from)+1)%ops.length]?.focus()
        else focus(`[data-slot="${selected}"]`)
        return
      }
      if(selected===-1)selected=lastSlot
      else{
        const shift=forward?1:-1
        const to=horizontal?3*Math.floor(selected/3)+(selected%3+shift+3)%3:(selected+shift*3+BAG_SIZE)%BAG_SIZE
        if(e.shiftKey&&snapshot.pack[selected]){
          if(!e.repeat)moveCell(selected,to)
          return
        }
        selected=to
      }
      inventory()
    }else{
      if(horizontal){selling=forward;merchant();return}
      const rows=[...panel.querySelectorAll('.ah-offers button')]
      if(!rows.length)return
      const index=rows.findIndex(b=>b.getAttribute('aria-pressed')==='true')
      const next=rows[(index+(forward?1:-1)+rows.length)%rows.length]
      if(selling)offerSlot=Number(next.dataset.sale);else product=next.dataset.product
      merchant()
    }
  }
  // This screen only displays the offer. Reopening it or pressing Escape
  // never calls the claim callback; the engine rechecks actual availability.
  let giftBusy=false
  function giftMenu({giftPreview,hp,maxHp=100}={}){
    giftBusy=false
    const available=giftPreview?.available===true&&typeof onGiftChoose==='function'
    const heal=available&&Number.isSafeInteger(giftPreview.heal)?Math.max(0,Math.min(maxHp-hp,giftPreview.heal)):0
    const extra=available&&Number.isFinite(giftPreview.extraSeconds)?giftPreview.extraSeconds:0
    const card=(id,name,amount,description,enabled)=>`
      <button type="button" data-gift="${id}" ${enabled?'':'disabled'}>
        <span class="ah-gift-token" aria-hidden="true">${whaleCharms?'':id==='nurse'?'＋':'♫'}</span>
        <span class="ah-gift-name">${name}</span>
        <strong>${amount}</strong>
        <span class="ah-gift-effect">${description}</span>
      </button>`
    const nurse=card('nurse','护士鲸',heal?`体力 +${heal}`:available?'体力已满':'暂不可用',
      heal?`立即恢复，体力 ${hp} → ${hp+heal}`:'体力不足时才能领取',heal>0)
    const recorder=card('recorder','录音鲸',extra>0?`预警 +${extra} 秒`:'暂不可用',
      '仅延长剧场第二阶段的第一次红圈预警',extra>0)
    present('gift',`
      <header class="ah-rail"><h2>最后一枚</h2><span>游艺回廊 <i></i> 赠品机</span></header>
      <div class="ah-gift-intro" id="ah-gift-info">“闭店前，选一个带走。” <b>免费 · 只能选一件</b></div>
      <div class="ah-gift-grid" role="group" aria-labelledby="ah-gift-info">${nurse}${recorder}</div>
      <footer class="ah-legend"><span class="ah-gift-status" role="status" aria-atomic="true">${available?'进入剧场前，随时可以回来。':'这台赠品机已经停止服务。'}</span>
        <button type="button" data-gift="cancel">先不拿 <kbd>Esc</kbd></button>
      </footer>`,'[data-gift="cancel"]')
    if(whaleCharms)for(const token of panel.querySelectorAll('.ah-gift-token')){
      token.style.backgroundImage=`url("${whaleCharms}")`
    }
  }
  function chooseGift(id){
    if(active!=='gift'||giftBusy)return
    if(id==='cancel'){onResume?.();return}
    if(!['nurse','recorder'].includes(id)||!q(`[data-gift="${id}"]:enabled`))return
    giftBusy=true
    const result=onGiftChoose?.(id)
    if(active!=='gift')return
    if(result?.ok===false){
      giftBusy=false
      put(q('.ah-gift-status'),result.feedback||(result.reason==='full'?'体力已满，护士鲸留在了柜里。':'没有领取成功，可以先离开。'))
      focus('[data-gift="cancel"]')
    }
  }
  function handleGiftKey(e){
    if(e.ctrlKey||e.altKey||e.metaKey||e.isComposing)return
    const move=e.key==='Tab'||e.key.startsWith('Arrow')
    const activate=e.key==='Enter'||e.code==='Space'
    if(!move&&!activate&&e.key!=='Escape'&&!/^(Digit|Numpad)[0-9]$|^Key[EJMRQ]$/.test(e.code))return
    e.preventDefault();e.stopPropagation()
    if(e.repeat)return
    if(e.key==='Escape'){chooseGift('cancel');return}
    if(activate){chooseGift(e.target.closest('[data-gift]')?.dataset.gift||'cancel');return}
    if(!move)return
    const choices=[...panel.querySelectorAll('[data-gift]:enabled')]
    const reverse=e.key==='ArrowUp'||e.key==='ArrowLeft'||(e.key==='Tab'&&e.shiftKey)
    const index=choices.indexOf(e.target)
    choices[(index+(reverse?-1:1)+choices.length)%choices.length]?.focus()
  }
  // The photograph is always seen from the stage. Only the seat console
  // faces the stage. Both clue buttons work at either location.
  function lampMenu(view,preferred,feedback=''){
    const {site,available,ready,lit,litSeat,title,intro,details=[],seats=[],instruction,payoff}=view||{}
    const desk=site==='desk'
    const canChoose=available&&!lit&&typeof onLampChoose==='function'
    const notes=details.map(({id,label,text},i)=>`
      <button type="button" id="ah-lamp-${html(id)}" data-lamp="${html(id)}" data-read="${!!text}" ${canChoose&&!text?'':'disabled'}>
        <b>${i+1}</b><span>${html(label)}${text?'<em>已查看</em>':''}</span>
        ${text?`<small>${html(text)}</small>`:''}
      </button>`).join('')
    const grid=desk?`<div class="ah-seat-board" role="group" aria-label="面向舞台，过道在二号和三号之间">
      <div class="ah-seat-stage">舞台 <span>破帘 ↗</span></div>
      ${['A','B'].map((row,i)=>`<div class="ah-seat-row"><b>${i?'后排':'前排'}</b>
        ${seats.filter(s=>s.id.startsWith(row)).map(s=>{
          const glowing=lit&&s.id===litSeat
          return `<button type="button" data-lamp="${html(s.id)}" data-seat="${html(s.id)}" data-lit="${!!glowing}"
            aria-label="${html(s.row)} ${html(s.id)}，从左数第 ${s.number} 座${glowing?'，已点亮':''}"
            ${canChoose&&ready?'':'disabled'}>${html(s.id)}${glowing?' ✦':''}</button>`
        }).join('')}</div>`).join('')}
      <div class="ah-seat-axis">面向舞台 · 中间是过道</div>
    </div>`:''
    const next=details.find(d=>!d.text)?.id
    const primary=canChoose?(preferred||next||(desk?'A1':'cancel')):'cancel'
    present('lamp',`
      <header class="ah-rail"><h2>${html(title||'留一盏灯')}</h2><span>潮汐剧场 <i></i> ${desk?'座灯台':'旧照片'}</span></header>
      <p class="ah-lamp-intro">${html(intro)}</p>
      <div class="ah-lamp-body" data-site="${desk?'desk':'photo'}">
        <div class="ah-lamp-photo" aria-hidden="true">
          ${lastRow?`<img alt="" draggable="false" src="${lastRow}">`:'<span>剧场留影</span>'}
          ${details.map(({id,text},i)=>`<label for="ah-lamp-${html(id)}" data-mark="${html(id)}" data-read="${!!text}">${i+1}</label>`).join('')}
        </div>
        <div class="ah-lamp-notes" role="group" aria-label="照片上的两处细节">${notes}</div>
        <div class="ah-lamp-console">${grid}
          <div class="ah-lamp-task">${html(instruction||'现在无法查看。')}</div>
          <div class="ah-lamp-message" role="status" aria-atomic="true"></div>
        </div>
      </div>
      <footer class="ah-legend"><span>方向键或 Tab 选择　·　Enter 确定</span>
        <button type="button" data-lamp="cancel">${lit?'收起':'离开'} <kbd>Esc</kbd></button>
      </footer>`,`[data-lamp="${primary}"]:enabled`)
    put(q('.ah-lamp-message'),payoff||feedback)
    if(panel.contains(document.activeElement))document.activeElement.scrollIntoView?.({block:'nearest'})
  }
  function chooseLamp(id){
    if(active!=='lamp')return
    if(id==='cancel'){onResume?.();return}
    if(!/^(stamp|thread|[AB][1-4])$/.test(id)||!q(`[data-lamp="${id}"]:enabled`))return
    const result=onLampChoose?.(id)
    if(active!=='lamp')return
    if(!result?.preview){put(q('.ah-lamp-message'),result?.feedback||'暂时无法操作。');return}
    const wrong=!result.ok
    lampMenu(result.preview,wrong?id:null,wrong?result.feedback:'')
  }
  function handleLampKey(e){
    if(e.ctrlKey||e.altKey||e.metaKey||e.isComposing)return
    const move=e.key==='Tab'||e.key.startsWith('Arrow')
    const activate=e.key==='Enter'||e.code==='Space'
    if(!move&&!activate&&e.key!=='Escape'&&!/^(Digit|Numpad)[0-9]$|^Key[EJMRQ]$/.test(e.code))return
    e.preventDefault();e.stopPropagation()
    if(e.repeat)return
    if(e.key==='Escape'){chooseLamp('cancel');return}
    const from=e.target.closest('[data-lamp]')
    if(activate){chooseLamp(from?.dataset.lamp||'cancel');return}
    if(!move)return
    const reverse=e.key==='ArrowUp'||e.key==='ArrowLeft'||(e.key==='Tab'&&e.shiftKey)
    const seat=from?.dataset.seat
    if(seat&&e.key!=='Tab'){
      const [row,n]=seat
      const target=e.key==='ArrowUp'||e.key==='ArrowDown'?(row==='A'?'B':'A')+n:
        row+((Number(n)+(reverse?2:4))%4+1)
      q(`[data-seat="${target}"]:enabled`)?.focus()
      return
    }
    const options=[...panel.querySelectorAll('[data-lamp]:enabled')]
    options[(options.indexOf(from)+(reverse?-1:1)+options.length)%options.length]?.focus()
  }
  function archiveMenu(){
    const frames=archive.frames
    present('archive',`${top('失物招领处')}
      <div class="ah-archive-grid">
        <figure class="ah-monitor">
          <div class="ah-screen">
            <div class="ah-tape"></div>
            <div class="ah-scan"></div>
            <span class="ah-cam">CAM 03　 /　 01F</span>
            <time class="ah-timecode"></time>
            <div class="ah-tape-end"><span>Ⅱ　回放</span></div>
          </div>
          <figcaption class="ah-archive-caption"></figcaption>
        </figure>
        <article class="ah-archive-desk">
          <div class="ah-cap"><i></i> 值班录像　 /　 索引</div>
          <p>${html(archive.desk)}</p>
          <nav class="ah-timeline" aria-label="选择录像片段">${frames.map((frame,i)=>`<button type="button" data-frame="${i}">
            <kbd>${i+1}</kbd><time>${html(frame.time)}</time><small>${html(frame.label)}</small></button>`).join('')}</nav>
          <div class="ah-archive-feedback" role="status"></div>
          ${a('archiveCommit','选定片段 <kbd>E</kbd>','class="ah-take"')}
        </article>
      </div>
      <footer class="ah-legend">
        <span><kbd>←</kbd><kbd>→</kbd> 或 <kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> 切换片段</span>
        <span><kbd>Enter</kbd> 确认</span>
        ${a('back','离开 <kbd>Esc</kbd>')}
      </footer>`,'.ah-take')
    syncArchive(true)
  }
  function syncArchive(opening=false){
    const i=snapshot.archiveIndex??0, frame=archive.frames[i]
    if(!frame)return
    const screen=q('.ah-tape'), group=i===0?'counter':'splash'
    if(screen.dataset.group!==group){
      screen.innerHTML=archiveArt(group==='splash')
      screen.dataset.group=group
    }
    put(q('.ah-timecode'),frame.time)
    put(q('.ah-archive-caption'),frame.text)
    put(q('.ah-archive-feedback'),snapshot.archiveFeedback||'')
    for(const btn of panel.querySelectorAll('[data-frame]'))btn.setAttribute('aria-pressed',String(Number(btn.dataset.frame)===i))
    if(opening||document.activeElement?.matches?.('[data-frame]'))focus(`[data-frame="${i}"]`)
  }
  function storyActions(key,label){
    const save=key==='intro'||key==='lose'?readCheckpoint():null
    if(!save)return a('story',`${label} <span>⟶</span>`,'class="ah-action"')
    return `<div class="ah-saved">
      ${checkpointLine(save)}
      <div class="ah-start-choice">
        ${a('continue',`${key==='lose'?'从检查点重试':'继续游戏'} <span>⟶</span>`,'class="ah-action"')}
        ${a('fresh','重新开始','class="ah-fresh"')}
      </div>
      <div class="ah-fresh-check" role="group" aria-labelledby="ah-fresh-question" hidden>
        <strong id="ah-fresh-question">清除当前检查点，从商场入口重新开始？</strong>
        ${a('cancelFresh','取消 <kbd>Esc</kbd>','class="ah-fresh"')}
        ${a('confirmFresh','确认重开','class="ah-fresh ah-confirm-fresh"')}
      </div>
      <div class="ah-load-warning" role="alert"></div>
    </div>`
  }
  function setFreshConfirm(open){
    const actions=q('.ah-start-choice'), confirm=q('.ah-fresh-check')
    if(!actions||!confirm)return
    sub=panel.dataset.sub=open?'fresh':'root'
    actions.hidden=open;confirm.hidden=!open
    focus(open?'[data-action="cancelFresh"]':'[data-action="fresh"]')
  }
  function selectStoryAction(btn){
    if(!btn?.isConnected||btn.disabled||btn.closest('[hidden]'))return
    const action=btn.dataset.action
    if(action==='fresh'){setFreshConfirm(true);return}
    if(action==='cancelFresh'){setFreshConfirm(false);return}
    if(action==='continue'){
      // The engine changes screens only after it has validated the save.
      // Never silently replace a failed restore with a fresh start.
      if(onContinue?.()===false&&btn.isConnected){
        put(q('.ah-load-warning'),'无法读取这个检查点。请重试，或选择重新开始。')
      }
      return
    }
    if(action!=='story'&&!(action==='confirmFresh'&&sub==='fresh'))return
    const cb=active==='intro'?onStart:active==='lose'||active==='win'?onRestart:onResume
    hidePanel()
    cb?.()
  }
  function activateStoryAction(){
    if(!pages[active])return false
    const current=document.activeElement
    // A click on the backdrop may have blurred the last button. The default
    // for a pending destructive prompt is always cancel, never overwrite.
    const focused=panel.contains(current)&&current?.matches('button')&&!current.closest('[hidden]')
    const button=focused?current:q(sub==='fresh'?'[data-action="cancelFresh"]':'.ah-action')
    if(!button)return false
    selectStoryAction(button)
    return true
  }
  function showPanel(key,extra={}){
    if(key===active){
      if(key==='lamp'&&extra.lampPreview)lampMenu(extra.lampPreview)
      if(key==='archive'){Object.assign(snapshot,extra);syncArchive()}
      return
    }
    releasePanelResources();pending=null;panel.classList.remove('ah-cover-on');active=key;sub='root';panel.dataset.scene=key;panel.dataset.sub=sub
    panel.hidden=key==='map'||key==='pump';f.hud.hidden=true
    if(panel.hidden){panel.replaceChildren();return}
    Object.assign(snapshot,extra)
    if(key==='inventory'){
      selected=Math.max(0,snapshot.pack.findIndex(s=>s?.equipped))
      inventory()
      return
    }
    if(key==='merchant'){selling=false;product='lightAmmo';offerSlot=-1;merchant();return}
    if(key==='pause'){pauseMenu();return}
    if(key==='gift'){giftMenu(extra);return}
    if(key==='lamp'){lampMenu(extra.lampPreview);return}
    if(key==='archive'){archiveMenu();return}
    if(!pages[key]){hidePanel();return}
    const [index,name,title,body,quote,action]=storyPage(key,snapshot)
    panel.setAttribute('aria-label',title)
    const illustrated=key==='intro'
    panel.classList.toggle('ah-cover-on',illustrated)
    const image=illustrated&&(cover||armory)?`<img class="ah-cover" src="${cover||armory}" alt="">`:''
    const ending=key==='win'&&order071&&hasOrder071(snapshot)
    const sceneArt=ending?`<img class="ah-order-ending" src="${order071}" alt="拼好的第 071 号订单和三只纸袋。">`:illustrated?'':panelArt(key)
    panel.innerHTML=`<div class="ah-film"></div>
      ${illustrated?image:`
      <div class="ah-room"><span>白鯨<br>百貨</span></div>
      <div class="ah-glow"></div><div class="ah-hero">${sceneArt}</div>
      <div class="ah-rain"></div>`}<div class="ah-shade"></div>
      <header class="ah-filmhead"><span><i></i> WHITE WHALE　/　AFTER HOURS</span><span>${index}</span></header>
      <article class="ah-copy">
        <div class="ah-name">${name}</div><h1>${title}</h1>
        <div class="ah-text">${body}</div>
        <div class="ah-quote">${quote}</div>
        ${storyActions(key,action)}
      </article>
      ${key==='intro'?controls:(key==='power'||key==='boss')?'<div class="ah-credit"><kbd>Esc</kbd> 跳过　<kbd>空格</kbd> 继续</div>':'<div class="ah-credit">PHOEBE　·　AFTER HOURS　 /　01</div>'}`
    if(image){
      const img=q('.ah-cover')
      img.onerror=()=>{
        if(active!==key||!img.isConnected)return
        if(armory&&img.getAttribute('src')!==armory){img.src=armory;return}
        img.remove()
      }
    }
    focus('.ah-action')
  }
  panel.addEventListener('mousedown',e=>{
    if((pages[active]||active==='gift'||active==='lamp')&&e.button===0&&!e.target.closest('button:enabled'))e.preventDefault()
  })
  panel.addEventListener('click',e=>{
    const btn=e.target.closest('button')
    if(!btn||btn.disabled)return
    if(active==='lamp'){
      e.preventDefault();e.stopPropagation()
      if(e.detail<2)chooseLamp(btn.dataset.lamp)
      return
    }
    if(active==='gift'){
      e.preventDefault();e.stopPropagation();chooseGift(btn.dataset.gift);return
    }
    if(pages[active]){
      e.preventDefault();e.stopPropagation();selectStoryAction(btn);return
    }
    if(active==='archive'){
      e.preventDefault();e.stopPropagation()
      if(btn.dataset.frame!=null)onArchiveSelect?.(Number(btn.dataset.frame))
      else if(btn.dataset.action==='archiveCommit')onArchiveCommit?.(snapshot.archiveIndex??0)
      else if(btn.dataset.action==='back')onResume?.()
      return
    }
    if(active==='inventory'||active==='merchant'){
      e.stopPropagation();handlePackClick(btn,e);return
    }
    const {action}=btn.dataset
    if(action==='resume'||action==='back'&&!handleEscape()){
      hidePanel();onResume?.()
    } else if(action==='restart'){
      hidePanel();onRestart?.()
    } else if(action==='settings')settingsMenu()
    else if(action==='controls')controlsMenu()
    else if(action==='credits')creditsMenu()
    else if(action==='confirm')confirmMenu()
    else if(action==='reset'){saveSettings({...defaults});settingsMenu('reset')}
  })
  // Leave Escape, map, and bag toggle to the engine. Everything else in a
  // paused menu is native keyboard navigation, not a gameplay action.
  panel.addEventListener('keydown',e=>{
    if(active==='lamp'){handleLampKey(e);return}
    if(active==='gift'){handleGiftKey(e);return}
    if(pages[active]){
      if(e.ctrlKey||e.altKey||e.metaKey||e.isComposing)return
      if(e.key==='Escape'&&sub==='fresh'){
        e.preventDefault();e.stopPropagation();setFreshConfirm(false);return
      }
      if(e.key==='Enter'||e.code==='Space'){
        e.preventDefault();e.stopPropagation()
        if(!e.repeat)activateStoryAction()
        return
      }
      if(e.key==='Tab'||e.key.startsWith('Arrow')){
        const options=[...panel.querySelectorAll('button:not(:disabled)')].filter(btn=>!btn.closest('[hidden]'))
        if(!options.length)return
        e.preventDefault();e.stopPropagation()
        const prev=e.key==='ArrowUp'||e.key==='ArrowLeft'||(e.key==='Tab'&&e.shiftKey)
        const next=(options.indexOf(e.target)+(prev?-1:1)+options.length)%options.length
        options[next].focus({preventScroll:true})
      }
      return
    }
    if(active==='inventory'||active==='merchant'){handleTradeKey(e);return}
    if(active==='archive'&&e.key!=='Tab'){
      // Main handles transport, commit and escape. Preserve native activation on “leave”.
      if((e.key==='Enter'||e.code==='Space')&&e.target.dataset?.action==='back'){
        e.stopPropagation();if(e.repeat)e.preventDefault()
      }
      return
    }
    if(active!=='pause'&&active!=='archive')return
    if(e.ctrlKey||e.altKey||e.metaKey||e.key==='Escape')return
    const from=e.target
    if(from.matches?.('.ah-credits')&&e.key.startsWith('Arrow')){e.stopPropagation();return}
    if(e.key==='Tab'){
      const tabs=[...panel.querySelectorAll('button:not(:disabled),input:not(:disabled),.ah-credits')]
      const idx=tabs.indexOf(from)
      if(idx<0||(!e.shiftKey&&idx===tabs.length-1)||(e.shiftKey&&idx===0)){
        e.preventDefault();tabs[e.shiftKey?tabs.length-1:0]?.focus()
      }
      e.stopPropagation()
    } else if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)){
      e.stopPropagation()
      if(from.type==='range'&&['ArrowLeft','ArrowRight'].includes(e.key))return
      e.preventDefault()
      const options=[...panel.querySelectorAll('.ah-case button:not(.ah-x):not(:disabled),input:not(:disabled)')]
      const idx=options.indexOf(from), step=['ArrowUp','ArrowLeft'].includes(e.key)?-1:1
      const next=options[(idx+step+options.length)%options.length]
      next?.focus()
    } else if(e.key==='Enter'||e.code==='Space') {
      e.stopPropagation()
      if(e.repeat)e.preventDefault()
    }
  })
  return {setHUD,showPanel,hidePanel,getSettings,handleEscape,activateStoryAction}
}

// Original, self-contained layered title art. No image requests or font CDN.
function panelArt(key) {
  if(key==='power')return powerArt()
  if(key==='boss')return bossArt()
  const blue=key === 'fish', dawn=key==='win', dead=key==='lose'
  const palette=blue?['#4475d8','#152759','#a3e4fb','#2766aa']:['#ffde97','#9e5961','#fff5c8','#976743']
  const [hair,shade,spark,fringe]=palette
  const eye=(x,y,flip)=>`<g transform="translate(${x} ${y}) scale(${flip} 1)">
    <path d="M-31 -6 Q-7 -41 30 -13 Q23 29 -7 28 Q-24 22 -31 -6" fill="#fff8ee"/>
    <g class="ah-blink"><ellipse cx="-1" cy="1" rx="19" ry="25" fill="#160f26"/><ellipse cx="0" cy="7" rx="15" ry="17" fill="${blue?'#2796d8':'#8a6cca'}"/><ellipse cx="0" cy="3" rx="8" ry="16" fill="#201833"/>
    <path fill="#c4f6fc" d="M-12 13Q0 22 12 11Q1 33 -12 13"/><circle cx="-7" cy="-11" r="8" fill="#fff"/><circle cx="10" cy="5" r="3" fill="#fff"/></g>
    <path d="M-35 -16 L-29 -11 Q-6 -37 31 -14 Q-3 -24 -28 -2Z" fill="#17162b" stroke="#17162b" stroke-width="4"/>
    <path d="M-31 -14L-40 -25L-29 -20 M-21 -22L-25 -32L-12 -25" fill="#17162b"/>
  </g>`
  const flakes = Array.from({length:31},(_,i)=>`<circle cx="${(i*61+33)%500}" cy="${(i*71+15)%580}" r="${1+i%4}" opacity=".${2+i%6}" fill="none" stroke="#cdfafa" stroke-width="1.4"/>`).join('')
  return `<svg class="ah-portrait" viewBox="0 0 500 580" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="ahcoat" x2="0.8" y2="1"><stop stop-color="#406983"/><stop offset=".75" stop-color="#11172f"/></linearGradient>
    <linearGradient id="ahskin" x2="0.2" y2="1"><stop stop-color="#ea8c83"/><stop offset=".52" stop-color="#ffdfbd"/><stop offset="1" stop-color="#fff3dd"/></linearGradient>
    <linearGradient id="ahhair" x2=".35" y2="1"><stop stop-color="${spark}"/><stop offset=".42" stop-color="${hair}"/><stop offset="1" stop-color="${shade}"/></linearGradient>
    <pattern id="ahdot" patternUnits="userSpaceOnUse" width="5" height="5"><circle cx="2" cy="2" r="1" fill="#060c21" opacity=".42"/></pattern>
  </defs>
  <g class="ah-float" fill="none" stroke="${dawn?'#ffe6a1':'#aef1ec'}"><circle cx="264" cy="230" r="195" stroke-width="1" stroke-dasharray="3 8"/><circle cx="264" cy="230" r="176" stroke-width="3" opacity=".55"/><path d="M53 245H14M494 245H460M264 21V4" stroke-width="4"/></g>
  <g class="ah-person" stroke="#10162b" stroke-width="5" stroke-linejoin="round">
    <path d="M145 164Q112 285 72 347Q48 406 105 435L53 456Q76 468 114 458L85 512Q156 504 215 398L258 449Q340 523 466 463L406 424Q462 432 483 390Q435 392 408 334Q372 262 362 186" fill="url(#ahhair)"/>
    <path d="M274 303Q360 332 392 405T508 461L502 585H58Q83 444 159 381Q177 360 218 348" fill="url(#ahcoat)"/>
    <path d="M117 426Q146 367 200 344L248 421L317 348Q380 358 404 415L347 396L305 466L243 451L193 470L157 413Z" fill="#eef9ea"/>
    <path d="M179 348L237 434L254 579H152L165 476L193 450L171 437Z" fill="#f0dfc0"/>
    <path d="M311 346L254 432L272 580H350L330 493L292 448L337 430Z" fill="#e8cda5"/>
    <path d="M81 485L133 406L159 452L131 495L133 576H55Z" fill="url(#ahdot)" stroke="none"/>
    <path d="M199 321L200 364L244 408L277 364L274 311" fill="url(#ahskin)"/>
    <path d="M196 350Q148 327 118 379Q194 372 229 419L252 413L293 376Q340 343 395 376Q352 308 280 344L244 393Z" fill="#163d62"/>
    <path d="M232 495L200 540L209 456L238 414L259 411L304 530L252 492L252 441Z" fill="#28233f"/>
    <path d="M225 412L244 390L264 410L244 444Z" fill="#f4bf65"/><path d="M240 414L245 405L251 413L245 425Z" fill="#80fff5" stroke="none"/>
    <g transform="rotate(${blue?7:-7} 245 222)">
    <path d="M122 241Q55 152 139 85Q208 23 298 51Q414 63 400 251Q414 286 425 294L380 291L365 332Q340 307 323 267L152 292L110 340L116 298L90 302Z" fill="url(#ahhair)"/>
    <path d="M141 173Q103 292 174 334Q245 376 311 335Q393 280 354 156L222 91Z" fill="url(#ahskin)"/>
    <path d="M151 281L175 289M165 278L185 285M307 286L333 280M314 293L336 287" stroke="#e88180" stroke-width="4" opacity=".6"/>
    ${eye(190,246,1)}${eye(293,245,-1)}
    <path d="M174 198Q190 188 207 199M274 195Q291 187 313 197M235 308Q244 ${dawn?318:303} 254 307" stroke="#6c4351" stroke-linecap="round" fill="none" stroke-width="4"/>
    <path d="M139 294Q88 197 119 144Q138 77 227 66Q339 43 384 148L393 255L361 296Q348 260 351 210Q316 194 286 144Q282 196 260 218Q262 184 246 158Q224 206 184 210L203 171Q173 209 147 219Z" fill="url(#ahhair)"/>
    <path d="M143 161Q156 97 263 93Q184 113 166 167L161 142ZM223 160Q230 128 271 115L249 144L247 124ZM296 131L324 154L310 127Z" fill="${spark}" stroke="none" opacity=".8"/>
    <path d="M141 153L174 169M149 138L181 154" stroke="${blue?'#abdcfc':'#253456'}" stroke-width="7" stroke-linecap="round"/>
    ${blue?`<path d="M124 157Q114 129 135 113Q109 81 149 79Q139 45 178 56Q191 15 226 43Q246 10 273 43Q302 23 314 55Q352 40 353 83Q391 75 381 113L370 150Q281 45 124 157Z" fill="#e8f5fa"/><path d="M351 89L424 66L415 111L461 139L395 158L380 142L388 202L360 166Z" fill="#193464"/><circle cx="371" cy="126" r="15" fill="#f6d683"/>`:`<path d="M95 206Q48 94 116 42Q181 -13 316 34Q406 38 429 196L393 317L375 280Q378 160 329 116Q215 45 141 138L116 256Z" fill="#f8eee0"/><path d="M99 171Q100 60 224 53Q373 41 405 174L400 207Q350 59 215 79Q128 80 107 199Z" fill="#18294a"/><path d="M360 72L367 89L384 95L367 103L357 125L351 104L332 97L352 89Z" fill="#ffcf6e"/>`}
    </g>
    <path d="M388 431Q444 433 466 482L469 585H367L352 521Z" fill="url(#ahdot)" stroke="none"/>
    <path d="M400 433L380 472L393 482L379 512L428 499L444 481" fill="none" stroke="#76bfcc" stroke-width="3"/>
    <path d="M119 534L160 564L176 543M337 523L400 563L417 529" stroke="#f4d088" fill="none" stroke-width="4"/>
  </g>
  <g class="ah-dust">${flakes}</g>
  <g fill="#fffce0"><path d="M71 277L76 302L94 309L76 313L69 344L66 314L47 308L65 302Z"/><path d="M414 67L420 84L437 89L419 94L414 112L409 94L391 89L408 84Z"/></g>
  </svg>`
}

function powerArt() {
  // A matching three-beat signal passes between two separate display tanks.
  const porthole = (id, transform, color, delay) => {
    const screw=Array.from({length:12},(_,i)=>`<path d="M0-143v6" transform="rotate(${30*i})"/>`).join('')
    const bubbles=Array.from({length:22},(_,i)=>`<circle cx="${(i*31+id*43)%220-110}" cy="${(i*59+id*73)%264-96}" r="${1+(i*7%5)}"/>`).join('')
    return `<g transform="${transform}" style="color:${color}">
      <circle r="156" fill="#051623" stroke="#020c19" stroke-width="5"/>
      <circle r="148" fill="#11344a" stroke="#416774" stroke-width="3"/>
      <g stroke="currentColor" opacity=".46" stroke-width="4" stroke-linecap="round">${screw}</g>
      <circle r="130" stroke="#0b1b2c" stroke-width="11" fill="#0b1323"/>
      <g clip-path="url(#ah-round)" class="ah-cg-glass">
        <circle r="125" fill="url(#ah-water${id})"/>
        <path d="M-145-116H17L-113 153H-185ZM72-130h35L-15 134H-49Z" fill="#e9ffff" opacity=".14"/>
        <path d="M-125 105Q-84 36-61 86T-6 86Q9 103 19 87Q38 45 50 76Q72 51 92 39T134 42V140H-138Z" fill="#071a30" opacity=".78"/>
        <g opacity=".78" fill="#092538" stroke="currentColor" stroke-width="1.5">
          <path d="M-51 13Q-24-21 22-5L46-19L38-2L47 17L23 9Q-7 36-51 13Z" transform="translate(-41,-40) scale(.58)"/>
          <path d="M-51 13Q-24-21 22-5L46-19L38-2L47 17L23 9Q-7 36-51 13Z" transform="translate(71,36) scale(-.45,.45)"/>
        </g>
        <g class="ah-cg-bubbles" fill="none" stroke="#d0ffff" stroke-width="1" opacity=".64">${bubbles}</g>
        <g class="ah-cg-pulse ${delay}" fill="none" stroke="currentColor">
          <circle r="50" opacity=".5"/><circle r="35" stroke-dasharray="5 7"/>
          <circle r="19" stroke-width="1.5"/>
          <path class="ah-cg-light" d="M-71 1H-16L-8-21L2 23L10-13L17 1H71" stroke-width="4" stroke-linejoin="round"/>
        </g>
        <path d="M-94-76A122 122 0 0 1 79-96M85 81A122 122 0 0 1 27 117" stroke="#d5fbff" stroke-width="5" stroke-linecap="round" fill="none" opacity=".59"/>
      </g>
      <g class="ah-cg-pulse ${delay}" stroke="currentColor" fill="currentColor">
        <path class="ah-cg-light" d="M-76-107A131 131 0 0 1 76-107M-76 107A131 131 0 0 0 76 107" fill="none" stroke-width="4"/>
        <path class="ah-cg-light" d="M-22-171h11v6h-11zm16 0H6v6H-6zm17 0h11v6H11z"/>
      </g>
      <text x="0" y="185" text-anchor="middle" font-size="16" font-weight="bold" font-family="Consolas,monospace" letter-spacing="3" fill="currentColor">TANK 0${id}</text>
    </g>`
  }
  return `<svg viewBox="0 0 660 590" class="ah-portholes" aria-hidden="true">
    <defs>
      <clipPath id="ah-round"><circle r="124"/></clipPath>
      <radialGradient id="ah-water1" cx=".51" cy=".15" r=".91"><stop stop-color="#ffc671"/><stop offset=".5" stop-color="#885047"/><stop offset="1" stop-color="#172438"/></radialGradient>
      <radialGradient id="ah-water2" cx=".48" cy=".16" r=".94"><stop stop-color="#6bf9f5"/><stop offset=".48" stop-color="#11728a"/><stop offset="1" stop-color="#0f2641"/></radialGradient>
    </defs>
    <g class="ah-cg-bank">
      <g transform="rotate(-6 343 292)">
        <path d="M68 101H605L654 150V432L609 478H48V141Z" fill="#061b2a" stroke="#508599" stroke-width="2"/>
        <path d="M355 103V477M74 432H618M70 139H619" stroke="#6594a1" stroke-width="2" opacity=".3"/>
        <path d="M97 99V27H170V102M565 99V62H710" stroke="#062132" stroke-width="17" fill="none"/>
        <path d="M95 99V27H168V102M565 99V60H710" stroke="#578192" stroke-width="2" fill="none"/>
        ${porthole(1,'translate(204 274) scale(.86)','#ffdb8a','')}
        ${porthole(2,'translate(490 274) scale(.94)','#a5ffef','ah-cg-echo')}
      </g>
      <g transform="translate(74 524) rotate(-6)" fill="none" stroke-width="3" stroke-linejoin="round">
        <path d="M0 0H559" stroke="#91c9d9" stroke-width="1" opacity=".25"/>
        <path class="ah-cg-wave" pathLength="1" d="M0 0H55L63-17L72 25L81-6L87 0H131L137-13L145 14L155-25L163 2H207L216-23L224 8L232-5L241 0H320L328-17L337 25L346-6L352 0H396L402-13L410 14L420-25L428 2H472L481-23L489 8L497-5L506 0H559" stroke="#9cefe3"/>
      </g>
    </g>
  </svg>`
}

function archiveArt(splash){
  // Film stock is intentionally identical for the two replayed minutes.
  // Render the same SVG tree, changing only the monitor's separate clock.
  const lockers = Array.from({length:4},(_,i)=>`<g transform="translate(${399+58*i} 67)">
    <path d="M0 0h53v173H0z" fill="#285152" stroke="#102d35" stroke-width="3"/>
    <path d="M5 4h44M7 10h39M7 14h39M7 18h39M7 146h39M7 150h39M7 154h39" stroke="#082935" stroke-width="2"/>
    <path d="M5 50h8v29H5z" fill="#719691"/><path d="M20 29h20v11H20z" fill="#8cd7bd"/>
    <text x="30" y="38" text-anchor="middle" font-family="monospace" font-size="10" fill="#0c282d">0${i+5}</text>
  </g>`).join('')
  const drops=Array.from({length:19},(_,i)=>`<circle cx="${235+i*29%172}" cy="${91+i*43%157}" r="${1+i%4}" fill="#e3ffde"/>`).join('')
  return `<svg viewBox="0 0 640 360" role="img" aria-label="${splash?'落进积水的纸袋，迸开的水花遮住了男孩的脸。':'小男孩把半张纸放进白鲸形状的储物柜。'}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="ah-crt-light" x1="0" y1="0" x2=".4" y2="1">
        <stop stop-color="#295e62"/><stop offset=".56" stop-color="#608e81"/><stop offset="1" stop-color="#1d414a"/>
      </linearGradient>
      <linearGradient id="ah-crt-floor" x1="0" y1="0" x2="0" y2="1">
        <stop stop-color="#3d7470"/><stop offset="1" stop-color="#0b2d34"/>
      </linearGradient>
    </defs>
    <path d="M0 0H640V360H0Z" fill="url(#ah-crt-light)"/>
    <path d="M0 222H640V360H0Z" fill="url(#ah-crt-floor)"/>
    <g stroke="#122f33" stroke-width="2" opacity=".68">
      <path d="M0 253H640M0 289H640M0 342H640M161 222L-25 360M253 222L186 360M345 222L385 360M437 222L596 360M529 222L737 360"/>
      <path d="M0 44H640M0 50H640M177 0V206M293 0V206M393 0V206"/>
    </g>
    <path d="M0 49H640L641 52H0ZM46 88H300V270H35V99Z" fill="#0d2630"/>
    <path d="M62 95h224v146H62z" fill="#1f4a50"/>
    <path d="M80 59h183v40H80z" fill="#0c2a31" stroke="#b8f7cc" stroke-width="2"/>
    <text x="170" y="86" text-anchor="middle" font-family="Microsoft YaHei, sans-serif" font-size="20" font-weight="bold" letter-spacing="8" fill="#d3ffcf">失物招领</text>
    ${lockers}
    <g stroke="#142a32" stroke-linejoin="round">
      <path d="M125 184Q120 161 92 161L71 145L73 171L88 182L72 196Q100 205 114 197Q139 241 218 222Q252 216 256 175C259 121 186 102 147 129Q126 142 125 184Z" fill="#d0f1d5" stroke-width="5"/>
      <path d="M168 127C171 115 156 116 147 107M174 127C183 114 192 112 194 107" fill="none" stroke="#b9e5cb" stroke-width="4"/>
      <circle cx="216" cy="158" r="8" fill="#112b36"/><circle cx="218" cy="156" r="2.6" fill="#fcffef" stroke="none"/>
      <path d="M193 183Q221 188 257 176L258 195L193 197Z" fill="#0b2227" stroke-width="2"/>
      <path d="M164 186Q123 206 171 217Q184 210 185 188" fill="#6eab9d" stroke-width="3"/>
      <path d="M106 234h104v13H106z" fill="#6b978c" stroke-width="3"/>
    </g>
    <path d="M146 282Q162 261 237 270T406 262Q515 264 523 298Q511 319 431 314L410 329L247 330L153 318L116 300Z" fill="#6da79a" opacity=".56"/>
    <path d="M152 283H217M175 300H259M421 285H528M467 306H557M225 327H376M94 321H138" stroke="#bbf2cf" stroke-width="2" opacity=".68"/>
    <ellipse cx="351" cy="302" rx="88" ry="12" fill="#09212b" opacity=".84"/>
    <g stroke="#102633" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">
      <path d="M318 206L316 278L303 294L345 293L353 252L363 290L399 290L381 275L380 214Z" fill="#23484a"/>
      <path d="M316 276L345 278L341 299H300Q294 292 316 276ZM364 276L389 278L406 297L364 297Z" fill="#93c6ae"/>
      <path d="M328 172Q306 178 300 218L303 247Q342 258 389 243L390 193Q382 170 361 165Z" fill="#75b097"/>
      <rect x="370" y="180" width="41" height="65" rx="12" fill="#244446"/>
      <path d="M383 205H408M383 213H408" stroke="#82ac99" stroke-width="3"/>
      ${splash?'<path d="M319 182L292 208L277 241L296 248L330 220" fill="#619b8e"/><path d="M279 239L277 259L290 262L296 247Z" fill="#c0eac7"/>':
         '<path d="M324 184L295 184L268 177L261 196L307 213L328 202" fill="#699d92"/><path d="M272 180L252 174L245 192L267 196Z" fill="#ceeacd"/><path d="M224 184L249 173L258 191L235 194Z" fill="#f8ffe2" stroke-width="2"/>'}
      <path d="M362 185L373 211L353 226L343 212L352 208L340 198" fill="#568881"/>
      <path d="M347 211Q332 204 329 215L332 225L351 229L355 219Z" fill="#d1efca"/>
      <path d="M313 218L333 206L340 224L321 242L315 234L319 230Z" fill="#ecffdc" stroke-width="2"/>
      <path d="M313 122Q301 168 320 179L366 182Q390 161 387 129Q368 83 313 122Z" fill="#b1d8b8"/>
      <path d="M312 132L329 130L338 143L343 134L358 140L364 162L383 173L393 131L375 107L339 99Z" fill="#122b35"/>
      <circle cx="320" cy="152" r="4" fill="#102633"/><path d="M311 165L321 169" stroke-width="2.5"/>
      <path d="M306 119C312 78 390 77 392 127L353 123L332 133L282 125Q280 117 306 119Z" fill="#294e53"/>
      <path d="M309 115Q339 99 389 119L386 126L331 120Z" fill="#a8d7c1" stroke-width="2"/>
      <path d="M325 107l2-8 9 3" fill="none" stroke="#f5ffcd" stroke-width="3"/>
    </g>
    ${splash?`<g>
      <path d="M229 268L293 249L310 282L265 306Z" fill="#b6d9af" stroke="#133139" stroke-width="5"/>
      <path d="M244 266Q230 237 260 246L275 253M268 277L282 272" stroke="#234e48" stroke-width="4" fill="none"/>
      <path d="M199 296Q252 284 213 254Q260 278 289 289Q309 253 298 221T283 169L264 158L291 162Q259 129 242 134Q305 129 315 148Q312 107 296 88Q343 126 339 146Q373 117 401 125Q363 150 361 167L390 177Q345 174 331 202Q318 242 326 273L370 247L342 284L399 276L348 301Z" fill="#cdfadb" opacity=".94"/>
      <path d="M224 309H388M331 205L310 269M314 191L301 177M357 156L328 170" stroke="#ecffe1" fill="none" stroke-width="4"/>
      ${drops}
    </g>`:''}
    <g fill="#061e28" opacity=".37">
      <path d="M0 0H103L0 243M640 0V360H511L640 223ZM0 300L213 360H0Z"/>
    </g>
  </svg>`
}

function packIcon(id) {
  const symbol={
    light:'<path d="M13 14h32l4 10-10 12H20L10 27Z" fill="#3e5783" stroke="#99c4dd"/><path d="M15 18h31L41 31H20z" fill="#212e57"/><path d="M28 7l5 12 12 5-12 5-5 13-4-13-12-5 12-5z" fill="#ffd270" stroke="#fceac1"/><path d="M28 16l2 6 6 2-6 2-2 7-2-7-6-2 6-2z" fill="#fff5cf"/>',
    tide:'<path d="M8 21l7-10 28-3 10 16-8 15-28 1-8-10Z" fill="#286075" stroke="#80d7d1"/><path d="M10 27h39M15 34h28" stroke="#f9d894"/><circle cx="21" cy="21" r="9" fill="#57dcd6" stroke="#aff4d8"/><circle cx="39" cy="21" r="8" fill="#79bece" stroke="#e3f9cc"/><circle cx="19" cy="18" r="3" fill="#f8fff8"/><circle cx="37" cy="18" r="3" fill="#f8fff8"/>',
    lightAmmo:'<path d="M12 18L42 8l7 17-31 10Z" fill="#524367" stroke="#f4c879"/><path d="M10 18h36v24H10z" fill="#a86139" stroke="#ffd18a"/><path d="M11 21h34v5H11ZM11 36h34v3H11Z" fill="#f6b759"/><path d="M29 17l4 8 8 4-8 3-4 8-4-8-8-3 8-4z" fill="#ffebac" stroke="#ae6437"/>',
    tideAmmo:'<path d="M10 18L39 7l11 14-31 10Z" fill="#396a7f" stroke="#9ff1e4"/><rect x="10" y="18" width="39" height="24" rx="4" fill="#31617c" stroke="#9ae3dc"/><path d="M13 21h33v3H13zm0 15h33v3H13z" fill="#5cb2b8"/><path d="M14 29c6-7 8 7 14 0s10 7 17 0" stroke="#cbfff1" fill="none" stroke-width="3"/>',
    medkit:'<path d="M21 17v-6q0-4 4-4h10q4 0 4 4v6" stroke="#ffcfb4" stroke-width="4" fill="none"/><rect x="8" y="15" width="44" height="27" rx="5" fill="#b85155" stroke="#ffc3a9"/><path d="M10 25h40v5H10Z" fill="#ef7965"/><path d="M26 19h8v6h6v8h-6v6h-8v-6h-6v-8h6Z" fill="#fff5de"/>',
    bubble:'<circle cx="28" cy="27" r="16" fill="#77559d" stroke="#e7b4ff"/><path d="M14 28Q22 19 30 30T44 27Q42 43 28 43T14 28Z" fill="#cf8aed"/><circle cx="21" cy="19" r="4" fill="#ffe5ff"/><circle cx="42" cy="11" r="6" fill="#ca84d4" stroke="#ffe5f7"/><circle cx="15" cy="9" r="3" fill="#f9bde9"/><path d="M36 21v8m-4-4h8" stroke="#fffaff"/>',
    flash:'<path d="M30 4l5 12 13-6-6 12 13 5-13 4 5 13-13-7-5 10-4-11-15 6 7-12-12-5 14-4-6-11 13 6Z" fill="#f2bd54" stroke="#fef1a6"/><path d="M30 12l4 10 10 3-10 4-4 10-4-10-10-4 10-3Z" fill="#fffcd2"/>'
  }
  return symbol[id]?`<svg viewBox="0 0 60 50" class="ah-symbol ah-glyph" aria-hidden="true" stroke-width="1.7" stroke-linejoin="round">${symbol[id]}</svg>`:icon(id)
}
function bossArt(){
  return `<svg class="ah-curtain" viewBox="0 0 620 600" aria-hidden="true">
    <defs>
      <linearGradient id="ah-velvet" x1="0" y1="0" x2="1" y2="0">
        <stop stop-color="#430e23"/><stop offset=".36" stop-color="#b4404c"/><stop offset="1" stop-color="#250c21"/>
      </linearGradient>
      <radialGradient id="ah-backlight" cy=".4" r=".52"><stop stop-color="#e47353"/><stop offset=".7" stop-color="#631d37"/><stop offset="1" stop-color="#100f23"/></radialGradient>
    </defs>
    <rect x="0" y="0" width="620" height="600" fill="url(#ah-backlight)"/>
    <path d="M290-10L106 600H559L381-10Z" fill="#ffe8be" opacity=".1"/>
    <path d="M166 601L180 437Q191 310 237 279Q191 229 210 126L208 49L295 107L385 103L463 43L453 137Q491 242 414 282Q509 304 553 584Z" fill="#090e1e"/>
    <path d="M260 163L274 182L299 188L272 192L268 211L258 194L237 185L257 181ZM387 166L396 182L416 189L397 194L392 210L384 194L363 191L382 183Z" fill="#ffab81" class="ah-cg-light"/>
    <g fill="url(#ah-velvet)" stroke="#320e27" stroke-width="5">
      ${Array.from({length:5},(_,i)=>`<path d="M${15+50*i}-12Q${37+29*i} 376 ${i*26-8} 632L${i*27-125} 625V-12Z"/>`).join('')}
      <path d="M442-18L480 223L539 607H733V-9Z"/><path d="M507-18L525 232L584 607H747V-9Z"/><path d="M582-18L575 236L625 607H747V-9Z"/>
    </g>
    <g class="ah-sign">
      <path d="M144 351L321 244L520 350" fill="none" stroke="#edc894" stroke-width="4"/>
      <path transform="translate(0 31)" d="M318 248L300 274L273 268L250 281L221 272L235 246L242 207L278 179L287 193L270 236L285 232L303 202L319 223L338 209L347 221L332 251Z" stroke="#151124" stroke-width="5" fill="#694256"/>
      <g transform="rotate(-10 264 314)"><path d="M238 291H300V329H238Z" fill="#dec69c" stroke="#20152b" stroke-width="4"/><circle cx="251" cy="309" r="7" fill="#493047"/><path d="M265 305H289M265 312H286" stroke="#754556" stroke-width="4"/></g>
      <path d="M116 334H543V491H116Z" fill="#111b2b" stroke="#ebbe85" stroke-width="6"/>
      <rect x="128" y="347" width="403" height="132" fill="none" stroke="#b97756" stroke-width="2"/>
      <text x="326" y="427" fill="#ffdfa0" font-size="70" font-weight="900" text-anchor="middle" font-family="SimSun,serif" letter-spacing="12">已闭店</text>
      <text x="330" y="457" fill="#ce7370" font-size="15" text-anchor="middle" font-family="Consolas,monospace" letter-spacing="8">AFTER HOURS</text>
    </g>
  </svg>`
}
