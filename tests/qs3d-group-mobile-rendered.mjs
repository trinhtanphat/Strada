import assert from 'node:assert/strict';import fs from 'node:fs';import http from 'node:http';import os from 'node:os';import path from 'node:path';import {spawn} from 'node:child_process';import {once} from 'node:events';
import {createGroupOverlay} from '../server/qs3d-group-opt-in.mjs';
import {createStradaRouter} from '../server/qs3d-strada-static-router.mjs';
import {issueGroupKey,groupOperatorDigest,GROUP_ROUTE} from '../server/qs3d-group-drive.mjs';
const staticRoot=process.env.STRADA_STATIC_ROOT,chrome=process.env.CHROME_PATH;
if(!staticRoot||!chrome)throw Error('Set signed static dist and Chromium path');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'strada-group-stage-')),n=2,secret=issueGroupKey();
const overlay=process.env.STRADA_GROUP_OVERLAY;if(!overlay)throw Error('Set overlay');
const solo=createStradaRouter({staticRoot});let gate,cp,ws;
const s=http.createServer(async(req,res)=>{
 if(await gate(req,res))return;
 await solo(req,res);
});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,phase,budget=28000){const end=Date.now()+budget;while(Date.now()<end){const v=await fn();if(v)return v;await wait(130)}throw Error(phase+' timeout')}
try{
 await new Promise(r=>s.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+s.address().port;
 gate=createGroupOverlay({overlay,origin,allowLoopback:true,operatorHash:groupOperatorDigest(secret)});
 assert.equal((await fetch(origin+GROUP_ROUTE)).status,405);
 assert.equal((await fetch(origin+'/phong-lai.html')).status,200);
 assert.equal((await fetch(origin+'/api/drive')).status,404);
 cp=spawn(chrome,['--headless=new','--no-sandbox','--mute-audio','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking',
 '--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows','--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','--user-data-dir='+dir,'about:blank'],{stdio:['ignore','ignore','pipe']});
 const ep=await new Promise((ok,no)=>{const t=setTimeout(()=>no(Error('No local CDP')),15000);cp.once('error',no);cp.stderr.on('data',d=>{const m=d.toString().match(/DevTools listening on (ws:\/\/\S+)/);if(m){clearTimeout(t);ok(m[1])}})});
 ws=new WebSocket(ep);await once(ws,'open');
 let seq=0;const pending=new Map,sessions=new Set,errs=[],bad=[];let responses=0,rate=0,blocked=0;
 const cmd=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);reject(Error(method+' timeout'))},22000);pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params,sessionId}))});
 ws.onmessage=e=>{const m=JSON.parse(e.data);
  if(m.id){const p=pending.get(m.id);if(p){pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}return;}
  if(!sessions.has(m.sessionId))return;
  if(m.method==='Fetch.requestPaused'){const {requestId,request}=m.params,u=new URL(request.url);
   const pass=u.origin===origin&&(request.method==='GET'||(request.method==='POST'&&u.pathname===GROUP_ROUTE));
   if(!pass)blocked++;void cmd(pass?'Fetch.continueRequest':'Fetch.failRequest',pass?{requestId}:{requestId,errorReason:'BlockedByClient'},m.sessionId).catch(()=>{});
  }else if(m.method==='Runtime.exceptionThrown')errs.push(m.params.exceptionDetails.text);
  else if(m.method==='Network.responseReceived'){
   const u=new URL(m.params.response.url),status=m.params.response.status;if(u.origin!==origin)return;
   if(u.pathname===GROUP_ROUTE){if(status<400)responses++;if(status===429)rate++;}
   else if(status>=400&&u.pathname!=='/favicon.ico')bad.push([u.pathname,status]);
  }
 };
 async function open(i){
  const {browserContextId}=await cmd('Target.createBrowserContext');
  const {targetId}=await cmd('Target.createTarget',{url:'about:blank',browserContextId,newWindow:true,width:600,height:355});
  const {sessionId}=await cmd('Target.attachToTarget',{targetId,flatten:true});sessions.add(sessionId);
  const call=(m,q={})=>cmd(m,q,sessionId);
  for(const m of ['Runtime.enable','Page.enable','Network.enable'])await call(m);
  await call('Emulation.setDeviceMetricsOverride',{width:i?390:600,height:i?844:355,deviceScaleFactor:1,mobile:!!i});
  if(i)await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
  await call('Emulation.setFocusEmulationEnabled',{enabled:true});
  await call('Fetch.enable',{patterns:[{urlPattern:'http*://*'}]});
  await call('Page.navigate',{url:origin+'/phong-lai.html?diagnostics=1'});
  const ev=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,replMode:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description?.split('\n')[0]??r.exceptionDetails.text);return r.result.value};
  await until(()=>ev('!!window.ready&&!!document.querySelector("#group-join")'),'render context '+i,105000);
  const render=await ev("({calls:game.r.info.render.calls,width:game.r.domElement.width,height:game.r.domElement.height,visible:!document.hidden,webgl2:game.r.getContext() instanceof WebGL2RenderingContext})");
  assert(render.calls>0&&render.webgl2&&render.visible);console.log('STRADA_REAL_CONTEXT_READY '+i+' '+JSON.stringify(render));
  assert.equal(await ev("document.querySelector('#group-panel').open"),true);
  const key=(type)=>call('Input.dispatchKeyEvent',{type,key:'w',code:'KeyW',windowsVirtualKeyCode:87,nativeVirtualKeyCode:87});
  const touch=async(sel)=>{const p=await ev("(()=>{const e=document.querySelector("+JSON.stringify(sel)+");e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return{x,y,hit:e===document.elementFromPoint(x,y)||e.contains(document.elementFromPoint(x,y)),w:r.width,h:r.height}})()");assert(p.hit&&p.w>0&&p.h>=40,JSON.stringify({sel,...p}));await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:p.x,y:p.y}]});await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});};
  const geo=()=>ev("(()=>{const data=Object.fromEntries([...document.querySelectorAll('dialog input,dialog button,dialog a,.group-toolbar,.group-toolbar button,[data-do=pause],[data-do=camera],[data-do=sound]')].map(e=>{const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return [e.id||e.getAttribute('aria-label')||e.tagName,{x:r.x,y:r.y,w:r.width,h:r.height,hit:e===document.elementFromPoint(x,y)||e.contains(document.elementFromPoint(x,y))}]}));return{width:innerWidth,height:innerHeight,bodyWidth:document.documentElement.scrollWidth,data}})()");
  return {id:browserContextId,ev,key,touch,geo};
 }

 const h=await open(0), g=await open(1);assert.notEqual(h.id,g.id);
 const btn=(c,id)=>c.ev("document.querySelector("+JSON.stringify(id)+").click();true");
 const input=(c,id,value)=>c.ev("document.querySelector("+JSON.stringify(id)+").value="+JSON.stringify(value)+";true");
 const initial=await g.geo();assert.equal(initial.width,390);assert.equal(initial.height,844);assert.equal(initial.bodyWidth,390);
 for(const id of ['group-host-key','group-create','group-invite','group-join'])assert(initial.data[id].hit&&initial.data[id].h>=44,JSON.stringify({id,item:initial.data[id]}));
 assert.equal(await g.ev("document.querySelector('#group-host-key').value"),'');
 assert.equal(await g.ev("document.querySelector('#group-lobby a').getAttribute('href')"),'/');
 await input(h,'#group-host-key',secret);await btn(h,'#group-create');
 const invite=await until(()=>h.ev("document.querySelector('#group-code')?.textContent"),'host created');assert.match(invite,/^[A-HJ-NP-Z2-9]{12}$/);
 await input(g,'#group-invite',invite);await g.touch('#group-join');
 const pin=await until(()=>g.ev("document.querySelector('#group-pin')?.textContent"),'mobile guest PIN');assert.match(pin,/^\d{4}$/);
 await until(()=>h.ev("!!document.querySelector('#group-approve-pin-1')"),'host pending');assert.equal(await h.ev("document.querySelector('#group-approve-pin-1').value"),'');
 await input(h,'#group-approve-pin-1',pin);await btn(h,'#group-approve-1');await until(()=>g.ev("document.querySelector('#group-roster')?.children.length===2"),'guest approved');
 await until(()=>h.ev("document.querySelector('#group-roster')?.children.length===2&&document.querySelector('#group-start')?.disabled===false"),'host may begin');
 await btn(h,'#group-start');await until(()=>g.ev("!document.querySelector('#group-panel').open&&!document.querySelector('.group-toolbar').hidden"),'mobile toolbar visible',65000).catch(async err=>{console.log('START_DIAG '+JSON.stringify(await Promise.all([h,g].map(c=>c.ev("({status:document.querySelector('#group-status')?.textContent,bar:document.querySelector('#group-drive-status')?.textContent,menu:app.menu.page,mode:app.state.mode,startDisabled:document.querySelector('#group-start')?.disabled})")))));throw err});
 const driving=await g.geo(); console.log('GEOMETRY '+JSON.stringify({initial,driving}));
 const fixed=process.env.STRADA_TEST_FIX_CSS;
 if(fixed){
   const style=fs.readFileSync(fixed,'utf8');
   await g.ev("(()=>{const s=document.createElement('style');s.textContent="+JSON.stringify(style)+";document.head.append(s);return true})()");
   const candidate=await g.geo(); console.log('CANDIDATE_GEOMETRY '+JSON.stringify(candidate));
   assert(candidate.data.Pause.hit&&candidate.data['group-road-leave'].hit,'Native Pause and group leave must both be tappable');
 }
 await g.touch('#group-road-leave');
 await until(()=>g.ev("document.querySelector('#group-panel').open&&document.querySelector('.group-toolbar').hidden"),'mobile returned to lobby');
 assert.deepEqual(errs,[]);assert.deepEqual(bad,[]);assert.equal(rate,0);console.log('GROUP_MOBILE_PASS '+JSON.stringify({viewport:"390x844",viewportTouch:true,responses,rate,blocked,navigation:"join and leave, host key blank, solo href root"}));
}finally{ws?.close();if(cp&&!cp.killed){const gone=once(cp,'exit');cp.kill();await Promise.race([gone,wait(3000)]);}await new Promise(resolve=>s.close(resolve));fs.rmSync(dir,{recursive:true,force:true,maxRetries:8,retryDelay:150});}
