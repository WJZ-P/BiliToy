import * as T from 'three';

// Enamel signal charms made for White Whale Department Store.
// Model and control coordinates: +Y is up and the light travels along -Z.
// A handful of merged vertex-colour batches per charm keep it light on WebGL.
const solids = {
  cube: new T.BoxGeometry(1,1,1),
  ball: new T.SphereGeometry(.5,12,8),
  jewel: new T.OctahedronGeometry(.5),
  cyl: new T.CylinderGeometry(.5,.5,1,12).rotateX(Math.PI/2),
  bell: new T.CylinderGeometry(.34,.5,1,12).rotateX(Math.PI/2),
  rim: new T.TorusGeometry(.428,.072,5,16),
  orb: new T.IcosahedronGeometry(.5,1),
};
// Higher tessellation only for close inspection. In-world props retain the
// lower vertex budget and both versions keep the same material batches.
const closeSolids = {
  ...solids,
  ball: new T.SphereGeometry(.5,24,14),
  cyl: new T.CylinderGeometry(.5,.5,1,24).rotateX(Math.PI/2),
  bell: new T.CylinderGeometry(.34,.5,1,24).rotateX(Math.PI/2),
  rim: new T.TorusGeometry(.428,.072,8,28),
  orb: new T.IcosahedronGeometry(.5,2),
};
const paint = new T.MeshStandardMaterial({
  vertexColors:true, flatShading:true, roughness:.52, metalness:.17,
  emissive:0x1b1b32, emissiveIntensity:.28
});
const luminous = new T.MeshBasicMaterial({vertexColors:true,toneMapped:false});
const kit = new Map();
const C = {
  ink:0x182136, night:0x2c3855, slate:0x4c5574, steel:0x8593ac,
  brass:0xeead47, gold:0xffda80, shade:0x9c5536, paper:0xffefd1, indigo:0x4f4e94,
  snow:0xfffbeb, ivory:0xede0ba, lagoon:0x3c326c, amber:0xffab42,
  foam:0x66c9b8, ocean:0x287b84, pearl:0xffefcb, cyan:0x57f8ff
};
function makeBatch(parent,name,bright=false,detail=false){
  const xyz=[],rgb=[],v=new T.Vector3(),m=new T.Matrix4();
  function add(shape,col,x,y,z,w,h,d,rx=0,ry=0,rz=0){
    const g=typeof shape==='string'?(detail?closeSolids:solids)[shape]:shape;
    const p=g.attributes.position,c=new T.Color(col);
    m.makeRotationFromEuler(new T.Euler(rx,ry,rz));
    m.scale(new T.Vector3(w,h,d));m.setPosition(x,y,z);
    const count=g.index?g.index.count:p.count;
    for(let i=0;i<count;i++){
      v.fromBufferAttribute(p,g.index?g.index.getX(i):i).applyMatrix4(m);
      xyz.push(v.x,v.y,v.z);rgb.push(c.r,c.g,c.b);
    }
  }
  // Profile points are in (forward, up) coordinates for a readable silhouette.
  function profile(col,pairs,width,x=0,bevel=.005){
    const s=new T.Shape();pairs.forEach(([z,y],i)=>i?s.lineTo(z,y):s.moveTo(z,y));s.closePath();
    const g=new T.ExtrudeGeometry(s,{depth:width,bevelEnabled:bevel>0,bevelThickness:bevel,
      bevelSize:bevel,bevelSegments:1,curveSegments:1,steps:1});
    g.translate(0,0,-width/2).rotateY(Math.PI/2);
    add(g,col,x,0,0,1,1,1);g.dispose();
  }
  function done(){
    if(!xyz.length)return;
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
    g.computeVertexNormals();g.computeBoundingSphere();
    const mesh=new T.Mesh(g,bright?luminous:paint);
    mesh.name=name;mesh.castShadow=!bright;mesh.receiveShadow=!bright;parent.add(mesh);
  }
  return {add,profile,done};
}
function node(parent,name,x=0,y=0,z=0){
  const g=new T.Group();g.name=name;g.position.set(x,y,z);parent.add(g);return g;
}
function sparkle(b,c,x,y,z,size,side=false){
  const rot=side?Math.PI/2:0;
  b.add('jewel',c,x,y,z,size*.39,size,size*.2,0,rot);
  b.add('jewel',c,x,y,z,size*.86,size*.37,size*.2,0,rot);
}
function template(slot,detail=false){
  const cacheKey=slot+(detail?2:0);
  if(kit.has(cacheKey))return kit.get(cacheKey);
  const obj=new T.Group(), whale=slot===2;
  obj.name=whale?'whale-song':'starlight';
  const shell=makeBatch(obj,'enamel',false,detail), glow=makeBatch(obj,'inlay',true,detail);
  const emitter=node(obj,'light-origin',0,whale ? .111 : .113,whale ? -.462 : -.369);
  const wheel=node(obj,'chime',0,.113,whale?-.363:-.276);
  const orbit=makeBatch(wheel,'constellation',true,detail);
  const tips=makeBatch(emitter,'nova',true,detail);
  const tone=whale?C.cyan:C.amber;
  // Wrapped pendant and the star clasp align with the courier's glove.
  shell.profile(C.ink,[[-.073,-.088],[.009,-.096],[.04,.022],[.027,.102],[-.043,.089],[-.062,-.004]],.073);
  shell.add('cube',C.brass,0,-.085,.028,.097,.029,.092,-.12);
  shell.add('cube',C.night,0,-.107,.029,.086,.02,.076,-.12);
  for(const side of [-1,1]){
    shell.profile(whale?C.foam:C.ivory,[[-.051,-.058],[-.012,-.063],[.018,.041],[-.03,.044]],.006,side*.045,.002);
    shell.add('jewel',C.brass,side*.051,-.011,.018,.009,.045,.024,-.18);
    shell.add('ball',C.brass,side*.041,-.077,.027,.024,.028,.029);
    glow.add('jewel',tone,side*.053,-.077,.027,.006,.016,.018);
  }
  if(!whale){
    // Star-lantern: antique brass hoops, floating moonstones, enamel wings.
    shell.profile(C.ink,[[-.109,.084],[-.102,.162],[-.058,.191],[.18,.19],[.292,.155],[.313,.126],[.292,.06],[.186,.038],[.049,.045],[-.049,.036]],.119);
    shell.profile(C.indigo,[[-.094,.115],[-.079,.164],[-.027,.179],[.19,.175],[.232,.124],[.208,.098],[-.049,.075]],.136);
    shell.add('cube',C.slate,0,.065,-.119,.118,.053,.149);
    shell.add('cyl',C.brass,0,.113,-.287,.203,.203,.049);
    shell.add('bell',C.night,0,.113,-.32,.174,.174,.051);
    shell.add('rim',C.gold,0,.113,-.343,.157,.157,.15);
    glow.add('orb',C.amber,0,.113,-.338,.123,.123,.071);
    glow.add('rim',0xf0ffff,0,.113,-.353,.072,.072,.08);
    shell.add('rim',C.brass,0,.11,.108,.114,.114,.147);
    shell.add('cyl',C.lagoon,0,.11,.102,.09,.09,.022);
    sparkle(glow,0xffeb90,0,.11,.12,.069);
    // Both sides are modelled because orbiting and inventory expose all angles.
    for(const s of [-1,1]){
      shell.add('cube',C.brass,s*.071,.103,-.071,.012,.014,.218,.11);
      shell.add('cyl',C.shade,s*.078,.123,-.056,.094,.094,.024,0,Math.PI/2);
      shell.add('cyl',C.gold,s*.095,.123,-.056,.088,.088,.016,0,Math.PI/2);
      shell.add('cyl',C.lagoon,s*.106,.123,-.056,.067,.067,.01,0,Math.PI/2);
      sparkle(glow,0xedffff,s*.115,.123,-.056,.058,true);
      shell.profile(C.brass,[[.168,.147],[.115,.205],[.17,.208],[.233,.172],[.252,.122]],.015,s*.066,.002);
      shell.profile(C.snow,[[.171,.157],[.134,.197],[.169,.198],[.226,.167],[.232,.14]],.013,s*.072,.002);
      glow.add('cube',C.amber,s*.073,.14,-.145,.014,.016,.058);
      shell.add('cube',C.gold,s*.054,.191,-.033,.035,.029,.084);
    }
    shell.add('bell',C.brass,0,.215,-.04,.088,.088,.05,-Math.PI/2);
    glow.add('jewel',C.amber,0,.262,-.04,.056,.081,.056);
    shell.add('rim',C.gold,0,.255,-.04,.102,.102,.086,0,Math.PI/2);
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3;
      orbit.add('jewel',i%2?C.amber:C.gold,Math.sin(a)*.103,Math.cos(a)*.103,-.005,.024,.035,.047,0,0,-a);
    }
  }else{
    // Seafoam whale: two resonant pearls in a broad singing shell, split tail and gold fins.
    shell.profile(C.night,[[-.127,.079],[-.135,.147],[-.057,.183],[.22,.201],[.377,.14],[.342,.048],[.155,.014],[-.035,.031]],.136);
    shell.profile(C.ocean,[[-.113,.108],[-.081,.181],[.117,.195],[.288,.159],[.291,.102],[.135,.068],[-.049,.064]],.164);
    shell.profile(C.foam,[[-.094,.163],[-.052,.189],[.142,.193],[.24,.153],[.137,.127],[.027,.128]],.17);
    shell.profile(C.pearl,[[-.084,.084],[.055,.098],[.177,.077],[.184,.042],[.058,.022],[-.047,.027]],.171);
    shell.add('cube',C.gold,0,.084,-.231,.206,.039,.062);
    for(const s of [-1,1]){
      const sx=s*.078;
      shell.add('cyl',C.ink,sx,.111,-.284,.163,.163,.188);
      shell.add('cyl',C.ocean,sx,.111,-.327,.177,.177,.075);
      shell.add('cyl',C.gold,sx,.111,-.364,.177,.177,.024);
      shell.add('bell',C.slate,sx,.111,-.395,.161,.161,.057);
      shell.add('rim',C.brass,sx,.111,-.421,.126,.126,.15);
      glow.add('orb',s<0?C.cyan:0x46d9ed,sx,.111,-.424,.102,.102,.055);
      glow.add('ball',0xe1ffff,sx,.111,-.449,.052,.052,.018);
      for(let i=0;i<3;i++){
        shell.add('cube',C.brass,s*.092,.128,-.077-i*.031,.016,.063,.017,-.32);
        glow.add('cube',C.cyan,s*.102,.123,-.077-i*.031,.012,.023,.008,-.32);
      }
      shell.add('cyl',C.ink,s*.091,.137,.047,.039,.039,.017,0,Math.PI/2);
      glow.add('orb',C.paper,s*.101,.144,.052,.011,.013,.013);
      shell.profile(C.ocean,[[-.076,.13],[-.179,.193],[-.163,.134],[-.203,.115],[-.078,.079]],.026,s*.037);
      shell.profile(C.gold,[[.127,.085],[.038,.08],[-.007,.017],[.061,.037],[.157,.062]],.026,s*.107,.003);
      shell.add('ball',C.night,s*.058,.122,.099,.056,.052,.074);
      glow.add('cube',C.cyan,s*.061,.121,.137,.022,.012,.009);
    }
    shell.profile(C.ocean,[[.043,.18],[.016,.235],[.099,.217],[.169,.185]],.041);
    shell.profile(C.brass,[[.043,.212],[.036,.224],[.091,.211],[.131,.192]],.046,0,.001);
    shell.add('cube',C.ink,0,.092,.119,.074,.067,.043);
    sparkle(glow,C.cyan,0,.092,.144,.063);
    shell.add('bell',C.night,0,.196,-.212,.092,.092,.036,-Math.PI/2);
    glow.add('orb',C.cyan,0,.214,-.212,.083,.072,.101);
    shell.add('rim',C.gold,0,.215,-.212,.094,.094,.09,0,Math.PI/2);
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4;
      orbit.add('jewel',i%2?C.cyan:0xe1ffff,Math.sin(a)*.115,Math.cos(a)*.115,.044,.019,.031,.041,0,0,-a);
    }
  }
  tips.add('jewel',tone,0,0,-.083,.112,.112,.235);
  tips.add('jewel',0xfff9db,0,0,-.052,.058,.217,.046);
  tips.add('jewel',0xfff9db,0,0,-.052,.238,.051,.046);
  tips.done();emitter.visible=false;shell.done();glow.done();orbit.done();
  kit.set(cacheKey,obj);return obj;
}

export function createWeapon(slot=1,{detail=false}={}){
  return template(Number(slot)===2?2:1,detail).clone(true);
}

export function attachWeapon(wrist){
  const socket=node(wrist,'signal-socket',.01,-.138,0);
  socket.rotation.x=-Math.PI/2;
  const props=[createWeapon(1),createWeapon(2)];
  const emitters=props.map(o=>o.getObjectByName('light-origin'));
  const wheels=props.map(o=>o.getObjectByName('chime'));
  props.forEach(o=>socket.add(o));props[1].visible=false;
  let idx=0, flash=0, switching=0, loading=0, clock=0, lastAttack=false;
  function equip(slot){
    const next=Number(slot)===2?1:0;
    if(next===idx)return;
    props[idx].visible=false;emitters[idx].visible=false;
    idx=next;props[idx].visible=true;switching=1;flash=0;lastAttack=false;
  }
  function update(dt,attacking=false,reloading=false){
    clock+=dt;
    if(attacking&&!lastAttack)flash=1;
    lastAttack=attacking;
    const prop=props[idx],em=emitters[idx];
    const j=switching*switching;
    loading=T.MathUtils.damp(loading,reloading?1:0,12,dt);
    prop.rotation.set(flash*.14-.83*j-.54*loading,.21*j,.36*j+loading*.48);
    prop.position.set(.016*loading,.011*flash-.005*j,.043*flash+.035*j);
    wheels[idx].rotation.z+=dt*(2.65*loading+.45+flash*16);
    wheels[idx].scale.setScalar(1+Math.sin(clock*3.6)*.045);
    em.visible=flash>.1;em.scale.setScalar(.4+.85*flash);
    em.rotation.z=clock*6;
    switching=Math.max(0,switching-dt*3.4);
    flash=Math.max(0,flash-dt*12);
  }
  return {equip,update,getFlashPosition(out=new T.Vector3()){return emitters[idx].getWorldPosition(out);}};
}

// A shared storefront renderer keeps repeated Tab ⇄ Inspect visits from
// exhausting the browser's WebGL context limit. It only runs while inspecting.
let shopRenderer=null, shopUsers=0, idleTimer=0;
export function mountWeaponPreview(canvas){
  const empty={show(){},dispose(){}};
  if(!canvas)return empty;
  const ctx=canvas.getContext('2d',{alpha:true});
  if(!ctx)return empty;
  try{
    if(!shopRenderer)shopRenderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});
  }catch{
    canvas.setAttribute('aria-label','3D preview unavailable');
    return empty;
  }
  clearTimeout(idleTimer);shopUsers++;
  const r=shopRenderer, scene=new T.Scene(), camera=new T.OrthographicCamera(-1,1,.5,-.5,.01,8);
  camera.position.set(0,.21,2);camera.lookAt(0,0,0);
  const light=new T.HemisphereLight(0xfffaff,0xb1bde6,1.7);
  const key=new T.DirectionalLight(0xfff4df,2.3);
  key.position.set(2.7,4,3);
  const rim=new T.DirectionalLight(0x8bdbff,2.8);
  rim.position.set(-2,1,-2);
  const cradle=node(scene,'showroom');
  scene.add(light,key,rim);
  const models=[createWeapon(1,{detail:true}),createWeapon(2,{detail:true})];
  models[0].position.set(0,-.079,.127);
  models[1].position.set(0,-.074,.121);
  models.forEach(g=>cradle.add(g));
  const wheels=models.map(g=>g.getObjectByName('chime'));
  let slot=0, angle=-2.06, pitch=-.12, hold=false, px=0,py=0;
  let frame=0,disposed=false;
  canvas.style.touchAction='none';
  canvas.style.cursor='grab';
  canvas.setAttribute('aria-label','拖动旋转查看 3D 装备');
  function show(value){
    const index=Number(value)===2?1:0;
    if(slot!==index){angle=-2.06;pitch=-.12;}
    slot=index;models.forEach((g,i)=>g.visible=i===slot);
    requestDraw();
  }
  function start(e){
    if(e.button!==0)return;
    hold=true;px=e.clientX;py=e.clientY;
    canvas.style.cursor='grabbing';canvas.setPointerCapture?.(e.pointerId);
    e.preventDefault();e.stopPropagation();
  }
  function rotate(e){
    if(!hold)return;
    angle+=(e.clientX-px)*.014;
    pitch=T.MathUtils.clamp(pitch+(e.clientY-py)*.013,-1.35,1.35);
    px=e.clientX;py=e.clientY;requestDraw();
  }
  function end(){hold=false;canvas.style.cursor='grab';}
  // Render only when opened, resized, switched or dragged; an idle menu
  // should not continually render a second scene and copy it to a 2D canvas.
  function requestDraw(){
    if(!frame&&!disposed&&!document.hidden)frame=requestAnimationFrame(draw);
  }
  function draw(){
    frame=0;
    if(disposed||document.hidden||!canvas.isConnected)return;
    const scale=Math.min(1.5,window.devicePixelRatio||1);
    const w=Math.max(1,Math.round(canvas.clientWidth*scale)),h=Math.max(1,Math.round(canvas.clientHeight*scale));
    if(w<5||h<5)return;
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    // A near top-down inspection turns the long silhouette vertical, so
    // frame it a bit wider while tilting instead of cropping the jewels.
    const aspect=w/h, visibleHeight=Math.max(.51+.31*Math.max(0,Math.abs(Math.sin(pitch))-.12),.86/aspect);
    if(camera.top!==visibleHeight*.5||camera.right!==visibleHeight*.5*aspect){
      camera.top=visibleHeight/2;camera.bottom=-camera.top;
      camera.right=camera.top*aspect;camera.left=-camera.right;camera.updateProjectionMatrix();
    }
    if(r.domElement.width!==w||r.domElement.height!==h)r.setSize(w,h,false);
    cradle.rotation.set(pitch,angle,-.085,'XYZ');
    wheels[slot].rotation.z=angle*.19;
    r.render(scene,camera);ctx.clearRect(0,0,w,h);ctx.drawImage(r.domElement,0,0);
  }
  const events=[['pointerdown',start],['pointermove',rotate],['pointerup',end],
    ['pointercancel',end],['lostpointercapture',end]];
  for(const [key,fn] of events)canvas.addEventListener(key,fn);
  const resize=typeof ResizeObserver==='function'?new ResizeObserver(requestDraw):null;
  resize?.observe(canvas);
  document.addEventListener('visibilitychange',requestDraw);
  window.addEventListener('resize',requestDraw);
  show(1);
  return {show,dispose(){
    if(disposed)return;
    disposed=true;cancelAnimationFrame(frame);resize?.disconnect();
    document.removeEventListener('visibilitychange',requestDraw);
    window.removeEventListener('resize',requestDraw);
    for(const [key,fn] of events)canvas.removeEventListener(key,fn);
    scene.clear();ctx.clearRect(0,0,canvas.width,canvas.height);
    if(--shopUsers===0)idleTimer=setTimeout(()=>{
      if(shopUsers||!shopRenderer)return;
      shopRenderer.dispose();shopRenderer.forceContextLoss();shopRenderer=null;
    },15000);
  }};
}
