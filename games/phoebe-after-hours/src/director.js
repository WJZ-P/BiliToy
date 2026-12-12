// Chapter 1 · encounter schedule and puzzle model. Everything here runs
// locally, only during play. No account, clock or network is consulted.
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));

export function makeRandom(seed=42){
  let n=Number(seed)>>>0;
  return ()=>{
    n=(Math.imul(n,1664525)+1013904223)>>>0;
    return n/4294967296;
  };
}

// Changes to pressure affect future decisions, not a foe's current HP,
// a committed wind-up, or the position of anything already on screen.
export function difficultyFor({hp=100,ammo=36,struggle=0,streak=0,pressure}={}){
  const health=clamp((hp-20)/70,0,1), supply=clamp(ammo/22,0,1);
  const urgent=hp<=28||ammo<=3;
  // A clean streak on the last few charges isn't a reason to crank things up.
  // The target drops immediately; existing movement still eases into it.
  const target=clamp(.16+.21*health+.15*supply+.04*Math.min(5,streak)-.08*struggle,.08,urgent?.28:.78);
  const q=clamp(pressure??target,.08,.78);
  return {
    pressure:q,target,urgent,
    cap:urgent||q<.34?2:q<.64?3:4,
    speed:.82+.33*q,damage:.75+.43*q,
    windup:1.18-.34*q,interval:3.6-2.75*q,
    respite:3.6-2*q+(urgent?1.8:0),
    bonus:urgent||q<.31?4:q<.43?2:0
  };
}
export function rollParasite(rng,{headshot=false,pressure=.5}={}){
  const chance=clamp(.09+.28*pressure,.09,.32)*(headshot?.22:1);
  return rng()<chance;
}

export const WAVES=Object.freeze({
  entry:['lurcher','stalker'],
  detour:['crawler','shell','bellows'],
  return:['heavy','sprinter','twitcher'],
  arcade:['screamer','mimic','shell','stalker'],
  exit:['twitcher','crawler','lurcher']
});

export function createDirector(seed,markers){
  const random=makeRandom(seed),queued=[],events=new Set(),seen=new Set();
  let struggle=0,streak=0,streakTime=0,rest=0,interval=0,defeated=0,parasites=0;
  let difficulty=difficultyFor();
  function cue(stage){
    if(events.has(stage))return;
    events.add(stage);
    // Never let an obsolete room's tickets starve the return encounter.
    // Keep the spacing from a very recent spawn, even across a doorway.
    queued.length=0;
    const places=markers.encounters?.[stage]||[];
    const roster=WAVES[stage]||[];
    places.forEach((at,i)=>{
      if(roster[i])queued.push({stage,at,variant:roster[i],ambush:false});
    });
  }
  function advance(dt,{hp,ammo,safe}){
    struggle=Math.max(0,struggle-dt/22);
    rest=Math.max(0,rest-dt);interval=Math.max(0,interval-dt);
    if(streak>0&&(streakTime-=dt)<=0)streak=0;
    // A blocked corner is a missed opportunity, not a delayed ambush to
    // be sprung minutes later when the player backtracks past it.
    for(let i=queued.length-1;i>=0;i--){
      if(queued[i].ambush&&(queued[i].ttl-=dt)<=0)queued.splice(i,1);
    }
    const stats={hp,ammo,struggle,streak};
    const target=difficultyFor(stats).target;
    // Ease off faster than we turn up pressure. Safety rooms never ratchet it up.
    const prior=difficulty.pressure;
    const next=target>prior&&safe?prior:prior+(target-prior)*(1-Math.exp(-dt*(target<prior?.75:.13)));
    const wasUrgent=difficulty.urgent;
    difficulty=difficultyFor({...stats,pressure:next});
    // harm() notifies us just before subtracting health. Honor the longer
    // critical-health respite on the very hit that crossed the threshold.
    if(!wasUrgent&&difficulty.urgent&&rest>0)rest=Math.max(rest,difficulty.respite);
    return difficulty;
  }
  function trigger(point,gateOpen,pumpKey){
    (markers.ambushes||[]).forEach((ambush,i)=>{
      const key='corner'+i;
      if(events.has(key)||!(i===0?pumpKey&&!gateOpen:gateOpen))return;
      if(Math.hypot(point.x-ambush.trigger[0],point.z-ambush.trigger[1])>1.72)return;
      events.add(key);
      // Priority, not permission to bypass the spacing of the last arrival.
      queued.unshift({stage:key,at:ambush.spawn,variant:['stalker','mimic','sprinter'][i%3],ambush:true,ttl:4});
    });
  }
  function candidate(count,permitted){
    if(rest>0||interval>0||count>=difficulty.cap)return null;
    const index=queued.findIndex(permitted);
    if(index<0)return null;
    const ticket=queued.splice(index,1)[0];
    interval=difficulty.interval;
    return ticket;
  }
  function hurt(){
    struggle=Math.min(6,struggle+1.3);streak=0;
    rest=Math.max(rest,difficulty.respite);
  }
  function stalled(){struggle=Math.min(6,struggle+.7);rest=Math.max(rest,1.4);}
  function defeat(){
    defeated++;streak=Math.min(5,streak+1);streakTime=15;
  }
  function announce(variant){
    seen.add(variant);
    if(variant==='parasite')parasites++;
  }
  function hatch(headshot){
    // Consume the same seeded roll even when mercy applies; don't shift
    // every subsequent outcome in a replay. Active hatches are untouched.
    const rolled=rollParasite(random,{headshot,pressure:difficulty.pressure});
    return rolled&&!difficulty.urgent&&rest<=0;
  }
  function snapshot(){
    return {events:[...events],seen:[...seen],queued:queued.length,defeated,parasites,rest,streak,struggle};
  }
  return {cue,advance,trigger,candidate,hurt,stalled,defeat,announce,hatch,snapshot,
    get difficulty(){return difficulty;}};
}

// Each turn moves the two linked dials by one notch, wrapping at 5.
// There is exactly one solution mod 5; order does not matter.
const circuit=[[0,1],[1,2],[0,2]];
const pumpRounds=[
  {title:'排空积水',start:[0,0,0],target:[2,1,1]},
  {title:'恢复水压',start:[1,3,0],target:[3,2,4]}
];
export function solvePump({values,target}){
  const d=values.map((v,i)=>(target[i]-v+5)%5);
  const a=((d[0]+d[1]-d[2]+5)*3)%5;
  const counts=[a,(d[1]-a+5)%5,(d[0]-a+5)%5];
  return counts.flatMap((n,i)=>Array(n).fill(i+1));
}
export function createPump(){
  let round=1,moves=0,values=[...pumpRounds[0].start],feedback='';
  const snapshot=()=>{
    const r=pumpRounds[round-1];
    return {round,moves,values:[...values],target:[...r.target],title:r.title,feedback};
  };
  function act(key){
    const r=pumpRounds[round-1];
    if(/^[123]$/.test(key)){
      for(const n of circuit[Number(key)-1])values[n]=(values[n]+1)%5;
      moves++;feedback='';
    }else if(key==='reset'){
      moves=0;values=[...r.start];feedback='本轮读数已复位。';
    }else if(key==='hint'){
      const next=solvePump(snapshot())[0];
      feedback=next?'余晖的便条：下一步试试阀门 '+next+'。':'三只表都对上了。试着送电。';
    }else if(key==='check'){
      if(!values.every((v,i)=>v===r.target[i])){
        feedback='压力不稳。让三只表的读数都对上金色刻度。';
        return 'mismatch';
      }
      if(round===pumpRounds.length)return 'complete';
      round++;moves=0;values=[...pumpRounds[round-1].start];
      feedback='积水退了。再把回路的水压升上去。';
      return 'next';
    }
    return 'changed';
  }
  return {snapshot,act};
}

// This small self-contained desk uses the same circuit for pointer and
// keyboard input. No reaction timer: players can read it at their own pace.
export function createPumpDesk(send){
  const box=document.createElement('section');
  box.id='ah-pump';box.hidden=true;box.setAttribute('role','dialog');
  box.setAttribute('aria-modal','true');box.setAttribute('aria-labelledby','pump-title');
  box.innerHTML=`
    <style>
      #ah-pump[hidden]{display:none}
      #ah-pump{position:fixed;inset:0;z-index:28;display:grid;place-items:center;overflow:auto;padding:3vh 4vw;box-sizing:border-box;color:#e0efee;font:500 clamp(13px,1.18vw,19px)/1.5 "Microsoft YaHei UI",sans-serif;background:radial-gradient(ellipse at 52% 22%,#184854b8,#030b16ed 79%);backdrop-filter:blur(6px)}
      #ah-pump *{box-sizing:border-box}
      #ah-pump article{width:min(47em,90vw);padding:clamp(16px,3.5vw,52px);background:linear-gradient(125deg,#122733,#081820 75%);border:1px solid #538083;border-top:4px solid #88eadd;box-shadow:0 2em 7em #02081599,inset 0 0 2em #46828a21}
      #ah-pump h2{font:900 2em/1.3 STSong,SimSun,serif;margin:.22em 0;color:#ffedbb}
      #ah-pump header,#ah-pump footer,#ah-pump .gauge-set{display:flex;align-items:center;gap:.65em}
      #ah-pump header{justify-content:space-between;font:700 .85em Consolas,monospace;letter-spacing:.14em;color:#8ee7dc}
      #ah-pump .gauge-set{justify-content:space-evenly;margin:1.3em 0}
      #ah-pump .gauge{width:min(19vw,9em,18vh);aspect-ratio:1;position:relative;display:grid;place-items:center;border-radius:50%;background:radial-gradient(circle,#0a1920 58%,transparent 59%),repeating-conic-gradient(from -1deg,#78aab093 0 2deg,#1c353e 3deg 12deg);border:.26em solid #416372;outline:2px solid #08171d;box-shadow:inset 0 0 .8em #030c14}
      #ah-pump .gauge>em{position:absolute;inset:1%;border-radius:50%;background:conic-gradient(from -3deg,#ffd675 0deg 6deg,transparent 6deg);transform:rotate(var(--target))}
      #ah-pump .gauge>i{font:900 clamp(22px,4.8vh,44px)/1.1 Consolas,monospace;z-index:1;color:#edf2eb;text-align:center}
      #ah-pump .gauge>i small{display:block;font:700 clamp(11px,1.55vh,16px)/1 Consolas,monospace;color:#ffd675}
      #ah-pump .gauge[data-ok="true"]{border-color:#82e0d0;box-shadow:0 0 1.25em #67f3eb38}
      #ah-pump .gauge[data-ok="true"] i{color:#7cf1d7}
      #ah-pump .gauge:before{content:"";position:absolute;inset:14%;background:conic-gradient(from -5deg,#91eee0 0deg 10deg,transparent 10deg);transform:rotate(var(--value));mask:radial-gradient(transparent 52%,#000 53%)}
      #ah-pump .valves{display:grid;grid-template-columns:repeat(3,1fr);gap:.7em}
      #ah-pump button{cursor:pointer;font:inherit;padding:.58em .7em;color:#e2f6ef;background:#163642;border:1px solid #4d7379}
      #ah-pump button:focus-visible,#ah-pump button:hover{outline:2px solid #ffe8a7;outline-offset:2px;background:#255061}
      #ah-pump button[data-pump="check"]{background:#ffdc8b;color:#10232d;font-weight:800;margin-left:auto}
      #ah-pump footer{flex-wrap:wrap}#ah-pump footer button{font-size:.9em}
      #ah-pump output{display:block;margin:1em 0;color:#92e5da;min-height:1.5em}
      @media(max-height:520px){#ah-pump article{padding:1em 1.3em}#ah-pump .gauge-set,#ah-pump output{margin:.65em 0}#ah-pump h2{font-size:1.55em}}
    </style>
    <article>
      <header><span>WHALE / 03　水泵控制室</span><span id="pump-round"></span></header>
      <h2 id="pump-title"></h2>
      <div>每个阀门同时推动两只表，读数从 4 回到 0。让三只表都对上金色目标。</div>
      <div class="gauge-set">${['A','B','C'].map(k=>`<div class="gauge"><em></em><i><b>0</b><small>${k}</small></i></div>`).join('')}</div>
      <div class="valves">${['A + B','B + C','A + C'].map((v,i)=>`<button type="button" data-pump="${i+1}">[${i+1}]　${v}</button>`).join('')}</div>
      <output aria-live="polite"></output>
      <footer>
        <button type="button" data-pump="back">离开 Esc</button>
        <button type="button" data-pump="reset">复位 R</button>
        <button type="button" data-pump="hint">看便条 H</button>
        <button type="button" data-pump="check">送电 E</button>
      </footer>
    </article>`;
  document.body.append(box);
  const buttons=[...box.querySelectorAll('button')];
  box.addEventListener('click',e=>{
    const action=e.target.closest('[data-pump]')?.dataset.pump;
    if(action&&!box.hidden)send(action);
  });
  box.addEventListener('keydown',e=>{
    if(e.key!=='Tab')return;
    e.preventDefault();
    const n=buttons.length,next=buttons.indexOf(document.activeElement)+(e.shiftKey?-1:1);
    buttons[(next+n)%n].focus();
  });
  function show(data){
    const opening=box.hidden;box.hidden=false;
    box.querySelector('#pump-round').textContent='0'+data.round+' / 02';
    box.querySelector('#pump-title').textContent=data.title;
    box.querySelectorAll('.gauge').forEach((g,i)=>{
      const v=data.values[i],t=data.target[i],name='ABC'[i];
      g.dataset.ok=String(v===t);
      g.style.setProperty('--target',t*72+'deg');g.style.setProperty('--value',v*72+'deg');
      g.querySelector('b').textContent=v;
      g.querySelector('small').textContent=name+' / '+t;
      g.setAttribute('aria-label',name+' 表，当前 '+v+'，目标 '+t);
    });
    box.querySelector('output').textContent=data.feedback||'已调整 '+data.moves+' 次。读数正确时，表圈会亮起。';
    if(opening)buttons[0].focus({preventScroll:true});
  }
  return {show,hide(){box.hidden=true;}};
}
