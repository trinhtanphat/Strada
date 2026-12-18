import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import http from 'node:http';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {issueGroupKey,groupOperatorDigest} from '../server/qs3d-group-drive.mjs';
const root=process.env.STRADA_STATIC_ROOT,candidate=process.env.STRADA_GROUP_OVERLAY;
assert(root&&candidate);
const start=new URL('../tools/group-origin-candidate.mjs',import.meta.url);
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'qs3d-group-combined-'));
const operator=issueGroupKey(),digest=path.join(dir,'local-digest'),db=path.join(dir,'local.sqlite'),drain=path.join(dir,'drain');
fs.writeFileSync(digest,groupOperatorDigest(operator));
const take=net.createServer().listen(0,'127.0.0.1');await once(take,'listening');
const port=take.address().port;await new Promise(r=>take.close(r));
const canonical='https://strada.example.invalid',host=new URL(canonical).host;
const proc=spawn(process.execPath,[path.resolve('tools/group-origin-candidate.mjs')],{env:{...process.env,STRADA_STATIC_ROOT:root,STRADA_ROUTER_PORT:String(port),STRADA_PRIVATE_DRIVE_ENABLE:'1',STRADA_PRIVATE_DRIVE_ORIGIN:canonical,STRADA_PRIVATE_DRIVE_DATABASE:db,STRADA_PRIVATE_DRIVE_DIGEST_FILE:digest,STRADA_PRIVATE_DRIVE_TRUST_TUNNEL_IP:'0',STRADA_GROUP_DRIVE_TRUST_TUNNEL_IP:'1',STRADA_GROUP_DRIVE_ENABLE:'1',STRADA_GROUP_DRIVE_OVERLAY:candidate,STRADA_GROUP_DRIVE_DRAIN_FILE:drain},stdio:['ignore','pipe','pipe']});
const sha=b=>createHash('sha256').update(b).digest('hex');
const request=(path,{method='GET',headers={},data}={})=>new Promise((resolve,reject)=>{
 const r=http.request({host:'127.0.0.1',port,path,method,headers},a=>{const body=[];a.on('data',b=>body.push(b));a.once('end',()=>resolve({status:a.statusCode,body:Buffer.concat(body)}))});
 r.once('error',reject);r.end(data);
});
try{
 await Promise.race([once(proc.stdout,'data'),once(proc,'exit').then(([code])=>{throw Error('candidate quit '+code)})]);
 for(const route of ['/', '/direct.html','/tap-lai.html','/tap-quay-dau.html']){
  const r=await request(route,{headers:{Host:host}});
  assert.equal(r.status,200,route);
  assert.equal(sha(r.body),sha(fs.readFileSync(path.join(root,route==='/'?'index.html':route.slice(1)))),route);
 }
 assert.equal((await request('/api/drive',{headers:{Host:host}})).status,405);
 assert.equal((await request('/api/group-drive',{headers:{Host:host}})).status,405);
 assert.equal((await request('/phong-lai.html',{headers:{Host:host}})).status,200);
 const req=(op,params={},origin=canonical)=>request('/api/group-drive',{method:'POST',headers:{Host:host,Origin:origin,'content-type':'application/json','CF-Connecting-IP':'198.51.100.2'},data:JSON.stringify({op,...params})});
 const key=issueGroupKey(),opts={key,host:operator,setup:{sector:0,weather:0,sky:0,car:0}};
 assert.equal((await req('create',opts,'https://outside.example')).status,403);
 for(const edge of [undefined,'127.0.0.1','not-an-ip','198.51.100.2, 198.51.100.3']){
  const headers={Host:host,Origin:canonical,'Content-Type':'application/json','X-Forwarded-For':'198.51.100.2'};
  if(edge!==undefined)headers['CF-Connecting-IP']=edge;
  assert.equal((await request('/api/group-drive',{method:'POST',headers,data:'{}'})).status,403);
 }
 assert.equal((await req('bogus')).status,400);
 const r=await req('create',opts);assert.equal(r.status,200);
 const code=JSON.parse(r.body).code;
 const ctl=()=>request('/__qs3d_local/group-activity',{headers:{Host:'127.0.0.1:'+port}});
 assert.deepEqual(JSON.parse((await ctl()).body),{occupied:1,draining:false});
 fs.writeFileSync(drain,'');assert.equal((await req('create',{...opts,key:issueGroupKey()})).status,503);
 assert.equal((await req('close',{key,code})).status,200);
 assert.deepEqual(JSON.parse((await ctl()).body),{occupied:0,draining:true});
 console.log('COMBINED_ORIGIN_PASS: production-shaped host/auth isolated on loopback; 4 retained pages byte-exact; private API 405; no live database/key use; drain checked');
}finally{const onExit=once(proc,'exit');proc.kill();await onExit;fs.rmSync(dir,{recursive:true,force:true,maxRetries:3,retryDelay:100})}