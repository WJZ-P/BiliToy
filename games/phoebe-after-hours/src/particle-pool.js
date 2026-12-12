import * as T from 'three';

const LIFE=.35, CAPACITY=128;

// One batch of falling cubes. Even an overlapping chain of effects has a
// fixed memory budget. These sprites are visual only, never gameplay state.
export function createParticlePool(scene,random=Math.random){
  const geometry=new T.BoxGeometry(1,1,1);
  // Three's stock instanceColor is RGB. A four-component instanced *color*
  // attribute feeds MeshBasicMaterial's built-in vertex-alpha path instead,
  // keeping individual fades, fog and color-space conversion without shaders.
  const color=new T.InstancedBufferAttribute(new Float32Array(CAPACITY*4),4);
  color.setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('color',color);
  const material=new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false});
  const batch=new T.InstancedMesh(geometry,material,CAPACITY);
  batch.name='after-hours-sparks';
  batch.count=0;batch.visible=false;batch.matrixAutoUpdate=false;
  batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
  batch.boundingSphere=new T.Sphere();
  scene.add(batch);

  const transforms=batch.instanceMatrix.array;
  const velocity=new Float32Array(CAPACITY*3),life=new Float64Array(CAPACITY);
  const tint=new T.Color(),bounds=new T.Box3(),point=new T.Vector3();
  let disposed=false;

  function clearFX(){
    batch.count=0;batch.visible=false;bounds.makeEmpty();
  }
  // All lifetimes are identical, so expired particles are always a prefix.
  // Keep the newest effects when full instead of growing the scene or pool.
  function discard(n){
    if(n<=0)return;
    const total=batch.count;
    if(n>=total){clearFX();return;}
    transforms.copyWithin(0,n*16,total*16);
    color.array.copyWithin(0,n*4,total*4);
    velocity.copyWithin(0,n*3,total*3);
    life.copyWithin(0,n,total);
    batch.count-=n;
  }
  function publish(){
    // Moving instances must not retain the bounding sphere of the first
    // impact. Account for the diagonal of the largest cube (side < .07).
    bounds.getBoundingSphere(batch.boundingSphere);
    batch.boundingSphere.radius+=.061;
    batch.instanceMatrix.needsUpdate=true;
    color.needsUpdate=true;
    batch.visible=true;
  }
  function burst(pos,hex,n=5){
    if(disposed||!Number.isFinite(n)||n<1)return;
    n=Math.min(CAPACITY,Math.floor(n));
    discard(batch.count+n-CAPACITY);
    tint.set(hex);
    const end=batch.count+n;
    for(let i=batch.count;i<end;i++){
      const m=i*16,v=i*3,s=.025+random()*.045;
      // InstancedMesh initializes every transform to identity. These
      // unrotated cubes only change diagonal scale and translation.
      transforms[m]=transforms[m+5]=transforms[m+10]=s;
      transforms[m+12]=pos.x;transforms[m+13]=pos.y;transforms[m+14]=pos.z;
      velocity[v]=(random()-.5)*2.9;
      velocity[v+1]=(.25+random())*2.9;
      velocity[v+2]=(random()-.5)*2.9;
      life[i]=LIFE;
      color.setXYZW(i,tint.r,tint.g,tint.b,1);
    }
    batch.count=end;bounds.expandByPoint(pos);publish();
  }
  function advanceFX(dt){
    if(!batch.count||!Number.isFinite(dt)||dt<=0)return;
    let expired=0;
    while(expired<batch.count&&life[expired]<=dt+1e-9)expired++;
    discard(expired);
    if(!batch.count)return;
    bounds.makeEmpty();
    for(let i=0;i<batch.count;i++){
      const m=i*16+12,v=i*3;
      transforms[m]+=velocity[v]*dt;
      transforms[m+1]+=velocity[v+1]*dt;
      transforms[m+2]+=velocity[v+2]*dt;
      velocity[v+1]-=6*dt;
      life[i]-=dt;color.setW(i,Math.min(1,life[i]*4));
      bounds.expandByPoint(point.fromArray(transforms,m));
    }
    publish();
  }
  function dispose(){
    if(disposed)return;
    disposed=true;clearFX();
    batch.removeFromParent();batch.dispose();geometry.dispose();material.dispose();
  }
  return {burst,advanceFX,clearFX,dispose};
}
