// Rendering budgets, not performance claims. In particular, an unidentified
// adapter may be a software renderer. Never assume it can carry the HD tier.
const hardware=Object.freeze({
  path:'hardware-likely',maxWidth:1920,maxHeight:1200,maxDpr:1.5,fpsLimit:60,compactModels:false
});
const unknown=Object.freeze({
  path:'unknown',maxWidth:1024,maxHeight:640,maxDpr:1,fpsLimit:30,compactModels:true
});
const software=Object.freeze({
  path:'software',maxWidth:800,maxHeight:500,maxDpr:1,fpsLimit:24,compactModels:true
});

export function renderProfile(adapter,masked=false){
  if(typeof adapter!=='string')return unknown;
  // Software markers take priority over any vendor wrapper, e.g. ANGLE.
  if(/swiftshader|llvmpipe|softpipe|swrast|lavapipe|software (?:renderer|adapter|rasterizer)|microsoft basic render|\bwarp\b/i.test(adapter))return software;
  if(!masked&&/\b(?:nvidia|geforce|quadro|amd|radeon|intel|apple|adreno|mali|powervr|xclipse|tegra)\b/i.test(adapter))return hardware;
  return unknown;
}

// Apply the player's quality setting *after* constraining the viewport. A big
// desktop at the cap must still respond to the 65%–100% resolution slider.
export function renderBufferSize(profile,width,height,dpr=1,quality=1){
  const w=Number.isFinite(width)?Math.max(1,width):1;
  const h=Number.isFinite(height)?Math.max(1,height):1;
  const ratio=Number.isFinite(dpr)&&dpr>0?dpr:1;
  const budget=Math.min(ratio,profile.maxDpr,profile.maxWidth/w,profile.maxHeight/h);
  const scale=budget*(Number.isFinite(quality)?Math.min(1,Math.max(.65,quality)):1);
  return {width:Math.max(1,Math.round(w*scale)),height:Math.max(1,Math.round(h*scale))};
}
