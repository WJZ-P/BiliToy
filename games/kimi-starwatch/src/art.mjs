import{W,H,acts,types}from './game.mjs';
const TAU=Math.PI*2;
const frame=document.createElement('canvas');frame.width=W;frame.height=H;
const f=frame.getContext('2d');
let cache='';
const load=file=>{const i=new Image();i.src=new URL('../assets/'+file,import.meta.url);return i;};
const hero=load('kimi.png'),arena=load('arena.jpg');
const monsters=Object.fromEntries(Object.keys(types).map(type=>[type,load(type+'.png')]));
export const assetsReady=()=>hero.complete&&hero.naturalWidth>0&&arena.naturalWidth>0&&Object.values(monsters).every(i=>i.complete&&i.naturalWidth>0);
const tw=[];for(let k=0;k<140;k++)tw.push([(Math.sin(k*15.7)*99%1+1)%1*1000,(Math.sin(k*8.4)*77%1+1)%1*620,k*.53]);
function star(c,x,y,r,col,p=4,angle=0){
 c.beginPath();for(let j=0;j<p*2;j++){const a=j*Math.PI/p-Math.PI/2+angle,k=j%2?.36:1;c.lineTo(x+Math.cos(a)*r*k,y+Math.sin(a)*r*k);}c.closePath();c.fillStyle=col;c.fill();
}
function oval(c,x,y,rx,ry,col){c.fillStyle=col;c.beginPath();c.ellipse(x,y,Math.max(.01,rx),Math.max(.01,ry),0,0,TAU);c.fill();}
function rr(c,x,y,w,h,r,col){c.fillStyle=col;c.beginPath();c.roundRect(x,y,w,h,r);c.fill();}
function ring(c,x,y,r,col,width=1){c.strokeStyle=col;c.lineWidth=width;c.beginPath();c.arc(x,y,Math.max(r,.1),0,TAU);c.stroke();}
function lamp(c,x,y,h,pink){
 const g=c.createRadialGradient(x,y-19,2,x,y-19,42);g.addColorStop(0,pink?'#ffa8d775':'#ffd78b77');g.addColorStop(1,'#ffd78b00');oval(c,x,y-19,42,42,g);
 oval(c,x,y+9,10,4,'#100e2366');rr(c,x-2,y-19,4,h,2,'#927288');rr(c,x-8,y-29,16,19,6,'#201731');
 rr(c,x-5,y-26,10,13,4,pink?'#f0a6ca':'#ffe4a3');star(c,x,y-20,4,'#fff4d9');
}
function stage(g){
 const key=g.seed+':'+g.room+':'+arena.naturalWidth;if(key===cache)return;cache=key;
 const col=acts[g.act]?.colors||acts[0].colors;
 const c=f;c.clearRect(0,0,W,H);
 const bg=c.createLinearGradient(0,0,0,H);bg.addColorStop(0,col[0]);bg.addColorStop(1,'#141327');c.fillStyle=bg;c.fillRect(0,0,W,H);
 c.save();c.beginPath();c.roundRect(32,66,W-64,H-133,25);c.clip();
 c.fillStyle=col[1];c.fillRect(32,66,W-64,H-133);
 const FLOOR=c.createRadialGradient(500,300,35,500,300,540);FLOOR.addColorStop(0,'#ac84ba19');FLOOR.addColorStop(1,'#0d091c8c');c.fillStyle=FLOOR;c.fillRect(0,0,W,H);
 for(let row=0;row<10;row++)for(let j=-1;j<15;j++){
   const x=j*76+((row%2)*38),y=72+row*50;
   rr(c,x,y,74,48,7,((row*17+j*13)&3)?'#ffffff08':'#e1b4ff13');
   if((row*11+j*7)%17===0)star(c,x+37,y+22,4+(j&1)*3,'#b99ad740');
 }
 if(arena.naturalWidth){
   c.globalAlpha=.63;
   c.drawImage(arena,0,g.act*300,624,300,32,66,936,487);
   c.globalAlpha=1;
   const veil=c.createLinearGradient(0,66,0,553);veil.addColorStop(0,'#17112970');veil.addColorStop(.39,'#110d231e');veil.addColorStop(1,'#140f2859');
   c.fillStyle=veil;c.fillRect(32,66,936,487);
 }
 c.restore();
 const trim='#e4b4eb28';c.strokeStyle=trim;c.lineWidth=2;c.beginPath();c.roundRect(32,66,W-64,H-133,25);c.stroke();
 c.setLineDash([3,8]);c.beginPath();c.roundRect(43,77,W-86,H-155,22);c.stroke();c.setLineDash([]);
 ring(c,500,318,96,'#f7cafa14',2);ring(c,500,318,83,'#f7cafa12');star(c,500,318,74,'#f0b9ed12');
 for(let j=0;j<8;j++){const x=83+j*119;star(c,x,574,j%2?5:8,'#ba92de69');star(c,x,50,j%2?4:7,'#ba92de54');}
 for(const [x,y]of[[59,91],[942,91],[59,530],[942,530],[146,563],[855,563]])lamp(c,x,y,34,g.act===2);
 for(const [x,y]of tw){if(x<42||x>959||y>548||y<73)star(c,x,y,1.6,'#ffdc9188');}
 for(const [idx,b]of(g.blocks||[]).entries()){
   const{x,y,w,h}=b;
   oval(c,x+4,y+h/2+9,w*.64,15,'#120f268c');
   rr(c,x-w/2,y-h/2,w,h+9,9,'#170f28');
   rr(c,x-w/2+2,y-h/2-9,w-4,h,9,col[2]);
   rr(c,x-w/2+6,y-h/2-7,w-12,12,6,'#e5bbed49');
   rr(c,x-w/2+9,y+h/2-10,w-18,4,2,'#22172c87');
   for(let a=0;a<3;a++)star(c,x+(a-1)*w*.23,y-6,a===1?11:5,idx%2?'#b8f1d798':'#f8c0eb92');
 }
}
export class Art{
 constructor(canvas){this.canvas=canvas;this.c=canvas.getContext('2d');this.parts=[];this.floats=[];this.shake=0;this.reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;}
 reset(){this.parts=[];this.floats=[];this.shake=0;}
 sparks(x,y,color,n,power){
   for(let i=0;i<n&&this.parts.length<260;i++){const a=Math.random()*TAU,v=(.34+.7*Math.random())*power,l=.18+Math.random()*.33;this.parts.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,h:1+Math.random()*5,l,max:l,color});}
 }
 event(e){
   const {type,x,y}=e;
   if(type==='impact'){this.sparks(x,y,e.source==='burst'?'#bdf3ff':'#ffe4bd',4,125);if(this.floats.length<22)this.floats.push({x,y:y-22,l:.50,label:e.amount,col:'#fff0d4'});}
   if(type==='pop')this.sparks(x,y,e.color||'#fbc6e9',16,168);
   if(type==='hurt'){this.shake=.21;this.sparks(x,y,'#ff719c',17,158);this.floats.push({x,y:y-48,l:.65,label:'−1',col:'#ff95b4'});}
   if(type==='burst'){this.shake=.24;this.sparks(x,y,'#ffde98',32,240);}
   if(type==='perfect'){this.sparks(x,y,'#a9f6f2',16,147);this.floats.push({x,y:y-54,l:.8,label:'完美闪避！',col:'#a9f6f2'});}
   if(type==='dash')this.sparks(x,y,'#d6b6fc',12,101);
   if(type==='trap')this.sparks(x,y,'#85e6cf',18,126);
   if(type==='lamp')this.sparks(x,y,'#ffe7a8',21,164);
   if(type==='clear'||type==='victory')this.sparks(x,y,'#ffe9ad',23,125);
 }
 update(dt){
   this.shake-=dt;
   for(const q of this.parts){q.l-=dt;q.x+=q.vx*dt;q.y+=q.vy*dt;q.vy+=90*dt;q.vx*=.965;}
   for(const q of this.floats){q.l-=dt;q.y-=32*dt;}
   this.parts=this.parts.filter(q=>q.l>0);this.floats=this.floats.filter(q=>q.l>0);
 }
 draw(g,at){
   const c=this.c,p=g.p;
   stage(g);c.save();c.fillStyle='#181224';c.fillRect(0,0,W,H);
   if(!this.reduced&&this.shake>0)c.translate(Math.sin(at*67)*this.shake*23,Math.cos(at*65)*this.shake*18);
   c.drawImage(frame,0,0);
   for(const [x,y,t]of tw){if(t%3<.26){c.globalAlpha=.25+(.5+.5*Math.sin(at*2.2+t))*.65;star(c,x,y,2.5,'#ffe5a9');}}
   c.globalAlpha=1;
   for(const m of g.lamps||[]){
     c.save();
     const glow=c.createRadialGradient(m.x,m.y,2,m.x,m.y,49);
     glow.addColorStop(0,m.done?'#fff1b2b3':'#ad8cf6aa');glow.addColorStop(1,'#b18af800');
     oval(c,m.x,m.y,48,48,glow);
     ring(c,m.x,m.y,39,m.done?'#ffe3ab':'#ccb8eb',1.6);
     if(!m.done){
       c.strokeStyle='#ffe3ab';c.lineWidth=4;c.beginPath();c.arc(m.x,m.y,40,-Math.PI/2,-Math.PI/2+TAU*Math.max(.016,m.charge));c.stroke();
     }
     star(c,m.x,m.y+Math.sin(at*3)*2,m.done?16:12,m.done?'#fff2ba':'#e3c5ff',5,at*.6);c.restore();
   }
   for(const b of g.bad){
     oval(c,b.x,b.y,b.r*1.5,b.r*1.5,b.color+'53');oval(c,b.x,b.y,b.r,b.r,'#ff82ae');oval(c,b.x-1.7,b.y-2.1,b.r*.53,b.r*.48,'#fff0a7');
   }
   for(const s of g.shots){
     c.beginPath();c.moveTo(s.x-s.vx*.034,s.y-s.vy*.034);c.lineTo(s.x,s.y);c.lineWidth=4;c.strokeStyle='#ffc39198';c.stroke();star(c,s.x,s.y,10,'#ffe1aa',5,at*5);star(c,s.x,s.y,5,'#fff9e5',5,at*5);
   }
   for(const t of g.traps||[]){
     oval(c,t.x,t.y,t.r,t.r,t.boom?'#bffaef6b':'#70dec541');ring(c,t.x,t.y,t.r,'#9dffe0',2);star(c,t.x,t.y,t.r*(.18+.72*(1-t.l/t.total)),'#96f0cda4',4,at);
   }
   for(const o of g.loot){oval(c,o.x,o.y,15,15,'#ff88c047');c.fillStyle='#ffd0e9';c.font='22px system-ui';c.textAlign='center';c.fillText('♥',o.x,o.y+6+Math.sin(at*5)*3);}
   for(const e of g.en){
     if(e.spawn>0){ring(c,e.x,e.y,26*(1-e.spawn)+3,e.color,2);continue;}
     if(e.warn>0&&e.mode!==2||e.warn>0&&e.type==='boss'){
       const len=e.type==='ram'?165:e.type==='boss'?235:130;
       if(e.type==='boss'&&e.mode===3&&g.act===1){for(const k of [-1,0,1])ring(c,Math.max(95,Math.min(905,e.markX+k*81)),Math.max(112,Math.min(503,e.markY+(k?42:0))),42,'#82e9bbba',2);}
       else if(e.type==='boss'&&(e.mode===1||e.mode===3))ring(c,e.x,e.y,65+(1-e.warn)*31,'#ff9bbbdb',4);
       else{
         c.save();c.translate(e.x,e.y);c.rotate(e.dir);c.fillStyle=e.type==='ram'?'#ff9c7869':'#ff8bb442';c.beginPath();c.moveTo(0,-4);c.lineTo(len,-(e.type==='boss'?54:13));c.lineTo(len,e.type==='boss'?54:13);c.lineTo(0,4);c.fill();c.restore();
       }
     }
   }
   for(const o of [...g.en.filter(e=>e.spawn<=0),p].sort((a,b)=>a.y-b.y)){
     if(o===p){
       oval(c,p.x,p.y+12,21,8,'#110c249c');ring(c,p.x,p.y+6,22,p.dash>0?'#aef0fc':'#f2c7f394',p.dash>0?3:1.5);
       c.save();c.translate(p.x,p.y+6);c.scale(-p.face,1);
       if(p.inv>0&&p.dash<=0&&Math.floor(at*19)%2)c.globalAlpha=.52;
       if(p.dash>0)c.rotate(p.face*-.19);
       if(hero.naturalWidth)c.drawImage(hero,-35,-72+Math.sin(at*(p.moving?21:4))*(p.moving?3.3:1.6),70,77);
       else oval(c,0,-15,22,28,'#fff0bb');
       c.restore();
       const n=g.up.ring||0;for(let k=0;k<n;k++){const a=g.time*2.7+k*TAU/n,x=p.x+Math.cos(a)*54,y=p.y+Math.sin(a)*54;ring(c,x,y,10,'#ffc1e282',2);star(c,x,y,8,'#ffe8ac',5,at*3);}
       const f=Math.max(0,p.dd);if(f){c.strokeStyle='#a8c7ffba';c.lineWidth=2.4;c.beginPath();c.arc(p.x,p.y+6,24,-Math.PI/2,-Math.PI/2+TAU*(1-Math.min(1,f/(1.62*Math.pow(.78,g.up.evade||0)))));c.stroke();}
     }else{
       const image=monsters[o.type],r=o.r,h=r*(o.type==='boss'?2.4:2.54);
       const shift=Math.sin(o.age*7+o.id)*2;
       oval(c,o.x,o.y+r*.31,r*.99,r*.36,'#100b2287');
       if(o.stun>0||o.cold>0)ring(c,o.x,o.y,r+6,'#a9e9fbd8',1.8);
       if(image.naturalWidth){
         if(o.flash>0)c.filter='brightness(1.65)';else if(o.type==='boss'&&g.act===1)c.filter='hue-rotate(125deg)';else if(o.type==='boss'&&g.act===2)c.filter='hue-rotate(316deg) saturate(1.3)';
         c.drawImage(image,o.x-h*.50,o.y-h*.82+shift,h,h);c.filter='none';
       }else{oval(c,o.x,o.y-r*.36,r,r*.91,o.flash>0?'#fff2d4':o.color);oval(c,o.x-r*.26,o.y-r*.44,r*.10,r*.14,'#362344');oval(c,o.x+r*.26,o.y-r*.44,r*.10,r*.14,'#362344');}
       if(o.hp<o.max&&o.type!=='boss'){
         rr(c,o.x-r*.70,o.y+r*.62,r*1.4,4,2,'#251733');rr(c,o.x-r*.70,o.y+r*.62,Math.max(.5,r*1.4*(o.hp/o.max)),4,2,o.color);
       }
     }
   }
   for(const x of g.effects){
     const a=x.l/x.max;
     c.globalAlpha=a*.86;
     if(x.type==='trail')star(c,x.x,x.y,14+a*10,'#c1b6ff',5,at*2);
     else {
       const color=x.type==='enemy'?'#ff8caf':x.type==='burst'?'#fff2ab':'#ffc7ea',r=x.r*(.32+.68*(1-a));
       ring(c,x.x,x.y,r,color,4+a*6);ring(c,x.x,x.y,r*.76,color,1+2*a);
       if(x.type==='burst')for(let n=0;n<14;n++){const th=TAU*n/14;star(c,x.x+Math.cos(th)*r,x.y+Math.sin(th)*r,9,color,4,at);}
     }
   }
   for(const q of this.parts){c.globalAlpha=q.l/q.max;star(c,q.x,q.y,q.h,q.color,4,at*3);}
   for(const s of this.floats){c.globalAlpha=Math.min(1,s.l*5);c.fillStyle=s.col;c.font='800 16px system-ui';c.textAlign='center';c.fillText(s.label,s.x,s.y);}
   c.globalAlpha=1;
   const boss=g.en.find(e=>e.type==='boss');
   if(boss&&g.state==='run'){
     rr(c,325,580,350,21,10,'#20152e');rr(c,329,584,342*boss.hp/boss.max,13,7,boss.phase?'#fd91b9':'#b380ce');c.font='bold 13px system-ui';c.textAlign='center';c.fillStyle='#fff3e7';c.fillText(acts[g.act].boss,500,595);
   }
   c.restore();
 }
}
