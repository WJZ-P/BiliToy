import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const {chromium}=await import(pathToFileURL(resolve(process.env.PLAYWRIGHT_CORE)).href);
const root=process.argv[2]||pathToFileURL(resolve('dist/index.html')).href;
const url=root+'?smoke=1';
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=2']});
const errors=[];
async function open(ctx){
 const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));p.on('requestfailed',e=>errors.push(e.url()+' '+e.failure()?.errorText));await p.goto(url);return p;
}
try{
 const p=await open(await browser.newContext({viewport:{width:1120,height:770}}));
 await p.getByRole('button',{name:'出发巡夜'}).waitFor();
 if(process.env.KIMI_QA)await p.screenshot({path:process.env.KIMI_QA+'/kimi-title.png'});
 await p.getByRole('button',{name:'出发巡夜'}).click();
 await p.waitForFunction(()=>window.kimiSmoke.get().assets&&window.kimiSmoke.get().en>0);
 const ox=await p.evaluate(()=>window.kimiSmoke.get().x);
 await p.keyboard.down('KeyD');
 await p.waitForFunction(x=>window.kimiSmoke.get().x>x+25,ox);
 await p.keyboard.up('KeyD');
 await p.keyboard.press('KeyF');
 await p.waitForFunction(()=>window.kimiSmoke.get().auto&&window.kimiSmoke.get().shots>0);
 if(process.env.KIMI_QA)await p.screenshot({path:process.env.KIMI_QA+'/kimi-game.png'});
 await p.keyboard.press('Escape');
 await p.getByRole('button',{name:'继续巡夜'}).waitFor();
 const x=await p.evaluate(()=>window.kimiSmoke.get().x);
 await p.keyboard.down('KeyA');await p.waitForTimeout(140);await p.keyboard.up('KeyA');
 assert.equal(await p.evaluate(()=>window.kimiSmoke.get().x),x);
 await p.getByRole('button',{name:'继续巡夜'}).click();
 await p.waitForFunction(()=>!window.kimiSmoke.get().paused);
 await p.close();

 const q=await open(await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true}));
 await q.getByRole('button',{name:'出发巡夜'}).tap();
 await q.waitForFunction(()=>window.kimiSmoke.get().touchUsed&&window.kimiSmoke.get().shots>0);
 const b=await q.locator('#stick').boundingBox();
 const c=await q.context().newCDPSession(q), y=b.y+b.height/2;
 const m=await q.evaluate(()=>window.kimiSmoke.get().x);
 await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:b.x+b.width-5,y}]});
 await q.waitForFunction(x=>window.kimiSmoke.get().x>x+25,m);
 await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 await q.getByRole('button',{name:'闪避'}).tap();
 await q.waitForFunction(()=>document.getElementById('touchDash').disabled);
 if(process.env.KIMI_QA)await q.screenshot({path:process.env.KIMI_QA+'/kimi-phone.png'});
 assert.equal(await q.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 assert.deepEqual(errors,[]);
 console.log('Browser: standalone Chromium, portrait touch, asset decode, automatic shooting, dodge, and pause.');
}finally{await browser.close();}
