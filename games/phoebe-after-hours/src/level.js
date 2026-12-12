import * as T from 'three';

// White Whale department store, after closing. World units are metres; north = -Z.
export function createLevel(scene) {
  const markers = {
    spawn:[0,5], exit:[0,5], panel:[-5,-1], tank:[5,-3],
    // The two counterfoils share pickup IDs with their supplies. The player
    // never has to carry a third item, or sacrifice a slot to finish the story.
    supplies:[[-4,3],[4,1],[-12.9,-9.55],[5.86,-12.48],[11.88,-12.15],[17.8,10.18],[25.85,3.75]],
    supplyTypes:['light','tide','medkit','flash','bubble','light','tide'],
    enemies:[[4,-3],[-4,-5]],
    archive:[-9.25,-4.35], locker:[-12.04,-1.8],
    lockers:[[-13,-3.9],[-13,-1.8],[-13,.3]], // shell / whale / star
    door:[6.3,1], office:[-11.8,-4.8], keeper:[-9,-10], pump:[-3,-11],
    arcade:[11,8], gift:[8.65,1.95], lampPhoto:[12.5,9.33], lampDesk:[23.68,9.18], arenaApproach:[21,5.5], arena:[21,2], arenaSpawn:[21,-.65], seal:[21,0],
    safeBounds:{minX:-14,maxX:-7,minZ:-14,maxZ:-6.16},
    encounters:{
      entry:[[4,-3],[-4,-5]],
      detour:[[.9,4.2],[-3.8,.12],[-11.8,-3.9]],
      return:[[-4.65,-4.9],[2,-.3],[4.8,3.75]],
      arcade:[[12.55,-.9],[12.5,6.2],[17.4,9.1],[23.5,9.95]],
      arena:[[16.8,-1.5],[25.4,-1.5],[17.4,5.75],[24.6,5.75]],
      exit:[[12.44,9.85],[9.6,.2],[1,2.6]]
    },
    // Each sleeper starts behind opaque scenery, not on the revealed approach.
    ambushes:[
      {trigger:[-5.8,-8.85],spawn:[-5.45,-12.76]},
      {trigger:[9.15,1],spawn:[8.45,5.2]},
      {trigger:[11.2,7.6],spawn:[16.1,10.1]}
    ]
  };
  markers.key=markers.pump;
  const floorPlan=[
    {minX:-7,maxX:7,minZ:-7,maxZ:7,name:'水族展厅',tag:'AQUARIUM HALL',tint:'#154763',label:[0,-5.48]},
    {minX:-14,maxX:-7,minZ:-6,maxZ:2,name:'失物招领',tag:'LOST + FOUND',tint:'#743c3e',label:[-10.55,1.03]},
    {minX:-14,maxX:-7,minZ:-14,maxZ:-6,name:'余晖补给站',tag:'AFTERGLOW',tint:'#567947',label:[-10.48,-13.12]},
    {minX:-7,maxX:1.6,minZ:-14,maxZ:-7,name:'北侧泵房',tag:'PUMP STATION',tint:'#356951',label:[-2.97,-13.21]},
    {minX:7,maxX:14,minZ:-2.5,maxZ:11,name:'游艺回廊',tag:'PENNY ARCADE',tint:'#753555',label:[11.35,-1.67]},
    {minX:14,maxX:24.6,minZ:7.5,maxZ:11,name:'剧场检票口',tag:'BOX OFFICE',tint:'#753555'},
    {minX:15,maxX:27,minZ:-4,maxZ:7.5,name:'潮汐剧场',tag:'TIDE THEATRE',tint:'#524f85',label:[21,-3.12]},
    {minX:1.6,maxX:7,minZ:-14,maxZ:-7,name:'饼干房',tag:'BAKERY',tint:'#966443',label:[3.87,-13.22]},
    {minX:7,maxX:14,minZ:-14,maxZ:-2.5,name:'打包间',tag:'DISPATCH',tint:'#416077',label:[9.48,-13.16]}
  ];
  const bounds={minX:-14,maxX:27,minZ:-14,maxZ:11};
  // Painted guidance doubles as map data. No path crosses a sealed shutter.
  const routes=[
    {color:'#f1c788',points:[[0,1],[-5,1],[-5,-1]]},
    {color:'#75dce6',points:[[0,1],[5,1],[5,-3]]},
    {color:'#ffbf83',points:[[-7,-.9],[-9.25,-.9],markers.archive]},
    {color:'#98e7ac',points:[[-11.8,-4.8],[-11.8,-8.85],[-3,-8.85],markers.pump]},
    {color:'#a3efd0',gate:'pump',points:[[-5,-8.85],[-5,-4.3]]},
    {color:'#ffa9c9',gate:'door',points:[[6.3,1],[11,1],[11,8.1],[21,8.1],[21,7.6]]},
    {color:'#cab7ff',gate:'arena',points:[[21,7.6],[21,5.5],[21,2]]},
    {color:'#ffdb95',points:[[-3,-10.3],[5.86,-10.3],markers.supplies[3]]},
    {color:'#ffdb95',points:[[10,1],[10,-4.7],[11.88,-4.7],markers.supplies[4]]},
    {color:'#92dec9',gate:'dispatch',points:[[5.86,-10.3],[11.88,-10.3]]}
  ];
  const colliders = [];
  const stage = new T.Group();
  stage.name = '白鲸百货 / Aquarium Hall';
  scene.add(stage);
  scene.background = new T.Color(0x101927);
  scene.fog = new T.FogExp2(0x122237, .043);
  let seed = 62351;
  const rand = () => (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  const cube = new T.BoxGeometry(1,1,1);
  const blocks = [[],[]], transform = new T.Object3D();
  const solid = (x,z,w,d,maxY=5.4) => {
    const wall={minX:x-w/2,maxX:x+w/2,minZ:z-d/2,maxZ:z+d/2,minY:0,maxY};
    colliders.push(wall); return wall;
  };
  // Static scenery is batched into two draw calls (painted and neon).
  function box(x,y,z,w,h,d,color,lit=0,angle=0) {
    transform.position.set(x,y,z); transform.rotation.set(0,angle,0);
    transform.scale.set(w,h,d); transform.updateMatrix();
    blocks[lit].push([transform.matrix.clone(),color]);
  }
  function mesh(parent,geo,mat,x,y,z,w=1,h=1,d=1) {
    const o=new T.Mesh(geo,mat);
    o.position.set(x,y,z); o.scale.set(w,h,d); parent.add(o); return o;
  }
  const neon=(color)=>new T.MeshBasicMaterial({color,toneMapped:false});
  const paint=(color)=>new T.MeshLambertMaterial({color,flatShading:true});
  const q = new T.PlaneGeometry(1,1);
  function canvas(w,h,fn) {
    const c=document.createElement('canvas'); c.width=w;c.height=h;
    const g=c.getContext('2d'); fn(g,w,h);
    const map=new T.CanvasTexture(c); map.colorSpace=T.SRGBColorSpace;
    map.magFilter=T.NearestFilter; map.minFilter=T.LinearMipmapLinearFilter;
    map.anisotropy=4; return map;
  }
  function art(map,x,y,z,w,h,angle=0,transparent=false) {
    const obj=mesh(stage,q,new T.MeshBasicMaterial({map,transparent,depthWrite:!transparent,toneMapped:false}),x,y,z,w,h);
    obj.rotation.y=angle; return obj;
  }
  function text(g,s,x,y,size,c,align='center') {
    g.textAlign=align; g.textBaseline='middle';
    g.font='900 '+size+'px "Microsoft YaHei", "PingFang SC", system-ui, sans-serif';
    g.fillStyle=c; g.fillText(s,x,y);
  }
  function paintSign(g,W,H,title,small,color,bg) {
    g.fillStyle=bg;g.fillRect(0,0,W,H);g.fillStyle=color;
    g.fillRect(5,5,3,H-10);g.fillRect(W-8,5,3,H-10);
    const size=Math.min(H*(small?.53:.65),395/Math.max(1,[...title].length*.9));
    text(g,title,W/2,H*(small?.37:.5),Math.round(size),color);
    if(small)text(g,small,W/2,H*.78,Math.min(21,Math.round(H*.2)),color);
  }
  function sign(title,small,x,y,z,w,h,color='#8df5ed',angle=0,bg='#14273a') {
    const H=Math.max(64,Math.round(448*h/w));
    const tex=canvas(448,H,(g,W,H)=>paintSign(g,W,H,title,small,color,bg));
    return art(tex,x,y,z,w,h,angle);
  }
  const deep=0x13253a, metal=0x34495a, rail=0x577b85, gold=0xc19968, navy=0x1c3449;
  const blue=0x6fe6ee, warm=0xffb956, white=0xb7ffff, rose=0xff6e71;
  let powered=false, rescued=false, time=0;

  // Painted reflection pools and rippled grout: baked into one floor texture.
  const floor=canvas(1024,1024,(g,W,H)=>{
    g.fillStyle='#0b1929';g.fillRect(0,0,W,H);
    const unit=W/14;
    for(let z=0;z<14;z++)for(let x=0;x<14;x++) {
      const a=x*unit,b=z*unit;
      g.fillStyle=['#243748','#233645','#233846','#293c4f'][Math.floor(rand()*4)];
      g.fillRect(a+1,b+1,unit-2,unit-2);
      g.fillStyle='#3a4b56';g.fillRect(a+2,b+2,unit-3,1);
      if(rand()>.78) {
        g.strokeStyle='#132539';g.beginPath();g.moveTo(a+unit*.43,b);
        g.lineTo(a+unit*.35,b+22);g.lineTo(a+unit*.64,b+43);g.stroke();
      }
    }
    const loc=v=>(v+7)*unit;
    const path=(x,z,X,Z,c,dash)=>{
      g.setLineDash(dash);g.strokeStyle=c;g.lineWidth=3;g.beginPath();
      g.moveTo(loc(x),loc(z));g.lineTo(loc(X),loc(Z));g.stroke();
    };
    for(const s of [-1,1]) {
      path(1.5*s,6.85,1.5*s,-5.86,'#946e4a',[]);
      path(1.58*s,6.85,1.58*s,-5.86,'#846b55',[]);
    }
    path(0,1,-5,1,'#d79956',[10,7]);path(0,1,5,1,'#4596ac',[10,7]);
    path(-5,1,-5,-1,'#d79956',[10,7]);path(5,1,5,-3,'#4596ac',[10,7]);
    g.setLineDash([]);
    for(let r of [.82,.9,1.16]){g.strokeStyle='#8498a1';g.lineWidth=2;g.beginPath();g.arc(loc(0),loc(5),r*unit,0,7);g.stroke()}
    text(g,'EXIT',loc(0),loc(5),30,'#d4d5b9');
    for(const [x,z,r,c] of [[5,-3.9,3,'54,211,255'],[-5,-1.8,2.3,'250,133,62'],[0,-5.6,4,'16,176,241'],[-5,4,2,'214,92,99'],[0,6.8,2.3,'79,162,183']]){
      const X=loc(x),Z=loc(z);
      const grad=g.createRadialGradient(X,Z,1,X,Z,unit*r);
      grad.addColorStop(0,'rgba('+c+',.42)');grad.addColorStop(1,'rgba('+c+',0)');
      g.fillStyle=grad;g.fillRect(0,0,W,H);
      for(let i=0;i<340;i++){
        const t=rand();g.fillStyle='rgba('+c+','+(.28*rand()*(1-t))+')';
        g.fillRect(X+(rand()-.5)*unit*r*(1-t*.5),Z+t*r*unit*1.5,rand()*30+3,1+rand()*3);
      }
    }
    for(let i=0;i<6000;i++){
      g.fillStyle=rand()<.6?'#070f1c22':'#a7d2df13';g.fillRect(rand()*W,rand()*H,rand()*5,1);
    }
  });
  const paving = art(floor,0,0,0,14.5,14.5); paving.rotation.x=-Math.PI/2;
  for(let s of [-1,1]){
    // The service shortcut and arcade occupy real openings in the old walls.
    const spans=s>0?[[-7.15,7.15]]:[[-7.15,-6.15],[-3.85,7.15]];
    for(const [a,b] of spans){
      const x=(a+b)/2;
      partition(x,7.15*s,b-a,.3,deep);
      for(const [h,t,c] of [[.18,.34,metal],[.385,.035,gold],[3.93,.25,metal],[4.12,.055,rail]]){
        box(x,h,s*6.96,b-a,t,.11,c);
      }
    }
    if(s>0)for(const [a,b] of [[-7.3,-.35],[2.35,7.3]]){
      const z=(a+b)/2;
      partition(7.15,z,.3,b-a,deep);
      for(const [h,t,c] of [[.18,.34,metal],[.385,.035,gold],[3.93,.25,metal],[4.12,.055,rail]]){
        box(6.96,h,z,.11,t,b-a,c);
      }
    }
    // Panelled side walls, display shutters and pilasters.
    for(const z of s<0?[5.25]:[-5.25,5.25]){
      box(s*6.955,2,z,.11,3,3.26,navy);
      for(let n=0;n<11;n++)box(s*6.88,.62+n*.24,z,.04,.028,3.24,metal);
      box(s*6.87,3.67,z,.08,.09,2.42,(z>0&&s<0)?rose:blue,1);
    }
    for(let z of s<0?[-6.72,3.5,6.72]:[-6.72,-3.5,3.5,6.72]){
      box(s*6.78,2.45,z,.42,4.9,.35,metal);
      box(s*6.55,2.42,z,.07,4.8,.19,navy);
      box(s*6.50,2.85,z,.03,.8,.075,gold);
      solid(s*6.79,z,.48,.39,4.9);
    }
  }
  box(0,5.35,0,14.3,.25,14.3,0x0f1b2b);
  for(let x of [-4.4,-2.15,2.15,4.4]){
    box(x,4.95,0,.15,.22,14,metal);box(x+.22,4.99,0,.06,.11,14,rail);
  }
  for(let z of [-6,-3,0,3,6]){
    box(0,4.72,z,14,.28,.22,metal);
    for(let x of [-3.8,0,3.8]){
      box(x,4.5,z,1.65,.16,.42,deep);
      box(x,4.4,z,1.43,.052,.23,(x===0||z===-3)?0x98c3cf:0x304453,1);
    }
  }

  // Tall painted kelp forest, custom silhouette of the mall's beluga mascot.
  function aquarium(isHero){
    return canvas(isHero?576:320,256,(g,W,H)=>{
      const grad=g.createLinearGradient(0,0,0,H);
      grad.addColorStop(0,'#539fa9');grad.addColorStop(.13,'#146481');grad.addColorStop(.67,'#10385e');grad.addColorStop(1,'#0a1936');
      g.fillStyle=grad; g.fillRect(0,0,W,H);
      for(let i=0;i<23;i++){
        const x=rand()*W;g.fillStyle='rgba(151,251,255,'+(.015+rand()*.06)+')';
        g.beginPath();g.moveTo(x,0);g.lineTo(x+rand()*38+8,0);
        g.lineTo(x+rand()*125-160,H);g.lineTo(x-158,H);g.fill();
      }
      for(let i=0;i<600;i++){
        g.fillStyle='rgba(177,255,247,'+rand()*.65+')';
        g.fillRect(rand()*W,rand()**2*32,rand()*23,1+rand()*2);
      }
      for(let n=0;n<90;n++){
        const base=rand()*W,tall=rand()**3*(base<W*.28||base>W*.8?150:55)+8;
        const hue=['#123255','#0a2546','#165266','#0c1e36'][n%4];
        g.strokeStyle=hue; g.lineWidth=rand()*3+1;g.beginPath();
        for(let k=0;k<=10;k++){
          const x=base+Math.sin(k*.55+n)*6, y=H-tall*k/10;
          if(!k)g.moveTo(x,y); else g.lineTo(x,y);
          if(k%2===0){g.lineTo(x+((k%4)?-8:8),y-9);g.lineTo(x,y)}
        }g.stroke();
      }
      for(let i=0;i<25;i++){
        const x=rand()*W,y=45+rand()*172,s=2+rand()*4;
        g.fillStyle=rand()<.4?'#5a9ea7':'#082b4b';
        g.beginPath();g.ellipse(x,y,s*1.4,s*.65,0,0,7);g.fill();
        g.beginPath();g.moveTo(x+s,y);g.lineTo(x+s*2,y-s*.85);g.lineTo(x+2*s,y+s*.85);g.fill();
      }
      if(isHero){
        g.save(); g.translate(W*.5,117); g.rotate(-.13);
        g.fillStyle='#92c9d0';g.beginPath();
        g.moveTo(-103,-20);g.bezierCurveTo(-125,-11,-123,16,-93,27);
        g.bezierCurveTo(-33,51,47,4,93,9);g.quadraticCurveTo(119,27,140,9);
        g.quadraticCurveTo(121,7,109,-4);g.quadraticCurveTo(124,-9,131,-29);
        g.quadraticCurveTo(108,-26,91,-10);g.bezierCurveTo(24,-8,-54,-83,-103,-20);g.fill();
        g.fillStyle='#537f9d';g.beginPath();g.moveTo(-115,8);g.bezierCurveTo(-99,27,-43,21,-12,13);
        g.lineTo(14,9);g.quadraticCurveTo(-20,28,-13,55);g.quadraticCurveTo(-36,50,-44,30);
        g.quadraticCurveTo(-92,42,-115,8);g.fill();
        g.fillStyle='#143353';g.beginPath();g.arc(-83,-5,5,0,7);g.fill();
        g.fillStyle='#dffff7';g.fillRect(-85,-7,3,3);g.restore();
      }
      for(let i=0;i<110;i++){
        g.strokeStyle='rgba(141,235,255,'+rand()*.5+')';g.lineWidth=1;
        g.beginPath();g.arc(rand()*W,rand()*H,rand()*2.6,0,7);g.stroke();
      }
      for(let y=0;y<H;y+=4){g.fillStyle='#00102212';g.fillRect(0,y,W,1)}
    });
  }
  box(0,2.38,-6.72,7.04,4.76,.52,metal);solid(0,-6.72,7.04,.6,4.76);
  art(aquarium(true),0,2.12,-6.44,6.72,3.25);
  for(let x of [-3.38,-1.75,1.75,3.38]){
    box(x,2.13,-6.39,.088,3.39,.13,navy);box(x-.045,2.13,-6.31,.014,3.35,.02,rail);
  }
  box(0,.49,-6.38,6.82,.047,.1,blue,1);
  sign('白 鲸 百 货','WHITE  WHALE    /    DEPARTMENT  STORE',0,4.15,-6.423,4.5,.73);
  box(5.23,1.73,-6.88,3.08,3.4,.16,navy);
  for(let k=0;k<17;k++)box(5.23,.25+k*.18,-6.76,2.86,.138,.035,metal);
  sign('展区二层','NO ENTRY',5.18,3.54,-6.74,2.7,.6,'#dcb783');
  box(5.22,1,-6.73,2.21,.087,.07,rose,1);

  // Central emergency shutter acts as both spawn landmark and return objective.
  box(0,1.81,6.89,3.95,3.62,.2,navy);solid(0,6.91,4,.3,3.62);
  const shutter = new T.Group();stage.add(shutter);
  const slats=canvas(256,256,(g,W,H)=>{
    g.fillStyle='#34455b';g.fillRect(0,0,W,H);
    for(let i=0;i<256;i+=12){g.fillStyle='#162635';g.fillRect(0,i,W,3);g.fillStyle='#6c8490';g.fillRect(0,i+3,W,1)}
    for(let x=-32;x<260;x+=28){g.fillStyle='#c09054';g.beginPath();g.moveTo(x,233);g.lineTo(x+14,233);g.lineTo(x+26,250);g.lineTo(x+12,250);g.fill()}
  });
  const gateArt=art(slats,0,1.64,6.68,3.53,3.19,Math.PI);
  shutter.add(gateArt);
  sign('安全出口','EXIT   /   01',0,3.7,6.65,3.3,.66,'#abffdf',Math.PI,'#164c49');
  const doorMat=neon(rose);
  for(let s of [-1,1]){
    box(s*1.92,1.74,6.68,.24,3.48,.24,metal);
    mesh(stage,cube,doorMat,s*1.92,1.69,6.53,.066,3.08,.038);
    for(let n=0;n<4;n++){
      const x=s*(2.57+n*1.12);
      box(x,1.73,6.91,1.06,3.32,.19,metal);
      box(x,2.07,6.79,.92,2.27,.035,navy);
      box(x,1.22,6.74,.48,.047,.041,gold);
    }
  }

  // West wing: fuse desk, old rotary selector, animated clue reveal.
  box(-5,.73,-2.16,2.4,1.46,.6,metal);solid(-5,-2.16,2.4,.65,2.32);
  box(-5,.8,-1.83,2.2,1.25,.07,deep);
  box(-5,1.54,-2.15,2.56,.16,.75,gold);
  box(-5,1.948,-2.18,2.29,.735,.37,navy);
  sign('供电控制','01   /   SERVICE',-5,1.964,-1.97,2.10,.586,'#ffc57f');
  const clue=sign('← 失物招领','LOST AND FOUND',-5,1.959,-1.939,2.1,.588,'#c5fcf3',0,'#18464e');
  clue.visible=false;
  for(let i=0;i<3;i++){
    const x=-5.65+i*.65;
    box(x,.83,-1.765,.31,.76,.08,metal);
    box(x,.81,-1.714,.15,.56,.05,0x0b1521);
    box(x,.66,-1.61,.27,.20,.21,warm,1);
    box(x,1.28,-1.705,.195,.057,.068,rose,1);
  }
  sign('←  供电站','POWER  /  01',-4.19,3.22,.03,2.85,.71,'#ffe0a0');
  for(let x of [-5.4,-2.98]) box(x,4.03,0,.032,1.01,.032,rail);
  for(let s of [-1,1]){
    sign(s<0?'员工区':'水  族  馆',s<0?'SERVICE  ｜  01':'AQUARIUM   02',s*6.79,2.2,s<0?1.8:-1.78,2.4,.7,s<0?'#ffd197':'#aefbf6',s<0?Math.PI/2:-Math.PI/2);
  }

  // West annex: lost-and-found office. Both entrances are real passages:
  // the broad service threshold and the narrower path behind the fuse desk.
  const plum=0x473240, brick=0x8a554c, ink=0x261d30, brass=0x977651;
  const copper=0xffa879, ivory=0xffe1ad;
  function partition(x,z,w,d,color=plum) {
    box(x,2.7,z,w,5.4,d,color);solid(x,z,w,d);
  }
  for(const [a,b] of [[-7.3,-5.35],[-3.65,-2.35],[.5,7.3]]){
    const len=b-a,z=(a+b)/2;
    partition(-7.15,z,.3,len,deep);
    for(const [h,t,c] of [[.18,.34,metal],[.385,.035,gold],[3.93,.25,metal]]){
      box(-6.96,h,z,.11,t,len,c);
    }
    for(let j=0;j<10;j++)box(-6.92,.55+j*.26,z,.05,.016,len-.08,metal);
    box(-7.34,.84,z,.08,1.68,len,plum);
  }
  for(const [a,b] of [[-5.35,-3.65],[-2.35,.5]]){
    const z=(a+b)/2,w=b-a;
    box(-7.15,4.28,z,.32,2.24,w,deep);
    box(-7.15,3.13,z,.38,.09,w,brass);
    box(-7.15,3.055,z,.39,.048,w,copper,1);
    for(const edge of [a-.04,b+.04]){
      box(-7.12,1.56,edge,.45,3.12,.11,brass);
      box(-6.865,1.55,edge,.054,2.97,.035,copper,1);
    }
    for(let j=0;j<Math.floor(w/.22);j++)box(-7.14,.016,a+.12+j*.22,.46,.012,.10,brass,0,.22);
    sign('返回展厅','AQUARIUM',-7.36,3.54,z,w-.07,.51,'#a6f7ed',-Math.PI/2);
  }
  sign('失物招领','LOST + FOUND',-6.93,3.58,-.92,2.7,.66,'#ffdfab',Math.PI/2,'#5c3432');
  sign('值班室','STAFF',-6.93,3.55,-4.5,1.65,.56,'#ffcf86',Math.PI/2,'#5c3432');
  partition(-14.15,-2,.30,8.5);
  partition(-13.64,-6.15,1.18,.30);
  partition(-8.925,-6.15,3.85,.30);
  partition(-10.55,2.15,7.5,.30);
  box(-10.6,4.1,-2,7.1,.17,8.3,ink);
  const officeFloor=canvas(448,512,(g,W,H)=>{
    g.fillStyle='#261f2a';g.fillRect(0,0,W,H);
    for(let row=0;row<16;row++)for(let col=0;col<14;col++){
      g.fillStyle=(row+col)%2?'#443346':'#543f47';
      g.fillRect(col*32+1,row*32+1,31,31);
      g.fillStyle='#997f683f';g.fillRect(col*32+1,row*32+1,31,1);
    }
    for(const [x,y,r,c] of [[276,63,155,'#48e4d5'],[49,272,210,'#eea55b'],[440,329,164,'#fc695c']]){
      const halo=g.createRadialGradient(x,y,0,x,y,r);halo.addColorStop(0,c+'70');halo.addColorStop(1,c+'00');
      g.fillStyle=halo;g.fillRect(0,0,W,H);
    }
    g.strokeStyle='#e8b36e';g.lineWidth=2;g.setLineDash([7,7]);
    g.beginPath();g.moveTo(448,326);g.lineTo(304,326);g.lineTo(304,107);g.stroke();
    g.lineWidth=1;g.setLineDash([]);g.strokeStyle='#cbc7c679';
    for(let i=0;i<12;i++){g.strokeRect(24+i*35,478,14,5)}
    g.fillStyle='#2e202988';g.fillRect(112,195,126,143);
    g.strokeStyle='#e4a56ba6';g.strokeRect(116,199,118,135);g.strokeRect(119,202,112,129);
    text(g,'L + F',175,267,28,'#eed7b2aa');
  });
  const linoleum=art(officeFloor,-10.5,.003,-2,7,8);linoleum.rotation.x=-Math.PI/2;
  const annexLight=new T.PointLight(0xff9865,2.1,7,1.8);
  annexLight.position.set(-11.8,2.65,-1.7);stage.add(annexLight);
  for(const z of [-4.65,-1.94,.3]){
    box(-10.6,3.98,z,6.7,.12,.15,metal);
    box(-10.65,3.845,z,2.4,.18,.53,ink);
    box(-10.65,3.735,z,2.22,.06,.34,ivory,1);
  }
  for(const [x,z,w] of [[-8.98,-5.97,3.56],[-10.6,1.97,6.8]]){
    box(x,1.0,z,w,1.96,.08,brick);
    box(x,1.96,z,w,.08,.09,brass);
    for(let i=0;i<Math.floor(w/.46);i++)box(x-w/2+.23+.46*i,1,z+(z<0 ? .05:-.05),.045,1.93,.035,plum);
  }
  // A convex glass recording station, with a moving line of phosphor.
  const ax=markers.archive[0],az=-5.5;
  solid(ax,az,2.9,.86,2.34);
  box(ax,.41,az,2.9,.82,.86,plum);box(ax,.835,az,2.94,.12,.95,brass);
  for(const x of [ax-1.05,ax-.35,ax+.35,ax+1.05]){
    box(x,.47,az+.44,.64,.56,.046,brick);
    box(x,.62,az+.48,.21,.045,.05,brass);
  }
  box(ax,1.61,az,2.59,1.45,.76,ink);
  box(ax,1.61,az+.385,2.47,1.35,.055,rail);
  box(ax,1.61,az+.42,2.35,1.23,.05,deep);
  const archiveLamp=neon(0x6d5056);
  mesh(stage,cube,archiveLamp,ax+1.11,.97,az+.44,.08,.04,.03);
  const cctv=canvas(448,216,(g,W,H)=>{
    g.fillStyle='#112732';g.fillRect(0,0,W,H);
    g.fillStyle='#2f6161';g.fillRect(13,8,422,200);
    g.fillStyle='#102a34';g.fillRect(18,13,412,190);
    for(let j=0;j<3;j++){
      const px=j*130+39;
      g.fillStyle='#365c63';g.fillRect(px,50,110,102);
      g.fillStyle='#24474d';g.fillRect(px+4,54,102,94);
      g.fillStyle='#467273';g.fillRect(px+4,117,102,31);
      g.fillStyle='#152e3b';g.fillRect(px+5,70,39,44);g.fillRect(px+58,58,43,31);
      g.fillStyle='#8ebfb1';g.beginPath();g.arc(px+59,91,10,0,7);g.fill();g.fillRect(px+49,101,20,28);
      g.fillStyle='#bceee1';g.fillRect(px+29,106,25,4);g.fillRect(px+25,103,7,8);
      for(let n=0;n<10;n++)g.fillRect(px+3+n*11,j?84:90,5,j?3:1);
      text(g,['21:16','21:17','21:18'][j],px+55,174,19,'#a2eee3');
    }
    text(g,'●  REC    /    CAM  03',37,29,15,'#ffb279','left');
    text(g,'REPLAY',407,29,15,'#a2eee3','right');
    g.fillStyle='#01091844';for(let y=0;y<H;y+=3)g.fillRect(0,y,W,1);
  });
  const archiveMonitor=art(cctv,ax,1.60,-5.048,2.27,1.13);
  const scanBar=mesh(stage,cube,neon(0x79cec1),ax,1.6,-5.041,2.24,.009,.005);
  sign('值班录像','SECURITY   /   CAM 03',ax,2.77,-5.47,2.74,.60,'#ffdfb9',0,'#5c3432');
  // Three illustrated box fronts. The motif, not a side or a door number,
  // is the clue. Keep the pictograms legible at an oblique shoulder angle.
  const side=Math.PI/2, lockerLEDs=[];
  const ticketFace=(index)=>canvas(224,224,(g,W,H)=>{
    const fill=['#ffced1','#c9f5ec','#ffe0a5'][index];
    g.fillStyle=['#542e44','#1c414e','#60402e'][index];g.fillRect(0,0,W,H);
    g.lineWidth=3;g.strokeStyle=fill;g.strokeRect(7,7,W-14,H-14);
    g.save();g.translate(112,93);g.fillStyle=fill;g.strokeStyle=fill;
    if(index===0){
      g.lineWidth=16;g.lineCap='round';
      for(let i=-3;i<=3;i++){
        g.beginPath();g.moveTo(i*6,37);
        g.lineTo(Math.sin(i*.37)*70,9-Math.cos(i*.37)*68);g.stroke();
      }
      g.fillRect(-22,42,44,6);
    }else if(index===1){
      g.beginPath();g.moveTo(-73,-6);
      g.bezierCurveTo(-66,-55,-8,-49,20,-18);g.quadraticCurveTo(40,12,55,-6);
      g.quadraticCurveTo(56,-30,81,-30);g.quadraticCurveTo(82,-10,72,-1);
      g.quadraticCurveTo(84,0,87,20);g.quadraticCurveTo(68,24,57,13);
      g.bezierCurveTo(15,51,-85,45,-73,-6);g.fill();
      g.fillStyle='#1c414e';g.beginPath();g.arc(-52,-8,5,0,7);g.fill();
      g.fillRect(-70,10,21,3);g.fillStyle='#78b9b7';g.beginPath();
      g.moveTo(-26,6);g.lineTo(6,12);g.lineTo(11,44);g.closePath();g.fill();
      for(const [x,y,r] of [[-34,-55,5],[-19,-63,4]]){g.beginPath();g.arc(x,y,r,0,7);g.stroke()}
    }else{
      g.lineJoin='round';g.lineWidth=12;g.beginPath();
      for(let j=0;j<10;j++){
        const angle=j*Math.PI/5-.45*Math.PI,r=j%2?27:63;
        g.lineTo(Math.cos(angle)*r,Math.sin(angle)*r);
      }
      g.closePath();g.fill();g.stroke();
      g.fillStyle='#996241';for(let j=0;j<5;j++){
        const angle=j*Math.PI*2/5-.45*Math.PI;
        g.beginPath();g.arc(24*Math.cos(angle),24*Math.sin(angle),4,0,7);g.fill();
      }
    }
    g.restore();text(g,['贝 壳 柜','白 鲸 柜','海 星 柜'][index],112,183,27,fill);
  });
  for(let i=0;i<markers.lockers.length;i++){
    const z=markers.lockers[i][1],front=-13.47;
    box(-13.74,1.35,z,.52,2.7,1.86,ink);solid(-13.74,z,.56,1.86,2.7);
    box(front,1.38,z,.04,2.48,1.71,[0x825067,0x396376,0x8f654a][i]);
    for(const edge of [-.795,.795])box(front+.02,1.41,z+edge,.035,2.4,.048,brass);
    for(let n=0;n<3;n++)box(front+.03,.28+n*.087,z,.064,.034,1.02,ink);
    art(ticketFace(i),front+.046,1.69,z,1.32,1.32,side);
    box(front+.045,.799,z,.07,.26,1.20,ink);
    box(front+.075,.77,z,.052,.025,.91,brass);
    for(const zz of [z-.41,z+.41])box(front+.12,.66,zz,.16,.05,.04,brass);
    box(front+.19,.66,z,.05,.05,.86,brass);
    lockerLEDs.push(mesh(stage,cube,neon(0x8b464d),front+.054,2.48,z,.08,.058,1.13));
  }
  sign('失 物 招 领','LOST + FOUND  /  B-01',-13.69,3.16,-1.8,4.31,.66,'#ffefc3',side,'#54313e');
  const receipt=art(canvas(92,115,(g,w,h)=>{
    g.fillStyle='#e8cbb1';g.fillRect(0,0,w,h);
    text(g,'21:16',46,18,16,'#492b34');
    for(let i=0;i<6;i++){g.fillStyle='#755d60';g.fillRect(9,34+i*7,i%3?54:72,2)}
    text(g,'已领取',46,92,18,'#993143');
  }),-13.32,1.05,-1.8,.31,.39,side);
  receipt.visible=false;
  // Props in the dead corners leave the teaching route between desk and lockers clear.
  for(const z of [1.67]){
    const x=-10.2,w=4.9;
    box(x,1.32,z,w,2.64,.48,ink);solid(x,z,w,.5,2.64);
    for(let row=0;row<4;row++){
      const h=.43+row*.605;
      for(let col=0;col<Math.floor(w/.47);col++){
        const xx=x-w/2+.29+col*.47;
        const zz=z-.235;
        box(xx,h,zz,.425,.48,.23,[brick,brass,rail,plum][(row*3+col)%4]);
        box(xx,h+.021,zz-.118,.24,.081,.015,0xd4ba8e);
      }
    }
  }
  // Cheap animated state lights instead of rebaking the entire room when power changes.
  let hasFrame=false, hasKey=false;
  function refreshLockers(){
    lockerLEDs.forEach((o,i)=>o.material.color.set(hasKey&&i===1?0x8afed6:hasFrame?0xffc687:0x773d4b));
    receipt.visible=hasKey;
  }
  function setArchive(on){hasFrame=!!on;refreshLockers()}
  function setKey(on){hasKey=!!on;refreshLockers()}

  // Rescue tank: recessed viewing glass and an amber three-button pad.
  const tx=4.97,tz=-4.47;
  solid(tx,tz,3.03,1.18,3.255);
  box(tx,.29,tz,3.10,.58,1.25,deep);box(tx,3.09,tz,3.10,.33,1.2,metal);
  art(aquarium(false),tx,1.74,tz-.37,2.77,2.43);
  for(let s of [-1,1]){
    box(tx+1.441*s,1.71,tz,.172,2.89,1.18,metal);
    box(tx+1.436*s,1.8,tz+.608,.042,2.11,.035,blue,1);
    box(tx,.55,tz+s*.603,2.93,.041,.05,blue,1);
  }
  sign('救援舱  02','AQUARIUM  /  SERVICE LOCK',tx,3.135,tz+.633,2.85,.55,'#b9faff');
  const glass=art(canvas(320,256,(g,W,H)=>{
    g.fillStyle='#4cbde51d';g.fillRect(0,0,W,H);
    for(const [x,w] of [[45,42],[104,11],[267,22],[300,5]]){
      g.beginPath();g.moveTo(x,0);g.lineTo(x+w,0);g.lineTo(x+w-100,H);g.lineTo(x-100,H);g.fillStyle='#bcecf325';g.fill();
    }
    g.fillStyle='#bbfcfc6b';g.fillRect(0,0,W,3);g.fillRect(0,H-7,W,2);
  }),tx,1.723,tz+.58,2.754,2.41,0,true);
  const tankMat=neon(warm);
  box(5,.76,-3.796,1.43,.48,.238,metal);
  for(let i=0;i<3;i++)mesh(stage,cube,tankMat,4.59+.41*i,.788,-3.65,.26,.18,.046);
  sign('1     2     3','',5,.55,-3.631,1.32,.153,'#ddeeff');
  sign('水族馆  →','AQUARIUM  /  02',4.1,3.22,.03,2.83,.71);
  for(let x of [2.9,5.27])box(x,4.03,0,.034,1.01,.034,rail);

  // Lobby props stay off the two shortest objective routes.
  function vending(x,z){
    solid(x,z,1.32,.83,2.36);
    box(x,1.18,z,1.29,2.36,.8,0x854752);
    box(x,1.54,z+.414,1.095,1.28,.046,0x301e33);
    for(let row=0;row<3;row++){
      for(let n=0;n<5;n++){
        const xx=x+(n-2)*.197;
        box(xx,1.22+row*.3,z+.454,.15,.232,.064,[0x9b656f,0x94764b,0x48999e,0x6b779e][(row+n)%4],1);
        box(xx,1.25+row*.3,z+.492,.15,.037,.018,0xd4d4a7,1);
      }
      box(x,1.08+row*.3,z+.471,1.055,.035,.06,metal);
    }
    box(x,.45,z+.42,.76,.26,.065,deep);box(x,2.22,z+.42,1.13,.09,.047,rose,1);
  }
  vending(-5.98,3.93);
  for(const x of [-3.9,3.9]){
    box(x,.28,5.76,2.08,.47,.66,navy);solid(x,5.76,2.08,.66,.945);
    for(let n=0;n<4;n++)box(x,.55,5.49+n*.176,2.09,.082,.151,gold);
    box(x,.79,5.99,2.085,.31,.107,rail);
  }

  // A blue service path and a pink theatre path share one walkable grid.
  // Floors bake the coloured pools; no extra real-time lights or shadows.
  const sage=0x234548, cypress=0x3c675f, mint=0xa2efd0, rust=0x875b45;
  const berry=0x492638, velvet=0x562d47, coral=0xff94b8, dusk=0x272843, lilac=0xb6b7ff;
  const hwall=(a,b,z,c)=>partition((a+b)*.5,z,b-a,.3,c);
  const vwall=(x,a,b,c)=>partition(x,(a+b)*.5,.3,b-a,c);
  vwall(-14.15,-14.3,-6,sage);
  hwall(-14.3,14.3,-14.15,sage);
  vwall(-7.15,-14.18,-9.96,sage);
  vwall(-7.15,-7.74,-6,sage);
  // The two halves of order 071 are only connected after the theatre
  // shutters release. Until then, this must not bypass the freight gate.
  vwall(1.75,-14.3,-11.38,sage);
  vwall(1.75,-9.22,-7,sage);
  vwall(7.15,-14.3,-11.38,rust);
  vwall(7.15,-9.22,-7,rust);
  vwall(14.15,-14.3,-2.5,navy);
  vwall(7.15,7,11.2,berry);
  hwall(7,8.92,-2.65,berry);
  hwall(11.08,14.3,-2.65,berry);
  vwall(14.15,-2.8,7.5,berry);
  hwall(7,24.9,11.15,berry);
  vwall(24.75,7.5,11.2,berry);
  hwall(14,19.55,7.5,dusk);
  hwall(22.45,27.3,7.5,dusk);
  vwall(14.85,-4.24,7.56,dusk);
  vwall(27.15,-4.24,7.56,dusk);
  hwall(14.72,27.3,-4.15,dusk);
  function roomFloor(index,base,accent,glows) {
    const r=floorPlan[index],w=r.maxX-r.minX,d=r.maxZ-r.minZ;
    const tex=canvas(Math.round(w*48),Math.round(d*48),(g,W,H)=>{
      const X=x=>(x-r.minX)*W/w,Y=z=>(z-r.minZ)*H/d;
      g.fillStyle=base;g.fillRect(0,0,W,H);
      const step=index===4||index===5?32:48;
      for(let j=0;j<H;j+=step)for(let i=0;i<W;i+=step){
        g.fillStyle=(i+j)%(step*2)?'#0a182250':'#e1efd308';
        g.fillRect(i+1,j+1,step-2,step-2);
        g.fillStyle='#e6dcb21c';g.fillRect(i+1,j+1,step-2,1);
        if(index===4||index===5){
          g.fillStyle='#f8a5a720';g.fillRect(i+13,j+13,5,5);
        }
      }
      for(const [x,z,s,c] of glows){
        const R=s*48,halo=g.createRadialGradient(X(x),Y(z),0,X(x),Y(z),R);
        halo.addColorStop(0,c+'90');halo.addColorStop(.63,c+'26');halo.addColorStop(1,c+'00');
        g.fillStyle=halo;g.fillRect(0,0,W,H);
      }
      if(index===6){
        g.strokeStyle=accent;g.lineWidth=2;
        for(const rad of [1.78,1.95,3.7,4.96,5.04]){
          g.beginPath();g.arc(X(21),Y(2),48*rad,0,Math.PI*2);g.stroke();
        }
        for(let i=0;i<60;i++){
          g.save();g.translate(X(21),Y(2));g.rotate(i*Math.PI/30);
          g.fillStyle=accent;g.fillRect(-1,-238,2,i%5===0?19:6);g.restore();
        }
        text(g,'潮 汐',X(21),Y(2)-8,35,'#d3cff798');
        text(g,'THE LAST WAVE',X(21),Y(2)+22,13,'#ddc7a491');
      }
      if(index===2){
        g.fillStyle='#ae78354d';g.fillRect(90,92,202,128);
        g.strokeStyle='#fadd9c87';g.strokeRect(97,99,188,114);
        text(g,'余  晖',191,146,24,'#ffd69284');
        text(g,'REST  /  03',191,178,13,'#fff2bc99');
      }
      g.lineWidth=2;g.setLineDash([8,6]);
      for(const line of routes){
        g.strokeStyle=line.color+'bf';g.beginPath();
        line.points.forEach(([x,z],i)=>i?g.lineTo(X(x),Y(z)):g.moveTo(X(x),Y(z)));
        g.stroke();
      }
      g.setLineDash([]);
      for(let i=0;i<1200;i++){
        g.fillStyle=i%2?'#071b2b28':'#fbbfa512';g.fillRect(rand()*W,rand()*H,2+rand()*6,.75);
      }
    });
    const x=(r.minX+r.maxX)*.5,z=(r.minZ+r.maxZ)*.5;
    const plane=art(tex,x,.004,z,w,d);plane.rotation.x=-Math.PI/2;
    const high=index===6?5.28:4.09;
    box(x,high,z,w+.08,.15,d+.08,index<4?0x192d30:0x211e33);
  }
  roomFloor(2,'#574239','#ffd592',[[-9,-11,3,'#f8a550'],[-11.8,-6.5,2.6,'#a5fcad']]);
  roomFloor(3,'#213939','#74dabe',[[-3,-12.2,3.5,'#59d9a5'],[-5,-7.1,2.3,'#f9a453']]);
  roomFloor(4,'#462c46','#ffacc3',[[8,1,2.7,'#fb9971'],[12,3,3,'#55b6c4'],[9.5,8.5,4,'#ee4e96']]);
  roomFloor(5,'#462c46','#ffacc3',[[15,9.5,2.4,'#ee4e96'],[21,7.5,3.5,'#a89afb']]);
  roomFloor(6,'#282947','#bfacd183',[[21,-1,5,'#947bdd'],[16,2,4,'#4499b7'],[26,2,4,'#da5c96']]);
  roomFloor(7,'#46312b','#ffe196',[[3.4,-12.8,3.2,'#f69346'],[6,-10.3,2.3,'#f3c97c']]);
  roomFloor(8,'#253342','#8ccbec',[[12,-12,3.8,'#64dbcc'],[10,-3.5,3,'#c27691']]);

  // Every shutter controls both collision and the surface seen by the player.
  // Gate references never change; AI and minimap read wall.active on updates.
  const gates={};
  function portal(x,z,width,across,label,caption,reverse,inkColor,gateName=''){
    const height=2.98,dark=0x23293a;
    const panel=(u,y,v,w,h,d,c,lit=0)=>across?
      box(x+v,y,z+u,d,h,w,c,lit):box(x+u,y,z+v,w,h,d,c,lit);
    for(const s of [-1,1]){
      panel(s*(width/2+.045),1.52,0,.13,3.04,.44,rail);
      panel(s*(width/2+.045),1.52,0,.055,2.93,.475,inkColor,1);
    }
    panel(0,4.18,0,width+.12,2.39,.33,dark);
    panel(0,3.015,0,width+.22,.07,.46,inkColor,1);
    for(let i=0;i<Math.floor(width/.185);i++)panel(.09+i*.185-width/2,.015,0,.087,.014,.46,gold);
    const dir=across ? -Math.PI/2 : 0;
    sign(label,caption,x-(across ? .235 : 0),3.44,z+(across?0:.235),width-.04,.61,'#fae8ba',dir,'#293847');
    sign(reverse,'1F   /   WHITE WHALE',x+(across ? .235 : 0),3.44,z-(across?0:.235),width-.04,.61,'#acffdb',dir+Math.PI,'#1a3e3b');
    if(!gateName)return;
    const wall=solid(x,z,across ? .28 : width,across?width:.28,height);
    wall.gate=gateName;
    const barrier=new T.Group();stage.add(barrier);
    barrier.name='gate-'+gateName;barrier.position.set(x,0,z);barrier.rotation.y=dir;
    mesh(barrier,cube,paint(dark),0,height/2,0,width,height,.26);
    const surface=art(slats,0,height/2,.134,width-.045,height,0);barrier.add(surface);
    const back=surface.clone();back.rotation.y=Math.PI;back.position.z=-.134;barrier.add(back);
    mesh(barrier,cube,neon(0xff8075),0,1.52,0,width*.84,.06,.29);
    const messages={
      pump:['泵房控制','SERVICE   /   LOCKED'],
      door:['货运闸门','ARCADE   /   LOCKED'],
      arena:['剧场封闭','PERFORMANCE IN PROGRESS'],
      dispatch:['闭店后通行','AFTER LAST SHOW']
    };
    const badge=sign(...messages[gateName],0,1.97,.149,width*.65,.48,'#ffdfb8',0,'#59293c');
    barrier.add(badge);
    const inside=badge.clone();inside.position.z=-.149;inside.rotation.y=Math.PI;barrier.add(inside);
    const led=neon(rose);
    const lamp=mesh(stage,cube,led,x,2.93,z,width-.04,.10,.51);lamp.rotation.y=dir;
    gates[gateName]={wall,set(open){
      wall.active=!open;barrier.visible=!open;led.color.set(open?0x94f8c8:0xff7560);
    }};
  }
  portal(-11.95,-6.15,2.2,false,'余晖补给站','AFTERGLOW   /   03','失物招领',mint);
  portal(-7.15,-8.85,2.22,true,'北侧泵房','PUMP   /   04','余晖补给站',mint);
  portal(-5,-7.15,2.3,false,'维修通道','SERVICE   /   04','返回展厅',mint,'pump');
  portal(7.15,1,2.7,true,'货运闸门','ARCADE   /   05','水族展厅',coral,'door');
  portal(21,7.5,2.90,false,'潮汐剧场','THEATRE   /   06','游艺回廊',lilac,'arena');
  portal(1.75,-10.3,2.16,true,'饼干房','BAKERY   /   071','北侧泵房',warm);
  portal(10,-2.65,2.16,false,'打包间','DISPATCH   /   071','游艺回廊',warm);
  portal(7.15,-10.3,2.16,true,'打包间','DISPATCH   /   071','饼干房',mint,'dispatch');
  function setDoor(open){gates.door.set(!!open)}
  function setArena(active){gates.arena.set(!active)}

  // A staffed kiosk, a warm corkboard, a dozing shopkeeper and a bell.
  // The counter is a physical obstacle; the interaction marker is on our side.
  function fixture(x,z,w,d,h,c,trim=brass){
    solid(x,z,w,d,h);box(x,h*.5,z,w,h,d,c);
    box(x,h-.048,z,w+.035,.095,d+.035,trim);
    box(x,.09,z,w+.03,.16,d+.03,ink);
  }
  fixture(-9.02,-11.52,3.22,1.13,.95,rust);
  fixture(-12.75,-12.55,1.63,1.34,.56,brick);
  for(let i=0;i<3;i++)box(-12.75,.58+i*.23,-13.11,1.62,.21,.17,brick);
  box(-13.49,.63,-12.5,.15,.55,1.31,rust);
  for(let n=0;n<11;n++){
    const x=-13.6+n*.58;
    box(x,1.59,-13.94,.55,3.2,.1,n%2?0x503b3d:0x5a4240);
    for(const y of [.55,2.95])box(x,y,-13.84,.57,.07,.12,brass);
  }
  for(let i=0;i<4;i++){
    const z=-13.4+i*1.1;
    box(-13.93,1.55,z,.08,3.1,.088,brass);
  }
  // A hand-painted sunrise clock, not a real-time deadline.
  art(canvas(384,230,(g,W,H)=>{
    g.fillStyle='#c39d60';g.fillRect(0,0,W,H);g.fillStyle='#493942';g.fillRect(6,6,W-12,H-12);
    g.fillStyle='#edbb72';g.beginPath();g.arc(192,114,71,Math.PI,2*Math.PI);g.fill();
    for(let i=0;i<8;i++){
      g.strokeStyle=i%2?'#83bda9':'#f1ac76';g.lineWidth=3;g.beginPath();
      for(let j=0;j<=60;j++)g.lineTo(17+j*5.8,118+Math.sin(j*.31+i*.27)*6+i*6);
      g.stroke();
    }
    text(g,'夜 里 也 要 好 好 休 息',192,195,19,'#ffeaab');
  }),-12.15,2.04,-13.75,2.65,1.64);
  for(let i=0;i<4;i++){
    const x=-10.18+i*.8;
    for(const y of [.7,1.43,2.16]){
      box(x,y,-13.58,.78,.079,.63,brass);
      for(let j=0;j<4;j++){
        const xx=x-.265+j*.177,h=.19+rand()*.29;
        box(xx,y+.05+h/2,-13.56,.144,h,.35,[rust,rail,cypress,plum][(i+j)%4]);
        box(xx,y+.13,-13.37,.116,.035,.032,ivory,1);
      }
    }
  }
  sign('余晖补给站','AFTERGLOW   /   REST + TRADE',-9.1,3.03,-12.09,3.55,.78,'#ffeab5',0,'#654738');
  sign('值班商人','OPEN',-9.02,.57,-10.942,1.51,.48,'#fff3b2',0,'#684938');
  box(-9.02,1.34,-11.78,.92,.77,.61,0x285349);
  box(-9.02,1.49,-11.49,.91,.16,.13,ivory);
  box(-9.02,1.93,-11.67,1.16,.81,.74,brass);
  box(-9.02,2.32,-11.67,1.26,.11,.82,cypress);
  box(-9.02,2.45,-11.74,.96,.22,.61,cypress);
  box(-9.02,2.42,-11.424,.27,.12,.04,warm,1);
  for(const s of [-1,1]){
    box(-9.02+s*.56,1.24,-11.53,.22,.54,.27,cypress);
    box(-9.02+s*.56,1.055,-11.29,.25,.19,.33,ivory);
  }
  const vendorFace=art(canvas(240,137,(g,W,H)=>{
    g.fillStyle='#15363a';g.fillRect(0,0,W,H);
    for(let i=0;i<2;i++){
      const X=64+i*110;
      g.strokeStyle='#a4efcc';g.lineWidth=9;g.beginPath();g.arc(X,68,16,3.45,6);g.stroke();
      g.fillStyle='#f49977';g.fillRect(X-17,82,29,6);
    }
    g.strokeStyle='#d8f7b2';g.lineWidth=5;g.beginPath();g.arc(120,78,12,.22,2.92);g.stroke();
    g.fillStyle='#0e443932';for(let y=2;y<H;y+=4)g.fillRect(0,y,W,2);
  }),-9.02,1.93,-11.293,1.055,.66);
  box(-7.89,1,-11.43,.4,.1,.4,metal);box(-7.89,1.11,-11.43,.29,.13,.3,gold);
  box(-7.89,1.23,-11.43,.09,.11,.1,warm,1);
  for(let i=0;i<3;i++){
    box(-10.17,1+i*.08,-11.41,.43,.072,.44,i%2?deep:brass,0,i*.15);
  }
  for(const x of [-12.14,-8.94]){
    box(x,3.72,-10.83,.045,.69,.045,brass);
    box(x,3.43,-10.83,.69,.18,.56,rust);
    box(x,3.32,-10.83,.59,.06,.45,ivory,1);
  }

  // Pump cabinet: the pressure wall screens the first corner ambush.
  fixture(-5.52,-10.53,1.9,.88,2.34,sage,rail);
  fixture(-3,-12.78,2.46,1.62,2.38,sage,cypress);
  for(const x of [-6.21,-5.72,-5.23,-4.79]){
    box(x,1.12,-10.045,.18,2.16,.15,rail);
    for(const y of [.43,1.69,2.04])box(x,y,-10.04,.26,.071,.205,brass);
  }
  for(let i=0;i<7;i++){
    const x=-6.52+i*1.13;
    box(x,1.96,-13.84,.15,3.88,.15,rail);
    box(x,3.83,-10.65,.15,.15,6.41,rail);
    box(x,3.68,-13.7,.25,.27,.29,brass);
    box(x,2.3,-13.94,1.09,3.01,.068,sage);
    for(let j=0;j<4;j++)box(x,.51+j*.74,-13.825,.24,.081,.22,brass);
  }
  for(const z of [-12.65,-8.2]){
    box(1.54,2,z,.09,4,1.99,cypress);
    box(1.446,2.71,z,.089,.071,1.92,mint,1);
  }
  for(const x of [-5.75,-2.93,.1]){
    box(x,3.6,-10.6,.43,.18,2.55,metal);
    box(x,3.496,-10.6,.38,.06,2.43,mint,1);
  }
  sign('北侧泵房','PRESSURE   /   04',-3,2.91,-12.33,2.66,.59,'#bceedd',0,'#123c3d');
  const pumpFace=canvas(464,267,(g,W,H)=>{
    g.fillStyle='#42665f';g.fillRect(0,0,W,H);
    g.fillStyle='#17313b';g.fillRect(7,7,W-14,H-14);
    text(g,'闸 门 联 动 装 置',W*.5,40,25,'#c7ecbb');
    for(let i=0;i<3;i++){
      const X=84+148*i,Y=141;
      g.fillStyle='#729991';g.beginPath();g.arc(X,Y,60,0,Math.PI*2);g.fill();
      g.fillStyle='#f5e9c8';g.beginPath();g.arc(X,Y,52,0,Math.PI*2);g.fill();
      for(let j=0;j<=12;j++){
        g.save();g.translate(X,Y);g.rotate((j-6)*.33);
        g.fillStyle=j<10?'#14353d':'#b44848';g.fillRect(-1,-46,3,j%3?5:10);g.restore();
      }
      g.strokeStyle='#a54939';g.lineWidth=5;g.beginPath();g.moveTo(X,Y);g.lineTo(X-19,Y-29);g.stroke();
      g.fillStyle='#17313b';g.beginPath();g.arc(X,Y,8,0,Math.PI*2);g.fill();
      text(g,'ABC'[i],X,Y+26,18,'#17313b');
      g.fillStyle='#66afa6';g.fillRect(X-38,225,76,10);
    }
  });
  art(pumpFace,-3,1.57,-11.942,2.3,1.34);
  const pumpLamp=neon(rose);
  for(let j=0;j<3;j++){
    const x=-3.735+j*.735;
    box(x,.625,-11.87,.42,.47,.23,metal);
    mesh(stage,cube,pumpLamp,x,.646,-11.733,.304,.166,.086);
  }
  function setPump(open){gates.pump.set(!!open);pumpLamp.color.set(open?mint:rose)}

  // Order 071: a warm, empty bakery and a much colder dispatch belt.
  // Push these props into the two existing instance batches, not separate
  // meshes or extra dynamic lights. The matching stubs are on the racks.
  fixture(3.65,-13.26,2.63,1.26,2.34,rust);
  for(let n=0;n<3;n++){
    const y=.56+n*.71;
    box(3.65,y,-12.60,2.42,.59,.07,metal);
    box(3.47,y,-12.55,1.93,.44,.05,deep);
    box(3.47,y-.13,-12.51,1.82,.04,.035,n===0?warm:brass,n===0?1:0);
    box(4.65,y+.09,-12.52,.105,.105,.035,n===0?warm:rail,1);
    box(4.65,y-.09,-12.52,.105,.105,.035,rail);
    for(let k=0;k<5;k++)box(2.78+k*.34,y-.056,-12.49,.23,.094,.045,n===0?0xffc57e:0xa87553);
  }
  fixture(4.35,-8.03,3.42,1.04,.91,brick);
  for(let i=0;i<3;i++){
    const x=3.2+i*1.14;
    box(x,1,-8.04,.91,.07,.66,metal);
    for(let n=0;n<(i===2?1:6);n++){
      const broken=i===1&&n===2;
      box(x-.27+.27*(n%3),1.069,-8.17+.27*Math.floor(n/3),broken?.09:.19,.074,.19,0xe1ac6a,0,n*.19);
    }
  }
  // Split islands leave a straight, wide cross-aisle at z=-10.30.
  fixture(9.34,-7.16,2.94,3.81,.88,metal);
  for(let n=0;n<17;n++)box(9.34,.91,-8.93+.22*n,2.82,.045,.16,n%2?rail:navy);
  for(const [x,z,h] of [[8.7,-8.34,.66],[9.89,-7.21,.39],[8.85,-6.04,.52]]){
    box(x,.94+h/2,z,1.04,h,.78,0xac7e59);
    box(x,.946+h,z,.134,.015,.785,ivory);
    box(x+.26,.949+h,z-.13,.23,.016,.25,0xf7dec4,0,-.17);
  }
  fixture(13.43,-7.42,.81,3.66,2.03,navy);
  for(let row=0;row<3;row++)for(let col=0;col<6;col++){
    const z=-8.91+col*.595,y=.42+row*.604;
    box(13.004,y,z,.075,.53,.52,(row+col)%2?cypress:metal);
    box(12.959,y+.12,z,.022,.097,.225,ivory);
    box(12.948,y-.082,z,.04,.043,.19,brass);
  }
  for(const [x,z,c] of [[4.5,-11.6,0xffd298],[10,-4.65,0xf6aaba],[11.6,-9.88,0xb7edff]]){
    box(x,3.84,z,2.48,.13,.51,rail);
    box(x,3.75,z,2.21,.058,.35,c,1);
  }
  sign('饼干房　/　夜班','071    MILK BISCUITS',3.65,2.88,-13.88,2.98,.7,'#ffe4a6',0,'#683b2a');
  sign('无人领取','DISPATCH    /    071',9.45,2.32,-13.88,2.82,.66,'#cef9ff',0,'#163342');

  // A procession of shuttered prize machines: one blind corner in each bend.
  fixture(8.65,3.21,2.72,1.05,2.31,velvet);
  fixture(13.05,4.99,1.68,1.28,2.11,berry);
  fixture(13.84,9.83,1.04,2.27,2.66,velvet);
  const arcadeArt=canvas(224,286,(g,W,H)=>{
    g.fillStyle='#de838b';g.fillRect(0,0,W,H);g.fillStyle='#44293b';g.fillRect(6,6,W-12,H-12);
    text(g,'最 后 一 枚',112,35,21,'#ffe498');
    g.fillStyle='#1f384c';g.fillRect(16,62,192,160);
    for(let i=0;i<53;i++){g.fillStyle=i%2?'#6fdab6':'#c8f6d4';g.fillRect(20+rand()*179,69+rand()*141,2,2)}
    g.strokeStyle='#ffd299';g.lineWidth=4;g.beginPath();g.moveTo(110,64);g.lineTo(110,109);g.lineTo(86,124);g.moveTo(110,109);g.lineTo(138,124);g.stroke();
    const doll=(x,y,c)=>{
      g.fillStyle=c;g.beginPath();g.arc(x,y,26,0,7);g.fill();
      for(const s of [-1,1]){
        g.fillRect(x+s*16-5,y-30,10,15);g.fillStyle='#283449';g.fillRect(x+s*8-3,y-5,5,7);g.fillStyle=c;
      }
    };
    doll(53,176,'#f6c889');doll(162,182,'#93dbc8');doll(105,163,'#f4b8d8');
    text(g,'C L O S E D',112,248,17,'#ffb8c3');
  });
  const giftArt=canvas(224,286,(g,W,H)=>{
    g.drawImage(arcadeArt.image,0,0,W,H);
    g.fillStyle='#1f384c';g.fillRect(42,230,140,33);
    text(g,'闭 店 赠 品',112,247,17,'#a8f3dc');
  });
  const giftDisplays=[8.04,9.24].map(x=>art(arcadeArt,x,1.43,2.67,1.09,1.49,Math.PI));
  function setGiftReady(ready){
    for(const display of giftDisplays){
      display.material.map=ready?giftArt:arcadeArt;
      display.material.color.setHex(ready?0xffffff:0xa48195);
    }
  }
  for(const z of [9.33,10.33])art(arcadeArt,13.302,1.56,z,.88,1.38,-Math.PI/2);
  art(arcadeArt,13.05,1.2,4.325,1.25,1.44,Math.PI);
  sign('游艺回廊 →','TO THEATRE',13.83,2.44,1.03,2.48,.59,'#ffd3df',-Math.PI/2,'#583346');
  sign('← 潮汐剧场','TIDE THEATRE   /   06',10.63,2.71,10.84,3.86,.78,'#ffcebe',Math.PI,'#582e44');
  sign('检票口','BOX OFFICE',18.82,2.79,10.85,2.79,.65,'#efc5fd',Math.PI,'#423353');
  sign('旧放映底片','BOOTH RECORD',13.29,2.51,9.33,.93,.28,'#ffe1b0',-Math.PI/2,'#443345');
  sign('座灯台','SEAT LAMPS',24.55,1.54,9.18,1.53,.56,'#ffe1b0',-Math.PI/2,'#483949');
  for(let j=0;j<7;j++){
    const z=-1.7+1.85*j;
    box(13.96,1.68,z,.08,3.36,1.75,j%2?berry:velvet);
    box(13.876,1.57,z,.084,3.02,.088,coral,1);
    for(const x of [8.68,12.37]){
      box(x,3.89,z,.36,.22,1.77,berry);
      box(x,3.741,z,.32,.07,1.41,j%2?lilac:coral,1);
    }
  }
  for(let j=0;j<8;j++){
    const x=14.79+j*1.24;
    box(x,1.69,10.967,1.17,3.38,.045,velvet);
    box(x,3.79,9.28,.74,.12,1.18,berry);
    box(x,3.69,9.28,.61,.09,.95,j%2?lilac:coral,1);
    box(x,1.85,10.925,1.16,.065,.04,brass);
    box(x,1.1,10.925,1.16,.065,.04,brass);
  }
  // The audience has gone. Two staggered pairs of pews give a choice between
  // running the open centre lane and breaking sight behind the tall side boxes.
  for(const s of [-1,1]){
    const x=21+s*3.41;
    fixture(x,.43,1.39,1.35,1.93,dusk,brass);
    fixture(x,4.32,2.05,.86,.94,velvet,brass);
    for(const u of [-1,1]){
      box(x+u*.54,1,.43,.07,1.73,1.41,rail);
      box(x+u*.54,1,.43,.045,1.59,1.45,lilac,1);
    }
    for(let j=0;j<9;j++){
      const z=-3.47+j*1.211,xx=21+s*5.89;
      box(xx,2.44,z,.18,4.88,1.1,j%2?dusk:velvet);
      box(xx-s*.13,2.41,z,.08,4.12,.06,j%2?brass:metal);
      box(xx-s*.09,.54,z,.065,.04,1.1,j%2?lilac:coral,1);
    }
    for(let j=0;j<9;j++){
      const xx=21+s*(3.35+j*.302);
      box(xx,2.38,-3.68,.33,4.84,.31+(j%2)*.22,j%2?berry:velvet);
      box(xx,1.21,-3.38,.31,.095,.08,brass);
    }
    for(const z of [-2,1.8,5.33]){
      box(21+s*2.04,4.8,z,2.75,.27,.41,dusk);
      box(21+s*2.04,4.62,z,2.48,.09,.32,lilac,1);
    }
  }
  for(let j=0;j<15;j++){
    box(15.38+j*.81,4.56,-3.2,.75,.55,.37,velvet);
    box(15.38+j*.81,4.31,-2.97,.64,.09,.13,brass);
  }
  // Rear-row lamps share the static neon batch. Change only B2's colour
  // when the optional seating riddle is solved or the checkpoint reloads.
  const rearLampXs=[17.08,18.10,23.90,24.92];
  const b2Lamp=blocks[1].length+1;
  for(const x of rearLampXs){
    box(x,.72,4.757,.16,.084,.025,brass);
    box(x,.72,4.771,.115,.049,.019,0x4b4555,1);
  }
  let lightBatch,seatLit=false;
  const seatLampColor=new T.Color();
  function setSeatLamp(on){
    if(seatLit===!!on)return;
    seatLit=!!on;
    if(lightBatch){
      lightBatch.setColorAt(b2Lamp,seatLampColor.setHex(seatLit?0xffc368:0x4b4555));
      lightBatch.instanceColor.needsUpdate=true;
    }
  }
  art(aquarium(true),21,2.23,-3.859,6.41,3.87);
  sign('潮  汐  剧  场','THE   LAST   WAVE',21,3.8,-3.738,4.56,.83,'#dfd3ff',0,'#312c51');
  for(let j=0;j<20;j++){
    const a=j*Math.PI/10;
    box(21+Math.cos(a)*3.9,4.76,2+Math.sin(a)*3.9,.95,.07,.09,lilac,1,-a+Math.PI/2);
  }

  // The physical ticket appears only after victory. Taking it, not merely
  // rescuing the companion, is what illuminates the south exit.
  const reward=new T.Group();stage.add(reward);reward.name='theatre-ticket';reward.position.set(markers.seal[0],1.1,markers.seal[1]);
  const sealTex=canvas(280,190,(g,W,H)=>{
    g.fillStyle='#fbe3a9';g.fillRect(0,0,W,H);g.lineWidth=4;g.strokeStyle='#593944';g.strokeRect(9,9,W-18,H-18);
    text(g,'离 场 凭 证',140,60,38,'#613346');text(g,'1F    /    EXIT',140,103,22,'#513a51');
    for(let i=0;i<32;i++){g.fillStyle='#593944';g.fillRect(32+i*6.7,134,i%3?2:4,23)}
  });
  const sealFace=art(sealTex,0,0,.008,.95,.645);
  const sealBack=sealFace.clone();sealBack.position.z=-.008;sealBack.rotation.y=Math.PI;
  reward.add(sealFace,sealBack);
  mesh(reward,cube,neon(0xffdf94),0,-.545,0,.54,.045,.54);
  let defeated=false,exitSeal=false;
  function setSeal(taken){
    exitSeal=!!taken;reward.visible=defeated&&!exitSeal;
    doorMat.color.set(exitSeal?0x77ffbc:rose);
  }
  function setBossDefeated(on){
    defeated=!!on;
    // This transition is followed by rebuildNav() in finishBoss/reset.
    // Merely taking the ticket does not rebuild navigation.
    gates.dispatch.set(defeated);
    if(defeated)setArena(false);
    setSeal(defeated&&exitSeal);
  }

  // Supply indices are stable across HUD, inventory and world pickup state.
  // Racks stand behind their interaction point, never inside the player path.
  const supplyTints={light:0xffda8b,tide:0x7ce6f3,medkit:0xa4edc8,flash:0xdabaff,bubble:0xffacc5};
  const rackLabels=['微光','潮汐','急救包','闪光','泡泡','微光','潮汐'];
  const rackOffsets=[null,null,[-.8,0],[.8,0],[0,-.86],[0,.61],[.76,0]];
  const orderRacks=[];
  const crates = markers.supplies.map(([x,z],i)=>{
    const type=markers.supplyTypes[i],tint=supplyTints[type],rack=rackOffsets[i];
    const g=new T.Group();g.name='supply'+i;stage.add(g);
    let y=.07;
    if(rack){
      const [dx,dz]=rack,X=x+dx,Z=z+dz;
      const dir=dx?Math.sign(-dx)*Math.PI/2:dz>0?Math.PI:0;
      fixture(X,Z,dx ? .39 : 1.35,dx?1.35:.39,.82,metal);
      box(X,1.19,Z,dx ? .15 : 1.33,1.02,dx?1.33:.15,deep);
      sign(rackLabels[i],type.toUpperCase(),X-.1*Math.sign(dx),1.48,Z-.1*Math.sign(dz),1.19,.41,'#'+tint.toString(16),dir);
      if(i===3||i===4){
        const stub=i===3?'071　存根':'071　取货联';
        const placard=sign(stub,'TAB  ›  J',X-.115*Math.sign(dx),1.98,Z-.115*Math.sign(dz),1.26,.5,'#563327',dir,'#ffe2ab');
        placard.name='order-071-'+i;
        orderRacks.push({i,stub,other:i===3?'打包间':'饼干房',map:placard.material.map,title:stub});
      }
      g.rotation.y=dir;x=X-.16*Math.sign(dx);z=Z-.16*Math.sign(dz);y=.91;
    }
    g.position.set(x,y,z);g.userData.baseY=y;
    const dark=paint(0x284153),shell=paint(0x9a7450),bright=neon(tint);
    mesh(g,cube,shell,0,.14,0,.56,.28,.37);mesh(g,cube,dark,0,.293,0,.58,.048,.39);
    mesh(g,cube,bright,0,.329,0,.24,.019,.063);mesh(g,cube,bright,0,.329,0,.069,.019,.23);
    mesh(g,cube,bright,0,.15,.192,.25,.057,.018);
    for(const s of [-1,1])mesh(g,cube,dark,s*.205,.155,0,.049,.30,.383);
    return g;
  });

  // Reuse the existing two sign textures. Only a successful pickup or a
  // checkpoint restore can flip a placard. No frame loop or extra mesh.
  function setSupply(i,visible){
    if(!crates[i])return;
    crates[i].visible=visible;
    if(i!==3&&i!==4)return;
    const both=orderRacks.every(r=>!crates[r.i].visible);
    for(const r of orderRacks){
      const taken=!crates[r.i].visible;
      const title=both?'071　两联齐了':taken?'另一联在'+r.other:r.stub;
      if(r.title===title)continue;
      const c=r.map.image;
      const caption=both?'2 / 2    ·    TAB  ›  J':taken?'071    ·    1 / 2':'TAB  ›  J';
      paintSign(c.getContext('2d'),c.width,c.height,title,caption,
        taken?'#d1fff1':'#563327',taken?'#154441':'#ffe2ab');
      r.title=title;r.map.needsUpdate=true;
    }
  }

  // Scattered receipts, inlaid fixtures and debris, all inside a static batch.
  for(let i=0;i<50;i++){
    const x=rand()*12-6,z=rand()*11-5;
    box(x,.009+rand()*.003,z,.095+rand()*.10,.009,.14+rand()*.20,[0x928984,0x4f6373,0x66787f][i%3],0,rand()*5);
  }
  for(let i=0;i<blocks.length;i++){
    const mats=blocks[i],batch=new T.InstancedMesh(cube,i?neon(0xffffff):paint(0xffffff),mats.length);
    mats.forEach(([m,col],j)=>{batch.setMatrixAt(j,m);batch.setColorAt(j,new T.Color(col))});
    batch.name=i?'neon':'architecture';
    if(i===1)lightBatch=batch;
    batch.computeBoundingSphere();stage.add(batch);
  }

  // Tiny suspended plankton shimmer in the light near the viewing panes.
  const spray=new Float32Array(84*3);
  for(let i=0;i<84;i++){
    const hero=i>=36;
    spray[i*3]=(hero?0:tx)+(rand()-.5)*(hero?6.4:2.63);
    spray[i*3+1]=rand()*2.28+.59;
    spray[i*3+2]=hero?-6.26:tz+rand()*.65-.16;
  }
  const dust=new T.BufferGeometry();
  dust.setAttribute('position',new T.BufferAttribute(spray,3));
  const bubbles=new T.Points(dust,new T.PointsMaterial({color:0xb9fdff,transparent:true,opacity:.67,size:.034,depthWrite:false}));
  stage.add(bubbles);
  const hemi = new T.HemisphereLight(0xc7eaff,0x74658a,1.13);
  const fill = new T.DirectionalLight(0xd4eafa,1.35); fill.position.set(3,6,4);
  const cold = new T.PointLight(0x44dfff,11,7,1.8);cold.position.set(4.95,2.10,-3.44);
  const amber= new T.PointLight(0xff9b60,9,6,1.8);amber.position.set(-4.95,2.23,-.94);
  stage.add(hemi,fill,cold,amber);
  function setPower(on){
    powered=!!on;clue.visible=powered;
    archiveMonitor.visible=powered;scanBar.visible=powered;
    archiveLamp.color.set(powered?0x99ece1:0x6d5056);
    if(!powered){
      setArchive(false);setKey(false);setPump(false);setDoor(false);
      setArena(false);setBossDefeated(false);setSeal(false);
    }
    tankMat.color.set(!powered?0x735d4c:rescued?0x9dffbe:0xffc65e);
    hemi.intensity=powered?1.66:1.13;
  }
  function setRescued(on){
    rescued=!!on;
    glass.visible=!rescued;
    setPower(powered);
  }
  function update(dt){
    time+=dt;
    scanBar.position.y=1.06+((time*.27)%1)*1.07;
    annexLight.intensity=(powered ? 8.2 : 2.1)+Math.sin(time*6.2)*.27;
    const intensity=powered?1.5:1;
    cold.intensity=(10.9+Math.sin(time*1.6)*.9)*intensity;
    amber.intensity=powered?9.5:(8.2+Math.sin(time*2.7)*.35);
    if(!powered && Math.sin(time*2.4)>0.962)amber.intensity*=.55+.3*Math.sin(time*33);
    for(let i=0;i<84;i++){
      const j=i*3+1;
      spray[j]+=dt*(.12+(i%9)*.03);
      if(spray[j]>(i>=36?3.71:2.89))spray[j]=.60;
    }
    dust.attributes.position.needsUpdate=true;
    vendorFace.position.y=1.93+.014*Math.sin(time*1.8);
    if(reward.visible){
      reward.position.y=1.12+.12*Math.sin(time*2.7);
      reward.rotation.y=.53*Math.sin(time*1.46);
    }
    shutter.position.y=T.MathUtils.lerp(shutter.position.y,exitSeal?1.19:0,1-Math.exp(-dt*2.6));
    for(let i=0;i<crates.length;i++)crates[i].position.y=crates[i].userData.baseY+.031*Math.sin(time*2.4+i);
  }
  setPower(false);
  return {colliders,markers,bounds,floorPlan,routes,gates,setPower,setArchive,setKey,setRescued,
    setPump,setDoor,setArena,setBossDefeated,setSeal,update,setSupply,setGiftReady,setSeatLamp};
}
