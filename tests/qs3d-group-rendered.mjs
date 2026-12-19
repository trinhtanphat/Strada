import assert from 'node:assert/strict';import fs from 'node:fs';import http from 'node:http';import os from 'node:os';import path from 'node:path';import {spawn} from 'node:child_process';import {once} from 'node:events';
import {createGroupOverlay} from '../server/qs3d-group-opt-in.mjs';
import {createStradaRouter} from '../server/qs3d-strada-static-router.mjs';
import {issueGroupKey,groupOperatorDigest,GROUP_ROUTE,configuredGroupSeats} from '../server/qs3d-group-drive.mjs';
const staticRoot=process.env.STRADA_STATIC_ROOT,chrome=process.env.CHROME_PATH;
if(!staticRoot||!chrome)throw Error('Set signed static dist and Chromium path');
const n=Number(process.env.STRADA_GROUP_TEST_CONTEXTS??3),maxSeats=configuredGroupSeats(process.env.STRADA_GROUP_TEST_MAX_SEATS);
assert([2,3].includes(n));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'strada-group-stage-')),secret=issueGroupKey();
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
 gate=createGroupOverlay({overlay,origin,allowLoopback:true,maxSeats,operatorHash:groupOperatorDigest(secret)});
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
  await call('Emulation.setDeviceMetricsOverride',{width:600,height:355,deviceScaleFactor:1,mobile:false});
  await call('Emulation.setFocusEmulationEnabled',{enabled:true});
  await call('Fetch.enable',{patterns:[{urlPattern:'http*://*'}]});
  await call('Page.navigate',{url:origin+'/phong-lai.html?diagnostics=1'});
  const ev=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,replMode:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description?.split('\n')[0]??r.exceptionDetails.text);return r.result.value};
  await until(()=>ev('!!window.ready&&!!document.querySelector("#group-join")'),'render context '+i,105000);
  const render=await ev("({calls:game.r.info.render.calls,width:game.r.domElement.width,height:game.r.domElement.height,visible:!document.hidden,webgl2:game.r.getContext() instanceof WebGL2RenderingContext})");
  assert(render.calls>0&&render.webgl2&&render.visible);console.log('STRADA_REAL_CONTEXT_READY '+i+' '+JSON.stringify(render));
  assert.equal(await ev("document.querySelector('#group-panel').open"),true);
  const key=(type)=>call('Input.dispatchKeyEvent',{type,key:'w',code:'KeyW',windowsVirtualKeyCode:87,nativeVirtualKeyCode:87});
  return {id:browserContextId,ev,key};
 }
 const all=[];for(let i=0;i<n;i++)all.push(await open(i));assert.equal(new Set(all.map(c=>c.id)).size,n);
 const h=all[0];
 const btn=(c,id)=>c.ev("document.querySelector("+JSON.stringify(id)+").click();true");
 const input=(c,id,value)=>c.ev("document.querySelector("+JSON.stringify(id)+").value="+JSON.stringify(value)+";true");
 await input(h,'#group-host-key',secret);
 await btn(h,'#group-create');
 const invite=await until(()=>h.ev("document.querySelector('#group-code')?.textContent"),'host UI created group');
 assert.match(invite,/^[A-HJ-NP-Z2-9]{12}$/);
 for(let i=1;i<n;i++){
  const g=all[i];await input(g,'#group-invite',invite);await btn(g,'#group-join');
  const pin=await until(()=>g.ev("document.querySelector('#group-pin')?.textContent"),'guest saw PIN');
  assert.match(pin,/^\d{4}$/);
  await until(()=>h.ev("!!document.querySelector('#group-approve-pin-"+i+"')"),'host saw pending');
  assert.equal(await h.ev("document.querySelector('#group-approve-pin-"+i+"').value"),'');
  await input(h,'#group-approve-pin-'+i,pin);await btn(h,'#group-approve-'+i);
  await until(()=>g.ev("document.querySelector('#group-roster')?.children.length"),'admitted guest saw roster');
 }
 await until(()=>h.ev("document.querySelector('#group-roster')?.children.length==="+n+"&&document.querySelector('#group-start').disabled===false"),'roster and start ready');
 assert.equal(await h.ev("document.querySelector('#group-panel').textContent.includes("+JSON.stringify(n+' / '+maxSeats)+")"),true);
 assert(await Promise.all(all.map(c=>c.ev("document.querySelector('#group-panel').open"))).then(xs=>xs.every(Boolean)));
 await btn(h,'#group-start');
 await until(async()=>{const flags=await Promise.all(all.map(c=>c.ev("!document.querySelector('#group-panel').open")));return flags.every(Boolean)},'countdown dismissed all lobbies');
 const observe=async c=>c.ev("(()=>{const rows=[...game.trafficPool].filter(([x,o])=>x.groupGhost&&o.parent===game.scene), peers=rows.map(([x])=>({d:x.d}));return {position:state.d,speed:state.kmh,ghost:{distinctMeshes:new Set(rows.map(([,o])=>o)).size,peers},visible:!document.hidden,roster:document.querySelector('#group-roster')?.children.length??0}})()");
 let diagnosticsAt=0;const initial=await until(async()=>{const states=await Promise.all(all.map(observe));if(Date.now()>=diagnosticsAt){diagnosticsAt=Date.now()+5000; console.log('GROUP_RENDER_DIAGNOSTIC '+JSON.stringify({states,responses,rate,bad,errors:errs}));} return states.every(x=>x.visible&&x.ghost.distinctMeshes===n-1&&x.roster===n)&&states;},'all peers in all scene graphs',45000);
 console.log('CONTEXTS_ALL_REMOTE_MESHES '+JSON.stringify(initial.map(x=>({meshes:x.ghost.distinctMeshes,roster:x.roster}))));
 await Promise.all(all.map(c=>c.key('keyDown')));
 let moved;
 try{moved=await until(async()=>{const states=await Promise.all(all.map(observe));return states.every((x,i)=>x.position>initial[i].position+3&&x.ghost.distinctMeshes===n-1&&x.ghost.peers.every(p=>p.d>1))&&states;},'all drivers and their remote ghosts each move',48000);}
 finally{await Promise.all(all.map(c=>c.key('keyUp')));}
 console.log('ALL_DROVE '+JSON.stringify(moved.map(x=>({position:x.position,kmh:x.speed,mesh:x.ghost.distinctMeshes,roster:x.roster}))));
 if(n===3){await btn(all[2],'#group-road-leave');
 await until(async()=>{const f=await Promise.all(all.slice(0,2).map(observe));return f.every(x=>x.ghost.distinctMeshes===1);},'disconnected remote mesh removed');}
 await btn(h,'#group-road-leave');
 await until(()=>all[1].ev("document.querySelector('#group-panel').open"),'peer returned to lobby after host close');
 assert.deepEqual(errs,[]);assert.deepEqual(bad,[]);assert.equal(rate,0);assert(responses>15);
 console.log('STRADA_GROUP_RENDERED_'+n+'_PASS '+JSON.stringify({browserContexts:n,maxSeats,remoteCarsPerContext:n-1,webRTC:false,ghostCollision:false,pubSiteTouched:false,responses,rate,blocked}));
}finally{ws?.close();if(cp&&!cp.killed){const gone=once(cp,'exit');cp.kill();await Promise.race([gone,wait(3000)]);}await new Promise(resolve=>s.close(resolve));fs.rmSync(dir,{recursive:true,force:true,maxRetries:8,retryDelay:150});}
