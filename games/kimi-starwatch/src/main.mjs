import{Game,catalog,acts,emptyInput,W,H}from './game.mjs';
import{Art,assetsReady}from './art.mjs';
import{Sound}from './sound.mjs';
const by=id=>document.getElementById(id);
const canvas=by('game'), art=new Art(canvas), overlay=by('overlay');
const storage='kimi-starwatch.v1';
function settings(){try{return JSON.parse(localStorage.getItem(storage)||'{}')||{};}catch{return {};}}
const prefs=settings();
function save(){try{localStorage.setItem(storage,JSON.stringify(prefs));}catch{}}
const sound=new Sound(!!prefs.mute);
let game=new Game(),stateShown='',paused=false,auto=!!prefs.auto,touchUsed=matchMedia('(pointer: coarse)').matches,summary=false;
let keys=new Set(),aim={x:500,y:100},pointer=false,stick=null,mx=0,my=0,dodge=false,burst=false;
let timer=0,toastText='';
const hud=by('hud'),touch=by('touch');
document.documentElement.dataset.touch=touchUsed;
const kindText={road:'普通房',elite:'精英房',rest:'补给站',lamp:'星灯房',boss:'关底守夜人'};
const paths={
 road:['✷','街灯路','两波交战，奖励三选一'],
 elite:['♛','夜班加急','三波硬仗，奖励至少有一件生命饰品（未满级时）'],
 rest:['♨','甜梦茶摊','补给，不战斗'],
 lamp:['✧','星灯房','边躲敌人边点亮三盏星灯，再扫清场地'],
 boss:['☽','灯塔的门','挑战本区守夜人']
};
const special={care:['热牛奶','回复 2 格生命','♥',1],juice:['星糖汽水','回复 48 点必杀能量','✦',1]};
const fmt=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
function muteLabel(){by('mute').innerHTML= sound.muted?'♩ <span>静音</span>':'♫ <span>声音</span>';by('mute').setAttribute('aria-pressed',String(sound.muted));}
muteLabel();
function render(label){
 if(label===stateShown)return;
 stateShown=label;by('stage').dataset.state=label;overlay.className='overlay'+(label==='title'?' title':'');overlay.scrollTop=0;
 let html='';
 if(label==='title'){
   html='<div class="intro"><label class="eyebrow">✦ 夜巡委托 № 001</label><h1>Kimi</h1><h2>星糖巡夜</h2><p>凌晨零点，月糖钟楼没有响。<br>陪 Kimi 穿过三条街区，把走丢的铃声找回来。</p><button id="start" class="cta">出发巡夜 <span>➜</span></button><div class="best">'+(prefs.best?'最好成绩 · 到达第 '+Number(prefs.best)+' 间':'三片街区 · 每局不同的星糖搭配')+'</div></div>';
 }else if(label==='reward'){
   const rest=game.kind==='rest';
   html='<div class="dialog"><small class="eyebrow">'+(rest?'♨ 街边一盏暖灯':'✦ 封印解除')+'</small><h2>'+(rest?'喝一口再走吧':'拆开夜巡礼物')+'</h2><p>'+(rest?'老板留了两份补给，选一样带走。':'三选一。饰品会陪你直到这次巡夜结束。')+'</p><div class="cards">'+game.offer.map((id,i)=>{const [name,desc,icon,max]=catalog[id]||special[id];return '<button class="card" data-choice="'+i+'"><b>'+icon+'</b><strong>'+name+'</strong><span>'+desc+'</span><small>'+((game.up[id]||0)>0?'等级 '+(game.up[id]+1)+'/'+max+' · ':'')+'快捷键 '+(i+1)+'</small></button>';}).join('')+'</div></div>';
 }else if(label==='fork'){
   html='<div class="dialog"><small class="eyebrow">☽ 夜巡路线</small><h2>下一站，去哪儿？</h2><p>'+acts[game.act].line+'</p><div class="cards">'+game.forks.map((id,i)=>{const [icon,title,desc]=paths[id];return '<button class="card" data-choice="'+i+'"><b>'+icon+'</b><strong>'+title+'</strong><span>'+desc+'</span><small>快捷键 '+(i+1)+'</small></button>';}).join('')+'</div></div>';
 }else if(label==='paused'){
   html='<div class="dialog"><small class="eyebrow">Ⅱ 夜巡暂停</small><h2>等你回来</h2><p>星糖不会跑掉。'+(touchUsed?'触屏模式自动瞄准。':'按 F 可在自动瞄准和手动射击间切换。')+'</p><button id="resume" class="cta">继续巡夜</button><button id="home" class="muted">回标题</button></div>';
 }else if(label==='lost'||label==='won'){
   const win=label==='won';
   html='<div class="dialog"><small class="eyebrow">'+(win?'✦ 巡夜完成':'☽ 巡夜记录')+'</small><h2>'+(win?'钟声回来了！':'今晚先歇一下')+'</h2><p>'+(win?'软糖们在钟楼下排成一圈。Kimi 摇了摇铃，整条街都亮起来了。':'Kimi 拍拍裙角，把没吃完的星糖装进口袋。下一趟会有新的路线。')+'</p><div class="summ"><div><b>'+(game.room+1)+'/18</b><small>到达房间</small></div><div><b>'+game.kills+'</b><small>打散怪物</small></div><div><b>'+game.perfect+'</b><small>完美闪避</small></div><div><b>'+fmt(game.time)+'</b><small>战斗用时</small></div></div><button id="retry" class="cta">再巡一次</button><button id="home" class="muted">回标题</button></div>';
 }
 overlay.innerHTML=html;
 hud.hidden=!['run','paused','reward','fork'].includes(label);touch.hidden=!touchUsed||label!=='run';
 by('pause').disabled=!['run','paused'].includes(label);
 if(label!=='run'){
   pointer=false;resetStick();dodge=burst=false;
   const focus=overlay.querySelector('button');if(focus&&!touchUsed)focus.focus({preventScroll:true});
 }
}
function start(){
 sound.enable();game=new Game();game.start();paused=summary=false;art.reset();showToast('跟上星光！'+(touchUsed?'附近有怪物就会自动射击。':'按 F 开启自动瞄准。'),3);
}
function home(){game=new Game();paused=false;summary=false;stateShown='';art.reset();}
function pause(){if(game.state!=='run')return;paused=!paused;pointer=false;keys.clear();resetStick();if(!paused)sound.enable();}
function select(n){if(game.select(n))sound.enable();}
function showToast(s,t=1.75){toastText=s;timer=t;}
overlay.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.id==='start'||b.id==='retry')start();
 if(b.id==='home')home();
 if(b.id==='resume')pause();
 if(b.hasAttribute('data-choice'))select(Number(b.dataset.choice));
});
by('pause').addEventListener('click',pause);
by('mute').addEventListener('click',()=>{sound.mute(!sound.muted);prefs.mute=sound.muted;save();muteLabel();});
const controls=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','KeyE','KeyF','Escape','KeyP','Digit1','Digit2','Digit3']);
addEventListener('keydown',e=>{
 if(e.target instanceof HTMLButtonElement&&e.code==='Space'&&game.state!=='run')return;
 if(!controls.has(e.code))return;e.preventDefault();
 keys.add(e.code);if(e.repeat)return;
 if(e.code==='Escape'||e.code==='KeyP')pause();
 if(paused)return;
 if(e.code==='Space')dodge=true;
 if(e.code==='KeyE')burst=true;
 if(e.code==='KeyF'&&game.state==='run'){auto=!auto;prefs.auto=auto;save();showToast(auto?'自动瞄准已开启':'手动瞄准 · 按住鼠标射击');}
 if(e.code.startsWith('Digit'))select(Number(e.code.slice(5))-1);
});
addEventListener('keyup',e=>keys.delete(e.code));
function blur(){if(game.state==='run'&&!paused)pause();keys.clear();pointer=false;}
addEventListener('blur',blur);document.addEventListener('visibilitychange',()=>{if(document.hidden)blur();});
function pos(e){
 const b=canvas.getBoundingClientRect(),s=Math.min(b.width/W,b.height/H);
 aim={x:(e.clientX-b.left-(b.width-W*s)*.5)/s,y:(e.clientY-b.top-(b.height-H*s)*.5)/s};
}
canvas.addEventListener('pointermove',e=>{if(e.pointerType!=='touch')pos(e);});
canvas.addEventListener('pointerdown',e=>{
 if(game.state!=='run'||paused||e.button!==0)return;
 sound.enable();
 if(e.pointerType==='touch'){touchUsed=true;document.documentElement.dataset.touch=true;touch.hidden=false;return;}
 pos(e);pointer=true;canvas.setPointerCapture(e.pointerId);
});
for(const n of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(n,()=>pointer=false);
const stickEl=by('stick'), knob=stickEl.querySelector('i');
function resetStick(){stick=null;mx=my=0;knob.style.transform='';}
function stickMove(e){
 if(e.pointerId!==stick)return;
 const b=stickEl.getBoundingClientRect(),dx=e.clientX-b.left-b.width/2,dy=e.clientY-b.top-b.height/2;
 const d=Math.hypot(dx,dy),r=b.width*.37;
 mx=d>6?dx/Math.max(d,r):0;my=d>6?dy/Math.max(d,r):0;
 knob.style.transform='translate('+mx*r+'px,'+my*r+'px)';
}
stickEl.addEventListener('pointerdown',e=>{if(stick!==null)return;e.preventDefault();touchUsed=true;stick=e.pointerId;stickEl.setPointerCapture(e.pointerId);stickMove(e);});
stickEl.addEventListener('pointermove',stickMove);
for(const n of ['pointerup','pointercancel','lostpointercapture'])stickEl.addEventListener(n,e=>{if(stick===e.pointerId)resetStick();});
importTouch('touchDash',()=>dodge=true);
importTouch('touchBurst',()=>burst=true);
function importTouch(id,action){by(id).addEventListener('click',action);}
const down=(...a)=>a.some(k=>keys.has(k))?1:0;
let last=performance.now(),delta=0,elapsed=0,update=0;
function hudFrame(){
 const p=game.p,progress=by('energy');const hpCreate='♥'.repeat(p.hp)+(p.hp<p.max?'<span class="off">'+'♥'.repeat(p.max-p.hp)+'</span>':'');
 const hp=by('hp');if(hp.innerHTML!==hpCreate){hp.innerHTML=hpCreate;hp.setAttribute('aria-label',p.hp+' / '+p.max+' 生命');}
 progress.value=p.energy;by('energyValue').textContent=p.energy>=99.99?'星爆就绪':Math.floor(p.energy);
 by('actName').textContent='第 '+(game.act+1)+' 区 / '+acts[game.act].name;
 by('roomName').textContent=(game.room+1)+' / 18 · '+kindText[game.kind]+(game.kind==='road'||game.kind==='elite'?' · '+game.wave+'/'+(game.kind==='elite'?3:2)+' 波':game.kind==='lamp'?' · '+game.lamps.filter(l=>l.done).length+'/3 盏':'');
 by('dots').innerHTML=Array.from({length:6},(_,i)=>'<i class="'+(i<=game.room%6?'on':'')+'"></i>').join('');
 by('streak').textContent=game.streak>=3?'✵ '+game.streak+' 连击':'';
 by('kill').textContent=game.kills+' 击破';
 const t=by('toast');if(t.textContent!==toastText)t.textContent=toastText;t.classList.toggle('show',timer>0);
 by('touchDash').disabled=p.dd>0;by('touchBurst').disabled=p.energy<99.99;
 by('touchDash').classList.toggle('ready',p.dd<=0);by('touchBurst').classList.toggle('ready',p.energy>=99.99);
}
function frame(now){
 const dt=Math.min(.06,(now-last)/1000);last=now;elapsed+=dt;
 if(game.state==='run'&&!paused){
   delta+=dt;
   while(delta>=1/60){
     const i=emptyInput();
     i.x=mx+down('KeyD','ArrowRight')-down('KeyA','ArrowLeft');
     i.y=my+down('KeyS','ArrowDown')-down('KeyW','ArrowUp');
     i.ax=aim.x;i.ay=aim.y;i.attack=pointer;i.auto=touchUsed||auto;i.dodge=dodge;i.burst=burst;
     game.p.moving=!!(i.x||i.y);dodge=burst=false;game.step(1/60,i);delta-=1/60;
   }
   timer-=dt;
 } else delta=0;
 for(const e of game.events){
   art.event(e);sound.event(e);
   if(e.type==='enter'){
     if(game.room%6===0&&game.room>0)showToast(acts[game.act].line,3.9);
     if(game.kind==='lamp')showToast('站在星灯旁为它充能，点亮全部三盏。',3.8);
     if(game.kind==='boss')showToast(acts[game.act].boss+' · 小心蓄力预警',2.8);
   }
   if(e.type==='phase')showToast('守夜人变招了！',2);
   if(e.type==='ward')showToast('兔绒护符挡下了一击！',1.2);
 }
 game.events.length=0;
 if(!summary&&['lost','won'].includes(game.state)){
   summary=true;prefs.best=Math.max(prefs.best||0,game.room+1);save();
 }
 if(!paused)art.update(dt);
 const label=paused?'paused':game.state;
 render(label);
 if(label!=='title')art.draw(game,elapsed);
 if(label!=='title'&&update<=0){hudFrame();update=.085;}else update-=dt;
 sound.tick(!paused&&game.state==='run',game.act);
 requestAnimationFrame(frame);
}
if(new URLSearchParams(location.search).has('smoke'))window.kimiSmoke={
 get:()=>({room:game.room,state:game.state,paused,hp:game.p.hp,energy:game.p.energy,x:game.p.x,y:game.p.y,shots:game.shots.length,en:game.en.length,kills:game.kills,auto,touchUsed,assets:assetsReady()}),
};
render('title');requestAnimationFrame(frame);
