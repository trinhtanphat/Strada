import test from 'node:test';import assert from 'node:assert/strict';import http from 'node:http';import {createGroupSession,createGroupHttp,issueGroupKey,groupOperatorDigest} from '../server/qs3d-group-drive.mjs';
const setup={sector:0,sky:0,weather:0,car:0};
const run=options=>{const op=issueGroupKey(),engine=createGroupSession({operatorHash:groupOperatorDigest(op),...options});let t=1710000000000;
 const ask=(x,advance=0)=>engine.advance(x,t+=advance),h=issueGroupKey(),start=ask({op:'create',key:h,host:op,setup});
 assert.equal(start.status,200);const invite=start.body.code;const issue=(car=0)=>{const key=issueGroupKey(),j=ask({op:'join',code:invite,key,car});return{key,...j}};
 return {engine,ask,h,issue,invite,op,t:()=>t}};
test('operator key required, no cross-room replacement or over-capacity, pending guests cannot spy',()=>{
 const g=run({maxSeats:4});const join=g.issue(),a=g.issue(),b=g.issue(),c=g.issue();
 assert.equal(join.status,200);assert.equal(c.status,429);assert.match(join.body.pin,/^\d{4}$/);
 assert.equal(g.ask({op:'sync',code:g.invite,key:join.key}).status,403);
 assert.equal(g.ask({op:'admit',code:g.invite,key:join.key,id:a.body.id,pin:a.body.pin}).status,403);
 assert.equal(g.ask({op:'admit',code:g.invite,key:g.h,id:join.body.id,pin:join.body.pin==='0000'?'0001':'0000'}).status,403);
 assert.equal(g.ask({op:'create',key:issueGroupKey(),host:issueGroupKey(),setup}).status,403);
 assert.equal(g.ask({op:'create',key:issueGroupKey(),host:g.op,setup,replace:true}).status,409);
 assert.equal(g.ask({op:'poll',code:g.invite,key:g.h}).body.pending.length,3);
 assert.equal(g.ask({op:'admit',code:g.invite,key:g.h,id:join.body.id,pin:join.body.pin}).status,200);
 const pending=a; assert.equal(g.ask({op:'poll',code:g.invite,key:pending.key}).body.roster,undefined);
 assert.equal(g.ask({op:'poll',code:g.invite,key:g.h}).body.pending.some(x=>'pin'in x),false);
 assert.equal(g.ask({op:'sync',code:g.invite,key:join.key,frame:{seq:1,d:1,l:0}}).body.error,'not-started');
 assert.equal(g.ask({op:'start',code:g.invite,key:join.key}).body.error,'host');
 assert.equal(g.ask({op:'start',code:g.invite,key:g.h}).status,200);
 assert.equal(g.ask({op:'sync',code:g.invite,key:join.key,frame:{seq:1,d:1,l:0}}).body.error,'countdown');
 const first=g.ask({op:'sync',code:g.invite,key:join.key,frame:{seq:1,d:1,l:0}},5000);assert.equal(first.status,200);assert.equal(first.body.roster.length,2);
 assert.equal(g.ask({op:'sync',code:g.invite,key:join.key,frame:{seq:1,d:2,l:0}}).status,409);
 assert.equal(g.ask({op:'revoke',code:g.invite,key:g.h,id:join.body.id}).status,200);
 assert.equal(g.ask({op:'join',code:g.invite,key:join.key,car:0}).status,403);
 assert.equal(g.ask({op:'poll',code:g.invite,key:a.key}).status,200);
 assert.equal(g.ask({op:'leave',code:g.invite,key:a.key}).status,200);
 assert.equal(g.ask({op:'poll',code:g.invite,key:a.key}).status,403);
 assert.equal(g.ask({op:'close',code:g.invite,key:g.h}).status,200);
 assert.equal(g.ask({op:'poll',code:g.invite,key:b.key}).status,403);
 assert.equal(g.ask({op:'create',key:g.h,host:g.op,setup}).status,410);
});
test('pending expiry does not extend by polling; wrong PIN is bounded',()=>{
 const g=run(),j=g.issue();const poll={op:'poll',code:g.invite,key:j.key};
 assert.equal(g.ask(poll,30000).status,200);
 const bad=j.body.pin==='0000'?'0001':'0000';
 for(let i=0;i<5;i++)assert.equal(g.ask({op:'admit',code:g.invite,key:g.h,id:j.body.id,pin:bad}).body.error,'pin');
 assert.equal(g.ask({op:'admit',code:g.invite,key:g.h,id:j.body.id,pin:j.body.pin}).body.error,'pin-locked');
 assert.equal(g.ask(poll,15001).status,403);
});
test('deterministic pending and host idle expiry; rate per seat resets',()=>{
 const g=run();const join=g.issue();
 assert.equal(g.ask({op:'poll',code:g.invite,key:join.key},45001).status,403);
 for(let i=0;i<12;i++)assert.equal(g.ask({op:'poll',code:g.invite,key:g.h}).status,200);
 assert.equal(g.ask({op:'poll',code:g.invite,key:g.h}).status,429);
 assert.equal(g.ask({op:'poll',code:g.invite,key:g.h},1000).status,200);
 assert.equal(g.ask({op:'poll',code:g.invite,key:g.h},120001).status,403);
});
test('source HTTP local option enforces exact Host/Origin, caps body and no unauthenticated roster',async t=>{
 const g=run();let handle;const s=http.createServer(async(q,r)=>{if(!await handle(q,r))r.writeHead(404).end()});
 await new Promise(resolve=>s.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+s.address().port;
 handle=createGroupHttp({origin,engine:g.engine,allowLoopback:true,now:g.t});
 t.after(()=>new Promise(resolve=>s.close(resolve)));
 const send=(msg,header={},body)=>fetch(origin+'/api/group-drive',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...header},body:body??JSON.stringify(msg)});
 assert.equal((await send({op:'poll',code:g.invite,key:g.h},{Origin:'https://outside.invalid'})).status,403);
 const spoof=await new Promise((resolve,reject)=>{const p=http.request(origin+'/api/group-drive',{method:'POST',headers:{Host:'outside.invalid',Origin:origin,'Content-Type':'application/json'}},r=>{r.resume();resolve(r.statusCode)});p.on('error',reject);p.end('{}')});assert.equal(spoof,403);
 assert.equal((await send({}, {},'x'.repeat(2200))).status,400);
 assert.equal((await send({op:'poll',code:g.invite,key:issueGroupKey()})).status,403);
 assert.equal((await send({op:'poll',code:g.invite,key:g.h})).status,200);
});
test('load: many authenticated seats, capped nearby fanout, no roster on ordinary frames',()=>{
 for(const n of [4,8,16,32]){
  const g=run(),members=[g.h];
  for(let i=1;i<n;i++){const j=g.issue(i%3);assert.equal(j.status,200);assert.equal(g.ask({op:'admit',code:g.invite,key:g.h,id:j.body.id,pin:j.body.pin},100).status,200);members.push(j.key)}
  assert.equal(g.ask({op:'start',code:g.invite,key:g.h},1000).status,200);
  g.ask({op:'poll',code:g.invite,key:g.h},6000);
  const revision=g.ask({op:'poll',code:g.invite,key:g.h}).body.revision;
  const start=performance.now();let calls=0,last;
  for(let step=1;step<=90;step++){
   for(let i=0;i<n;i++){
    last=g.ask({op:'sync',code:g.invite,key:members[i],revision,frame:{seq:step,d:Math.floor(i/2)*610+i%2*9,l:i%2?1.6:-1.6}},i===0?170:0);
    assert.equal(last.status,200);assert.equal(last.body.roster,undefined);assert(last.body.peers.length<=1);calls++;
   }
  }
  const isolated=g.engine.inspect();assert(isolated.maxCandidates<=2);assert.equal(isolated.size,n);
  let maxDense=0;
  for(let i=0;i<n;i++){last=g.ask({op:'sync',code:g.invite,key:members[i],revision,frame:{seq:91,d:1+i,l:0}},i===0?170:0);assert.equal(last.status,200);maxDense=Math.max(maxDense,last.body.peers.length);}
  assert.equal(maxDense,Math.min(8,n-1));assert(g.engine.inspect().maxVisible<=8);
  console.log(JSON.stringify({activeSeats:n,distributedCalls:calls,iterations:90,cpuProbeMillis:Math.round((performance.now()-start)*100)/100,maxDistributedCandidates:isolated.maxCandidates,averDistributedCandidates:isolated.candidates/isolated.queries,maxDenseFanout:maxDense}));
 }
});
test('one client network cannot monopolize pending seats; neighbors remain available',()=>{
 const g=run(),ms=g.t();for(let i=0;i<4;i++)assert.equal(g.engine.advance({op:'join',code:g.invite,key:issueGroupKey(),car:0},ms,'network-A').status,200);
 assert.equal(g.engine.advance({op:'join',code:g.invite,key:issueGroupKey(),car:0},ms,'network-A').status,429);
 assert.equal(g.engine.advance({op:'join',code:g.invite,key:issueGroupKey(),car:0},ms,'network-B').status,200);
});
