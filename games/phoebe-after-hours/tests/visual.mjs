// Test-only inspection of the live scene; this plugin is never loaded by the
// normal Vite server or build. It exposes no mutable game API in the bundle.
import assert from 'node:assert/strict'

export const observeRenderer = {
  name:'after-hours-test-frame',
  apply:'serve',
  transform(source,id){
    const file=id.split('?')[0].replaceAll('\\','/')
    if(!file.endsWith('/src/main.js'))return
    return source + '\nif (testing) window.__QA_FRAME__ = () => ({hero,renderer,camera,scene,agents});'
  }
}

function sampleFrame() {
  const {hero,renderer,camera,scene}=window.__QA_FRAME__()
  const gl=renderer.getContext(), width=gl.drawingBufferWidth, height=gl.drawingBufferHeight
  const state=window.__PHOEBE_TEST__.state()
  const prop=hero.root.getObjectByName(state.weapon===2?'whale-song':'starlight')
  if(!prop?.visible)throw Error('Equipped model not in the current scene')
  // Draw the exact same frozen frame with and without each object. Counting
  // its visible pixels detects off-screen and fully occluded geometry too.
  function render(){
    renderer.render(scene,camera)
    const pixels=new Uint8Array(width*height*4)
    gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
    return pixels
  }
  const all=render()
  const bounds=renderer.domElement.getBoundingClientRect()
  const hud=Array.from(document.querySelectorAll('.ah-feedback,.ah-prompt,.ah-guide,.ah-vitals,.ah-mag,#ah-map'))
    .filter(el=>el.checkVisibility?.({opacityProperty:true,visibilityProperty:true})??el.getClientRects().length)
    .map(el=>{
      const r=el.getBoundingClientRect()
      return [(r.left-bounds.left)*width/bounds.width,(r.top-bounds.top)*height/bounds.height,
        (r.right-bounds.left)*width/bounds.width,(r.bottom-bounds.top)*height/bounds.height]
    })
  function coverage(object){
    const visible=object.visible
    let alt
    try{object.visible=false;alt=render()}finally{object.visible=visible}
    let pixels=0,clearOfHud=0,sum=0,x0=width,x1=-1,y0=height,y1=-1
    for(let i=0;i<all.length;i+=4){
      const d=Math.max(Math.abs(all[i]-alt[i]),Math.abs(all[i+1]-alt[i+1]),Math.abs(all[i+2]-alt[i+2]))
      if(d<8)continue
      const x=(i/4)%width,y=height-1-Math.floor(i/(width*4))
      pixels++;sum+=x
      if(!hud.some(([l,t,r,b])=>x>=l&&x<=r&&y>=t&&y<=b))clearOfHud++
      x0=Math.min(x0,x);x1=Math.max(x1,x)
      y0=Math.min(y0,y);y1=Math.max(y1,y)
    }
    return {pixels,clearOfHud,centroidX:pixels?Math.round(sum/pixels):null,bounds:[x0,y0,x1,y1]}
  }
  try{
    return {slot:state.weapon,aiming:state.aiming,width,height,gear:coverage(prop),hero:coverage(hero.root)}
  }finally{renderer.render(scene,camera)}
}

export async function checkFraming(page,capture){
  const shots=[]
  const settle=async()=>page.evaluate(()=>new Promise(resolve=>{
    let n=12
    function tick(){if(--n)requestAnimationFrame(tick);else resolve()}
    requestAnimationFrame(tick)
  }))
  await page.mouse.move(610,350)
  for(const slot of [1,2]){
    await page.keyboard.press(String(slot))
    try{
      for(const aim of [false,true]){
        if(aim)await page.mouse.down({button:'right'})
        await settle()
        const view=await page.evaluate(sampleFrame)
        shots.push(view)
        assert.equal(view.slot,slot,'Unexpected equipment slot')
        assert.equal(view.aiming,aim,'Unexpected aim state')
        console.log('Framing:',JSON.stringify(view))
        await capture((10+shots.length+1)+'-slot'+slot+(aim?'-aim':'-walk'))
      }
    }finally{await page.mouse.up({button:'right'})}
  }
  await page.keyboard.press('1')
  await settle()
  for(const view of shots){
    const area=view.width*view.height
    assert(view.hero.pixels>area*.008,'Player missing from frame')
    assert(view.hero.centroidX<view.width*.48,'Player is not on the left')
    assert(view.gear.clearOfHud>area*(view.aiming?.002:.0008),'Equipped model is occluded or outside the frame')
  }
  return shots
}
