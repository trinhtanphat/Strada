import assert from 'node:assert/strict';
import http from 'node:http';
import {createGroupSession,createGroupHttp,issueGroupKey,groupOperatorDigest} from '../server/qs3d-group-drive.mjs';
let ms=1710000000000,gate;
const operator=issueGroupKey(),room=createGroupSession({operatorHash:groupOperatorDigest(operator)});
const server=http.createServer(async(q,r)=>{if(!await gate(q,r))r.writeHead(404).end()});
try{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port;
 gate=createGroupHttp({origin,allowLoopback:true,trustTunnelIP:true,engine:room,now:()=>ms});
 const ask=async(data,expected=200)=>{
  const r=await fetch(origin+'/api/group-drive',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','CF-Connecting-IP':'198.51.100.1'},body:JSON.stringify(data)});
  assert.equal(r.status,expected,data.op);
  return r.json();
 };
 const keys=[issueGroupKey()],h=keys[0];
 const {code}=await ask({op:'create',host:operator,key:h,setup:{sector:0,sky:0,weather:0,car:0}});
 for(let i=1;i<8;i++){keys.push(issueGroupKey());ms+=200;const x=await ask({op:'join',code,key:keys[i],car:0});await ask({op:'admit',code,key:h,id:x.id,pin:x.pin})}
 assert.equal((await ask({op:'join',code,key:issueGroupKey(),car:0},429)).error,'capacity');
 await ask({op:'start',code,key:h});ms+=6000;
 let maxBytes=0,calls=0;
 for(let seq=1;seq<=40;seq++){ms+=210;const packets=await Promise.all(keys.map((key,i)=>ask({op:'sync',code,key,frame:{seq,d:i*4,l:i%2}})));
  for(const p of packets){assert(p.peers.length<=7);maxBytes=Math.max(maxBytes,Buffer.byteLength(JSON.stringify(p)));calls++}
 }
 assert.equal(room.inspect().size,8);
 console.log(JSON.stringify({scenario:'8 behind one simulated IPv4 NAT, all nearby',cadenceMs:210,calls,maxJSONBytes:maxBytes,ninth:'capacity',phase:'explicit host start',externalInternet:false}));
}finally{await new Promise(r=>server.close(r));}