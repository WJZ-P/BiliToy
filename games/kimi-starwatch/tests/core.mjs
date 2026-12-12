import assert from 'node:assert/strict';
import {Game,emptyInput,catalog} from '../src/game.mjs';
const fixed=1/60;
const play=(g,sec,i={})=>{for(let j=0;j<sec*60;j++)g.step(fixed,{...emptyInput(),...i});};
const g=new Game(111);
assert.equal(g.state,'title');g.start();play(g,1.3);assert.equal(g.en.length,4);
const ox=g.p.x;play(g,.30,{x:1,auto:true});assert.ok(g.p.x>ox);
const p=g.p;
g.bad=[{x:p.x+20,y:p.y,vx:0,vy:0,r:7,l:1,color:'#ff8ab0'}];p.inv=0;
g.step(fixed,{...emptyInput(),x:-1,dodge:true});assert.ok(g.perfect===1&&p.hp===6&&p.dd>1);
p.energy=100;g.bad.push({x:p.x+30,y:p.y,vx:0,vy:0,r:7,l:1,color:'#fffaaa'});const q=g.spawn('jelly',p.x,p.y+77);q.spawn=0;
g.step(fixed,{...emptyInput(),burst:true});assert.equal(q.hp<0,true);assert.equal(g.bad.length,0);assert.ok(g.events.some(e=>e.type==='burst'));
const a=new Game(800), b=new Game(800);a.start();b.start();a.finish();b.finish();assert.deepEqual(a.offer,b.offer);
const selected=a.offer[0];assert.ok(selected in catalog);a.select(0);assert.equal(a.up[selected],1);assert.equal(a.state,'fork');
while(a.room<17){
 if(a.state==='fork')assert.ok(a.select(0));
 else if(a.state==='reward')assert.ok(a.select(0));
 else if(a.state==='run')a.finish();
}
a.finish();assert.equal(a.state,'won');assert.deepEqual(a.history.map((x,i)=>x==='boss'?i:-1).filter(i=>i>=0),[5,11,17]);
const bossTest=new Game(75);bossTest.room=10;bossTest.enter('road');const boss=bossTest.spawn('boss',500,150);boss.spawn=0;boss.cd=100;
bossTest.damage(boss,boss.hp*.6);bossTest.step(fixed,emptyInput());assert.equal(boss.phase,1);assert.ok(bossTest.en.length>=3);
boss.mode=3;boss.warn=.01;boss.markX=bossTest.p.x;boss.markY=bossTest.p.y;
bossTest.step(fixed,emptyInput());assert.equal(bossTest.traps.length,3);
bossTest.p.inv=-1;bossTest.p.energy=100;
bossTest.step(fixed,{...emptyInput(),burst:true});assert.equal(bossTest.traps.length,0);
const lost=new Game(42);lost.start();lost.p.hp=1;lost.p.inv=0;lost.hurt({x:0,y:0});assert.equal(lost.state,'lost');
console.log('Core: movement, dodge, burst, upgrades, deterministic branches, bosses, hazards, end states.');
const patrol=new Game(42);patrol.start();
const lootPriority=['comet','bloom','force','heart','tempo','pierce','ring','care','juice'];
for(let t=0;t<60*720&&!['won','lost'].includes(patrol.state);t++){
 if(patrol.state==='reward'||patrol.state==='fork'){
   const list=patrol.state==='reward'?patrol.offer:patrol.forks, picks=patrol.state==='reward'?lootPriority:['rest','road','elite','boss','lamp'];
   patrol.select(picks.map(v=>list.indexOf(v)).find(v=>v>=0)??0);
   continue;
 }
 const i=emptyInput(),p=patrol.p,e=patrol.nearest(),m=patrol.lamps.find(a=>!a.done);
 i.auto=true;i.burst=p.energy>=100&&!!e;
 let threat=Infinity;
 if(e){
   const a=Math.atan2(e.y-p.y,e.x-p.x),d=Math.hypot(e.y-p.y,e.x-p.x),side=t%1200<600?1.57:-1.57;
   threat=d;i.x=d<140?-Math.cos(a):Math.cos(a+side);i.y=d<140?-Math.sin(a):Math.sin(a+side);
   if(p.x<170)i.x++;if(p.x>830)i.x--;if(p.y<130)i.y++;if(p.y>487)i.y--;
   i.dodge=d<60||patrol.bad.some(b=>Math.hypot(b.x-p.x,b.y-p.y)<42);
 }
 if(m&&threat>65){
   let a=m.x-p.x,b=m.y-p.y;
   // Safe travel lanes around the two paired obstructions of the lamp room.
   if(p.x>229&&p.x<313&&p.y>190&&p.y<268&&m.x<280){a=0;b=150;}
   if(p.x>685&&p.x<781&&p.y>346&&p.y<456&&m.x>760){a=0;b=-150;}
   i.x=a;i.y=b;
 }
 patrol.step(fixed,i);
}
assert.equal(patrol.state,'won','seeded combat should clear every room without skipping progress');
assert.equal(patrol.history.filter(t=>t==='lamp').length,3);
assert.ok(patrol.kills>100);
console.log('Seed 42: actual 18-room combat including three lamp rooms, '+patrol.kills+' kills; '+patrol.time.toFixed(0)+' simulated active seconds (not a first-play estimate).');
