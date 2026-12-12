export const W=1000,H=620;
export const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const TAU=2*Math.PI;
export const catalog={
 comet:['星屑连珠','每次多发射一颗星糖弹', '✵',3],
 pierce:['玻璃尾星','星糖弹额外穿透一个敌人','⟡',3],
 tempo:['双倍气泡','攻击间隔缩短 17%','◈',4],
 force:['焦糖内芯','基础伤害提高 25%','✦',5],
 bloom:['草莓汽水','每第五次命中炸开，波及附近敌人','❀',1],
 chill:['薄荷雪球','被星糖弹击中的敌人会减速','❄',1],
 evade:['轻羽鞋','闪避冷却缩短 22%','☽',3],
 trail:['月兔火花','闪避留下星屑，伤害路过的敌人','☄',1],
 ring:['卫星糖圈','获得环绕的糖星，接触敌人会造成伤害','◎',3],
 heart:['备用心糖','最大生命 +1，并回复 2 格','♥',3],
 dash:['回闪甜心','完美闪避时回复必杀能量','♢',1],
 charge:['摇摇星瓶','命中获得的必杀能量提高 45%','⚡',2],
 ward:['兔绒护符','每个房间挡下第一次伤害','♧',1],
 range:['织梦缎带','移动速度提高 12%','♬',3],
 mint:['薄荷蓄力','必杀范围扩大，并冻结更久','○',2]
};
export const acts=[
 {name:'糖纸街',line:'街上的灯都醒了，只有钟楼还没响。',enemies:['jelly','jelly','spit','ram'],boss:'果冻领班',colors:['#221e41','#302758','#544079']},
 {name:'薄荷温室',line:'这里的风闻起来像薄荷。回家的路，还亮着吗？',enemies:['ram','spit','split','jelly'],boss:'温室管理员',colors:['#193545','#254858','#466d75']},
 {name:'月糖钟楼',line:'Kimi：听到了。不是怪物在叫，是它们在等我点灯。',enemies:['split','spit','ram','split'],boss:'忘了响的钟',colors:['#382343','#4a3153','#71517a']}
];
export const types={
 jelly:{name:'软糖团',hp:35,r:15,s:76,color:'#c98dff'},
 spit:{name:'汽水精',hp:53,r:17,s:57,color:'#86e3d3'},
 ram:{name:'硬糖撞撞',hp:77,r:21,s:72,color:'#ffad96'},
 split:{name:'双层布丁',hp:90,r:22,s:74,color:'#f9da87'},
 mini:{name:'布丁球',hp:16,r:10,s:115,color:'#ffe8ac'},
 boss:{name:'守夜人',hp:460,r:41,s:57,color:'#f5a5ce'}
};
function makeRandom(seed){let x=seed>>>0||7654;return()=>((x^=x<<13,x^=x>>>17,x^=x<<5,x>>>0)/4294967296);}
export const emptyInput=()=>({x:0,y:0,ax:0,ay:0,attack:false,dodge:false,burst:false,auto:false});
const box=(x,y,w,h)=>({x,y,w,h});
const layouts=[
 [box(268,214,75,50),box(732,407,75,50),box(730,175,56,46),box(264,447,56,46)],
 [box(257,316,84,62),box(740,316,84,62),box(500,164,92,43),box(500,462,92,43)],
 [box(304,182,61,50),box(695,182,61,50),box(304,446,61,50),box(695,446,61,50)],
 [box(276,173,55,45),box(724,173,55,45),box(276,452,55,45),box(724,452,55,45)]
];
export class Game{
 constructor(seed=Date.now()){
   this.seed=seed>>>0;this.random=makeRandom(this.seed); this.p={x:500,y:348,r:15,hp:6,max:6,energy:30,cd:0,dd:0,dash:0,inv:0,face:1,ward:false,vx:0,vy:0};
   this.room=-1;this.state='title';this.time=0;this.clock=0;this.kills=0;this.perfect=0;this.hits=0;this.streak=0;this.streakTime=0;
   this.items={};this.effects=[];this.en=[];this.shots=[];this.bad=[];this.loot=[];this.events=[];this.forks=[];this.history=[];this.id=0;
 }
 get act(){return Math.max(0,Math.floor(this.room/6));}
 get up(){return this.items;}
 choose(a){return a[Math.floor(this.random()*a.length)];}
 order(a){return a.map(x=>[this.random(),x]).sort((a,b)=>a[0]-b[0]).map(x=>x[1]);}
 emit(type,x=this.p.x,y=this.p.y,extra={}){this.events.push({type,x,y,...extra});}
 start(){this.enter('road');}
 enter(kind){
   this.room++;this.kind=(this.room%6===5)?'boss':kind;
   this.history.push(this.kind);this.state='run';this.t=0;this.wave=0;this.wait=.65;this.ended=false;this.en=[];this.shots=[];this.bad=[];this.loot=[];this.traps=[];this.effects=[];this.offer=[];this.events=[];this.lamps=[];
   this.p.x=500;this.p.y=380;this.p.inv=.55;this.p.dash=0;this.p.cd=0;this.p.ward=!!this.up.ward;this.p.dd=0;
   this.blocks=layouts[this.kind==='boss'?3:Math.floor(this.random()*3)];
   if(this.kind==='rest')this.blocks=[];
   if(this.kind==='lamp'){
     this.blocks=layouts[0];
     this.lamps=[[185,305],[505,185],[820,330]].map(([x,y])=>({x,y,charge:0,done:false}));
   }
   this.emit('enter',500,300,{kind:this.kind});
 }
 spawn(type,x,y){
   const d=types[type],stage=this.act,elite=this.kind==='elite';
   if(x==null){
     const points=[[116,132],[887,134],[112,484],[882,500],[500,98],[500,512]]
       .filter(([x,y])=>Math.hypot(x-this.p.x,y-this.p.y)>150);
     [x,y]=this.choose(points.length?points:[[110,112],[890,510]]);
     x+=this.random()*46-23;y+=this.random()*32-16;
   }
   const hp=Math.round(d.hp*(1+stage*(type==='boss'?.32:.18))*(elite?1.16:1));
   const e={id:++this.id,type,x,y,hp,max:hp,r:d.r,s:d.s*(1+stage*.10),color:d.color,age:0,flash:0,cold:0,cd:1+this.random(),warn:0,mode:0,dir:0,phase:0,stun:0,orbit:0,spawn:.42};
   this.en.push(e);this.emit('spawn',e.x,e.y);return e;
 }
 populate(){
   const boss=this.kind==='boss',practice=this.room===0, elite=this.kind==='elite';
   const count=boss?1:practice?3+this.wave:3+this.act+this.wave+(elite?2:0);
   for(let i=0;i<count;i++) this.spawn(boss?'boss':practice?(this.wave===1?'jelly':i%3?'jelly':'spit'):this.choose(acts[this.act].enemies),boss?500:undefined,boss?150:undefined);
 }
 move(o,dx,dy){
   const ok=(x,y)=>!this.blocks.some(b=>Math.abs(x-b.x)<b.w/2+o.r*.83&&Math.abs(y-b.y)<b.h/2+o.r*.80);
   const x=clamp(o.x+dx,48+o.r,W-48-o.r),y=clamp(o.y+dy,78+o.r,H-73-o.r);
   if(ok(x,o.y))o.x=x;if(ok(o.x,y))o.y=y;
 }
 nearest(p=this.p){let best=null,ds=Infinity;for(const e of this.en)if(e.spawn<=0&&e.hp>0){const d=dist(e,p);if(d<ds){ds=d;best=e;}}return best;}
 shoot(a){
   const amount=1+(this.up.comet||0),power=19*(1+.25*(this.up.force||0));
   for(let i=0;i<amount;i++){
     const n=a+(i-(amount-1)/2)*.17;
     this.shots.push({x:this.p.x+Math.cos(a)*21,y:this.p.y+Math.sin(a)*20,vx:Math.cos(n)*515,vy:Math.sin(n)*515,power:power*(amount>1?.77:1),l:1.22,pierce:this.up.pierce||0,hit:new Set()});
   }
   this.emit('shot');
 }
 projectile(e,a,s=165,r=6){if(this.bad.length<180)this.bad.push({x:e.x,y:e.y,vx:Math.cos(a)*s,vy:Math.sin(a)*s,r,l:4.8,color:e.color});}
 damage(e,power,source='star'){
   if(e.hp<=0||e.spawn>0)return;
   e.hp-=power;e.flash=.105;
   if(source==='star'){
     this.hits++; this.streak++;this.streakTime=2.2;
     this.p.energy=Math.min(100,this.p.energy+2.8*(1+.45*(this.up.charge||0)));
     if(this.up.chill)e.cold=Math.max(e.cold,1.25);
     if(this.up.bloom&&this.hits%5===0){
       this.effects.push({x:e.x,y:e.y,l:.46,max:.46,r:85,type:'bloom'});
       for(const q of this.en)if(q!==e&&dist(q,e)<85)this.damage(q,25,'bloom');
     }
   }
   this.emit('impact',e.x,e.y,{amount:Math.round(power),source});
   if(e.hp<=0){
     this.kills++;this.p.energy=Math.min(100,this.p.energy+5);
     this.emit('pop',e.x,e.y,{color:e.color,enemy:e.type});
     if(e.type==='split'){
       for(let i=0;i<2;i++)this.spawn('mini',clamp(e.x+(i?24:-24),65,935),e.y);
     }
     if(e.type!=='mini'&&e.type!=='boss'&&this.random()<.11&&this.loot.filter(l=>l.hp).length<2)this.loot.push({x:e.x,y:e.y,hp:1,l:12});
   }
 }
 hurt(from){
   const p=this.p;
   if(p.dash>0||p.inv>0)return;
   if(p.ward){p.ward=false;p.inv=.6;this.emit('ward');return;}
   p.hp--;p.inv=1.08;this.streak=0;this.emit('hurt');
   if(p.hp<=0){this.state='lost';return;}
   const a=Math.atan2(p.y-from.y,p.x-from.x);this.move(p,Math.cos(a)*18,Math.sin(a)*18);
 }
 brain(e,dt){
   e.spawn-=dt;if(e.spawn>0)return;
   const p=this.p,d=dist(e,p),a=Math.atan2(p.y-e.y,p.x-e.x);
   e.age+=dt;e.flash-=dt;e.cd-=dt;e.cold-=dt;e.stun-=dt;e.orbit-=dt;
   if(e.stun>0)return;
   let v=e.s*(e.cold>0?.48:1),dir=a;
   if(e.type==='spit'){
     if(d<142){v*=.85;dir+=Math.PI;}else if(d<245){v*=.43;dir+=Math.PI/2;}
     if(e.warn>0){e.warn-=dt;v*=.24;if(e.warn<=0){
       for(const off of this.act?[0,-.17,.17]:[0])this.projectile(e,e.dir+off,156+23*this.act);
     }}
     else if(e.cd<=0&&d<420){e.dir=a;e.warn=.49;e.cd=2.06-.20*this.act;this.emit('telegraph',e.x,e.y);}
   }
   if(e.type==='ram'){
     if(e.mode===1){v=0;e.warn-=dt;if(e.warn<=0){e.mode=2;e.warn=.37;}}
     else if(e.mode===2){v=390;dir=e.dir;e.warn-=dt;if(e.warn<=0){e.mode=0;e.cd=1.45;e.stun=.28;}}
     else if(e.cd<=0&&d<365){e.mode=1;e.dir=a;e.warn=.59;this.emit('telegraph',e.x,e.y);}
   }
   if(e.type==='boss'){
     if(e.hp<e.max*.55&&!e.phase){e.phase=1;e.cd=.35;this.emit('phase',e.x,e.y);this.spawn('jelly',e.x-90,clamp(e.y+65,100,500));this.spawn('spit',e.x+90,clamp(e.y+65,100,500));}
     if(e.warn>0){e.warn-=dt;v=0;if(e.warn<=0){
       if(e.mode===3){
         e.stun=.52;
         if(this.act===1){
           for(const off of [-1,0,1])this.traps.push({x:clamp(e.markX+off*81,95,905),y:clamp(e.markY+(off?42:0),112,503),r:42,l:1.6,total:1.6,boom:false});
         }else{
           for(let k=0;k<12;k++){const θ=TAU*k/12+e.dir;this.projectile(e,θ,128+25*(k%2),8);this.projectile(e,θ+.19,228,6);}
         }
       }else if(e.mode===1){
         const count=9+this.act*2+e.phase*2;for(let k=0;k<count;k++)this.projectile(e,e.dir+TAU*k/count,153+24*this.act,8);
       }else{
         for(let k=-2;k<=2;k++)this.projectile(e,e.dir+k*.16,255+17*this.act,8);
         this.effects.push({x:e.x,y:e.y,l:.65,max:.65,r:110,type:'enemy'});
       }
     }} else if(e.cd<=0){e.mode=e.mode+1>(this.act?3:2)?1:e.mode+1;e.markX=p.x;e.markY=p.y;e.dir=a;e.warn=e.phase?.56:.78;e.cd=e.phase?1.57:2.18;this.emit('telegraph',e.x,e.y);}
     else if(d<137){v*=.54;dir+=Math.PI*.41;}
   }
   // Seek an unobstructed direction when a prop blocks the pursuit lane.
   const ox=e.x,oy=e.y;this.move(e,Math.cos(dir)*v*dt,Math.sin(dir)*v*dt);
   if(v&&Math.hypot(e.x-ox,e.y-oy)<v*dt*.22&&e.mode!==2){
     const side=e.id%2?1:-1;for(const phi of [side*1.12,-side*1.12,side*1.92,-side*1.92]){
       this.move(e,Math.cos(dir+phi)*v*dt,Math.sin(dir+phi)*v*dt);
       if(Math.hypot(e.x-ox,e.y-oy)>v*dt*.24)break;
     }
   }
   if(d<e.r+p.r-2)this.hurt(e);
 }
 select(i){
   if(this.state==='reward'){
     const id=this.offer[i];if(!id)return false;
     if(id==='care')this.p.hp=Math.min(this.p.max,this.p.hp+2);
     else if(id==='juice')this.p.energy=Math.min(100,this.p.energy+48);
     else{this.items[id]=(this.items[id]||0)+1;if(id==='heart'){this.p.max++;this.p.hp=Math.min(this.p.max,this.p.hp+2);}if(id==='ward')this.p.ward=true;}
     this.emit('reward');
     if(this.room===17){this.state='won';return true;}
     this.forks=this.room%6===1?['lamp']:this.room%6===4?['boss']:this.room%6===5?['road','elite']:
       this.kind==='rest'?['road','elite']:this.order(['road','elite',...(this.room%6>=1?['rest']:[])]).slice(0,2);
     this.state='fork';return true;
   }
   if(this.state==='fork'&&this.forks[i]){this.enter(this.forks[i]);return true;}
   return false;
 }
 finish(){
   if(this.room===17){this.state='won';this.emit('victory');return;}
   this.state='reward';this.bad=[];this.shots=[];
   if(this.kind==='rest'){this.offer=['care','juice'];return;}
   if(this.kind==='boss')this.p.hp=Math.min(this.p.max,this.p.hp+2);
   let pool=Object.keys(catalog).filter(x=>(this.items[x]||0)<catalog[x][3]);
   this.offer=this.order(pool).slice(0,3);
   if(this.kind==='elite'&&!this.offer.includes('heart')&&(this.up.heart||0)<3)this.offer[2]='heart';
   if(this.offer.length<3)this.offer.push('care');
   if(this.offer.length<3)this.offer.push('juice');
   this.emit('clear');
 }
 step(dt,i){
   if(this.state!=='run')return;
   dt=Math.min(.05,dt);const p=this.p;
   this.time+=dt;this.t+=dt;this.streakTime-=dt;if(this.streakTime<=0)this.streak=0;
   p.cd-=dt;p.dd-=dt;p.inv-=dt;p.dash-=dt;
   if(this.kind==='rest'){if(this.t>.7)this.finish();return;}
   let aim=i.auto?this.nearest():null;
   const angle=aim?Math.atan2(aim.y-p.y,aim.x-p.x):Math.atan2(i.ay-p.y,i.ax-p.x);
   let l=Math.hypot(i.x,i.y)||1,mx=i.x/l,my=i.y/l;
   if(mx)p.face=Math.sign(mx);else if(aim||i.attack)p.face=Math.cos(angle)<0?-1:1;
   if(i.dodge&&p.dd<=0){
     const near=this.bad.some(b=>dist(b,p)<70)||this.en.some(e=>e.spawn<=0&&dist(e,p)<e.r+38);
     p.dash=.21;p.dd=1.62*Math.pow(.78,this.up.evade||0);p.vx=(mx||my)?mx:Math.cos(angle);p.vy=(mx||my)?my:Math.sin(angle);
     if(near){this.perfect++;p.energy=Math.min(100,p.energy+(this.up.dash?25:12));this.emit('perfect');}
     this.emit('dash');
   }
   this.move(p,(p.dash>0?p.vx:mx)*dt*(p.dash>0?620:214*(1+.12*(this.up.range||0))),
     (p.dash>0?p.vy:my)*dt*(p.dash>0?620:214*(1+.12*(this.up.range||0))));
   if(p.dash>0&&this.up.trail&&(!this.lastTrail||this.time-this.lastTrail>.045)){
     this.lastTrail=this.time;this.effects.push({x:p.x,y:p.y,r:30,l:.42,max:.42,type:'trail'});
   }
   if((i.attack||i.auto)&&(!i.auto||aim)&&p.cd<=0){this.shoot(angle);p.cd=.335*Math.pow(.83,this.up.tempo||0);}
   if(i.burst&&p.energy>=99.99){
     p.energy=0;p.inv=.55;const r=185+38*(this.up.mint||0);
     this.effects.push({x:p.x,y:p.y,r,l:.68,max:.68,type:'burst'});
     this.bad=this.bad.filter(b=>dist(p,b)>r);this.traps=this.traps.filter(b=>dist(p,b)>r);
     for(const e of this.en)if(dist(e,p)<r+e.r){e.stun=.72+.3*(this.up.mint||0);this.damage(e,95+(this.up.force||0)*13,'burst');}
     this.emit('burst');
   }
   for(const e of [...this.en])if(e.hp>0){this.brain(e,dt);if(this.state!=='run')return;}
   for(let a=0;a<this.en.length;a++)for(let b=a+1;b<this.en.length;b++){
     const e=this.en[a],f=this.en[b],d=dist(e,f),gap=(e.r+f.r)*.75;
     if(d<gap&&d>.05){const s=(gap-d)*.10/d;let dx=(e.x-f.x)*s,dy=(e.y-f.y)*s;this.move(e,dx,dy);this.move(f,-dx,-dy);}
   }
   for(const s of this.shots){
     s.x+=s.vx*dt;s.y+=s.vy*dt;s.l-=dt;
     if(s.x<38||s.x>962||s.y<70||s.y>550){s.l=0;continue;}
     if(this.blocks.some(b=>Math.abs(s.x-b.x)<b.w/2&&Math.abs(s.y-b.y)<b.h/2)){s.l=0;continue;}
     for(const e of this.en)if(e.hp>0&&e.spawn<=0&&!s.hit.has(e.id)&&dist(e,s)<e.r+6){
       this.damage(e,s.power);s.hit.add(e.id);if(s.pierce--<=0){s.l=0;break;}
     }
   }
   this.shots=this.shots.filter(s=>s.l>0);
   for(const b of this.bad){
     b.x+=b.vx*dt;b.y+=b.vy*dt;b.l-=dt;
     if(b.x<42||b.x>958||b.y<69||b.y>550||this.blocks.some(o=>Math.abs(b.x-o.x)<o.w/2&&Math.abs(b.y-o.y)<o.h/2)){b.l=0;continue;}
     if(dist(p,b)<p.r+b.r-2){if(p.dash<=0)this.hurt(b);b.l=0;if(this.state!=='run')return;}
   }
   this.bad=this.bad.filter(b=>b.l>0);
   for(const t of this.traps){
     t.l-=dt;
     if(t.l<.25&&!t.boom){t.boom=true;this.emit('trap',t.x,t.y);}
     if(t.boom&&dist(t,p)<t.r+p.r*.50){this.hurt(t);if(this.state!=='run')return;}
   }
   this.traps=this.traps.filter(t=>t.l>0);
   const n=this.up.ring||0;
   for(const e of this.en)if(e.hp>0&&e.spawn<=0){
     if(e.orbit<=0){
       let struck=false;
       for(let k=0;k<n;k++){const a=this.time*2.7+k*TAU/n;if(Math.hypot(e.x-p.x-Math.cos(a)*54,e.y-p.y-Math.sin(a)*54)<e.r+11)struck=true;}
       if(!struck&&this.effects.some(f=>f.type==='trail'&&dist(f,e)<f.r+e.r))struck=true;
       if(struck){e.orbit=.27;this.damage(e,13+3*n,'ring');}
     }
   }
   this.en=this.en.filter(e=>e.hp>0);
   for(const f of this.effects)f.l-=dt;this.effects=this.effects.filter(f=>f.l>0);
   for(const g of this.loot){g.l-=dt;const d=dist(g,p);if(d<96&&d>1){g.x+=(p.x-g.x)*dt*4;g.y+=(p.y-g.y)*dt*4;}if(d<20){p.hp=Math.min(p.max,p.hp+g.hp);g.l=0;this.emit('pickup');}}
   this.loot=this.loot.filter(g=>g.l>0);
   if(this.kind==='lamp'){
     if(this.wave===0&&this.t>.58){this.wave=1;this.populate();}
     for(const lamp of this.lamps)if(!lamp.done&&dist(lamp,p)<40){
       lamp.charge=Math.min(1,lamp.charge+dt/.88);
       if(lamp.charge>=1){
         lamp.done=true;this.emit('lamp',lamp.x,lamp.y);
         p.energy=Math.min(100,p.energy+13);
         if(!this.lamps.every(a=>a.done)){this.spawn(this.choose(acts[this.act].enemies));this.spawn(this.choose(acts[this.act].enemies));}
       }
     }
     if(this.lamps.every(m=>m.done)&&this.en.length===0)this.finish();
     return;
   }
   const waves=this.kind==='boss'?1:this.kind==='elite'?3:2;
   if(this.en.length===0){
     this.wait-=dt;
     if(this.wait<=0){if(this.wave>=waves){this.finish();return;}this.wave++;this.populate();this.wait=.85;}
   }
 }
}
