
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {setTimeout as sleep} from 'node:timers/promises';
import {createGroupSession,createGroupHttp,issueGroupKey,groupOperatorDigest,configuredGroupSeats,configuredGroupHttpBudget} from '../server/qs3d-group-drive.mjs';
import {GroupLink,groupSyncDelay} from '../browser/qs3d-group-ghosts.mjs';
const setup={sector:0,weather:0,sky:0,car:0};
test('operator bounds and telemetry delays are safe and preserve current profiles',async t=>{
 assert.equal(configuredGroupSeats(),32);
 for(const n of [2,32,64,65,100,127,128])assert.equal(configuredGroupSeats(String(n)),n);
 for(const n of ['0','1','01','032','129','150','256','2.5','128 ','NaN',128,''])assert.throws(()=>configuredGroupSeats(n));
 assert.equal(configuredGroupHttpBudget(32),260);
 assert.equal(configuredGroupHttpBudget(64),400);
 for(let n=65;n<=128;n++)assert.equal(configuredGroupHttpBudget(n),400);
 for(const n of [2,32,64])assert.equal(groupSyncDelay(1,n),210);
 for(const n of [65,128]){
  assert.equal(groupSyncDelay(0,n),210);
  assert.equal(groupSyncDelay(1,n),520);
  assert.equal(groupSyncDelay(undefined,n),210);
 }
 const realFetch=globalThis.fetch,realTimer=globalThis.setTimeout,realClear=globalThis.clearTimeout,queue=[];
 t.after(()=>{Object.assign(globalThis,{fetch:realFetch,setTimeout:realTimer,clearTimeout:realClear});});
 let next={id:7,maxSeats:128},ops=[];
 globalThis.fetch=async(_,params)=>{ops.push(JSON.parse(params.body).op);return new Response(JSON.stringify(next));};
 globalThis.setTimeout=(fn,ms)=>{const task={fn,ms};queue.push(task);return task;};
 globalThis.clearTimeout=()=>{};
 for(const item of [{id:7,maxSeats:128,ms:520},{id:0,maxSeats:128,ms:210},{id:7,maxSeats:64,ms:210}]){
  next={id:item.id,maxSeats:item.maxSeats};const link=new GroupLink({room:'fake-test-room'});await link.join();
  link.start(()=>({d:5}),()=>{});
  const first=queue.shift();assert.equal(first.ms,0);await first.fn();
  assert.equal(queue.shift().ms,item.ms);link.stop();
 }
 assert.deepEqual(ops,['join','sync','join','sync','join','sync']);
});

for(const clustered of [false,true])test('128 HTTP seats at actual guest/host cadence, '+(clustered?'clustered':'distributed'),{timeout:35000},async()=>{
 const n=128,operator=issueGroupKey(),keys=Array.from({length:n},()=>issueGroupKey());
 let at=1700010000000,wallOrigin=null;
 const now=()=>wallOrigin===null?at:at+Math.floor(performance.now()-wallOrigin);
 const engine=createGroupSession({operatorHash:groupOperatorDigest(operator),maxSeats:128,now});
 let route;
 const s=http.createServer(async(req,res)=>{if(!await route(req,res))res.writeHead(404).end();});
 await new Promise(r=>s.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+s.address().port;
 route=createGroupHttp({origin,allowLoopback:true,trustTunnelIP:true,engine,now});
 const send=async(i,op,params={},status=200)=>{
  const res=await fetch(origin+'/api/group-drive',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','CF-Connecting-IP':'198.51.100.'+(i+1)},body:JSON.stringify({key:keys[i],code,op,pacing:'paced-128-v1',...params})});
  const txt=await res.text();const data=JSON.parse(txt);assert.equal(res.status,status,op+' '+(data.error??''));
  return {data,bytes:Buffer.byteLength(txt)};
 };
 let code;
 try{
  assert.equal((await send(0,'create',{host:operator,setup,pacing:undefined},409)).data.error,'refresh');
  code=(await send(0,'create',{host:operator,setup})).data.code;
  assert.equal((await send(1,'join',{car:0,pacing:undefined},409)).data.error,'refresh');
  const ids=[0];
  for(let i=1;i<n;i++){
   at+=120; const j=(await send(i,'join',{car:i%3})).data;
   assert.equal(j.maxSeats,n);ids.push(j.id);const p=(await send(i,'poll')).data;
   assert.equal(p.roster,undefined);assert.equal(p.pending,undefined);assert.equal(p.pin,j.pin);
   if(i===1)assert.equal((await send(1,'admit',{id:j.id,pin:j.pin},403)).data.error,'host');
   await send(0,'admit',{id:j.id,pin:j.pin});
  }
  assert.equal(new Set(ids).size,n);assert.equal(engine.inspect().size,n);
  at+=1100;
  assert.equal((await send(128,'join',{key:issueGroupKey(),car:1},429)).data.error,'capacity');
  assert.equal((await send(10,'join',{car:2})).data.id,ids[10]);
  assert.equal((await send(1,'start',{},403)).data.error,'host');
  await send(0,'start');
  at+=5100;
  const roster=(await send(0,'poll')).data;
  assert.equal(roster.roster.length,n);assert.equal(roster.pending.length,0);
  const revision=roster.revision,first=await send(0,'sync',{frame:{seq:1,d:0},revision});
  assert.equal(first.data.roster,undefined);
  wallOrigin=performance.now();const start=wallOrigin,hostTimes=[],guestTimes=[];
  let hostSelfLag=0,maxBytes=0,maxPeers=0,guests=0,hosts=0;
  const batches=12,hostLoops=29,hostDelay=groupSyncDelay(0,n),guestDelay=groupSyncDelay(1,n);
  const note=(x)=>{assert.equal(x.data.roster,undefined);maxBytes=Math.max(maxBytes,x.bytes);maxPeers=Math.max(maxPeers,x.data.peers.length);};
  await Promise.all([
   (async()=>{for(let j=0;j<hostLoops;j++){
    const target=start+j*hostDelay;await sleep(Math.max(0,Math.ceil(target-performance.now())));
    const t=performance.now();hostSelfLag=Math.max(hostSelfLag,t-target);
    hostTimes.push(now());note(await send(0,'sync',{revision,frame:{seq:j+2,d:0}}));hosts++;
   }})(),
   (async()=>{for(let j=0;j<batches;j++){
    const target=start+j*guestDelay;await sleep(Math.max(0,Math.ceil(target-performance.now())));
    guestTimes.push(now());
    const responses=await Promise.all(keys.slice(1).map((_,k)=>{const i=k+1;return send(i,'sync',{revision,frame:{seq:j+1,d:clustered?i*0.5:Math.floor(i/2)*460+i%2*4}});}));
    for(const x of responses)note(x);guests+=responses.length;
   }})()
  ]);
  assert.equal(hosts,29);assert.equal(guests,1524);assert.equal(maxPeers,clustered?8:1);
  assert(maxBytes<2000,'Steady payload exceeded measured room budget');
  assert(hostSelfLag<500,'Unusable host scheduling lag '+hostSelfLag);
  assert.equal(engine.inspect().size,n);
  assert.equal((await send(1,'sync',{revision,frame:{seq:batches,d:1}},409)).data.error,'sequence');
  assert.equal((await send(1,'revoke',{id:ids[3]},403)).data.error,'host');
  await send(0,'revoke',{id:ids[3]});
  const fresh=await send(128,'join',{key:issueGroupKey(),car:1});
  assert.equal(fresh.data.active,false);assert(fresh.data.id>ids.at(-1));
  assert.equal(fresh.data.roster,undefined);assert.equal(engine.inspect().size,n);
  const refresh=await send(0,'sync',{revision,frame:{seq:hostLoops+2,d:0}});
  assert.equal(refresh.data.roster.length,n-1);assert.equal(refresh.data.pending.length,1);
  assert(refresh.bytes<14000,'One large-room roster response exceeds budget');
  console.log(JSON.stringify({scenario:clustered?'dense':'distributed',seats:n,guests,hosts,wallMs:Math.round(performance.now()-start),guestMinGapMs:Math.min(...guestTimes.slice(1).map((x,i)=>x-guestTimes[i])),hostMaxScheduleLagMs:Math.round(hostSelfLag),maxBytes,maxPeers,revisionResponseBytes:refresh.bytes,authenticatedLoopback:true,physicalDevices:false}));
 }finally{await new Promise(r=>s.close(r));}
});
