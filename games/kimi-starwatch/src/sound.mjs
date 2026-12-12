const pitch=n=>440*Math.pow(2,(n-69)/12);
const tune=[72,76,79,null,74,77,81,79,71,74,77,null,72,76,81,76,72,76,84,81,74,77,86,81,71,74,83,79,72,76,79,null];
const bass=[48,50,47,45,48,50,47,45];
export class Sound{
 constructor(muted){this.muted=muted;this.i=0;this.next=0;this.lastHit=-1;this.playing=false;}
 enable(){
   if(this.muted)return;
   try{if(!this.a){this.a=new(window.AudioContext||window.webkitAudioContext)();this.master=this.a.createGain();this.master.gain.value=.48;this.master.connect(this.a.destination);this.next=this.a.currentTime+.05;} if(this.a.state==='suspended')this.a.resume().catch(()=>{});}catch{}
 }
 mute(v){this.muted=v;if(this.master)this.master.gain.setTargetAtTime(v?0:.48,this.a.currentTime,.025);if(!v)this.enable();}
 tone(freq,at,duration,level,type='sine',end){
   if(!this.a||this.muted||!freq)return;
   const o=this.a.createOscillator(),g=this.a.createGain();o.type=type;o.frequency.setValueAtTime(freq,at);
   if(end)o.frequency.exponentialRampToValueAtTime(end,at+duration);
   g.gain.setValueAtTime(.0001,at);g.gain.exponentialRampToValueAtTime(level,at+.012);g.gain.exponentialRampToValueAtTime(.0001,at+duration);
   o.connect(g);g.connect(this.master);o.start(at);o.stop(at+duration+.016);
 }
 tick(active,act){
   if(!this.a||this.muted)return;
   const a=this.a.currentTime;
   if(!active){this.next=a+.09;return;}
   if(this.next<a-.1)this.next=a+.05;
   while(this.next<a+.18){
     const i=this.i++%32,n=tune[i],t=this.next,root=bass[Math.floor(i/4)];
     if(n){this.tone(pitch(n+act*2),t,.29,.095,'sine');this.tone(pitch(n+act*2),t+.10,.27,.026,'triangle');}
     if(i%4===0){this.tone(pitch(root+act*2),t,.64,.14,'sine');this.tone(pitch(root+7+act*2),t+.025,.79,.042,'triangle');this.tone(95,t,.13,.115,'sine',46);}
     if(i%4===2)this.tone(185,t,.09,.065,'triangle',104);
     this.next+=i%2?.18:.25;
   }
 }
 event(e){
   if(!this.a||this.muted)return;const s=this.a.currentTime+.002;
   if(e.type==='shot')this.tone(670,s,.10,.08,'triangle',410);
   if(e.type==='impact'&&s-this.lastHit>.059){this.lastHit=s;this.tone(310,s,.11,.14,'triangle',160);}
   if(e.type==='pop'){this.tone(760,s,.13,.12,'sine',520);this.tone(950,s+.04,.09,.08);}
   if(e.type==='hurt')this.tone(170,s,.31,.18,'triangle',73);
   if(e.type==='dash')this.tone(460,s,.14,.11,'sine',830);
   if(['clear','perfect','burst','pickup','victory','reward','phase','lamp'].includes(e.type)){
     const ns=e.type==='phase'?[51,50,55]:e.type==='burst'?[55,67,72,76,84]:[72,76,79,84];
     ns.forEach((x,i)=>this.tone(pitch(x),s+i*.053,.2+i*.046,.11,i?'sine':'triangle'));
   }
 }
}
