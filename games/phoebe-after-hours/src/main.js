import * as T from 'three';
import {renderProfile,renderBufferSize} from './render-profile.js';
import {createLevel} from './level.js';
import {makeActor} from './actors.js';
import {createActorStage} from './actor-stage.js';
import {createParticlePool} from './particle-pool.js';
import {createArcadeChoice} from './arcade-choice.js';
import {createUI} from './ui.js';
import {createAudio} from './audio.js';
import {createMinimap} from './minimap.js';
import {lines,archive,chapterOne} from './story.js';
import {createInventory,ITEMS} from './inventory.js';
import {createCheckpointStore,CHECKPOINT_KEY} from './checkpoint.js';
import {createDirector,createPump,createPumpDesk,WAVES} from './director.js';
import {ENEMY_TYPES} from './enemy-types.js';
import {createMusic} from './music.js';

const game=document.querySelector('#game');
// The browser, not the page, chooses the adapter. Keep a software context
// usable at a lower cost rather than silently asking it to push HD at 144 Hz.
function createRenderer(){
 try{
   return new T.WebGLRenderer({canvas:game.tagName==='CANVAS'?game:undefined,antialias:false,powerPreference:'high-performance'});
 }catch(error){
   const notice=document.createElement('p');
   notice.setAttribute('role','alert');
   notice.textContent='无法启动 WebGL 2。请检查浏览器的图形加速设置，重启浏览器后再试。';
   notice.style.cssText='max-width:30em;margin:0 auto;padding:25vh 2em 0;line-height:1.8';
   game.replaceChildren(notice);
   throw error;
 }
}
const renderer=createRenderer();
const canvas=renderer.domElement;
if(canvas!==game) game.append(canvas);
Object.assign(canvas.style,{width:'100%',height:'100%',display:'block',imageRendering:'pixelated',touchAction:'none'});
canvas.tabIndex=0;
function classifyRenderer(gl){
 // Do not log, store or transmit the adapter identity. Some hosts intentionally
 // mask it; a generic WebGL string is not proof of hardware acceleration.
 try{
   const ext=gl.getExtension('WEBGL_debug_renderer_info');
   const id=ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
   return renderProfile(id||gl.getParameter(gl.RENDERER),!id);
 }catch{ /* Restricted host: keep the conservative default. */ }
 return renderProfile();
}
let graphics;
function refreshProfile(){
 graphics=classifyRenderer(renderer.getContext());
 canvas.dataset.renderPath=graphics.path;
 canvas.dataset.fpsLimit=String(graphics.fpsLimit);
}
refreshProfile();
const scene=new T.Scene(), camera=new T.PerspectiveCamera(58,1,.034,50);
scene.background=new T.Color(0x0a1422);
scene.fog=new T.FogExp2(0x102235,.043);
const world=createLevel(scene), m=world.markers, walls=world.colliders;
const vec=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const clamp=T.MathUtils.clamp, damp=T.MathUtils.damp;
const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const at=(xz,y=0)=>vec(xz[0],y,xz[1]);
const testing=import.meta.env.DEV&&new URLSearchParams(location.search).get('test')==='1';
const audio=createAudio(),music=createMusic();
let settings={volume:.65,musicVolume:.35,sensitivity:1,invertY:false,quality:1,reducedMotion:false};
let repaint=true,frameId=null,lastFrame=null,nextFrame=0,contextLost=false;
function scheduleFrame(){
 if(frameId===null&&!document.hidden&&!contextLost)frameId=requestAnimationFrame(drawFrame);
}
function invalidate(){
 repaint=true;
 scheduleFrame();
}
function stopFrames(){
 if(frameId!==null)cancelAnimationFrame(frameId);
 frameId=null;lastFrame=null;nextFrame=0;
}
function applySettings(next={}){
 const priorQuality=settings.quality;
 settings={...settings,...next};
 audio.setVolume?.(settings.volume);music.setVolume(settings.volume);
 music.setMusicVolume(settings.musicVolume??.35);
 if(settings.quality!==priorQuality)resize();
 if(settings.reducedMotion)shake=0;
}
const sound=name=>audio.play(name);
function resize(){
  const w=Math.max(1,canvas.clientWidth||innerWidth),h=Math.max(1,canvas.clientHeight||innerHeight);
  const {width,height}=renderBufferSize(graphics,w,h,window.devicePixelRatio,settings.quality);
  if(canvas.width!==width||canvas.height!==height)renderer.setSize(width,height,false);
  camera.aspect=w/h;camera.updateProjectionMatrix();
  invalidate();
}
resize();window.addEventListener('resize',resize);
const ringMat=new T.MeshBasicMaterial({color:0xffc973,side:T.DoubleSide,transparent:true,opacity:.8,depthWrite:false});
const guide=new T.Group();
const ring=new T.Mesh(new T.RingGeometry(.36,.404,32),ringMat);
ring.rotation.x=-Math.PI/2;
guide.add(ring);
const marker=new T.Mesh(new T.OctahedronGeometry(.1),ringMat);
guide.add(marker);scene.add(guide);
const flashlight=new T.SpotLight(0xffefd0,16,11,Math.PI*.23,.66,1.55);
scene.add(flashlight,flashlight.target);
const pulse=new T.PointLight(0xffc477,0,4);scene.add(pulse);
const hero=makeActor('phoebe'), fish=makeActor('fish');
const p=hero.root.position;
scene.add(hero.root,fish.root);
fish.root.position.copy(at(m.tank)).add(vec(0,.59,-1.32));fish.root.rotation.y=Math.PI;
const particles=createParticlePool(scene);
const {burst,advanceFX}=particles;
if(import.meta.hot)import.meta.hot.dispose(particles.dispose);
// Reuse pooled rigs without keeping retired skeletons in the scene graph.
const agents=[];
let nextId=1;
const {mount,retire,updateShadows}=createActorStage(scene);
mount(hero);mount(fish);
function deploy(variant,location,source,awake=false){
 const stats=ENEMY_TYPES[variant],isBoss=variant==='boss';
 let e=agents.find(a=>a.variant===variant&&!a.active&&!a.actor.root.visible);
 if(!e){
   const actor=makeActor(isBoss||variant==='parasite'?variant:'zombie',{variant});
   e={variant,stats,actor,pos:actor.root.position,boss:isBoss};agents.push(e);
 }
 const hidden=variant==='mimic'||variant==='stalker';
 Object.assign(e,{id:nextId++,source,active:true,health:stats.hp,phase:1,hidden,
   guarded:variant==='shell',stun:awake?.45:0,attack:0,cool:awake?.8:0,
   dead:0,hatching:false,wake:awake?8:0,action:'idle',windup:1,lunge:0,
   special:isBoss?2.7:.75,started:clock});
 e.pos.copy(closestFree(location,isBoss?.32:.25));mount(e.actor);
 e.actor.root.rotation.y=Math.atan2(e.pos.x-p.x,e.pos.z-p.z);
 e.actor.animate(.016,{hidden,guarded:e.guarded,phase:1,dead:false});
 if(!isBoss)director.announce(variant);
 return e;
}
function resetEnemies(){
 for(const e of agents)retire(e);
 nextId=1;
 m.encounters.entry.forEach((a,i)=>deploy(WAVES.entry[i%WAVES.entry.length],a,'entry'));
 boss=deploy('boss',m.arenaSpawn,'arena');retire(boss);
}

// Swept segments against the same level boxes used by player and enemy collision.
const groundAxes=['X','Z'],spatialAxes=['X','Z','Y'];
function block(a,b,r=0,spatial=false){
 const x0=Math.min(a.x,b.x)-r,x1=Math.max(a.x,b.x)+r,z0=Math.min(a.z,b.z)-r,z1=Math.max(a.z,b.z)+r;
 let fraction=1;
 for(const w of walls){
   if(w.active===false||w.maxX<x0||w.minX>x1||w.maxZ<z0||w.minZ>z1)continue;
   let lo=0,hi=1;
   for(const axis of spatial?spatialAxes:groundAxes){
     const k=axis.toLowerCase(),base=a[k],delta=b[k]-base;
     const left=(w['min'+axis]??0)-r,right=(w['max'+axis]??5.4)+r;
     if(Math.abs(delta)<.00001){if(base<left||base>right){lo=2;break;}}
     else{const t1=(left-base)/delta,t2=(right-base)/delta;lo=Math.max(lo,Math.min(t1,t2));hi=Math.min(hi,Math.max(t1,t2));}
   }
   if(lo<=hi&&lo>=0&&lo<fraction)fraction=lo;
 }
 return fraction;
}
function valid(x,z,r=.245){
 const {minX,minZ,maxX,maxZ}=world.bounds;
 if(x<minX+r||x>maxX-r||z<minZ+r||z>maxZ-r)return false;
 // Shared edges remain traversable: the actual walls delimit doorways.
 if(!world.floorPlan.some(w=>x>=w.minX&&x<=w.maxX&&z>=w.minZ&&z<=w.maxZ))return false;
 return !walls.some(w=>w.active!==false&&x>w.minX-r&&x<w.maxX+r&&z>w.minZ-r&&z<w.maxZ+r);
}
function slide(o,x,z,r=.245){
 if(valid(o.x+x,o.z,r))o.x+=x;
 if(valid(o.x,o.z+z,r))o.z+=z;
}
function closestFree(a,r=.245){
 const p=at(a);if(valid(p.x,p.z,r))return p;
 for(let d=.1;d<4;d+=.15)for(let j=0;j<20;j++){
  const x=p.x+d*Math.cos(j*Math.PI/10),z=p.z+d*Math.sin(j*Math.PI/10);
  if(valid(x,z,r))return vec(x,0,z);
 }
 return at(m.spawn);
}
// Rebuild a tiny shared navigation field when the player changes cells.
const CELL=.4,west=Math.ceil(world.bounds.minX/CELL),north=Math.ceil(world.bounds.minZ/CELL);
const SIDE=Math.floor(world.bounds.maxX/CELL)-west+1,ROWS=Math.floor(world.bounds.maxZ/CELL)-north+1;
const point=i=>vec((i%SIDE+west)*CELL,0,(Math.floor(i/SIDE)+north)*CELL);
const nodes=Array.from({length:SIDE*ROWS},(_,i)=>point(i));
const tiles=new Uint8Array(nodes.length),nav=new Array(nodes.length);
let navGoal=-1,routeGoal=-1;
const distances=new Int16Array(nodes.length),guidance=new Int16Array(nodes.length);
function rebuildNav(){
 navGoal=routeGoal=-1;
 for(let i=0;i<nodes.length;i++)tiles[i]=Number(valid(nodes[i].x,nodes[i].z,.26));
 // Consecutive nodes are axis-aligned and .4 m apart. Even the thinnest
 // box expands to .52 m at this clearance; two clear endpoints cannot
 // straddle one. No per-edge sweep is needed when a shutter changes.
 for(let i=0;i<nodes.length;i++){
   const col=i%SIDE;
   nav[i]=tiles[i]?[col?i-1:-1,col<SIDE-1?i+1:-1,i-SIDE,i+SIDE].filter(k=>tiles[k]):[];
 }
}
function flood(dist,goal){
 dist.fill(-1);dist[goal]=0;
 const queue=[goal];for(let j=0;j<queue.length;j++)for(const n of nav[queue[j]])if(dist[n]<0){
   dist[n]=dist[queue[j]]+1;queue.push(n);
 }
}
// The compass directs players through usable openings rather than pointing
// at a locked wall. The world beacon and map label remain the actual goal.
function waypoint(destination){
 if(block(p,destination,.2)===1)return destination;
 const goal=nearestNode(destination);
 if(goal!==routeGoal){routeGoal=goal;flood(guidance,goal);}
 let cell=nearestNode(p),visible=destination;
 for(let i=0;i<16;i++){
   const n=nav[cell].find(k=>guidance[k]>=0&&guidance[k]<guidance[cell]);
   if(n==null||block(p,nodes[n],.19)<1)break;
   cell=n;visible=nodes[n];
 }
 return visible;
}
function nearestNode(o){
 const idx=clamp(Math.round(o.z/CELL)-north,0,ROWS-1)*SIDE+clamp(Math.round(o.x/CELL)-west,0,SIDE-1);
 if(tiles[idx])return idx;
 let best=Infinity,found=0;for(let i=0;i<nodes.length;i++)if(tiles[i]){const g=gap(o,nodes[i]);if(g<best){best=g;found=i;}}
 return found;
}
function chaseTarget(o){
 if(block(o,p,.25)===1)return p;
 const goal=nearestNode(p);
 if(goal!==navGoal){
  navGoal=goal;flood(distances,goal);
 }
 let n=nearestNode(o);
 for(let i=0;i<4;i++){
  const k=nav[n].find(k=>distances[k]>=0&&distances[k]<distances[n]);
  if(k==null||block(o,nodes[k],.24)<1)break;
  n=k;
 }
 return nodes[n];
}

const keys=new Set(), maxHp=100;
let mode='intro',hp,power,rescued,phase,input,code,answer,feedback,feedbackTime;
let aim=false,yaw,pitch,clock,shot,reload,invincible,step,wound,hit,shake,run,noise,grabbed,age,drag;
let frameFound=false,hasKey=false,archiveIndex=2,archiveFeedback='';
let shutterSeen,doorSeen,officeSeen,pumpKey,gateOpen,arcadeSeen,bossTriggered,bossDead,seal;
let director,pump,boss,gift=createArcadeChoice(),safe=false,resupply=0;
const inSafe=o=>{
 const b=m.safeBounds;
 return o.x>=b.minX&&o.x<=b.maxX&&o.z>=b.minZ&&o.z<=b.maxZ;
};
const bossFight=()=>bossTriggered&&!bossDead;
const stage=()=>!power?'panel':!frameFound?'archive':!hasKey?'locker':!rescued?'tank':
 !shutterSeen?'shutter':!doorSeen?'door':!officeSeen?'office':!pumpKey?'pump':
 !gateOpen?'return':!bossTriggered?(arcadeSeen?'arenaApproach':'arcade'):
 !bossDead?'boss':!seal?'seal':'escape';
const stageMarkers={shutter:'exit',return:'door',boss:'arena',escape:'exit'};
const target=()=>stageMarkers[stage()]||stage();
const chapterLabels={
 shutter:'带大肥鱼去南门',door:'检查东侧货运闸门',office:'穿过失物处，进入员工通道',
 pump:'在北侧泵房找货运钥匙',return:'走近路，回东侧开闸',arcade:'穿过游艺回廊',
 arenaApproach:'从检票口进入潮汐剧场',boss:'让闭店播报员停止重播',
 seal:'拾取剧场的离场凭证',escape:'带着离场凭证回南门'
};
function chapterFlags(){
 return {stage:stage(),shutterSeen,doorSeen,officeSeen,pumpKey,gateOpen,arcadeSeen,bossTriggered,bossDead,seal};
}
function bossInfo(){
 return bossTriggered?{name:ENEMY_TYPES.boss.name,hp:boss.health,maxHp:ENEMY_TYPES.boss.hp,
   phase:boss.health<=ENEMY_TYPES.boss.hp/2?2:1,alive:!bossDead,dead:bossDead}:null;
}
let focus,backoff=0,liveReply,misses=0;
// Inspecting is a view transform, never a change to the body or aim yaw.
const inspectKeys=new Set(['AltLeft','AltRight','KeyV']);
let orbit=false,orbitYaw=0,orbitPitch=0,orbitBlend=0;
let wasLocked=false,lockPending=false,clickToCapture=false,lockRequested=false;
let lockGeneration=0,ignoreLockMove=false,lockTime=-Infinity;
let escapeFromLock=-Infinity;
let inv=createInventory(),shotDuration=.24,lastHit=null,fixtureTarget=null;
const wheel={at:-Infinity,switched:-Infinity,amount:0,consumed:false};
const checkpoints=createCheckpointStore(m.supplies.length,{entryCount:m.encounters.entry.length,key:testing?CHECKPOINT_KEY+'.qa':CHECKPOINT_KEY});
const ui=createUI({onStart:start,onRestart:start,onResume:resume,onSettingsChange:applySettings,
 onContinue:continueGame,getCheckpoint:checkpoints.summary,onGiftChoose:chooseGift,
 onUseMedkit:useMedkit,onEquip:slot=>mode==='inventory'?equip(slot):null,
 onInventoryAction:inventoryAction,onMerchantBuy:buy,
 onArchiveSelect:selectFrame,onArchiveCommit:commitFrame});
const pumpDesk=createPumpDesk(operatePump);
const minimap=createMinimap(world,()=>{if(mode==='map')resume();});
applySettings(ui.getSettings?.());

function say(text,seconds=3){feedback=text;feedbackTime=seconds;}
function toolsState(){
 return {hp,maxHp,...inv.snapshot()};
}
function panelState(){
 return {...toolsState(),...chapterFlags(),boss:bossInfo(),seconds:Math.round(age||0),power,rescued,grabbed:[...grabbed],
  archiveActive:power,frameFound,hasKey,archiveIndex,archiveFeedback,
  giftPreview:gift.preview({gateOpen,bossTriggered,hp,maxHp}),
  code,objective:objectiveLabel(),feedback:feedbackTime>0?feedback:''};
}
function ledgerResult(result){
 if(result.ok){
   if(result.heal){hp=Math.min(maxHp,hp+result.heal);wound=0;}
   if(result.id==='light'||result.id==='tide'){
     reload=0;hero.equip(inv.snapshot().weapon);invalidate();
   }
   if(safe)saveMilestone('refuge');
   sound(result.heal?'pickup':'interact');
 }
 return {snapshot:panelState(),feedback:result.feedback};
}
function inventoryAction(action){
 const valid=mode==='inventory'?action.action!=='sell':mode==='merchant'&&action.action==='sell';
 if(!valid)return {snapshot:panelState(),feedback:'这里不能进行这项操作。'};
 return ledgerResult(inv.action(action,hp,maxHp));
}
function buy(id){
 if(mode!=='merchant')return {snapshot:panelState(),feedback:'请先找余晖。'};
 return ledgerResult(inv.buy(id));
}
function useMedkit(){
 const slot=inv.snapshot().pack.findIndex(s=>s?.id==='medkit');
 if(mode!=='inventory'||slot<0||hp>=maxHp)return null;
 return inventoryAction({action:'use',slot}).snapshot;
}
function equip(slot){
 if(slot!==1&&slot!==2)return null;
 if(slot!==inv.snapshot().weapon){
   const result=inv.equip(slot);ledgerResult(result);
   if(mode==='play')say(result.feedback,1.5);
 }
 return toolsState();
}
function clearControls(){
 keys.clear();aim=drag=orbit=false;
 orbitYaw=orbitBlend=0;orbitPitch=-.1;
}
// Pointer lock is opt-in. Only a direct left click on the play surface may
// request it. Focus, keyboard, story buttons and modal returns never can.
function lockCanvas(event){
 if(testing||mode!=='play'||!event.isTrusted||event.target!==canvas||
    document.hidden||document.pointerLockElement||!canvas.requestPointerLock||lockPending)return;
 const generation=++lockGeneration;
 lockPending=lockRequested=true;clickToCapture=false;
 const failed=()=>{
   if(generation!==lockGeneration)return;
   lockPending=lockRequested=false;
   if(mode==='play')say('浏览器未锁定鼠标。按住右键拖动视角，左键仍可使用。',4);
 };
 try{
   const request=canvas.requestPointerLock();
   // Some embedded browsers only emit pointerlockchange / pointerlockerror.
   if(request?.then)request.then(()=>{
     if(generation===lockGeneration&&mode==='play'&&document.pointerLockElement===canvas){
       wasLocked=true;lockPending=false;
     }
   },failed);
 }catch{failed();}
}
function releaseCanvas(){
 lockGeneration++;wasLocked=lockRequested=lockPending=ignoreLockMove=false;
 if(document.pointerLockElement===canvas)document.exitPointerLock?.();
}
function updateMap(){
 minimap.update({visible:mode==='map'||mode==='play',expanded:mode==='map',
  x:p.x,z:p.z,yaw,power,rescued,...chapterFlags(),archive:frameFound,key:hasKey,supplies:grabbed.map(v=>!v),objective:target()});
}
function setScreen(next){
 mode=next;lastFrame=null;nextFrame=0;invalidate();clearControls();clickToCapture=false;
 if(next!=='pump')pumpDesk.hide();
 audio.setMood(next==='play'?(bossFight()?'boss':'play'):['map','inventory','pause','archive','merchant','pump','gift'].includes(next)?'pause':next);
 const mood=next==='play'?(bossFight()?'encounter':safe?'safe':'play')
   :next==='win'||next==='lose'?next:['power','fish','merchant','boss'].includes(next)?'safe':'pause';
 music.setMood(mood);
 if(next==='play'){
   ui.hidePanel();
   canvas.focus({preventScroll:true});
   clickToCapture=!testing&&!!canvas.requestPointerLock;
 }else{
   // Mark this release as intentional before the browser dispatches lockchange.
   releaseCanvas();
   ui.showPanel(next,panelState());
   if(next==='pump')pumpDesk.show(pump.snapshot());
 }
 updateMap();
}
function reset(){
 hp=maxHp;power=rescued=false;input=code=phase=answer=feedback='';
 inv=createInventory();wheel.at=wheel.switched=-Infinity;hero.equip(1);focus=backoff=0;
 lastHit=fixtureTarget=null;trace.visible=false;
 frameFound=hasKey=false;archiveIndex=archive.frames.length-1;archiveFeedback='';
 shutterSeen=doorSeen=officeSeen=pumpKey=gateOpen=arcadeSeen=bossTriggered=bossDead=seal=safe=false;
 resupply=0;pump=createPump();
 const seed=testing?Number(new URLSearchParams(location.search).get('seed')??42):Math.random()*4294967296;
 director=createDirector(seed,m);gift=createArcadeChoice();world.setGiftReady(false);
 minimap.reset?.();
 clock=age=shot=reload=invincible=step=wound=hit=shake=run=noise=feedbackTime=yaw=misses=0;
 pitch=-.13;grabbed=m.supplies.map(()=>false);
 p.copy(closestFree(m.spawn));hero.root.rotation.y=0;hero.root.visible=true;
 world.setPower(false);world.setRescued(false);rebuildNav();
 fish.root.visible=false;navGoal=-1;
 for(let i=0;i<m.supplies.length;i++)supply(i,true);
 resetEnemies();clearEffects();
 guide.visible=true;ringMat.color.setHex(0xffc973);
 particles.clearFX();
}
// Only fixed quest transitions and safe-room ledger commits can write a save.
// Never carry a live enemy, camera transform, transient input or attack across.
function saveMilestone(point){
 if(phase||bossFight()||hp<=0)return;
 // These are the first IDs assigned by resetEnemies. Store only whether
 // each encounter is still pending, never an enemy's damage, pose or position.
 const entryPending=m.encounters.entry.map((_,i)=>agents.some(e=>
   e.source==='entry'&&e.id===i+1&&e.active&&e.health>0));
 checkpoints.save({point,stage:stage(),seconds:age,hp,grabbed,entryPending,inventory:inv.checkpoint(),arcadeChoice:gift.checkpoint()});
}
function continueGame(){
 if(mode!=='intro'&&mode!=='lose')return false;
 const saved=checkpoints.load();
 if(!saved||!m[saved.marker])return false;
 audio.unlock();music.unlock();reset();
 ({power,frameFound,hasKey,rescued,shutterSeen,doorSeen,officeSeen,pumpKey,
   gateOpen,arcadeSeen,bossTriggered,bossDead,seal}=saved.progress);
 hp=saved.hp;age=saved.seconds;inv=saved.inv;grabbed=saved.grabbed;
 gift=createArcadeChoice(saved.arcadeChoice);world.setGiftReady(gift.canUse(gateOpen,bossTriggered));
 hero.equip(inv.snapshot().weapon);
 if(frameFound)archiveIndex=archive.frames.findIndex(row=>row.real);
 world.setPower(power);world.setArchive(frameFound);world.setKey(hasKey);
 world.setRescued(rescued);fish.root.visible=power&&!rescued;
 world.setPump(pumpKey);world.setDoor(gateOpen);world.setArena(false);
 world.setBossDefeated(bossDead);world.setSeal(seal);
 grabbed.forEach((taken,i)=>supply(i,!taken));
 rebuildNav();
 const [x,z]=m[saved.marker];
 // Spawn on the visitor side of each object, especially outside the boss gate.
 const approach={theatre:2.95,curtain:1,ticket:1,pump:1.45,rescue:1.4,power:.85};
 p.copy(closestFree([x,z+(approach[saved.point]||0)]));
 safe=inSafe(p);
 if(saved.point!=='entry'&&saved.point!=='refuge'){
   const [tx,tz]=m[target()];
   yaw=Math.atan2(p.x-tx,p.z-tz);hero.root.rotation.y=yaw;
 }
 // Rebuild only this sector's pending encounter, not defeated rewards.
 for(const e of agents)if(e.active&&e.source==='entry'&&!saved.entryPending[e.id-1])retire(e);
 const wave={pump:'detour',return:'return',arcade:'arcade',escape:'exit'}[saved.stage];
 if(wave)director.cue(wave);
 if(gateOpen&&!bossDead)boss.actor.root.visible=true;
 if(bossDead){boss.health=0;boss.phase=2;}
 invincible=2;
 setScreen('play');say('已回到检查点：'+saved.label,3);
 return true;
}
function start(){
 audio.unlock();music.unlock();reset();saveMilestone('entry');setScreen('play');
 say(lines.start,4);
}
function resume(){
 if(['fish','power','pause','inventory','map','archive','merchant','pump','boss','gift'].includes(mode)){
   const previous=mode;audio.unlock();music.unlock();setScreen('play');
   if(previous==='power'){invincible=Math.max(invincible,.9);say(archive.power,5);}
   if(previous==='archive'){invincible=Math.max(invincible,.8);say(frameFound?archive.foundFrame:archive.desk,5);}
   if(previous==='fish'){say(lines.rescue,5);sound('zombie');}
   if(previous==='pump')invincible=Math.max(invincible,.9);
   if(previous==='boss'){
     boss.active=true;boss.wake=90;boss.cool=1.35;boss.actor.root.visible=true;director.announce('boss');
     invincible=Math.max(invincible,1.55);say(chapterOne.arena,4.6);sound('zombie');
   }
 }
}
function supply(i,on){
 const obj=scene.getObjectByName('supply'+i);
 if(obj)obj.visible=on;
 world.setSupply?.(i,on);
}
const supplyKinds=[['lightAmmo',8],['tideAmmo',4],['medkit',1],['flash',1],['bubble',1],['lightAmmo',8],['tideAmmo',4]];
function pick(i){
 if(grabbed[i]||!m.supplies[i])return;
 const [id,qty]=supplyKinds[i]||supplyKinds[0];
 const result=inv.pick(id,qty);
 if(!result.ok){say(result.feedback);return;}
 grabbed[i]=true;supply(i,false);
 if(safe)saveMilestone('refuge');
 burst(at(m.supplies[i],.45),0x63f9df,9);sound('pickup');
 say(result.feedback);
}
// The desk and the three physical lockers form one observation puzzle.

function selectFrame(index){
 if(mode!=='archive'||!Number.isInteger(index)||!archive.frames[index])return;
 archiveIndex=index;archiveFeedback='';sound('interact');
 ui.showPanel('archive',panelState());
}
function commitFrame(index=archiveIndex){
 if(mode!=='archive'||!Number.isInteger(index)||!archive.frames[index])return;
 archiveIndex=index;
 if(!archive.frames[index].real){
   archiveFeedback=archive.wrongFrame;sound('knock');ui.showPanel('archive',panelState());return;
 }
 frameFound=true;world.setArchive(true);sound('unlock');resume();
}
function openLocker(index){
 if(!frameFound){say('柜门没有反应。先查看值班屏上的录像。');return;}
 if(!archive.lockers[index].correct){
   noise=1.8;sound('knock');say(archive.wrongLocker,4);return;
 }
 hasKey=true;world.setKey(true);invincible=Math.max(invincible,.7);
 sound('pickup');burst(at(m.lockers[index],1.1),0xffcf80,10);say(archive.gotKey,5);
}
function nearby(){
 let candidate='',dist=1.68;
 const consider=(key,a)=>{
   const pos=at(a),d=gap(p,pos);
   if(d<dist&&block(p,pos)===1){dist=d;candidate=key;}
 };
 if(!power)consider('panel',m.panel);
 if(power&&!hasKey){
   consider('archive',m.archive);
   m.lockers.forEach((a,i)=>consider('locker'+i,a));
 }
 if(power&&!rescued)consider('tank',m.tank);
 if(rescued)consider('exit',m.exit);
 if(rescued&&!gateOpen)consider('door',m.door);
 if(!pumpKey)consider('pump',m.pump);
 if(bossDead&&!seal)consider('seal',m.seal);
 if(m.keeper)consider('keeper',m.keeper);
 if(gift.canUse(gateOpen,bossTriggered))consider('gift',m.gift);
 m.supplies.forEach((a,i)=>{if(!grabbed[i])consider('s'+i,a);});
 return candidate;
}
function chooseGift(id){
 if(mode!=='gift')return {ok:false,reason:'unavailable'};
 const result=gift.choose(id,{gateOpen,bossTriggered,hp,maxHp});
 if(!result.ok)return result;
 if(result.heal){hp+=result.heal;wound=0;}
 world.setGiftReady(false);sound('pickup');burst(at(m.gift,1.3),0x91eed2,8);
 resume();say(result.feedback,5);return result;
}
function interact(){
 if(mode!=='play')return;
 if(phase==='choose'){choose('KeyE');return;}
 if(phase==='listen'){phase='';input='';code='';say('离开了水箱控制台。');return;}
 const here=nearby();
 if(/^s\d+$/.test(here)){pick(Number(here.slice(1)));return;}
 if(here==='keeper'){sound('interact');setScreen('merchant');return;}
 if(here==='gift'){sound('interact');setScreen('gift');return;}
 if(here==='pump'){
   if(!doorSeen){say('泵房终端未接通。先检查东侧货运闸门的回路。');return;}
   sound('interact');setScreen('pump');return;
 }
 if(here==='door'){
   if(!shutterSeen){say('货运通道关闭。先去南门查验离场手续。');return;}
   if(!pumpKey){
     if(!doorSeen){doorSeen=true;enterSector('detour');}sound('knock');
     say('钥匙被困在北边的泵房。失物招领处背后有条员工通道。',5);return;
   }
   gateOpen=true;enterSector('arcade');world.setDoor(true);world.setGiftReady(true);rebuildNav();saveMilestone('gate');
   boss.pos.copy(closestFree(m.arenaSpawn,.32));boss.actor.root.visible=true;
   sound('unlock');say('广播：「请最后一名顾客离店。」\n大肥鱼：「它每次都说最后一个，可它从来不数我。」',6);return;
 }
 if(here==='seal'){
   seal=true;world.setSeal(true);enterSector('exit');saveMilestone('ticket');sound('pickup');say(chapterOne.exitReady,5);return;
 }
 if(here==='panel'){
   power=true;world.setPower(true);fish.root.visible=true;
   sound('unlock');burst(at(m.panel,1.14),0xffc451,12);noise=.5;
   saveMilestone('power');setScreen('power');
 }else if(here==='archive'){
   archiveFeedback='';sound('interact');setScreen('archive');
 }else if(here.startsWith('locker')){
   openLocker(Number(here.slice(6)));
 }else if(here==='tank'){
   if(!hasKey){say(archive.locked,4);sound('knock');return;}
   clearControls();phase='listen';input='';code='— · — · —';sound('interact');
   say(lines.listen,5);
 }else if(here==='exit'){
   if(!seal){
     shutterSeen=true;sound('knock');say(bossDead?'还没有拿到剧场的离场凭证。':chapterOne.exitLocked,5);return;
   }
   checkpoints.clear();sound('win');setScreen('win');
 }else say('靠近目标或补给再按 E。',1.5);
}
function operatePump(action){
 if(mode!=='pump')return;
 if(action==='back'){resume();return;}
 const outcome=pump.act(action);
 sound(outcome==='next'||outcome==='complete'?'unlock':outcome==='mismatch'?'knock':'interact');
 if(outcome==='mismatch')director.stalled();
 if(outcome==='complete'){
   officeSeen=pumpKey=true;enterSector('return');world.setPump(true);rebuildNav();saveMilestone('pump');
   resume();say(chapterOne.pumpKey+'　南侧检修门打开了。',5);return;
 }
 pumpDesk.show(pump.snapshot());
}
function advanceChapter(dt){
 const refuge=inSafe(p),entered=refuge&&!safe;
 if(refuge!==safe){
   safe=refuge;music.setMood(bossFight()?'encounter':safe?'safe':'play');
   if(safe){say(chapterOne.safeRoom,5);invincible=1;}
 }
 if(doorSeen&&!officeSeen&&(safe||gap(p,at(m.office))<1.85||p.z< -7.2))officeSeen=true;
 if(entered)saveMilestone('refuge');
 if(gateOpen&&!arcadeSeen&&(gap(p,at(m.arcade))<2.8||p.x>14))arcadeSeen=true;
 if(gateOpen&&!bossTriggered&&p.x>15&&p.z<6.55){
   saveMilestone('theatre');
   bossTriggered=true;world.setGiftReady(false);dangerTime=0;world.setArena(true);rebuildNav();setScreen('boss');return;
 }
 if(bossFight()){
   const dry=inv.snapshot().weapons.every(w=>w.ammo+w.reserve===0);
   resupply=dry?resupply+dt:0;
   if(resupply>2.2){
     const result=inv.rescue();resupply=0;
     if(result.ok){hero.equip(1);reload=0;say(result.feedback);sound('pickup');}
   }
 }
}
function finishBoss(){
 if(bossDead||!bossTriggered)return;
 bossDead=true;world.setBossDefeated(true);rebuildNav();saveMilestone('curtain');
 for(let i=hazards.length-1;i>=0;i--)if(hazards[i].damage)removeArea(i);
 dangerTime=0;
 music.setMood('play');audio.setMood('play');sound('unlock');
 invincible=Math.max(invincible,1.6);say(chapterOne.afterBoss,5);
}
function knock(n){
 input+=n;code=input.split('').join(' · ')+['',' · — · —',' · —',''][input.length];
 sound('knock');burst(at(m.tank,1.08),0x87f7ff,3);
 if(input.length===3){
   phase='choose';
   const fake=input==='213'?'231':'213';
   liveReply=testing?misses%2===0:Math.random()<.5;answer=liveReply?'KeyQ':'KeyE';
   code='A '+(liveReply?input:fake)+'   /   B '+(liveReply?fake:input);
   say('你的节奏：'+input.split('').join(' · ')+'。哪个信号回应了你？',20);
 }
}
function choose(key){
 if(key!==answer){
   phase=input=code=answer='';misses++;director.stalled();noise=3;shake=.07;
   say(lines.wrong,4);sound('zombie');
   for(const e of agents)if(e.active&&e.health>0)e.wake=5;
   return;
 }
 rescued=true;phase=input=code=answer='';
 world.setRescued(true);fish.root.visible=false;
 invincible=1.8;saveMilestone('rescue');
 sound('unlock');setScreen('fish');
}
function harm(n){
 if(mode!=='play'||invincible>0||safe)return;
 director.hurt();
 hp=Math.max(0,hp-n);invincible=1.22;wound=.58;shake=.07;sound('hurt');
 if(!hp){sound('lose');setScreen('lose');}
}
function refill(){
 const {ammo,mag,reserve}=inv.snapshot();
 if(phase||reload>0||ammo===mag)return;
 if(!reserve){say('这件装备没有备用能量了，滚轮切换装备。');return;}
 reload=1.18;sound('reload');
}
// Test only the current visible pose. The ray starts at the center of the
// rendered frame, while the light trail originates at the held model.
const ray=new T.Ray(),sphere=new T.Sphere(),contact=vec(),farPoint=vec();
const trace=new T.Line(new T.BufferGeometry().setFromPoints([vec(),vec()]),
 new T.LineBasicMaterial({color:0xffcf80,transparent:true,depthWrite:false,blending:T.AdditiveBlending}));
trace.visible=false;trace.frustumCulled=false;scene.add(trace);
function scan(){
 ray.origin.copy(camera.position);camera.getWorldDirection(ray.direction);
 ray.at(23,farPoint);
 const floorDist=ray.direction.y<-.0001?-camera.position.y/ray.direction.y:Infinity;
 const ceilingDist=ray.direction.y>.0001?(5.32-camera.position.y)/ray.direction.y:Infinity;
 let dist=Math.min(block(ray.origin,farPoint,0,true)*23,floorDist,ceilingDist);
 const front=Math.max(0,ray.direction.dot(contact.copy(p).sub(ray.origin))-.14);
 let victim=null,part='';
 for(const e of agents){
   if(!e.active||e.health<=0||!e.actor.root.visible)continue;
   const volumes=e.actor.getHitVolumes();
   for(const {center,radius,zone} of volumes){
     sphere.center.copy(center);sphere.radius=radius;
     if(!ray.intersectSphere(sphere,contact))continue;
     const t=contact.distanceTo(ray.origin);
     if(t>=front&&t<dist){dist=t;victim=e;part=zone;}
   }
 }
 // A shoulder camera can see around a cabinet. Never let the glow pass
 // through it, even when the animated tip happens to poke past its edge.
 const origin=hero.getFlashPosition(vec()),chest=p.clone().setY(1.04);
 const pos=ray.at(Math.max(dist,.01),vec());
 const clip=block(chest,origin,.012,true);
 if(clip<1){
   origin.lerp(chest,Math.min(1,1-clip+.02));
   return {origin:chest,pos:origin,victim:null,part:''};
 }
 const reach=block(origin,pos,.006,true);
 if(reach<1)return {origin,pos:origin.clone().lerp(pos,reach),victim:null,part:''};
 return {origin,pos,victim,part};
}
// One damage path for both held lights and the two pocket items.
let danger='',dangerTime=0,quickDelay=0,flight=null;
const hazards=[],ringGeometry=new T.RingGeometry(.94,1,48);
const orb=new T.Mesh(new T.IcosahedronGeometry(.115,1),new T.MeshBasicMaterial({color:0x9afffe}));
orb.visible=false;scene.add(orb);
// A door chime or a wake-up line must not erase a live, timed hazard.
// dangerTime is also cleared on restart and on entering/leaving the theatre.
let warningPriority=0;
function warn(message,duration=2.25,priority=0){
 if(dangerTime>0&&priority<warningPriority)return;
 danger=message;dangerTime=duration;warningPriority=priority;
}
function area(origin,radius,delay,damage,color=0xff725b,caster=null){
 const mesh=new T.Mesh(ringGeometry,new T.MeshBasicMaterial({color,side:T.DoubleSide,
   transparent:true,depthWrite:false,opacity:.94}));
 mesh.rotation.x=-Math.PI/2;mesh.scale.setScalar(radius);mesh.position.copy(origin);mesh.position.y=.07;
 scene.add(mesh);hazards.push({mesh,radius,delay,left:delay,damage,caster});
}
function removeArea(index){
 const {mesh}=hazards[index];scene.remove(mesh);mesh.material.dispose();hazards.splice(index,1);
}
function clearEffects(){
 for(let i=hazards.length-1;i>=0;i--)removeArea(i);
 quickDelay=dangerTime=0;danger='';flight=null;orb.visible=false;
}
function damage(e,amount,part,pos){
 if(!e.active||e.health<=0)return;
 const critical=part==='head',guard=e.guarded&&critical;
 if(guard){
   e.guarded=false;amount=Math.max(1,Math.floor(amount/2));warn('护面碎了　·　弱点已暴露');
 }
 e.health=Math.max(0,e.health-amount);e.wake=9;e.hidden=false;
 const heavy=e.variant==='heavy'||e.boss;
 if(!heavy||critical)e.stun=Math.max(e.stun,e.boss?.085:heavy?.18:amount>=2?.57:.32);
 if(!heavy){e.attack=e.lunge=0;e.action='stagger';}
 hit=critical?.44:.32;
 lastHit={part,amount,remaining:e.health,variant:e.variant,guard};
 burst(pos,critical?0xffd476:0x67e5e5,critical?13:7);
 if(e.health>0){
   if(e.boss&&e.phase===1&&e.health<=e.stats.hp/2)secondBroadcast(e);
   return;
 }
 director.defeat();inv.earn(e.stats.reward);
 burst(pos,0x9bf9ee,14);
 e.attack=e.lunge=0;e.action='fallen';
 e.hatching=!e.boss&&e.variant!=='parasite'&&part!=='bubble'&&director.hatch(critical);
 e.dead=e.hatching?1.22:.72;
 if(e.boss){finishBoss();return;}
 if(e.hatching)warn('有东西要钻出来了　·　拉开距离或用闪光弹',e.dead,1);
 else if(e.variant==='bellows'){area(e.pos,1.9,1.25,11,0xffa25f);warn('雾囊要裂开了　·　离开橙色圆圈',1.25,2);}
 let reward='鲸币 +'+e.stats.reward;
 const bonus=director.difficulty.bonus;
 if(bonus&&inv.pick('lightAmmo',bonus).ok)reward+='　星灯芯 +'+bonus;
 say(reward,1.55);
}
function toss(key){
 if(mode!=='play'||phase||orbit||orbitBlend>.12||quickDelay>0||flight)return;
 const item=inv.quick(key);if(!item.ok){say(item.feedback,1.8);return;}
 const {origin,pos}=scan(),v=pos.clone().sub(origin);v.y=0;
 const end=origin.clone().add(v.clampLength(0,4.8));end.y=.22;
 const f=block(origin,end,.08,true);if(f<1)end.lerp(origin,Math.min(1,1-f+.04));
 const color=item.id==='flash'?0xffe9a1:0x59e4e6;
 orb.material.color.setHex(color);orb.visible=true;orb.position.copy(origin);
 quickDelay=1.1;reload=0;flight={id:item.id,start:origin,end,progress:0,color};
 sound('interact');say(item.feedback,1.25);
}
function advanceItems(dt){
 dangerTime=Math.max(0,dangerTime-dt);quickDelay=Math.max(0,quickDelay-dt);
 if(flight){
   const f=flight;f.progress=Math.min(1,f.progress+dt/.44);
   orb.position.lerpVectors(f.start,f.end,f.progress);
   orb.position.y+=Math.sin(f.progress*Math.PI)*.85;
   if(f.progress>=1){
     flight=null;orb.visible=false;noise=2;
     const flash=f.id==='flash',radius=flash?3.45:2.5;
     sound(flash?'unlock':'shot');
     burst(f.end,f.color,settings.reducedMotion?6:24);area(f.end,radius,.32,0,f.color);
     for(const e of agents){
       if(!e.active||gap(e.pos,f.end)>radius||block(f.end,e.pos.clone().setY(.75),0,true)<1)continue;
       if(e.hatching){e.hatching=false;e.dead=.2;continue;}
       if(e.health<=0)continue;
       if(flash){
         e.stun=e.boss?.9:3.5;e.attack=e.lunge=0;e.action='blind';e.hidden=false;
         burst(e.pos.clone().setY(1.15),f.color,5);
       }else damage(e,e.boss?4:5,'bubble',e.pos.clone().setY(.8));
     }
   }
 }
 for(let i=hazards.length-1;i>=0;i--){
   const h=hazards[i];h.left-=dt;
   h.mesh.material.opacity=h.damage?.72+.26*(1-h.left/h.delay):Math.max(0,h.left/h.delay);
   if(h.left>0)continue;
   if(h.damage){
     burst(h.mesh.position,0xff8168,11);sound('knock');
     if(gap(p,h.mesh.position)<h.radius&&block(p,h.mesh.position,.01)===1)harm(h.damage);
   }
   removeArea(i);
   if(mode!=='play')return;
 }
}
function fire(){
 if(mode!=='play'||phase||orbit||orbitBlend>.12||shot>0||reload>0)return;
 const {weapon,reserve}=inv.snapshot(),cost=weapon;
 const spend=inv.fire();
 if(!spend.ok){
   if(reserve>0)refill();else say(spend.feedback+'　·　滚轮切换装备');
   return;
 }
 const {victim,pos,origin,part}=scan();
 shot=shotDuration=weapon===1?.24:.56;noise=2;shake=.036;sound('shot');
 const color=weapon===1?0xffc477:0x6df5ff;
 pulse.position.copy(origin);pulse.color.setHex(color);
 trace.material.color.setHex(color);
 const vertices=trace.geometry.attributes.position;
 vertices.setXYZ(0,origin.x,origin.y,origin.z);vertices.setXYZ(1,pos.x,pos.y,pos.z);
 vertices.needsUpdate=true;
 burst(origin,color,weapon===1?4:8);
 if(victim){
   damage(victim,cost*(part==='head'?2:1),part,pos);
 }else{hit=0;lastHit={part:'miss',amount:0,remaining:null};burst(pos,0xffdfac,3);}
}
const pumpCommands={KeyE:'check',Enter:'check',NumpadEnter:'check',KeyR:'reset',KeyH:'hint',Escape:'back'};
function handle(k){
 if(mode==='pump'){
   const action=pumpCommands[k]||(/^(Digit|Numpad)[123]$/.test(k)?k.slice(-1):'');
   if(action)operatePump(action);return;
 }
 if(mode==='archive'){
   if(k==='Escape')resume();
   else if(k==='KeyE'||k==='Enter'||k==='Space')commitFrame();
   else if(/^(Digit|Numpad)[123]$/.test(k))selectFrame(Number(k.slice(-1))-1);
   else if(directions.includes(k)){
     const step=k==='ArrowLeft'||k==='ArrowUp'?-1:1,n=archive.frames.length;
     selectFrame((archiveIndex+step+n)%n);
   }
   return;
 }
 if(k==='Escape'){
   if(mode==='gift'){resume();return;}
   if(mode==='power'||mode==='boss'){resume();return;}
   if(mode==='play')setScreen('pause');
   else if(mode==='pause'||mode==='inventory'||mode==='map'||mode==='merchant'){
     if(mode!=='map'&&ui.handleEscape?.())return;
     resume();
   }
   return;
 }
 if(k==='Tab'&&(mode==='play'||mode==='inventory')){
   if(mode==='play')setScreen('inventory');else resume();
   return;
 }
 if(k==='KeyM'&&(mode==='play'||mode==='map')){
   if(mode==='play')setScreen('map');else resume();
   return;
 }
 if(k==='Enter'||k==='Space'){
   if(mode==='intro'||mode==='win'||mode==='lose')ui.activateStoryAction();
   else if(mode==='fish'||mode==='power'||mode==='boss')resume();
   return;
 }
 if(mode!=='play'||orbit)return;
 if(phase==='listen'&&/^(Digit|Numpad)[123]$/.test(k)){knock(k.slice(-1));return;}
 if(phase==='choose'&&(k==='KeyQ'||k==='KeyE')){choose(k);return;}
 if(!phase&&/^(Digit|Numpad)[12]$/.test(k)){equip(Number(k.slice(-1)));return;}
 if(!phase&&/^(Digit|Numpad)[34]$/.test(k)){toss(Number(k.slice(-1))-3);return;}
 if(k==='KeyE')interact();else if(k==='KeyR')refill();
}
const puzzleKeys=['KeyE','KeyQ','KeyR','Digit1','Digit2','Digit3','Digit4','Numpad1','Numpad2','Numpad3','Numpad4'];
const directions=['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'];
const moveKeys=['KeyW','KeyA','KeyS','KeyD','ShiftLeft','ShiftRight',...directions];
const storyPanels=['intro','win','lose','fish','power','boss'];
document.addEventListener('keydown',e=>{
 const k=e.code;
 if(e.ctrlKey||e.metaKey||e.isComposing||e.defaultPrevented)return;
 if(inspectKeys.has(k)&&mode==='play'&&!phase){
   // Ignore repeat after a window switch until a fresh physical press.
   e.preventDefault();if(e.repeat)return;
   keys.add(k);
   if(!orbit){orbit=true;orbitPitch=clamp(pitch,-.42,.32);}
   return;
 }
 // Don't intercept Alt+Tab/F4 or other reserved browser/system chords.
 if(e.altKey&&!(orbit&&moveKeys.includes(k)))return;
 if(mode==='pump'){
   if(pumpCommands[k]||/^(Digit|Numpad)[123]$/.test(k)){e.preventDefault();if(!e.repeat)handle(k);}
   return;
 }
 if(mode==='archive'){
   if(directions.includes(k)||/^(Digit|Numpad)[123]$/.test(k)||['Enter','Space','KeyE','Escape'].includes(k)){
     e.preventDefault();if(!e.repeat)handle(k);
   }
   return;
 }
 if(mode==='map'&&k==='Tab'){
   e.preventDefault();document.getElementById('ah-map-close')?.focus({preventScroll:true});return;
 }
 const toggle=(k==='Tab'&&['inventory','play'].includes(mode))||
              (k==='KeyM'&&['map','play'].includes(mode))||
              (k==='Escape'&&['play','map','inventory','pause','power','merchant','boss','gift'].includes(mode));
 if(toggle){
   e.preventDefault();
   if(e.repeat||k==='Escape'&&performance.now()-escapeFromLock<180)return;
   handle(k);return;
 }
 // Leave all focused menu controls, sliders, Tab and Enter to native UI.
 if(mode!=='play'){
   if(storyPanels.includes(mode)&&(k==='Enter'||k==='Space')){
     e.preventDefault();if(!e.repeat)handle(k);
   }
   return;
 }
 if(moveKeys.includes(k)){
   e.preventDefault();
   if(!e.repeat)keys.add(k);
 }else if(puzzleKeys.includes(k)||k==='Space'){
   e.preventDefault();if(!e.repeat)handle(k);
 }
});
document.addEventListener('keyup',e=>{
 keys.delete(e.code);
 if(inspectKeys.has(e.code)){
   if(orbit)e.preventDefault();
   orbit=[...inspectKeys].some(k=>keys.has(k));
 }
});
canvas.addEventListener('contextmenu',e=>e.preventDefault());
canvas.addEventListener('wheel',e=>{
 if(mode!=='play'||phase||orbit||orbitBlend>.12||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey)return;
 const units=e.deltaMode,dy=e.deltaY;
 if(!dy||Math.abs(e.deltaX)>Math.abs(dy))return;
 e.preventDefault();
 // Coalesce fine pixel deltas and their inertia into one gesture. Line/page
 // wheels and separated mouse notches do not need to reach a pixel threshold.
 const now=performance.now(),gapMs=now-wheel.at;
 if(gapMs>125||wheel.amount*dy<0){wheel.amount=0;wheel.consumed=false;}
 wheel.at=now;wheel.amount+=dy;
 const notch=units!==0||(Math.abs(dy)>=90&&gapMs>80);
 if(now-wheel.switched<160||(!notch&&(wheel.consumed||Math.abs(wheel.amount)<24)))return;
 wheel.switched=now;wheel.consumed=true;equip(3-inv.snapshot().weapon);
},{passive:false});
canvas.addEventListener('mousedown',e=>{
 if(mode!=='play'||phase||orbit||orbitBlend>.12)return;
 if(e.button===2){aim=true;drag=true;}
 if(e.button===0){
   // First click to recover a browser-released cursor is never a shot.
   if(lockPending)return;
   if(clickToCapture&&!drag&&document.pointerLockElement!==canvas){lockCanvas(e);return;}
   fire();
 }
});
window.addEventListener('mouseup',e=>{if(e.button===2)aim=drag=false;});
document.addEventListener('mousemove',e=>{
 if(mode!=='play'||phase||(!orbit&&!drag&&document.pointerLockElement!==canvas))return;
 if(document.pointerLockElement===canvas){
   // Some Windows browser sessions synthesize a large first delta on capture.
   if(ignoreLockMove){ignoreLockMove=false;return;}
   if(performance.now()-lockTime<180&&Math.hypot(e.movementX,e.movementY)>180)return;
 }
 const sens=(orbit?.0065:aim?.00145:.00255)*settings.sensitivity;
 const dx=clamp(e.movementX||0,-600,600)*sens;
 const dy=clamp(e.movementY||0,-400,400)*sens*(settings.invertY?-1:1);
 if(orbit){
   orbitYaw-=dx;
   orbitPitch=clamp(orbitPitch-dy,-.68,.42);
 }else{
   yaw-=dx;pitch=clamp(pitch-dy,-.75,.56);
 }
});
document.addEventListener('pointerlockchange',()=>{
 lockPending=false;
 if(document.pointerLockElement===canvas){
   if(!lockRequested||mode!=='play'||document.hidden){releaseCanvas();return;}
   clickToCapture=false;wasLocked=ignoreLockMove=true;lockTime=performance.now();
 }else{
   const unexpected=wasLocked&&mode==='play';wasLocked=lockRequested=false;
   if(unexpected){escapeFromLock=performance.now();setScreen('pause');}
 }
});
document.addEventListener('pointerlockerror',()=>{
 lockPending=lockRequested=false;
 if(mode==='play')say('按住右键拖动视角，左键仍可使用。',3);
});
function suspend(){
 clearControls();
 if(mode==='play')setScreen('pause');
}
window.addEventListener('blur',suspend);
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){stopFrames();suspend();}
 else invalidate(); // remain paused, and never reacquire the pointer here
});
canvas.addEventListener('webglcontextlost',event=>{
 event.preventDefault();contextLost=true;stopFrames();suspend();
});
canvas.addEventListener('webglcontextrestored',()=>{
 contextLost=false;refreshProfile();resize();
});

// A hidden marker is never enough on its own: require distance, no
// overlap, and either hard cover or a location behind both view axes.
function seenFromHere(point){
 const facing=-(point.x-p.x)*Math.sin(yaw)-(point.z-p.z)*Math.cos(yaw);
 for(const y of [.34,1.12,1.82]){
   const surface=point.clone().setY(y),ndc=surface.clone().project(camera);
   const onScreen=ndc.z> -1&&ndc.z<1&&Math.abs(ndc.x)<1.25&&Math.abs(ndc.y)<1.35;
   if((onScreen||facing>0)&&block(camera.position,surface,.01,true)===1)return true;
   if(facing>0&&block(p.clone().setY(1.25),surface,.01,true)===1)return true;
 }
 return false;
}
// Reserve the first safe spawn before the corresponding shutter opens.
function enterSector(name){
 director.cue(name);
 for(const e of agents){
   if(e.active&&!e.boss&&e.health>0&&gap(p,e.pos)>6&&!seenFromHere(e.pos))retire(e);
 }
 scheduleEnemies(0);
}
// Leave a half-metre buffer: a ticket cannot immediately be retired at its spawn.
const spawnRadius=12,retireRadius=spawnRadius+.5;
function scheduleEnemies(dt){
 const ammo=inv.snapshot().weapons.reduce((sum,w)=>sum+w.ammo+w.reserve,0);
 const difficulty=director.advance(dt,{hp,ammo,safe});
 if(safe||bossFight()||phase||testing&&fixtureTarget)return difficulty;
 director.trigger(p,gateOpen,pumpKey);
 let count=0;
 for(const e of agents){
   if(!e.active||e.boss)continue;
   // Retire only out-of-view stragglers. Never move an active foe.
   if(e.health>0&&gap(e.pos,p)>retireRadius&&!seenFromHere(e.pos)){retire(e);continue;}
   if(e.health>0||e.hatching)count++;
 }
 const ticket=director.candidate(count,order=>{
   if(order.stage==='detour'&&pumpKey||order.stage==='return'&&gateOpen)return false;
   if((order.stage==='arcade'||order.ambush)&&bossTriggered)return false;
   const point=at(order.at),d=gap(p,point);
   if(d<(order.ambush?2.1:3.2)||d>spawnRadius||inSafe(point)||!valid(point.x,point.z,.25))return false;
   if(agents.some(e=>e.active&&gap(e.pos,point)<1.1))return false;
   return !seenFromHere(point);
 });
 if(ticket){
   deploy(ticket.variant,ticket.at,ticket.stage,ticket.ambush||ticket.stage==='return');
   if(ticket.ambush){warn('拐角传来一声歪掉的门铃。',1.8);sound('zombie');}
   else if(ticket.stage==='return'&&feedbackTime<=0)say(chapterOne.returnThreat,3);
 }
 return difficulty;
}
function fall(e,dt){
 e.dead-=dt;
 e.actor.animate(dt,{dead:true,burst:e.hatching?clamp(1-e.dead/1.22,0,1):0,guarded:e.guarded,phase:e.phase});
 if(e.dead>0)return;
 retire(e);
 if(e.hatching){
   e.hatching=false;
   const young=deploy('parasite',[e.pos.x,e.pos.z],'host',true);
   young.stun=.58;burst(e.pos.clone().setY(.45),0x82fae1,12);
   warn('回响幼体　·　注意脚边',1.7);sound('zombie');
 }
}
function beginAction(e,name,duration){
 e.action=name;e.windup=e.attack=duration;
 sound(name==='call'?'knock':'zombie');
}
function resolveAction(e,d,sight,q){
 const stats=e.stats;
 if(e.action==='call'){
   for(const other of agents)if(other.active&&gap(other.pos,e.pos)<8)other.wake=8;
   noise=2.8;warn('呼号声惊动了走廊里的回声。');sound('zombie');e.special=7.5;
 }else if(e.action==='rush'){
   e.lunge=.85;e.special=5.6;e.action='sprint';return;
 }else if(sight&&d<stats.reach+.15){
   harm(Math.max(1,Math.round(stats.damage*q.damage)));
 }
 e.cool=stats.cooldown*q.windup;e.action='recover';
}
function secondBroadcast(e){
 // Commit on the hit itself, before the next hazard tick. Let an interrupted
 // first-broadcast ring fade gold without harming the player or other rings.
 for(const h of hazards)if(h.caster===e){
   h.damage=0;h.delay=h.left=.24;h.mesh.material.color.setHex(0xffc473);
 }
 e.phase=2;e.stun=1.05;e.attack=0;e.special=1.6;
 burst(e.pos.clone().setY(1.8),0xffc473,14);
 warn('第二次播报　·　脚下的回声来得更快了',2.4);sound('zombie');
}
function bossBeat(e,d,sight){
 if(e.special>0||!sight||d>12||e.stun>0||e.attack>0)return;
 const second=e.phase===2,bonus=gift.takeWarningBonus(e.phase),delay=(second?1.14:1.52)+bonus;
 area(p,second?1.82:1.64,delay,second?17:14,0xff725b,e);
 e.special=second?4.6:6.5;e.cool=delay;e.stun=.38;
 warn(bonus?'录音鲸替你拖住了播报　·　快离开红圈！':'广播锁定了脚下　·　快离开红圈！',delay,3);sound('knock');
}
function walkEnemy(e,dt,d,sight,q){
 const g=chaseTarget(e.pos),dx=g.x-e.pos.x,dz=g.z-e.pos.z,len=Math.hypot(dx,dz);
 if(len<.02)return false;
 const u=dx/len,v=dz/len;
 const feint=e.variant==='twitcher'&&sight&&d>1.4?Math.sin(clock*5.4+e.id)*.76:0;
 const leap=e.variant==='parasite'?1+.36*Math.sin(clock*8):1;
 const charge=e.lunge>0?1.73:e.boss&&e.phase===2?1.22:1;
 const step=e.stats.speed*dt*q.speed*leap*charge;
 const before=e.pos.clone();
 // Give neighboring silhouettes space without pushing anyone through walls.
 let sx=(u-v*feint)*step,sz=(v+u*feint)*step;
 for(const a of agents){
   if(a===e||!a.active||a.health<=0)continue;
   const sep=gap(a.pos,e.pos);
   if(sep>.001&&sep<.61){
     const push=(.61-sep)*dt*3.4/sep;
     sx+=(e.pos.x-a.pos.x)*push;sz+=(e.pos.z-a.pos.z)*push;
   }
 }
 slide(e.pos,sx,sz,e.boss?.31:.242);
 if(inSafe(e.pos))e.pos.copy(before);
 return gap(e.pos,before)>.0001;
}
function enemies(dt){
 const q=scheduleEnemies(dt);
 for(const e of agents){
   if(!e.active||mode!=='play')continue;
   if(e.health<=0){fall(e,dt);continue;}
   if(testing&&fixtureTarget&&e.source==='fixture')continue;
   if((bossFight()&&!e.boss)||safe||phase){e.attack=0;continue;}
   const s=e.stats,d=gap(e.pos,p),sight=block(e.pos,p,.02)>.99;
   e.cool=Math.max(0,e.cool-dt);e.stun=Math.max(0,e.stun-dt);
   e.special=Math.max(0,e.special-dt);e.lunge=Math.max(0,e.lunge-dt);
   if(e.hidden&&sight&&d<(e.variant==='mimic'?2.55:4)){
     e.hidden=false;e.stun=.42;e.wake=7;warn(s.name+'醒了。',1.2);sound('zombie');
   }
   if(e.boss||(sight&&d<(power?5.1:3.05))||(noise>0&&d<7.2))e.wake=6;
   else e.wake=Math.max(0,e.wake-dt);
   if(e.boss)bossBeat(e,d,sight);
   let moving=false;
   if(e.wake>0&&!e.hidden&&!e.stun){
     const toward=chaseTarget(e.pos);
     if(e.attack===0&&gap(e.pos,toward)>.015)e.actor.root.rotation.y=Math.atan2(e.pos.x-toward.x,e.pos.z-toward.z);
     if(e.attack>0){
       e.attack=Math.max(0,e.attack-dt);if(!e.attack)resolveAction(e,d,sight,q);
     }else if(sight&&d<s.reach){
       if(e.cool<=0)beginAction(e,'swipe',s.windup*q.windup*(e.phase===2?.9:1));
     }else if(e.variant==='screamer'&&sight&&d<6.8&&e.special<=0){
       beginAction(e,'call',1.35);warn('呼号员正在吸气。',1.35);
     }else if(e.variant==='sprinter'&&sight&&d<5.7&&d>2.25&&e.special<=0){
       beginAction(e,'rush',.62);
     }else{
       moving=walkEnemy(e,dt,d,sight,q);e.action=e.lunge?'sprint':'follow';
     }
   }else if(e.hidden)e.action='sleep';
   else if(!e.stun)e.action='idle';
   e.actor.animate(dt,{moving,attacking:e.attack>0,dead:false,phase:e.phase,hidden:e.hidden,
     guarded:e.guarded,telegraph:e.attack>0?1-e.attack/e.windup:0});
 }
}
function move(dt){
 const k=n=>keys.has(n)?1:0;
 if(orbit){
   orbitYaw+=(k('ArrowLeft')-k('ArrowRight'))*dt*3.35;
   orbitPitch=clamp(orbitPitch+(k('ArrowUp')-k('ArrowDown'))*dt*1.1,-.68,.42);
 }else if(!phase){
   yaw+=(k('ArrowLeft')-k('ArrowRight'))*dt*(aim?1.3:2.2);
   pitch=clamp(pitch+(k('ArrowUp')-k('ArrowDown'))*dt*1.5,-.75,.56);
 }
 const side=k('KeyD')-k('KeyA'),fw=k('KeyW')-k('KeyS');
 const moving=!phase&&!!(side||fw);
 const sprint=moving&&!aim&&(k('ShiftLeft')||k('ShiftRight'));
 run=damp(run,sprint?1:0,10,dt);
 if(moving){
   const speed=(aim?1.65:2.55+run*1.48)*dt/Math.hypot(side,fw);
   slide(p,(Math.cos(yaw)*side-Math.sin(yaw)*fw)*speed,(-Math.sin(yaw)*side-Math.cos(yaw)*fw)*speed);
   if(step<=0){sound('step');step=sprint?.28:.43;}
 }
 hero.root.rotation.y=yaw;
 hero.animate(dt,{moving,aiming:aim,aimPitch:pitch,aimYaw:-.08,attacking:shot>shotDuration-.1,reloading:reload>0,dead:false});
 if(fish.root.visible)fish.animate(dt,{moving:false,aiming:false,attacking:false,dead:false});
}
function frameCamera(dt){
 if(!orbit){
   const shortest=Math.atan2(Math.sin(orbitYaw),Math.cos(orbitYaw));
   orbitYaw=settings.reducedMotion?0:damp(shortest,0,14,dt);
   if(Math.abs(orbitYaw)<.0001)orbitYaw=0;
 }
 orbitBlend=settings.reducedMotion?Number(orbit):damp(orbitBlend,Number(orbit),15,dt);
 const viewYaw=yaw+orbitYaw;
 const viewPitch=T.MathUtils.lerp(pitch,orbitPitch,orbitBlend);
 const co=Math.cos(viewYaw),si=Math.sin(viewYaw),cs=Math.cos(viewPitch),sn=Math.sin(viewPitch);
 const dir=vec(-si*cs,sn,-co*cs),right=vec(co,0,-si);
 focus=damp(focus||0,aim&&!orbit?1:0,11,dt);
 const eye=p.clone().add(vec(0,1.33+(settings.reducedMotion?0:.03*run),0));
 const pivot=eye.clone();pivot.y=T.MathUtils.lerp(eye.y-.17*focus,1,orbitBlend);
 const distance=T.MathUtils.lerp(2.78-focus*1.42,1.95,orbitBlend);
 // Compose the actor on the left third; the aim camera clears the hair
 // and keeps the actual held charm alongside the center of the frame.
 const shoulder=(1.07-focus*.32)*clamp(camera.aspect/(16/9),.68,1.2);
 const desired=pivot.clone().addScaledVector(dir,-distance).addScaledVector(right,shoulder*(1-orbitBlend));
 const f=block(pivot,desired,.105,true);
 const dest=pivot.clone().lerp(desired,Math.max(.02,f-.015));
 backoff=f<backoff?f:damp(backoff||f,f,15,dt);
 camera.position.copy(pivot).lerp(dest,Math.min(1,backoff/Math.max(f,.001)));
 hero.root.visible=camera.position.distanceTo(pivot)>.61;
 if(!settings.reducedMotion)camera.position.y+=shake*(Math.random()-.5);
 camera.position.y=Math.max(.14,camera.position.y);
 camera.lookAt(camera.position.clone().add(dir));
 // Cut to the observation window during the echo puzzle. The player's
 // orientation and camera pitch are preserved when returning to exploration.
 if(phase){
   const [tx,tz]=m.tank;
   camera.position.set(tx-.68,1.73,tz+1.34);
   camera.lookAt(tx+.18,1.42,tz-1.38);
   hero.root.visible=false;
   flashlight.intensity=1.2;
 }else flashlight.intensity=16;

 if(testing&&fixtureTarget)camera.lookAt(fixtureTarget);
 camera.fov=58-focus*11+(settings.reducedMotion?0:run*3)-orbitBlend*4;
 camera.updateProjectionMatrix();camera.updateMatrixWorld();
 // A free-look orbit leaves the held lamp facing the original exploration direction.
 flashlight.position.copy(eye).add(vec(Math.cos(yaw)*.2,0,-Math.sin(yaw)*.2));
 flashlight.target.position.copy(eye).add(vec(-Math.sin(yaw)*Math.cos(pitch)*5,Math.sin(pitch)*5,-Math.cos(yaw)*Math.cos(pitch)*5));
 const flashAge=shotDuration-shot;
 trace.visible=flashAge>=0&&flashAge<.095&&!settings.reducedMotion;
 if(trace.visible)trace.material.opacity=.8*(1-flashAge/.095);
 pulse.intensity=flashAge>=0&&flashAge<.07&&!settings.reducedMotion?(.07-flashAge)*200:0;
 updateShadows();
}
function objectiveLabel(){
 if(phase)return lines.objectives.echo;
 const key=target();
 if(key==='archive')return mode==='archive'?archive.objectives.frame:archive.objectives.desk;
 return chapterLabels[stage()]||archive.objectives[key]||lines.objectives[key];
}
function updateGuide(){
 const key=target(),pos=at(m[key]),d=gap(pos,p);
 guide.position.copy(pos);guide.position.y=.037;
 ring.rotation.z=clock;marker.position.y=1.72+Math.sin(clock*2.7)*.095;
 marker.rotation.y=clock*1.8;ringMat.color.setHex(power?rescued?0x8cfcdf:0x8bf4ff:0xffc66a);
 guide.visible=mode==='play'&&!phase;
 const way=waypoint(pos),dx=way.x-p.x,dz=way.z-p.z;
 const angle=Math.atan2(dx*Math.cos(yaw)-dz*Math.sin(yaw),-dx*Math.sin(yaw)-dz*Math.cos(yaw));
 const arrow=d<.3?'◆':['↑','↗','→','↘','↓','↙','←','↖'][(Math.round(angle/(Math.PI/4))+8)%8];
 const objective=objectiveLabel()+(phase?'':'  '+arrow+' '+d.toFixed(1)+' m');
 const near=nearby();
 let prompt=near==='panel'?'E  恢复供电':near==='archive'?'E  查看值班录像':
   near.startsWith('locker')?'E  查看'+archive.lockers[Number(near.slice(6))].name:
   near==='tank'?(hasKey?'E  用钥匙开启展缸':'E  查看门锁'):near==='exit'?(seal?'E  交出凭证，推开南门':'E  检查南门闸机'):
   near==='door'?(pumpKey?'E  使用货运钥匙':'E  检查货运闸门'):near==='pump'?'E  操作水泵终端':
   near==='seal'?'E  收好离场凭证':
   near==='gift'?'E  最后一枚 · 免费选一件':near==='keeper'?'E  与余晖交易':near?'E  拾取 '+ITEMS[supplyKinds[Number(near.slice(1))]?.[0]||'lightAmmo'].name:'';
 if(!prompt&&key==='locker'&&d<2)prompt='靠近对应柜门　·　按 E 查看';
 if(phase==='listen')prompt='敲击 3 次：按 1 / 2 / 3 任意组合   ·   E 离开';
 if(phase==='choose')prompt='你敲了 '+input+'   ·   Q 选择 A   /   E 选择 B';
 if(!phase&&!prompt&&!drag&&document.pointerLockElement!==canvas){
   if(clickToCapture)prompt='单击画面锁定鼠标　·　也可按住右键拖动';
   else if(age<8)prompt='按住右键拖动 或 方向键 转动视角';
 }
 if(orbit)prompt='自由环视　·　松开回正';
 if(!phase&&!prompt&&reload>0)prompt='补能中…';
 if(!phase&&!prompt&&inv.snapshot().ammo===0&&inv.snapshot().reserve)prompt='R  补充能量';
 const showReticle=mode==='play'&&!phase&&!orbit&&orbitBlend<.15;
 const targetPart=showReticle?scan().part:'';
 canvas.style.filter=wound>0&&!settings.reducedMotion?'sepia(.38) saturate(1.7) brightness('+(1+wound*.4)+')':'';
 if(mode==='play')ui.setHUD({...toolsState(),...chapterFlags(),quickDelay,boss:bossInfo(),objective,prompt,code,aiming:aim&&!orbit,
  danger:dangerTime>0?danger:'',showReticle,targetPart,hitPart:hit>0?lastHit?.part:'',hitAmount:hit>0?lastHit?.amount:0,
  feedback:!orbit&&feedbackTime>0?feedback:'',power,rescued,orbit});
}
function renderScene(){
 const eye=camera.position;
 if(hero.root.visible)hero.setDetail?.(0,graphics.compactModels);
 if(fish.root.visible)fish.setDetail?.(eye.distanceToSquared(fish.root.position),graphics.compactModels);
 for(const e of agents)if(e.actor.root.visible)e.actor.setDetail?.(eye.distanceToSquared(e.pos),graphics.compactModels);
 renderer.render(scene,camera);
}
let mapElapsed=0;
function tick(dt){
 // Do not advance simulation, scene particles or clock behind an overlay.
 if(mode==='play'){
   clock+=dt;world.update(dt);age+=dt;
   // Simulation timers are paused with the game.
   shot=Math.max(0,shot-dt);step-=dt;invincible-=dt;wound-=dt;hit-=dt;noise-=dt;feedbackTime-=dt;shake=Math.max(0,shake-dt*.38);
   if(reload>0){reload=Math.max(0,reload-dt);if(!reload)inv.reload();}
   move(dt);advanceChapter(dt);
   if(mode==='play'&&!phase)advanceItems(dt);
   if(mode==='play')enemies(dt);
 }
 if(mode==='play'){
   advanceFX(dt);frameCamera(dt);updateGuide();
   // Opening a map/panel refreshes it synchronously in setScreen. During play
   // the small route display does not need to recalculate on every frame.
   mapElapsed+=dt;
   if(repaint||mapElapsed>=.05){mapElapsed=0;updateMap();}
   renderScene();
 }else if(repaint){
   guide.visible=false;
   if(!clock)frameCamera(0);
   renderScene();
 }
 repaint=false;
}
// One pending request at most. Static menus sleep after a single repaint;
// throttling uses elapsed time, not a fixed simulation step per rendered frame.
function drawFrame(now){
 frameId=null;
 if(document.hidden||contextLost||(!repaint&&mode!=='play'))return;
 if(!repaint&&now+.75<nextFrame){scheduleFrame();return;}
 const interval=1000/graphics.fpsLimit;
 const dt=lastFrame===null?0:clamp((now-lastFrame)/1000,0,.067);
 lastFrame=now;
 // Carry fractional cadence (e.g. 24 on a 60 Hz display) but never catch up
 // missed work after a slow frame, hidden tab or graphics context restore.
 nextFrame=nextFrame===0||now-nextFrame>=interval||repaint?now+interval:nextFrame+interval;
 tick(dt);
 if(mode==='play')scheduleFrame();
}
reset();setScreen('intro');
if(testing)window.__PHOEBE_TEST__={
 start,resume,restart:start,interact,key:handle,harm,
 // Only in Vite dev mode with ?test=1: isolate a stationary, visible
 // sample. Real pointer events still run the same scan, charge and FX.
 fixture(part='head',variant='lurcher'){
   if(!['body','head','occluded'].includes(part))throw new Error('Unknown fixture');
   start();
   const blocked=part==='occluded';
   p.copy(closestFree(blocked?[-5,1.65]:m.spawn));
   for(const a of agents)retire(a);
   if(!Object.hasOwn(ENEMY_TYPES,variant))throw new Error('Unknown variant');
   const e=deploy(variant,blocked?[-5,-3.7]:[.72,1],'fixture');
   e.actor.root.rotation.y=Math.PI;e.hidden=false;
   for(let i=0;i<12;i++)e.actor.animate(.05,{moving:false,hidden:false,guarded:e.guarded});
   const volumes=e.actor.getHitVolumes();
   const torso=volumes.filter(v=>v.zone==='body').sort((a,b)=>b.radius-a.radius)[0];
   const sample=part==='head'?volumes.find(v=>v.zone==='head'):torso;
   fixtureTarget=sample.center.clone();aim=true;focus=1;frameCamera(1);updateGuide();
   return {point:fixtureTarget.toArray(),radius:sample.radius,preview:scan().part};
 },
 teleport(where){const xz=Array.isArray(where)?where:m[where];if(xz)p.copy(closestFree(xz));frameCamera(.1);updateGuide();},
 state(){return {mode,...toolsState(),...chapterFlags(),boss:bossInfo(),safe,pump:pump.snapshot(),
  difficulty:{...director.difficulty},encounters:director.snapshot(),power,rescued,code,input,phase,answer,player:[p.x,p.z],markers:m,
  age,clock,aiming:aim,orbit,orbitYaw,heroYaw:hero.root.rotation.y,camera:camera.position.toArray(),reload,
  rendering:{path:graphics.path,fpsLimit:graphics.fpsLimit,width:canvas.width,height:canvas.height,
   frame:renderer.info.render.frame,calls:renderer.info.render.calls,triangles:renderer.info.render.triangles},
  archive:frameFound,key:hasKey,archiveIndex,archiveFeedback,
  grabbed:[...grabbed],settings:{...settings},lastHit:lastHit&&{...lastHit},
  quickDelay,flight:flight?.id??null,danger:dangerTime>0?danger:'',
  enemies:agents.map(e=>({id:e.id,variant:e.variant,boss:e.boss,hp:e.health,x:e.pos.x,z:e.pos.z,
    active:e.active,attack:e.attack,cool:e.cool,action:e.action,stun:e.stun,hatching:e.hatching,
    source:e.source,guarded:e.guarded})),yaw,pitch,objective:target(),near:nearby()};}
};
