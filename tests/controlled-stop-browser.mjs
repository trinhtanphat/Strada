import assert from 'node:assert/strict';
import fs from 'node:fs';import path from 'node:path';import http from 'node:http';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
const root=path.resolve('dist-controlled-stop'),exe=process.env.CHROME_PATH,name='tap-dung-truoc-vach';
assert(exe&&fs.existsSync(exe));
const files=[name+'.html',...fs.readdirSync(path.join(root,'assets')).map(n=>'assets/'+n)];
assert.equal(files.length,2);
const allow=new Set(files);
const sha=p=>createHash('sha256').update(fs.readFileSync(path.join(root,p))).digest('hex');
const httpd=http.createServer((req,res)=>{
  const file=new URL(req.url,'http://127.0.0.1').pathname.slice(1);
  if(req.method!=='GET'||!allow.has(file))return res.writeHead(404).end();
  res.writeHead(200,{'Content-Type':file.endsWith('html')?'text/html; charset=utf-8':'text/javascript','Cache-Control':'no-store'});
  fs.createReadStream(path.join(root,file)).pipe(res);
});
await new Promise(r=>httpd.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+httpd.address().port;
const browser=await chromium.launch({executablePath:exe,headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--disable-background-networking']});
const outcomes=[];
try{
 for(const mobile of [false,true]){
  const context=await browser.newContext(mobile?{viewport:{width:390,height:844},hasTouch:true,isMobile:true,deviceScaleFactor:1}:{viewport:{width:790,height:510}});
  try{
   const page=await context.newPage(),faults=[],network=[],outside=[];
   page.on('pageerror',e=>faults.push(e.message));
   page.on('response',x=>network.push([x.url(),x.status()]));
   await page.route('**/*',r=>{
    const q=r.request();if(q.url().startsWith(origin+'/')&&q.method()==='GET')return r.continue();
    outside.push(q.url());return r.abort();
   });
   await page.addInitScript(()=>{
    let draws=0;
    for(const method of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']){
      const original=WebGL2RenderingContext.prototype[method];
      if(original)WebGL2RenderingContext.prototype[method]=function(...args){draws++;return original.apply(this,args)};
    }
    Object.defineProperty(window,'controlledStopQaDraws',{get:()=>draws});
   });
   await page.goto(origin+'/'+name+'.html',{waitUntil:'load'});
   await page.waitForFunction(()=>window.controlledStopQaDraws>10&&document.querySelector('#status').dataset.phase==='release',null,{timeout:18000});
   const scene=await page.evaluate(()=>({draws:window.controlledStopQaDraws,hasContext:document.querySelector('#world').getContext('webgl2') instanceof WebGL2RenderingContext,
     window:[innerWidth,innerHeight],failureHidden:document.querySelector('#failure').hidden,
     localStorageKeyCount:localStorage.length}));
   assert(scene.hasContext&&scene.failureHidden&&scene.localStorageKeyCount===0);
   const touch=mobile?await context.newCDPSession(page):null;
   const activate=async sel=>{const loc=page.locator(sel);if(mobile)await loc.tap();else await loc.click();};
   const hold=async (which,key,on)=>{
    if(!mobile){await (on?page.keyboard.down(key):page.keyboard.up(key));return}
    let touchPoints=[];
    if(on){const box=await page.locator('[data-hold="'+which+'"]').boundingBox();
      assert(box&&box.width>=42&&box.height>=44);
      touchPoints=[{x:box.x+box.width/2,y:box.y+box.height/2,id:1}];
    }
    await touch.send('Input.dispatchTouchEvent',{type:on?'touchStart':'touchEnd',touchPoints});
   };
   if(mobile)await activate('#parking');else await page.keyboard.press('k');
   await page.waitForFunction(()=>document.querySelector('#parking').getAttribute('aria-pressed')==='false');
   await hold('throttle','w',true);
   await page.waitForFunction(()=>{const d=document.querySelector('#distance').value;return Number(d)>0&&Number(d)<=3.2;},null,{timeout:24000});
   await hold('throttle','w',false);
   await hold('brake','s',true);
   await page.waitForFunction(()=>document.querySelector('#status').dataset.phase==='secure',null,{timeout:14000});
   await hold('brake','s',false);
   if(mobile)await activate('#parking');else await page.keyboard.press('k');
   await page.waitForFunction(()=>document.querySelector('#status').dataset.phase==='done',null,{timeout:12000});
   const end=await page.evaluate(()=>({speed:document.querySelector('#speed').value||document.querySelector('#speed').textContent,
    gap:Number(document.querySelector('#distance').value),result:document.querySelector('#status').textContent,draws:window.controlledStopQaDraws,
    storage:localStorage.length}));
   assert.equal(end.speed,'0 km/h');assert(end.gap>=.25&&end.gap<=3.8);assert(end.draws>scene.draws);assert.equal(end.storage,0);
   await activate('#reset');
   await page.waitForFunction(()=>document.querySelector('#status').dataset.phase==='release');
   assert.deepEqual(faults,[]);assert.deepEqual(outside,[]);
   assert(network.length===2&&network.every(([,s])=>s===200),JSON.stringify(network));
   outcomes.push({input:mobile?'touch':'keyboard',scene,end,network:network.map(([url,s])=>[new URL(url).pathname,s])});
  }finally{await context.close();}
 }
 const proof={artifacts:Object.fromEntries(files.map(f=>[f,sha(f)])),outcomes,engine:'Chromium WebGL2 SwiftShader, isolated loopback, no physical iPhone or FPS claims'};
 if(process.env.STOP_PROOF)fs.writeFileSync(process.env.STOP_PROOF,JSON.stringify(proof,null,2)+'\n');
 console.log(JSON.stringify(proof));
}finally{await browser.close();httpd.close();}