import http from 'node:http';import assert from 'node:assert/strict';import {createGroupSession,createGroupHttp,issueGroupKey,groupOperatorDigest,configuredGroupSeats} from '../server/qs3d-group-drive.mjs';
async function trial(n,clustered=false){
 let ms=1700000000000,r;const operator=issueGroupKey(),engine=createGroupSession({operatorHash:groupOperatorDigest(operator),maxSeats:configuredGroupSeats(String(n))});
 const s=http.createServer(async(q,p)=>{if(!await r(q,p))p.writeHead(404).end()});
 await new Promise(x=>s.listen(0,'127.0.0.1',x));const origin='http://127.0.0.1:'+s.address().port;
 r=createGroupHttp({origin,engine,allowLoopback:true,trustTunnelIP:true,now:()=>ms});
 function req(i,x,status=200){return fetch(origin+'/api/group-drive',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','CF-Connecting-IP':'198.51.100.'+(i+1)},body:JSON.stringify(x)}).then(async r=>{const text=await r.text();if(r.status!==status)throw Error('status '+r.status+' for '+x.op);return{text,data:JSON.parse(text)}});}
 try {
 const members=[issueGroupKey()],ids=[0],h=await req(0,{op:'create',key:members[0],host:operator,setup:{sector:0,car:0,weather:0,sky:0}}),code=h.data.code;
 for(let i=1;i<n;i++){members.push(issueGroupKey());ms+=150;
 const j=await req(i,{op:'join',code,key:members[i],car:0});ids.push(j.data.id);await req(0,{op:'admit',code,key:members[0],id:j.data.id,pin:j.data.pin});}
 assert.equal(h.data.maxSeats,n);assert.equal(new Set(ids).size,n);ms+=1000;
 const full=await req(n,{op:'join',code,key:issueGroupKey(),car:0},429);assert.equal(full.data.error,'capacity');
 const retry=await req(1,{op:'join',code,key:members[1],car:0});assert.equal(retry.data.id,ids[1]);assert.equal(engine.inspect().size,n);
 ms+=1000;await req(0,{op:'start',code,key:members[0]});ms+=5000;const revision=(await req(0,{op:'poll',code,key:members[0]})).data.revision;
 let maxP=-1,maxB=0,bytes=0;const t=performance.now(),rounds=40;
 for(let seq=1;seq<=rounds;seq++){ms+=210;const frame=await Promise.all(members.map((key,i)=>req(i,{op:'sync',code,key,revision,frame:{seq,d:clustered?i*.5:Math.floor(i/2)*500+i%2*4,l:i%2}})));
 for(const x of frame){assert.equal(x.data.roster,undefined);maxP=Math.max(maxP,x.data.peers.length);bytes+=x.text.length;maxB=Math.max(maxB,x.text.length)}}
 const duration=performance.now()-t;assert.equal(engine.inspect().size,n);assert.equal(maxP,clustered?Math.min(n-1,8):1);
 const replay=await req(1,{op:"sync",code,key:members[1],revision,frame:{seq:rounds,d:1}},409);assert.equal(replay.data.error,"sequence");
 return {activeSeats:n,clustered,cadenceMs:210,httpCalls:rounds*n,meanJsonBytes:bytes/(rounds*n),maxJsonBytes:maxB,maxPeers:maxP,ms:Number(duration.toFixed(2)),sameLoopbackVerifiedTransport:true,stagedHeaderSimulation:true};
 }finally{await new Promise(res=>s.close(res));}
}
assert.equal(configuredGroupSeats(),32);for(const x of ["0","01","32 ","129","256","NaN","3.5"])assert.throws(()=>configuredGroupSeats(x));
for(const n of [4,8,16,32,64])console.log(JSON.stringify(await trial(n)));
console.log(JSON.stringify(await trial(64,true)));
