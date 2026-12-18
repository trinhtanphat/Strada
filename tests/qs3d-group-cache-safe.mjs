import http from 'node:http';import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
import {createGroupOverlay} from '../server/qs3d-group-opt-in.mjs';
import {createStradaRouter} from '../server/qs3d-strada-static-router.mjs';
import {issueGroupKey,groupOperatorDigest} from '../server/qs3d-group-drive.mjs';
const overlay=process.env.STRADA_GROUP_OVERLAY,staticRoot=process.env.STRADA_STATIC_ROOT;
assert(overlay&&staticRoot,'Exact approved roots required');
const digest=b=>createHash('sha256').update(b).digest('hex'), solo=createStradaRouter({staticRoot});
let gate;const server=http.createServer(async(req,res)=>{if(!await gate(req,res))await solo(req,res)});
const legacy='/assets/qs3d-group-lobby.css',fixed='/assets/qs3d-group-lobby-a0c06e665654.css';
const expected={
 "/":"6abe2235875aead90945d9903f27d3d4347843bdd6a9a76d802d8c9da9d0e116",
 "/tap-lai.html":"c35413dd1db82d77ef71543b98028a97969dd1198830a0f838900cb2836d03fb",
 "/tap-quay-dau.html":"7407d8ea2c9d248a89d2202d3ce40ae175ddf1c73dbc3d8ce7980f3d5bfae463",
 "/assets/index-Cs3FYIGn.js":"904e0fbd40c4207befa47cfaaee6d05591886995531b89af0edb17fc6e607a95",
 "/phong-lai.html":"54364f74a5de15775ebc0074ff37b73b7184cd4b99c8dbdfdce0821ec69557ec",
 [legacy]:"07e58269512d988f187bd5119335ff905ac91585e25d820d39cbfc5aa0802fb2",
 [fixed]:"a0c06e6656545f93f1e6a1af3b3fbc64e423099423d482e751014798db6d40b7"
};
try{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port;
 gate=createGroupOverlay({overlay,origin,allowLoopback:true,operatorHash:groupOperatorDigest(issueGroupKey())});
 for(const [url,h] of Object.entries(expected)){
  const res=await fetch(origin+url);assert.equal(res.status,200,url);
  const bytes=Buffer.from(await res.arrayBuffer());assert.equal(digest(bytes),h,url);
  if(url===legacy||url===fixed)assert.match(res.headers.get('cache-control'),/immutable/);
  if(url==='/phong-lai.html')assert(bytes.toString().includes('href="'+fixed+'"')&&!bytes.toString().includes('href="'+legacy+'"'));
 }
 assert.equal((await fetch(origin+'/assets/qs3d-group-lobby-a0c06e665655.css')).status,404);
 assert.equal((await fetch(origin+'/api/group-drive')).status,405);
 assert.deepEqual(await (await fetch(origin+'/__qs3d_local/group-activity')).json(),{occupied:0,draining:false});
 console.log('CACHE_SAFE_CLOSURE_PASS paths='+Object.keys(expected).length+' misnamedStylesheet=404 existingGroupGet=405 currentRoomCount=0 (isolated)');
}finally{await new Promise(r=>server.close(r));}