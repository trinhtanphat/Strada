import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createPrivateDrive,hostIssuer} from '../server/qs3d-private-drive.mjs';
const chrome=process.env.CHROME_PATH;if(!chrome)throw Error('Set CHROME_PATH to Chromium executable');
const client=fs.readFileSync(process.env.STRADA_CLIENT_SOURCE??new URL('../src/private-link.js',import.meta.url));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'strada-drive-two-browser-'));
const issuer=hostIssuer();
let drive,ws,chromeProc;
const server=http.createServer(async(req,res)=>{
 if(await drive.handle(req,res))return;
 if(req.method!=='GET'){res.writeHead(405).end();return}
 if(req.url==='/client.mjs'){res.writeHead(200,{'Content-Type':'text/javascript'}).end(client);return}
 if(req.url==='/'){
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end('<!doctype html><meta charset=utf-8><title>Local Strada protocol fixture</title><script type=module>import {PrivateLink} from "/client.mjs";window.fixture={PrivateLink,initial:[]}</script>');
  return;
 }
 res.writeHead(404).end();
});
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
try{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 drive=createPrivateDrive({origin,dbPath:path.join(tmp,'local.sqlite'),hostHash:issuer.hash});
 chromeProc=spawn(chrome,['--headless=new','--no-sandbox','--disable-background-networking','--no-first-run','--remote-debugging-port=0','--user-data-dir='+path.join(tmp,'profiles'),'about:blank'],{stdio:['ignore','ignore','pipe']});
 const wsUrl=await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('No Chromium DevTools endpoint')),12000);
  chromeProc.once('error',reject);
  chromeProc.stderr.on('data',b=>{const m=b.toString().match(/DevTools listening on (ws:\/\/\S+)/);if(m){clearTimeout(timer);resolve(m[1])}});
 });
 ws=new WebSocket(wsUrl);await once(ws,'open');let seq=0;const pending=new Map(),errors=[];
 ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);if(!p)return;pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);}
 else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text)};
 const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++seq,timer=setTimeout(()=>reject(Error(method+' timeout')),10000);pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params,sessionId}))});
 async function context(){
  const {browserContextId}=await send('Target.createBrowserContext');
  const {targetId}=await send('Target.createTarget',{url:'about:blank',browserContextId});
  const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
  const call=(m,p)=>send(m,p,sessionId);
  await call('Runtime.enable');await call('Page.enable');await call('Page.navigate',{url:origin+'/'});
  const ev=async expression=>{const x=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,replMode:true});if(x.exceptionDetails)throw Error(x.exceptionDetails.exception?.description??x.exceptionDetails.text);return x.result.value};
  return {browserContextId,ev};
 }
 async function until(fn,label){for(let i=0;i<100;i++){if(await fn())return;await wait(100)}throw Error('Timed out: '+label)}
 const h=await context(),g=await context();assert.notEqual(h.browserContextId,g.browserContextId);
 await until(()=>h.ev('!!window.fixture'),'host module');await until(()=>g.ev('!!window.fixture'),'guest module');
 const setup={sector:1,weather:2,sky:1,car:2};
 const invite=await h.ev("window.h=new fixture.PrivateLink({direct:false},{frame:()=> 'HOST-1',receive:frame=>{window.hReceived=frame;return true}}); await h.begin('create',{host:"+JSON.stringify(issuer.token)+",setup:"+JSON.stringify(setup)+"});h.code");
 assert.match(invite,/^[A-HJ-NP-Z2-9]{12}$/);
 await g.ev("window.g=new fixture.PrivateLink({code:"+JSON.stringify(invite)+",seat:1,direct:false},{frame:()=> 'GUEST-2',receive:frame=>{window.gReceived=frame;return true}}); await g.begin('join');true");
 await until(()=>h.ev('!!h.pin'),'host receives match digits');
 assert.equal(await h.ev('h.pin'),await g.ev('g.pin'));
 await h.ev('await h.admit();true');
 await until(()=>g.ev('g.start>0'),'same synchronized start');
 assert.equal(await h.ev('h.start'),await g.ev('g.start'));
 await until(()=>h.ev("window.hReceived==='GUEST-2'"),'host receives actual client relay');
 await until(()=>g.ev("window.gReceived==='HOST-1'"),'guest receives actual client relay');
 await g.ev('await g.leave();true');
 await until(()=>h.ev('!h.running'),'host sees remote close');
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({browserContexts:2,upstreamClient:true,hostGuestHandshake:true,matchingAdmissionPin:true,sameStart:true,relay:"bidirectional",remoteClose:true,runtimeErrors:0,webrtc:false}));
}finally{
 ws?.close();if(chromeProc&&!chromeProc.killed)chromeProc.kill();
 await new Promise(resolve=>server.close(resolve));drive?.close();
 await wait(300);fs.rmSync(tmp,{recursive:true,force:true,maxRetries:8,retryDelay:150});
}
