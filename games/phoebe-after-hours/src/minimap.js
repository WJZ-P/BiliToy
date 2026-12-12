import './minimap.css';

// The floor plan and all pins share the level's x/z coordinates; north is -Z.
const fmt = n => Number(n.toFixed(2));
const place = (x, y) => 'translate(' + fmt(x) + ' ' + fmt(y) + ')';
const pinShapes = {
  archive: '<path fill="none" stroke="currentColor" stroke-width="2.2" d="M-9-7H9V6H-9Z M-5 9H5"/><path d="M-3-4L5 0-3 4Z" fill="currentColor"/>',
  locker: '<path fill="none" stroke="currentColor" stroke-width="2.2" d="M-8-9H8V9H-8Z M-4-5H4 M-4-1H4 M3 3V6"/>',
  panel: '<path fill="currentColor" d="M2-10-7 1h6l-2 9L7-2H1z"/>',
  tank: '<path fill="none" stroke="currentColor" stroke-width="2.8" d="M-9-4q3-3 6 0t6 0t6 0M-9 3q3-3 6 0t6 0t6 0"/>',
  exit: '<path fill="none" stroke="currentColor" stroke-width="2.6" d="M0-8h-7V8h7M-2 0H9M4-5l5 5-5 5"/>',
  door:'<path d="M-8 8V-8H8V8M-5-4H5M-5 0H5M-5 4H5" stroke="currentColor" stroke-width="2.6" fill="none"/>',
  office:'<path d="M-8 0H8M0-8L8 0 0 8" stroke="currentColor" stroke-width="3" fill="none"/>',
  keeper:'<path d="M-8-3H8V8H-8ZM-4-3V-6a4 4 0 018 0v3" stroke="currentColor" stroke-width="2.6" fill="none"/>',
  pump:'<path d="M0-10C1-6 8 1 8 3A8 8 0 0 1-8 3C-8 0-1-6 0-10Z" fill="currentColor"/>',
  arcade:'<path d="M-7-8V5H7M1-1L7 5 1 11" stroke="currentColor" stroke-width="3" fill="none"/>',
  arenaApproach:'<path d="M0 9V-8M-8 0 0-8 8 0" stroke="currentColor" stroke-width="3" fill="none"/>',
  arena:'<path d="M-10-7-4-3 0-9 4-3 10-7 7 7H-7Z" fill="currentColor"/>',
  seal:'<path d="M-9-7H9V7H-9ZM-3 0 0 3 5-3" fill="none" stroke="currentColor" stroke-width="2.5"/>',
  supply: '<path d="M-7 0H7M0-7V7" stroke="currentColor" stroke-width="4.5"/>'
};
const names = {
  archive:'值班录像',locker:'寄存柜区',panel:'西侧配电箱',tank:'东侧展缸',exit:'南门出口',
  office:'失物招领北门',door:'货运闸门',keeper:'余晖补给站',pump:'北侧泵房',
  arcade:'游艺回廊',arenaApproach:'剧场检票口',arena:'潮汐剧场',seal:'离场凭证'
};
const tasks = {
  archive:'调取值班录像',locker:'寻找半张小票',panel:'恢复西侧供电',tank:'用钥匙打开东侧展缸',
  exit:'检查南门出口',office:'穿过失物招领北门',door:'检查货运闸门',keeper:'询问值班商人',
  pump:'恢复泵房联动装置',arcade:'穿过游艺回廊',arenaApproach:'进入潮汐剧场',arena:'击败闭店播报员',seal:'拾取离场凭证'
};
// A reverse flood is built only when the objective or a shutter changes.
// It draws a walking route (not a line through scenery); minimap and full
// map read the same collision state as the player. Red gates have no edge.
function createRoute(level, X, Y) {
  const {bounds:b,colliders,floorPlan}=level;
  const cell=.4, nx=Math.ceil((b.maxX-b.minX)/cell)+1, nz=Math.ceil((b.maxZ-b.minZ)/cell)+1;
  const size=nx*nz, pass=new Uint8Array(size),next=new Int32Array(size),queue=new Int32Array(size);
  const px=i=>b.minX+(i%nx)*cell,pz=i=>b.minZ+Math.floor(i/nx)*cell;
  const clear=(x,z)=>floorPlan.some(f=>x>=f.minX&&x<=f.maxX&&z>=f.minZ&&z<=f.maxZ)
    &&!colliders.some(w=>w.active!==false&&x>w.minX-.31&&x<w.maxX+.31&&z>w.minZ-.31&&z<w.maxZ+.31);
  let revision='',goal=-1,last=-1;
  function nearest(x,z){
    const i=Math.round((x-b.minX)/cell),j=Math.round((z-b.minZ)/cell),index=i+j*nx;
    if(pass[index])return index;
    let d=Infinity,found=-1;
    for(let v=j-2;v<=j+2;v++)for(let u=i-2;u<=i+2;u++){
      const k=u+v*nx;if(!pass[k])continue;
      const r=(px(k)-x)**2+(pz(k)-z)**2;
      if(r<d){found=k;d=r}
    }
    return found;
  }
  return (x,z,target,gateVersion)=>{
    if(revision!==gateVersion){
      for(let i=0;i<size;i++)pass[i]=clear(px(i),pz(i))?1:0;
      revision=gateVersion;goal=last=-1;
    }
    const start=nearest(x,z),end=nearest(...target);
    if(start===last&&end===goal)return null;
    last=start;
    if(end!==goal){
      goal=end;next.fill(-1);
      if(end>=0){
        let tail=1;queue[0]=end;next[end]=end;
        for(let front=0;front<tail;front++){
          const i=queue[front];
          for(const d of [-nx,-1,1,nx]){
            const j=i+d;if(!pass[j]||next[j]!==-1)continue;
            next[j]=i;queue[tail++]=j;
          }
        }
      }
    }
    if(start<0||end<0||next[start]<0)return '';
    const points=[];let previous=0;
    for(let i=start;i!==end;i=next[i]){
      const step=next[i]-i;
      if(step!==previous)points.push(X(px(i))+','+Y(pz(i)));
      previous=step;
    }
    points.push(X(px(end))+','+Y(pz(end)));
    return points.join(' ');
  };
}

export function createMinimap(level, onClose) {
  const { colliders, markers:m, floorPlan, routes } = level;
  const loX=Math.min(...colliders.map(c=>c.minX)), hiX=Math.max(...colliders.map(c=>c.maxX));
  const loZ=Math.min(...colliders.map(c=>c.minZ)), hiZ=Math.max(...colliders.map(c=>c.maxZ));
  const w=860,k=(w-46)/Math.max(hiX-loX,hiZ-loZ),midX=(hiX+loX)/2,midZ=(hiZ+loZ)/2;
  const h=Math.ceil(k*(hiZ-loZ)+50);
  const X=x=>fmt(w/2+(x-midX)*k), Y=z=>fmt(h/2+(z-midZ)*k);
  const xy=([x,z])=>place(X(x),Y(z));
  const route=createRoute(level,X,Y);
  const rect=r=>'x="'+X(r.minX)+'" y="'+Y(r.minZ)+'" width="'+fmt((r.maxX-r.minX)*k)+'" height="'+fmt((r.maxZ-r.minZ)*k)+'"';
  const footprint=floorPlan.map(r=>'<rect '+rect(r)+'/>').join('');
  const shades=floorPlan.map(r=>'<rect '+rect(r)+' fill="'+r.tint+'" opacity=".43"/>').join('');
  const labels=floorPlan.filter(r=>r.label).map(r=>'<text x="'+X(r.label[0])+'" y="'+Y(r.label[1])+'">'+r.name+'</text>').join('');
  const walls=colliders.map(r=>'<rect '+rect(r)+(r.gate?' data-gate="'+r.gate+'"':'')+'/>').join('');
  const branches=routes.map(r=>'<polyline '+(r.gate?'data-link="'+r.gate+'" ':'')+
    'stroke="'+r.color+'" points="'+r.points.map(([x,z])=>X(x)+','+Y(z)).join(' ')+'"/>').join('');
  const rings=[.82,.9,1.16].map(r=>'<circle r="'+fmt(k*r)+'"/>').join('');
  const pins=[...Object.keys(names).map(key=>({key,pos:m[key]})),
    ...m.supplies.map((pos,i)=>({key:'supply',i,pos}))];
  const pinMarkup=pins.map(({pos,key})=>
    '<g transform="'+xy(pos)+'" class="wm-pin" data-kind="'+key+'"><g class="wm-icon">'+
    '<circle r="15" class="wm-badge"/>'+pinShapes[key]+'</g></g>').join('');
  const el = document.createElement('section');
  el.id='ah-map';el.hidden=true;el.dataset.mode='hidden';
  el.innerHTML=`
    <div class="wm-shell">
      <div class="wm-head"><span><b>1F</b> 白鲸百货</span><span class="wm-north">N ↑</span></div>
      <div class="wm-layout">
        <div class="wm-paper">
          <svg id="ah-map-plan" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="白鲸百货一层，北向朝上">
            <defs>
              <clipPath id="wm-footprint">${footprint}</clipPath>
              <pattern id="wm-grid" width="${fmt(k)}" height="${fmt(k)}" patternUnits="userSpaceOnUse" x="${X(0)}" y="${Y(0)}">
                <path d="M${fmt(k)} 0 H0 V${fmt(k)}" stroke="#9fe5e7" stroke-opacity=".13" stroke-width="1.4" fill="none"/>
              </pattern>
              <pattern id="wm-stripe" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(38)">
                <rect width="8" height="8" fill="#345064"/><path stroke="#668599" stroke-width="2.2" opacity=".7" d="M0 0V8"/>
              </pattern>
              <linearGradient id="wm-floor" x2=".85" y2="1"><stop stop-color="#183447"/><stop offset="1" stop-color="#0e1c2c"/></linearGradient>
              <linearGradient id="wm-view" x2="0" y2="1"><stop stop-color="#88fff6" stop-opacity=".03"/><stop offset="1" stop-color="#88fff6" stop-opacity=".42"/></linearGradient>
            </defs>
            <g clip-path="url(#wm-footprint)">
              <rect width="${w}" height="${h}" fill="url(#wm-floor)"/>
              ${shades}
              <rect width="${w}" height="${h}" fill="url(#wm-grid)"/>
            </g>
            <g class="wm-inlays" fill="none">
              <path d="M${X(-1.5)} ${Y(6.75)}V${Y(-5.86)} M${X(1.5)} ${Y(6.75)}V${Y(-5.86)}" stroke="#bd996a" stroke-opacity=".3" stroke-width="1.5"/>
              <g stroke-dasharray="5 5" stroke-width="2" stroke-opacity=".56">${branches}</g>
              <circle cx="${X(21)}" cy="${Y(2)}" r="${fmt(4.96*k)}" stroke="#c1abef" stroke-width="1.8" stroke-opacity=".45"/>
              <g transform="${xy(m.exit)}" stroke="#9edfd8" stroke-width="1" stroke-opacity=".4">${rings}</g>
            </g>
            <g class="wm-solid" fill="url(#wm-stripe)" stroke="#91afbd" stroke-width="1.5">${walls}</g>
            <g class="wm-plan-labels" text-anchor="middle" fill="#dcebec" font-size="15" letter-spacing="2">
              ${labels}
              <text x="${X(0)}" y="${Y(6.68)}">南门</text>
            </g>
            <polyline class="wm-route" fill="none" stroke="#ffd57b" stroke-width="3.25" stroke-dasharray="4 6" stroke-linecap="round" stroke-linejoin="round"/>
            <g class="wm-locations">${pinMarkup}</g>
            <g class="wm-target" fill="none" stroke="#ffdb8e" stroke-width="3.5">
              <path d="M-7-17V-23H7V-17 M17-7H23V7H17 M7 17V23H-7V17 M-17 7H-23V-7H-17"/>
            </g>
            <g class="wm-bearing" fill="#ffe4a5" stroke="#4b3c24" stroke-width="2" stroke-linejoin="round"><path d="M15 0L-10 12L-4 0L-10-12Z"/></g>
            <g id="ah-map-player">
              <path class="wm-cone" d="M0 0L-43-66 Q0-91 43-66Z" fill="url(#wm-view)"/>
              <g class="wm-icon">
                <circle r="15" fill="#022232" stroke="#6de5df" stroke-width="1.7"/>
                <path d="M0-13L10 9L0 5L-10 9Z" fill="#9ffff1" stroke="#b1fff8" stroke-width="1.8" stroke-linejoin="round"/>
              </g>
            </g>
          </svg>
        </div>
        <aside class="wm-side">
          <div class="wm-overline">AQUARIUM HALL&nbsp; / &nbsp;01</div>
          <h2>水族展厅</h2>
          <div class="wm-mission">
            <span>当前目标</span>
            <strong class="wm-goal"></strong>
            <div class="wm-distance"></div>
          </div>
          <div class="wm-key">
            <div><i class="wm-self">▲</i>你的位置 <small>箭头为朝向</small></div>
            <div><i class="wm-gold">◇</i>当前目标 <small>金线为路线</small></div>
            <div><i class="wm-loot">✚</i>已发现补给 <small class="wm-stock"></small></div>
          </div>
          <div class="wm-status"></div>
        </aside>
      </div>
      <div class="wm-foot">
        <span><kbd>M</kbd> <span class="wm-inline">展开地图</span><span class="wm-wide">或 Esc 返回</span></span>
        <span class="wm-current"></span>
        <button id="ah-map-close" type="button">返回游戏 <b>↗</b></button>
      </div>
    </div>`;
  document.body.append(el);
  const $=selector=>el.querySelector(selector);
  const contents=Array.from(el.querySelectorAll('.wm-pin')), player=$('#ah-map-player');
  const goal=$('.wm-goal'),dist=$('.wm-distance'),stock=$('.wm-stock'),status=$('.wm-status');
  const target=$('.wm-target'),current=$('.wm-current'),close=$('#ah-map-close');
  close.addEventListener('click',()=>{if(el.dataset.mode==='full')onClose?.()});
  const region=$('.wm-side h2'), badge=$('.wm-overline');
  const plan=$('#ah-map-plan'),walk=$('.wm-route'),bearing=$('.wm-bearing');
  const barriers=Object.entries(level.gates).map(([name,gate])=>[
    gate.wall,$('[data-gate="'+name+'"]'),$('[data-link="'+name+'"]')
  ]);
  // Do not discover a supply through a locked gate or from the other side
  // of the room wall, even if its marker is within the discovery radius.
  function unobstructed(x,z,[tx,tz],distance) {
    const count=Math.ceil(distance/.16);
    for(let i=1;i<count;i++){
      const u=x+(tx-x)*i/count,v=z+(tz-z)*i/count;
      if(colliders.some(w=>w.active!==false&&w.maxY>1.15&&u>w.minX&&u<w.maxX&&v>w.minZ&&v<w.maxZ))return false;
    }
    return true;
  }
  const seen=new Set();
  const set=(node,str)=>{if(node.textContent!==str)node.textContent=str};
  const attr=(node,key,str)=>{if(node.getAttribute(key)!==str)node.setAttribute(key,str)};
  const clamp=(v,min,max)=>Math.max(min,Math.min(v,max));
  function reset(){
    seen.clear();
    el.hidden=true;el.dataset.mode='hidden';delete el.dataset.objective;
  }
  function update({visible=true,expanded=false,x,z,yaw=0,power=false,rescued=false,supplies=[],objective,
    archive=false,key:hasKey=false,doorSeen=false,pumpKey=false,gateOpen=false,bossDead=false,seal=false}={}){
    if(!visible||!Number.isFinite(x)||!Number.isFinite(z)){
      if(!el.hidden){el.hidden=true;el.dataset.mode='hidden'}
      return;
    }
    const view=expanded?'full':'mini';
    if(el.dataset.mode!==view){
      el.dataset.mode=view;el.hidden=false;
      el.setAttribute('aria-label',expanded?'楼层地图':'小地图');
      el.setAttribute('role',expanded?'dialog':'img');
      if(expanded){el.setAttribute('aria-modal','true');close.focus({preventScroll:true})}
      else el.removeAttribute('aria-modal');
    }
    const key=Object.hasOwn(names,objective)?objective:rescued?'exit':!power?'panel':hasKey?'tank':archive?'locker':'archive';
    const range=([a,b])=>Math.hypot(x-a,z-b);
    if(el.dataset.objective!==key){
      el.dataset.objective=key;current.textContent=names[key];
      target.setAttribute('transform',xy(m[key]));
    }
    set(goal,key==='exit'&&seal?'带大肥鱼撤离':key==='door'&&pumpKey?'开启货运闸门':tasks[key]);
    const tr=place(X(x),Y(z))+' rotate('+fmt(-yaw*180/Math.PI)+')';
    attr(player,'transform',tr);
    let gates='';
    for(const [wall,node,link] of barriers){
      const open=wall.active===false;
      gates+=open?'1':'0';
      if(node.dataset.open!==(open?'yes':'no')){
        node.dataset.open=open?'yes':'no';
        if(link)attr(link,'visibility',open?'visible':'hidden');
      }
    }
    const path=route(x,z,m[key],gates);
    if(path!==null)attr(walk,'points',path);
    attr(walk,'visibility',key==='arena'&&level.gates.arena.wall.active?'hidden':'visible');
    // In the HUD, zoom into the neighbourhood. A rim arrow points off-screen;
    // opening M always restores the complete floor plan and both return paths.
    const width=expanded?w:438,height=expanded?h:292;
    const vx=clamp(Math.round(X(x)-width*.5),0,w-width),vy=clamp(Math.round(Y(z)-height*.5),0,h-height);
    attr(plan,'viewBox',vx+' '+vy+' '+width+' '+height);
    const dx=X(m[key][0])-X(x),dy=Y(m[key][1])-Y(z);
    const edgeX=(dx>=0?vx+width-19:vx+19)-X(x),edgeY=(dy>=0?vy+height-19:vy+19)-Y(z);
    const ratio=Math.min(dx?edgeX/dx:Infinity,dy?edgeY/dy:Infinity);
    const off=!expanded&&ratio<1;
    attr(bearing,'visibility',off?'visible':'hidden');
    if(off)attr(bearing,'transform',place(X(x)+dx*ratio,Y(z)+dy*ratio)+' rotate('+fmt(Math.atan2(dy,dx)*180/Math.PI)+')');
    let available=0,picked=0;
    for(let j=0;j<pins.length;j++){
      const pin=pins[j],node=contents[j],d=range(pin.pos);
      if(d<4.6&&!seen.has(j)&&unobstructed(x,z,pin.pos,d))seen.add(j);
      const active=pin.key===key;
      const used=pin.key==='panel'&&power||pin.key==='tank'&&rescued||
        pin.key==='archive'&&archive||pin.key==='locker'&&hasKey||
        pin.key==='pump'&&pumpKey||pin.key==='door'&&gateOpen||pin.key==='arena'&&bossDead;
      let show=active||used||pin.key==='exit'||pin.key==='door'&&doorSeen||seen.has(j);
      if(pin.key==='office'||pin.key==='arcade'||pin.key==='arenaApproach')show=active;
      if(pin.key==='seal')show=active||bossDead&&!seal;
      if(pin.key==='supply'){
        if(supplies[pin.i]===false){show=false;picked++}
        else if(show)available++;
      }
      const state=!show?'off':active?'goal':used?'done':'known';
      if(node.dataset.state!==state)node.dataset.state=state;
      const overlap=d<(expanded ? .95 : 1.62);
      if(node.classList.contains('wm-near')!==overlap)node.classList.toggle('wm-near',overlap);
    }
    if(!expanded)return;
    const index=floorPlan.findIndex(r=>x>=r.minX&&x<=r.maxX&&z>=r.minZ&&z<=r.maxZ);
    const room=floorPlan[Math.max(0,index)];
    set(region,room.name);set(badge,room.tag+'  /  1F');
    set(dist,names[key]+' · 直线 '+range(m[key]).toFixed(1)+' m');
    set(stock,available?'剩余 '+available:picked===m.supplies.length?'全部拾取':picked?'已拾取 '+picked:'暂未发现');
    set(status,seal?'南门通行许可已取得':bossDead?'闭店广播已停止':level.gates.arena.wall.active?'剧场已封闭':gateOpen?'货运闸门已开启':pumpKey?'泵房捷径已开启':doorSeen?'货运闸门待解锁':rescued?'已救出大肥鱼':!power?'展区断电':hasKey?'已取得展缸钥匙':archive?'已找到原片':'供电正常');
  }
  return {update,reset,destroy(){el.remove()}};
}
