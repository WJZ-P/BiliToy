import * as T from 'three'

// Scene membership is separate from the reusable gameplay pool. A hidden
// Object3D still receives matrix updates, so park both rig and floor shadow.
export function createActorStage(scene){
  const geometry=new T.CircleGeometry(.33,16)
  const material=new T.MeshBasicMaterial({color:0x02070e,transparent:true,opacity:.48,depthWrite:false})
  const shadows=new WeakMap(),mounted=new Map()
  function sync(shadow,actor){
    const {visible,position}=actor.root
    shadow.visible=visible
    if(visible)shadow.position.set(position.x,.026,position.z)
  }
  function mount(actor){
    let shadow=shadows.get(actor)
    if(!shadow){
      shadow=new T.Mesh(geometry,material)
      shadow.rotation.x=-Math.PI/2
      shadows.set(actor,shadow)
    }
    if(actor.root.parent!==scene)scene.add(actor.root)
    if(shadow.parent!==scene)scene.add(shadow)
    actor.root.visible=true
    mounted.set(actor,shadow)
    sync(shadow,actor)
    return shadow
  }
  function retire(e){
    const {actor}=e,shadow=mounted.get(actor)
    actor.root.visible=e.active=false
    e.attack=e.wake=0
    if(!shadow)return // Already parked during a previous reset.
    shadow.visible=false
    // The announcer is visible in the theatre before its encounter activates.
    // The gate and checkpoint code reveal it by toggling root.visible directly.
    if(e.boss)return
    scene.remove(actor.root,shadow)
    mounted.delete(actor)
  }
  return {mount,retire,updateShadows(){mounted.forEach(sync)}}
}
