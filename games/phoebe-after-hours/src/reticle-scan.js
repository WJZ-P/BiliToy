import * as T from 'three';

// A preview reads the current pose every time. No rate limiting or cached
// hit result: pointer events between animation frames still do a fresh scan.
export function createReticleScan({camera,hero,agents,block}){
  const p=hero.root.position;
  const ray=new T.Ray(),sphere=new T.Sphere(),contact=new T.Vector3(),farPoint=new T.Vector3();
  const tip=new T.Vector3(),chestPoint=new T.Vector3(),endPoint=new T.Vector3();

  function sample(preview){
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
    // The HUD only needs a label. The remaining tests can reject a candidate,
    // never create one. A full scan still needs both points even on a miss.
    if(preview&&!victim)return '';

    // Never return the preview scratch vectors: a thrown item's flight keeps
    // its original start position alive across subsequent HUD updates.
    const origin=hero.getFlashPosition(preview?tip:new T.Vector3());
    const chest=(preview?chestPoint.copy(p):p.clone()).setY(1.04);
    const pos=ray.at(Math.max(dist,.01),preview?endPoint:new T.Vector3());
    const clip=block(chest,origin,.012,true);
    if(clip<1){
      if(preview)return '';
      origin.lerp(chest,Math.min(1,1-clip+.02));
      return {origin:chest,pos:origin,victim:null,part:''};
    }
    const reach=block(origin,pos,.006,true);
    if(preview)return reach<1?'':part;
    if(reach<1)return {origin,pos:origin.clone().lerp(pos,reach),victim:null,part:''};
    return {origin,pos,victim,part};
  }
  return {scan:()=>sample(false),previewPart:()=>sample(true)};
}
