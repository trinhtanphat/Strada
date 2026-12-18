import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const live=process.env.STRADA_TRAINING_ASSETS;
const dist=path.resolve('dist');
const chromePath=process.env.CHROMIUM_EXE;
assert.ok(live&&chromePath&&fs.existsSync(chromePath));
const type={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.png':'image/png','.mp3':'audio/mpeg'};
const server=http.createServer((q,p)=>{
 const u=new URL(q.url,'http://127.0.0.1');
 const part=u.pathname==='/'?'index.html':decodeURIComponent(u.pathname.slice(1));
 if(!/^[a-zA-Z0-9._/-]+$/.test(part)||part.split('/').includes('..'))return p.writeHead(404).end();
 const a=path.join(dist,part),b=path.join(live,part);
 const file=fs.existsSync(a)&&fs.statSync(a).isFile()?a:b;
 if(!fs.existsSync(file)||!fs.statSync(file).isFile())return p.writeHead(404).end();
 const length=fs.statSync(file).size;
 p.writeHead(200,{'Content-Type':type[path.extname(file)]||'application/octet-stream','Content-Length':length});fs.createReadStream(file).pipe(p);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const uri='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:chromePath,headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--disable-background-networking']});
const reports=[];
try{
 for(const mobile of [false,true]){
  const ctx=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:960,height:630},deviceScaleFactor:mobile?2:1,isMobile:mobile,hasTouch:mobile});
  const page=await ctx.newPage();const errors=[];const bad=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',res=>{if(res.status()>=400&&res.url().includes(uri))bad.push([res.status(),res.url()]);});
  await page.goto(uri+'/tap-lai.html?diagnostics',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.ready&&getComputedStyle(document.querySelector('.qs3d-training')).display!=='none',{},{timeout:135000});
  await page.evaluate(()=>{app.restart(105,'drive');app.prefs.traffic=false;app.state.traffic=[];});
  const panel=page.locator('.qs3d-training');const wheel=panel.locator('[data-wheel]');
  const bounds=await panel.boundingBox(),vs=page.viewportSize();
  assert.ok(bounds.x>=0&&bounds.x+bounds.width<=vs.width+1,[bounds,vs]);
  assert.ok(bounds.height<vs.height*.24,[bounds,vs]);
  const initial=await page.evaluate(()=>app.prefs.camera);
  await panel.locator('[data-a=camera]').click();
  await page.waitForFunction(initial=>app.prefs.camera===(initial+1)%5,initial);
  await panel.locator('[data-a=leftSignal]').click();
  await page.waitForFunction(()=>state.trainingSignal==='left'&&game.car.userData.trainingSignalLamps?.left?.some(light=>light.visible));
  await panel.locator('[data-a=rightSignal]').click();
  await page.waitForFunction(()=>state.trainingSignal==='right'&&game.car.userData.trainingSignalLamps?.right?.some(light=>light.visible));
  await panel.locator('[data-a=rightSignal]').click();
  await page.waitForFunction(()=>state.trainingSignal==='off'&&game.car.userData.trainingSignalLamps.right.every(light=>!light.visible));
  if(!mobile){
   await panel.locator('[data-a=parking]').click();await page.keyboard.down('w');
   await page.waitForFunction(()=>state.hand>.8&&state.throttle<.01);
   await page.keyboard.up('w');await panel.locator('[data-a=parking]').click();
  }
  if(mobile){
   const cdp=await ctx.newCDPSession(page);
   const b=await wheel.boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2,r=b.width*.36;
   const touch=async(type,p=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:p});
   await touch('touchStart',[{x,y:y-r}]);await touch('touchMove',[{x:x+r,y}]);
   await page.waitForFunction(()=>app.training.wheel>.6&&state.steer>.04);
   await touch('touchEnd');
   await page.waitForFunction(()=>app.training.wheel===0);
   await touch('touchStart',[{x,y:y-r}]);await touch('touchMove',[{x:x-r,y}]);
   await page.waitForFunction(()=>app.training.wheel<-.6&&state.steer<-.04);
   await touch('touchCancel');await page.waitForFunction(()=>app.training.wheel===0);
   await touch('touchStart',[{x,y:y-r}]);await touch('touchMove',[{x:x+r,y}]);
   await page.waitForFunction(()=>app.training.wheel>.6);
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>app.menu.page==='pause'&&app.training.wheel===0&&app.training.root.hidden);
   await touch('touchEnd');await page.keyboard.press('Escape');
   await page.waitForFunction(()=>!app.menu.page&&!app.training.root.hidden);
  }
  await panel.locator('[data-a=reverse]').click();
  await page.waitForFunction(()=>state.trainingDirection==='R');
  await page.keyboard.down('w');
  await page.waitForFunction(()=>state.d<104.50&&state.gear===-1&&state.reverseLight===1,{},{timeout:16000});
  const backwards=await page.evaluate(()=>({d:state.d,speed:state.kmh}));
  await panel.locator('[data-a=reverse]').click();
  assert.equal(await page.evaluate(()=>app.training.direction),'R');
  await page.keyboard.up('w');await page.keyboard.down('s');
  await page.waitForFunction(()=>state.kmh<=.25,{},{timeout:16000});await page.keyboard.up('s');
  await panel.locator('[data-a=reverse]').click();
  await page.waitForFunction(()=>state.trainingDirection==='D');
  await panel.locator('summary').click();await panel.locator('[data-trans]').selectOption('manual');
  await page.waitForFunction(()=>state.manual===true);
  await panel.locator('[data-keys] label').filter({hasText:'Tăng số'}).locator('select').selectOption('KeyI');
  await panel.locator('summary').click();
  await page.evaluate(()=>{state.vel=11;state.started=true;});
  await page.keyboard.press('i');
  await page.waitForFunction(()=>state.gear===2);
  await page.keyboard.press('z');
  await page.waitForFunction(()=>state.gear===1);
  const c=await page.evaluate(()=>({w:document.querySelector('#world').width,h:document.querySelector('#world').height}));
  assert.ok(c.w>0&&c.h>0);
  if(process.env.STRADA_TRAINING_SHOTS)await page.screenshot({path:path.join(process.env.STRADA_TRAINING_SHOTS,mobile?'training-390.png':'training-960.png')});
  assert.deepEqual(errors,[]);assert.deepEqual(bad.filter(([s,url])=>!url.endsWith('favicon.ico')),[]);
  console.log('RENDERED_CONTROL_PASS '+(mobile?'portrait-touch':'desktop')); reports.push({mobile,viewport:vs,panelHeight:bounds.height,buffer:c,backwards,paddleGear:1,signal:true,wheelTouch:mobile});
  await ctx.close();
 }
 console.log(JSON.stringify(reports));console.log('TRAINING_PUBLIC_ASSETS_BROWSER_PASS');
}finally{await browser.close();server.close();}
