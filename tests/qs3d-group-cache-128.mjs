
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {createGroupOverlay} from '../server/qs3d-group-opt-in.mjs';
import {issueGroupKey,groupOperatorDigest} from '../server/qs3d-group-drive.mjs';
const overlay=process.argv[2];const signedStockOverlay=process.argv[3];
assert(overlay&&signedStockOverlay,'Expected new and previously shipped overlays');
const sha=b=>createHash('sha256').update(b).digest('hex'),read=(root,f)=>fs.readFileSync(path.join(root,f));
const old=['assets/qs3d-group-game-ca6bc0913b3a.js','assets/qs3d-group-lobby.mjs','assets/qs3d-group-ghosts.mjs','assets/qs3d-group-lobby-a0c06e665654.css','assets/qs3d-group-lobby.css'];
const shell=read(overlay,'phong-lai.html').toString();
const game=shell.match(/src="\.\/(assets\/qs3d-group-game-[a-f0-9]{12}\.js)"/)?.[1];
const lobby=read(overlay,game).toString().match(/import\("\/(assets\/qs3d-group-lobby-[a-f0-9]{12}\.mjs)"\)/)?.[1];
const ghost='assets/'+read(overlay,lobby).toString().match(/from '\.\/(qs3d-group-ghosts-[a-f0-9]{12}\.mjs)'/)?.[1];
for(const f of old)assert(read(overlay,f).equals(read(signedStockOverlay,f)),f+' legacy bytes changed');
assert(read(signedStockOverlay,'phong-lai.html').equals(Buffer.from(shell.replace(game,old[0]))),'Non-JS shell bytes changed');
const h=issueGroupKey(),operatorHash=groupOperatorDigest(h);
let route;
const s=http.createServer(async(req,res)=>{if(!await route(req,res))res.writeHead(404).end();});
await new Promise(r=>s.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+s.address().port;
const options={overlay,origin,allowLoopback:true,maxSeats:128,operatorHash};
try{
 route=createGroupOverlay(options);
 for(const f of ['phong-lai.html',...old,game,lobby,ghost]){
  const res=await fetch(origin+'/'+f);assert.equal(res.status,200,f);
  assert(Buffer.from(await res.arrayBuffer()).equals(read(overlay,f)),f);
  if([game,lobby,ghost].includes(f)){
   assert(f.includes('-'+sha(read(overlay,f)).slice(0,12)+'.'),f);
   assert.match(res.headers.get('cache-control'),/immutable/);
  }
 }
 const broken=fs.mkdtempSync(path.join(os.tmpdir(),'strada-group-cache-check-'));
 try{
  fs.cpSync(overlay,broken,{recursive:true});fs.appendFileSync(path.join(broken,ghost),'\n');
  assert.throws(()=>createGroupOverlay({...options,overlay:broken}),/digest mismatch/);
 }finally{fs.rmSync(broken,{recursive:true,force:true});}
 assert.throws(()=>createGroupOverlay({...options,overlay:signedStockOverlay}),/Versioned group browser required/);
 assert.doesNotThrow(()=>createGroupOverlay({...options,overlay:signedStockOverlay,maxSeats:64}));
 console.log(JSON.stringify({newFiles:[game,lobby,ghost],retainedLegacy:old.length,shellOnlyHashedBundleChanged:true,exactLoopback:true}));
}finally{await new Promise(r=>s.close(r))}
