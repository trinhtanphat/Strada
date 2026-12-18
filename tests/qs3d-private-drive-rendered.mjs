import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {once} from 'node:events';
import {spawn,spawnSync} from 'node:child_process';
import {createPrivateDrive} from '../server/qs3d-private-drive.mjs';
import {createStradaRouter} from '../server/qs3d-strada-static-router.mjs';
const chrome=process.env.CHROME_PATH,staticRoot=process.env.STRADA_STATIC_ROOT;
if(!chrome||!staticRoot)throw Error('Set CHROME_PATH and immutable STRADA_STATIC_ROOT');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'strada-rendered-isolation-'));
const privateDir=path.join(temp,'operator');
let ws,chromeProc,drive,server;
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const fingerprint=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
async function listen(route){
 const s=http.createServer({headersTimeout:8000,requestTimeout:12000},async(req,res)=>{try{await route(req,res)}
 catch{if(!res.headersSent&&!res.destroyed)res.writeHead(503).end();else res.destroy();}});
 await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));return s;
}
function urls(s){return 'http://127.0.0.1:'+s.address().port;}
function secureDirectory(){
 fs.mkdirSync(privateDir,{mode:0o700});
 if(process.platform!=='win32')return;
 const who=spawnSync('whoami.exe',['/user','/fo','csv','/nh'],{encoding:'utf8',timeout:7000});
 const sid=who.stdout?.match(/S-1-[\d-]+/)?.[0];
 if(who.status!==0||!sid)throw Error('Unable to establish current process identity');
 const acl=spawnSync('icacls.exe',[privateDir,'/inheritance:r','/grant:r','*'+sid+':(OI)(CI)F'],{encoding:'utf8',timeout:7000});
 if(acl.status!==0)throw Error('Private staging NTFS ACL failed');
 const aclProof=spawnSync('icacls.exe',[privateDir],{encoding:'utf8',timeout:7000});
 if(aclProof.status!==0||/\(I\)/.test(aclProof.stdout)||/Everyone|BUILTIN\\Users|Authenticated Users/i.test(aclProof.stdout))throw Error('Unverified private staging ACL');
}
async function until(fn,label,ms=35000){
 const end=Date.now()+ms;
 do{const v=await fn();if(v)return v;await sleep(120)}while(Date.now()<end);
 throw Error('Stage timeout: '+label);
}
try{
 secureDirectory();
 const issue=spawnSync(process.execPath,['tools/qs3d-issue-drive-host.mjs',privateDir],{env:{...process.env,STRADA_PRIVATE_DRIVE_ACK_WINDOWS_ACL:'1'},encoding:'utf8',timeout:10000});
 assert.equal(issue.status,0);assert.match(issue.stdout,/No credentials printed/);
 let token=fs.readFileSync(path.join(privateDir,'host-token.txt'),'utf8').trim(),hostHash=fs.readFileSync(path.join(privateDir,'host-sha256.txt'),'utf8').trim();
 assert(!issue.stdout.includes(token)&&!issue.stdout.includes(hostHash));
 const solo=await listen(createStradaRouter({staticRoot}));
 try {
  assert.equal((await fetch(urls(solo)+'/api/drive')).status,404);
  assert.equal((await fetch(urls(solo)+'/api/drive',{method:'POST'})).status,405);
 }finally{await new Promise(resolve=>solo.close(resolve))}
 let route;
 server=await listen((req,res)=>route(req,res));
 const origin=urls(server);
 drive=createPrivateDrive({origin,dbPath:path.join(privateDir,'private-drive.sqlite'),hostHash});
 route=createStradaRouter({staticRoot,drive});
 const invalid=await fetch(origin+'/api/drive',{method:'POST',headers:{Origin:'https://foreign.invalid','Content-Type':'application/json'},body:'{}'});
 assert.equal(invalid.status,403);assert.equal(invalid.headers.get('access-control-allow-origin'),null);
 assert.equal((await fetch(origin+'/api/drive',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,403);
 assert.equal((await fetch(origin+'/api/drive')).status,405);
 for(const f of ['index.html','direct.html','assets/index-CobbB2bV.js','assets/index-K8qx86WQ.css','models/set-start-4696586968b78c64.bin','strada.png']){
  const r=await fetch(origin+'/'+f);assert.equal(r.status,200);
  assert.equal(fingerprint(Buffer.from(await r.arrayBuffer())),fingerprint(fs.readFileSync(path.join(staticRoot,f))));
 }
 const ranged=await fetch(origin+'/models/set-start-4696586968b78c64.bin',{headers:{Range:'bytes=10-18'}});
 assert.equal(ranged.status,206);assert.equal((await ranged.arrayBuffer()).byteLength,9);
 console.log('STAGING_STATIC_AND_ACL_OK');
 chromeProc=spawn(chrome,['--headless=new','--no-sandbox','--mute-audio','--use-angle=swiftshader',
  '--enable-unsafe-swiftshader','--disable-background-networking','--disable-renderer-backgrounding','--disable-background-timer-throttling',
  '--disable-backgrounding-occluded-windows','--remote-debugging-address=127.0.0.1','--remote-debugging-port=0',
  '--user-data-dir='+path.join(temp,'chrome'),'about:blank'],{stdio:['ignore','ignore','pipe']});
 const endpoint=await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('No local DevTools endpoint')),15000);
  chromeProc.once('error',reject);chromeProc.stderr.on('data',b=>{const m=b.toString().match(/DevTools listening on (ws:\/\/\S+)/);if(m){clearTimeout(t);resolve(m[1])}});
 });
 ws=new WebSocket(endpoint);await once(ws,'open');
 let seq=0;const pending=new Map(),errors=[],bad=[],sessions=new Set();let blocked=0,api=0,throttled=0;
 const cmd=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP '+method+' timeout'))},16000);pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params,sessionId}))});
 ws.onmessage=e=>{const m=JSON.parse(e.data);
  if(m.id){const p=pending.get(m.id);if(p){pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}return}
  if(!sessions.has(m.sessionId))return;
  if(m.method==='Fetch.requestPaused'){
   const {requestId,request}=m.params,u=new URL(request.url),same=u.origin===origin,
    permitted=same&&((request.method==='GET'&&(u.pathname==='/'||u.pathname==='/strada.png'||/^\/(?:assets|models|surface|sound|plates|licenses)\//.test(u.pathname)))||
    (request.method==='POST'&&u.pathname==='/api/drive'));
   if(!permitted)blocked++;
   void cmd(permitted?'Fetch.continueRequest':'Fetch.failRequest',permitted?{requestId}:{requestId,errorReason:'BlockedByClient'},m.sessionId).catch(()=>{});
  }else if(m.method==='Runtime.exceptionThrown'){errors.push(m.params.exceptionDetails.text)}
  else if(m.method==='Network.responseReceived'){
   const u=new URL(m.params.response.url);if(u.origin!==origin)return;
   if(u.pathname==='/api/drive'&&m.params.response.status<400)api++; else if(u.pathname==='/api/drive'&&m.params.response.status===429)throttled++;
   else if(u.pathname!=='/api/drive'&&m.params.response.status>=400)bad.push([u.pathname,m.params.response.status]);
  }
 };
 async function open(role){
  const {browserContextId}=await cmd('Target.createBrowserContext');
  const {targetId}=await cmd('Target.createTarget',{url:'about:blank',browserContextId,newWindow:true,width:640,height:370});
  const {sessionId}=await cmd('Target.attachToTarget',{targetId,flatten:true});sessions.add(sessionId);
  const call=(method,params={})=>cmd(method,params,sessionId);
  await call('Runtime.enable');await call('Page.enable');await call('Network.enable');
  await call('Emulation.setDeviceMetricsOverride',{width:640,height:370,deviceScaleFactor:1,mobile:false});
  await call('Emulation.setFocusEmulationEnabled',{enabled:true});
  await call('Fetch.enable',{patterns:[{urlPattern:'http*://*'}]});
  let source="Object.defineProperty(window,'RTCPeerConnection',{value:undefined,configurable:true});";
  if(role==='host')source+="if(location.origin==="+JSON.stringify(origin)+")sessionStorage.setItem('strada-host-v1',"+JSON.stringify(token)+");";
  await call('Page.addScriptToEvaluateOnNewDocument',{source});
  await call('Page.navigate',{url:origin+'/?diagnostics=1'});
  const ev=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,replMode:true});
   if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description?.split('\n')[0]??r.exceptionDetails.text);
   return r.result.value;};
  const key=(type,key,code,keyCode)=>call('Input.dispatchKeyEvent',{type,key,code,windowsVirtualKeyCode:keyCode,nativeVirtualKeyCode:keyCode});
  const tap=async(keyName,code,keyCode)=>{await key('keyDown',keyName,code,keyCode);await key('keyUp',keyName,code,keyCode)};
  const click=async selector=>{
   const quoted=JSON.stringify(selector);
   const p=await until(()=>ev("(()=>{const b=document.querySelector("+quoted+");if(!b||b.disabled)return null;b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return r.width&&r.height&&b.contains(document.elementFromPoint(x,y))?{x,y}:null;})()"),role+' button '+selector);
   await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...p});
   await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...p});
  };
  await until(()=>ev('!!window.ready'),role+' rendered boot',210000);
  const scene=await ev("(()=>{const r=game.r,gl=r.getContext();return {calls:r.info.render.calls,webgl2:gl instanceof WebGL2RenderingContext,canvas:[r.domElement.width,r.domElement.height]}})()");
  assert(scene.webgl2&&scene.calls>0);
  console.log(role.toUpperCase()+'_WEBGL_READY '+JSON.stringify(scene));
  return {browserContextId,targetId,ev,key,tap,click,call};
 }
 const h=await open('host');token='';hostHash='';
 const g=await open('guest');assert.notEqual(h.browserContextId,g.browserContextId);
 const enter=async c=>{if(!(await c.ev("app.menu.page==='pause'")))await c.tap('Escape','Escape',27);await c.click('[data-action="lobby"]')};
 await enter(h);await h.click('[data-action="duo-create"]');
 const invite=await until(()=>h.ev("document.querySelector('.roomCode')?.textContent?.trim()||''"),'host invitation');
 assert.match(invite.replace(/\s/g,''),/^[A-HJ-NP-Z2-9]{12}$/);
 console.log('HOST_INVITATION_UI_READY');
 await enter(g);
 await g.ev("(()=>{const i=document.getElementById('driveCode');i.value="+JSON.stringify(invite)+";i.dispatchEvent(new Event('input',{bubbles:true}));return true})()");
 await g.click('[data-action="duo-join"]');
 const pin=async c=>c.ev("document.querySelector('.pairCode')?.textContent?.replace(/\\s/g,'')||''");
 const hp=await until(()=>pin(h),'host admission digits'),gp=await until(()=>pin(g),'guest admission digits');
 assert.equal(hp,gp);assert.match(hp,/^\d{4}$/);
 await h.click('[data-action="duo-admit"]');
 const start=async c=>c.ev("app.duo.link?.start||0");
 assert.equal(await until(()=>start(h),'host start'),await until(()=>start(g),'guest start'));
 const unpause=async c=>{for(let i=0;i<4&&await c.ev('!!app.menu.page');i++){await c.tap('Escape','Escape',27);await sleep(300)}assert.equal(await c.ev('!!app.menu.page'),false);};
 await Promise.all([unpause(h),unpause(g)]);
 const state=async c=>c.ev("(()=>{const p=window.state.pair,t=p?.peer,m=t&&window.game.trafficPool.get(t);return {meters:window.state.d,kmh:window.state.kmh,peerMeters:t?.d??null,peerActive:!!t?.active,peerRendered:!!m&&m.parent===window.game.scene,suspended:!!p?.suspended,ready:!!p&&!window.app.duo.locked,calls:window.game.r.info.render.calls,visible:!document.hidden}})()");
 await until(async()=>{const [a,b]=await Promise.all([state(h),state(g)]);return a.ready&&b.ready&&a.peerActive&&b.peerActive&&a.peerRendered&&b.peerRendered;},'both 3D remote models appeared',45000);
 const before=await Promise.all([state(h),state(g)]);console.log('BOTH_RENDERED_PEERS '+JSON.stringify(before));
 await Promise.all([h.key('keyDown','w','KeyW',87),g.key('keyDown','w','KeyW',87)]);
 try{
  await until(async()=>{const [a,b]=await Promise.all([state(h),state(g)]);
   return a.meters>before[0].meters+3&&b.meters>before[1].meters+3&&a.peerMeters>before[0].peerMeters+2&&b.peerMeters>before[1].peerMeters+2&&a.peerRendered&&b.peerRendered;},'both drivers move and see peer move',45000);
 }finally{await Promise.all([h.key('keyUp','w','KeyW',87),g.key('keyUp','w','KeyW',87)]);}
 const driven=await Promise.all([state(h),state(g)]);console.log('BOTH_DROVE_RENDERED '+JSON.stringify(driven));
 await g.tap('Escape','Escape',27);await g.click('[data-action="exitPair"]');await g.click('[data-action="duo-leave"]');
 await until(async()=>await h.ev('!window.state.pair&&!window.app.duo.link')&&await g.ev('!window.state.pair&&!window.app.duo.link'),'remote disconnect returns both to solo');
 assert.deepEqual(errors,[]);assert.deepEqual(bad,[]);assert(api>6);assert.equal(throttled,0);
 console.log('FULL_RENDERED_TWO_CONTEXT_RELAY_PASS '+JSON.stringify({browserContexts:2,rtcp2p:false,apiResponses:api,rateThrottles:throttled,blockedNonstage:blocked,runtimeErrors:0,badStaticResponses:0,productionTouched:false}));
}finally{
 ws?.close();if(chromeProc&&!chromeProc.killed){const gone=once(chromeProc,'exit');chromeProc.kill();await Promise.race([gone,sleep(2500)]);}
 if(server)await new Promise(resolve=>server.close(resolve));drive?.close();
 fs.rmSync(temp,{recursive:true,force:true,maxRetries:8,retryDelay:150});
}
