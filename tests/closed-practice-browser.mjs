import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {chromium} from 'playwright';
const root=path.resolve('dist-closed-practice'),exe=process.env.CHROME_PATH;
assert.ok(exe&&fs.existsSync(exe));
const server=http.createServer((req,res)=>{
 const name=new URL(req.url,'http://127.0.0.1').pathname.slice(1)||'tap-quay-dau.html';
 if(!/^(?:tap-quay-dau\.html|assets\/tap-quay-dau-[A-Za-z0-9_-]+\.js)$/.test(name))return res.writeHead(404).end();
 const file=path.join(root,name);
 if(!fs.existsSync(file))return res.writeHead(404).end();
 res.writeHead(200,{'Content-Type':file.endsWith('.html')?'text/html; charset=utf-8':'text/javascript'});fs.createReadStream(file).pipe(res);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:exe,headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--disable-background-networking']});
try{
 const page=await browser.newPage({viewport:{width:790,height:510}}),errs=[];
 page.on('pageerror',e=>errs.push(e.message));
 await page.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());
 await page.goto(origin+'/tap-quay-dau.html?diagnostics');
 await page.waitForFunction(()=>window.__closedPractice?.session.tickCount>15,null,{timeout:25000});
 const scene=await page.evaluate(()=>{const a=window.__closedPractice;
  return {occupancy:a.occupancy(),rails:a.view.barriers.children.length,programs:a.view.r.info.programs.length,isWebGL2:a.view.r.getContext() instanceof WebGL2RenderingContext,
   actorCount:a.view.actors,d:a.session.state.d,l:a.session.state.l};});
 assert.equal(scene.isWebGL2,true);assert.ok(scene.rails>=4&&scene.programs>=3);assert.equal(scene.actorCount,1);
 assert.equal(scene.occupancy.vehicleCount,0);assert.equal(scene.occupancy.coverage,'complete');
 await page.locator('[data-observe]').click();
 await page.keyboard.press('c'); // from overhead back to chase
 await page.keyboard.press('k');await page.keyboard.press('j');
 await page.waitForFunction(()=>!window.__closedPractice.controls.parkingBrake&&window.__closedPractice.controls.signal==='left');
 await page.keyboard.down('w');
 await page.waitForFunction(()=>window.__closedPractice.session.state.d>=558,null,{timeout:16000});
 await page.keyboard.up('w');
 const start=await page.evaluate(()=>{const s=window.__closedPractice.session.state;return {d:s.d,l:s.l,yaw:s.yaw};});
 await page.keyboard.down('a');
 await page.waitForFunction(start=>{const s=window.__closedPractice.session.state;return s.yaw-start.yaw< -2.72&&s.l<start.l-7;},start,{timeout:18000});
 await page.keyboard.up('a');
 const end=await page.evaluate(()=>{const a=window.__closedPractice,s=a.session.state;return {d:s.d,l:s.l,yaw:s.yaw,speed:s.kmh,contacts:a.session.contacts,heading:a.hud().result.phases[3].headingDeg,grading:a.hud().result.phases[3]};});
 assert.ok(end.yaw-start.yaw< -2.72&&end.contacts===0);
 assert.ok(end.heading>=145||end.grading.status==='practiced',JSON.stringify(end.grading));
 await page.waitForFunction(()=>window.__closedPractice.session.state.d<555.7,null,{timeout:10000});
 await page.keyboard.down('s');
 await page.waitForFunction(()=>window.__closedPractice.session.state.kmh<=.25,null,{timeout:10000});
 await page.keyboard.up('s');await page.keyboard.press('k');
 const secured=await page.evaluate(()=>{const a=window.__closedPractice;return {parked:a.controls.parkingBrake,speed:a.session.state.kmh,d:a.session.state.d,snapshot:a.hud()};});
 assert.ok(secured.parked&&secured.speed<=.25);
 if(process.env.CLOSED_PRACTICE_SCREENSHOT)await page.screenshot({path:process.env.CLOSED_PRACTICE_SCREENSHOT});
 assert.deepEqual(errs,[]);
 console.log(JSON.stringify({scene,start,end,secured}));
 console.log('CLOSED_PRACTICE_REAL_KEYBOARD_WEBGL_PASS');
}finally{await browser.close();server.close();}
