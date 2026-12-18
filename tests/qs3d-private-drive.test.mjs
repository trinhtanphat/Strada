import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {createPrivateDrive,hostIssuer,createRateBudgets,privateDriveClientIP} from '../server/qs3d-private-drive.mjs';

const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const make=(seat=0,room=hash(crypto.randomUUID()))=>({seat,room,key:hostIssuer().token});
const setup={sector:1,weather:0,sky:1,car:2};
async function rig(t,rate={}){
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'strada-drive-node-'));
 const dbPath=path.join(temp,'local.sqlite');
 const issuer=hostIssuer();let now=1710000000000,drive;
 const server=http.createServer(async(req,res)=>{if(!await drive.handle(req,res))res.writeHead(404).end()});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 drive=createPrivateDrive({origin,dbPath,hostHash:issuer.hash,now:()=>now,...rate});
 t.after(async()=>{await new Promise(resolve=>server.close(resolve));drive.close();fs.rmSync(temp,{recursive:true,force:true})});
 const hit=async(msg,{foreign=origin,type='application/json',method='POST',site='same-origin',raw,extra={}}={})=>{
   const headers={'Content-Type':type,'Sec-Fetch-Site':site,...extra};
   if(foreign)headers.Origin=foreign;
   const r=await fetch(origin+'/api/drive',{method,headers,...(method==='POST'?{body:raw??JSON.stringify(msg)}:{})});
   const body=await r.json();return {status:r.status,body,headers:r.headers};
 };
 const rotate=()=>{drive.close();const newOp=hostIssuer();drive=createPrivateDrive({origin,dbPath,hostHash:newOp.hash,now:()=>now});return newOp};
 return {issuer,hit,dbPath,tick:ms=>{now+=ms},rotate};
}
test('operator token and strict same-origin required; rejects oversized bodies',async t=>{
 const {issuer,hit}=await rig(t),p=make(),c={...p,op:'create',host:issuer.token,setup};
 assert.equal((await hit(c,{foreign:'https://unrelated.invalid'})).status,403);
 assert.equal((await hit(c,{foreign:null})).status,403);
 assert.equal((await hit(c,{site:'cross-site'})).status,403);
 assert.equal((await hit({...c,host:hostIssuer().token})).status,403);
 assert.equal((await hit({...c,seat:1})).status,403);
 assert.equal((await hit(c,{type:'text/plain'})).status,400);
 assert.equal((await hit(c,{raw:'{'})).status,400);
 assert.equal((await hit(c,{raw:' '.repeat(13000)})).status,413);
 const m=await hit(null,{method:'GET'});assert.equal(m.status,405);assert.equal(m.headers.get('allow'),'POST');
 const accepted=await hit(c);assert.equal(accepted.status,200);assert.equal(accepted.headers.get('cache-control'),'private, no-store');assert.equal(accepted.headers.get('set-cookie'),null);assert.equal(accepted.headers.get('access-control-allow-origin'),null);
});
test('two authenticated seats claim once, admit with correct pin, relay in both directions and close',async t=>{
 const {issuer,hit,dbPath}=await rig(t),h=make(),g=make(1,h.room),stranger=make(1,h.room);
 const open=await hit({...h,op:'create',host:issuer.token,setup,motion:2});assert.equal(open.status,200);
 assert.equal((await hit({...h,op:'sync',frame:'premature'})).status,403);
 const candidates=await Promise.all([hit({...g,op:'join',pin:'0192',motion:2}),hit({...stranger,op:'join',pin:'7034',motion:2})]);
 assert.deepEqual(candidates.map(r=>r.status).sort(),[200,403]);
 const guest=candidates[0].status===200?g:stranger,pin=guest===g?'0192':'7034',loser=guest===g?stranger:g;
 assert.equal((await hit({...loser,op:'resume'})).status,403);
 assert.equal((await hit({...guest,op:'join',pin,motion:2})).status,200);
 assert.equal((await hit({...h,op:'admit',pin:'9999'})).status,409);
 const admitted=await hit({...h,op:'admit',pin});assert.equal(admitted.status,200);assert(admitted.body.start>admitted.body.now);
 const duplicate=await hit({...h,op:'admit',pin});assert.equal(duplicate.body.start,admitted.body.start);
 assert.equal((await hit({...h,op:'sync',frame:'HOST-telemetry',signal:'QVNE'})).status,200);
 const relay=await hit({...guest,op:'sync',frame:'GUEST-telemetry',signal:'QVNl'});assert.equal(relay.body.frame,'HOST-telemetry');assert.equal(relay.body.signal,'QVNE');
 const resume=await hit({...h,op:'resume'});assert.equal(resume.body.frame,'GUEST-telemetry');assert.equal(resume.body.mine,'HOST-telemetry');assert.equal(resume.body.signal,'QVNl');
 const db=new DatabaseSync(dbPath,{readOnly:true});const row=db.prepare('SELECT host_key,guest_key FROM private_drive').get();assert.equal(row.host_key,hash('seat/'+h.key));assert.equal(row.guest_key,hash('seat/'+guest.key));db.close();
 assert.equal((await hit({...guest,op:'close'})).status,200);
 assert.equal((await hit({...h,op:'resume'})).status,403);
 assert.equal((await hit({...h,op:'create',host:issuer.token,setup})).status,409);
});
test('create retry does not extend lifetime and old seat/invite replays expire',async t=>{
 const {issuer,hit,tick}=await rig(t),h=make(),g=make(1,h.room),create={...h,op:'create',host:issuer.token,setup};
 const flow=await hit(create);assert.equal(flow.status,200);
 tick(60000);
 const dup=await hit(create);assert.equal(dup.status,200);assert.equal(dup.body.expires,flow.body.expires);
 tick(16*60000);
 assert.equal((await hit(create)).status,409);
 assert.equal((await hit({...g,op:'join',pin:'1337'})).status,403);
 assert.equal((await hit({...h,op:'resume'})).status,403);
 const next=make();assert.equal((await hit({...next,op:'create',host:issuer.token,setup})).status,200);
 assert.equal((await hit(create)).status,409);
});
test('cross-instance operator keys are isolated; operator rotation revokes previous create token',async t=>{
 const a=await rig(t),b=await rig(t),h=make(),old={...h,op:'create',host:a.issuer.token,setup};
 assert.equal((await b.hit(old)).status,403);
 const successor=a.rotate();
 assert.equal((await a.hit(old)).status,403);
 assert.equal((await a.hit({...old,host:successor.token})).status,200);
});

test('forwarded address spoofing cannot choose a rate bucket; verified tunnel IP opt-in is narrow',async t=>{
 const spoof={'x-forwarded-for':'203.0.113.9','cf-connecting-ip':'203.0.113.18'};
 const request=(remoteAddress,headers=spoof)=>({socket:{remoteAddress},headers});
 assert.equal(privateDriveClientIP(request('127.0.0.1')),'127.0.0.1');
 assert.equal(privateDriveClientIP(request('::ffff:127.0.0.1'),true),'203.0.113.18');
 assert.equal(privateDriveClientIP(request('198.51.100.1'),true),'198.51.100.1');
 assert.equal(privateDriveClientIP(request('127.0.0.1',{'x-forwarded-for':'203.0.113.9'}),true),'127.0.0.1');
 assert.equal(privateDriveClientIP(request('127.0.0.1',{'cf-connecting-ip':'203.0.113.9, 203.0.113.18'}),true),'127.0.0.1');
 assert.equal(privateDriveClientIP(request('127.0.0.1',{'cf-connecting-ip':'2001:0db8:0000::0007'}),true),'2001:db8::7');
 assert.equal(privateDriveClientIP(request('127.0.0.1',{'cf-connecting-ip':'fe80::7%iface'}),true),'127.0.0.1');
 const {hit,tick}=await rig(t,{ratePerSecond:40,ratePerIP:4,ratePerRoom:25});
 for(let i=1;i<=4;i++)assert.equal((await hit({}, {extra:{'X-Forwarded-For':'198.51.100.'+i,'CF-Connecting-IP':'203.0.113.'+i}})).status,400);
 const rejected=await hit({}, {extra:{'X-Forwarded-For':'198.51.100.99','CF-Connecting-IP':'203.0.113.99'}});
 assert.equal(rejected.status,429);assert.equal(rejected.headers.get('retry-after'),'1');
 tick(1000);assert.equal((await hit({})).status,400);
});
test('bounded rate maps stay bounded across a flood and reset deterministically',t=>{
 const guard=createRateBudgets({ratePerSecond:60,ratePerIP:20,ratePerRoom:12});
 for(let i=0;i<15000;i++){const pass=guard.allowIP('client-'+i,1000);if(pass)assert.equal(guard.allowRoom('room-'+i,1000),true)}
 assert.deepEqual(guard.inspect(),{accepted:60,ipKeys:60,roomKeys:60});
 assert.equal(guard.allowRoom('another-room',1000),false);
 assert.equal(guard.allowIP('client-after',2000),true);
 assert.equal(guard.allowRoom('room-after',2000),true);
 assert.deepEqual(guard.inspect(),{accepted:1,ipKeys:1,roomKeys:1});
 const same=createRateBudgets({ratePerSecond:60,ratePerIP:20,ratePerRoom:12});
 for(let i=0;i<12;i++){assert(same.allowIP('client-'+i,3000));assert(same.allowRoom('single-room',3000));}
 assert.equal(same.allowRoom('single-room',3000),false);
 assert.equal(same.allowRoom('new-bucket',3000),true);
});
test('per-room throttling is real and normal six frames per second per seat stays below limits',async t=>{
 const {issuer,hit,tick}=await rig(t),h=make(),g=make(1,h.room);
 assert.equal((await hit({...h,op:'create',host:issuer.token,setup,motion:2})).status,200);
 assert.equal((await hit({...g,op:'join',pin:'9765',motion:2})).status,200);
 assert.equal((await hit({...h,op:'admit',pin:'9765'})).status,200);
 tick(5000);
 for(let seconds=0;seconds<3;seconds++){
  for(let i=0;i<6;i++){
   assert.equal((await hit({...h,op:'sync',frame:'host-frame'})).status,200);
   assert.equal((await hit({...g,op:'sync',frame:'guest-frame'})).status,200);
  }
  tick(1000);
 }
 for(let i=0;i<30;i++)assert.equal((await hit({...h,op:'sync',frame:'test'})).status,200);
 assert.equal((await hit({...h,op:'sync',frame:'rate-overflow'})).status,429);
 tick(1000);assert.equal((await hit({...h,op:'sync',frame:'test'})).status,200);
});
