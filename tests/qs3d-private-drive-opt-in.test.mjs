import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {hostIssuer} from '../server/qs3d-private-drive.mjs';
const launcher=fileURLToPath(new URL('../tools/qs3d-strada-opt-in-loopback.mjs',import.meta.url));
async function setup(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'strada-mount-opt-in-'));
 const dist=path.join(root,'dist');fs.mkdirSync(dist);fs.mkdirSync(path.join(dist,'models'));
 fs.writeFileSync(path.join(dist,'index.html'),'strada staging fixture');
 fs.writeFileSync(path.join(dist,'models','pack.bin'),Buffer.from([0,1,2,3,255]));
 const secret=path.join(root,'digest-file'),database=path.join(root,'op.sqlite');
 fs.writeFileSync(secret,hostIssuer().hash,{mode:0o600});
 const reserve=net.createServer();await new Promise(resolve=>reserve.listen(0,'127.0.0.1',resolve));const port=reserve.address().port;
 await new Promise(resolve=>reserve.close(resolve));
 const origin='http://127.0.0.1:'+port;
 const env={...process.env,STRADA_STATIC_ROOT:dist,STRADA_ROUTER_PORT:String(port),STRADA_PRIVATE_DRIVE_ENABLE:'0',
 STRADA_PRIVATE_DRIVE_ORIGIN:origin,STRADA_PRIVATE_DRIVE_DATABASE:database,STRADA_PRIVATE_DRIVE_DIGEST_FILE:secret};
 const children=[];
 t.after(async()=>{for(const p of children)if(p.exitCode===null){const gone=once(p,'exit');p.kill();await gone;}fs.rmSync(root,{recursive:true,force:true,maxRetries:8,retryDelay:150});});
 function run(extra){
  const p=spawn(process.execPath,[launcher],{env:{...env,...extra},stdio:['ignore','pipe','pipe']});children.push(p);return p;
 }
 return {run,origin,dist,secret,database};
}
async function ready(p){
 const output=await Promise.race([once(p.stdout,'data'),once(p,'exit').then(([code])=>{throw Error('Launcher exited '+code)}),new Promise((_,rej)=>{const x=setTimeout(()=>rej(Error('Launcher not ready')),6000);x.unref()})]);
 assert.match(output[0].toString(),/loopback/);
}
async function request(o,path,options){return fetch(o+path,options);}
test('default launcher serves unchanged static and keeps Private Drive absent',async t=>{
 const {run,origin,database}=await setup(t);await ready(run({}));
 const i=await request(origin,'/');assert.equal(await i.text(),'strada staging fixture');assert.match(i.headers.get('content-type'),/text\/html/);
 assert.equal((await request(origin,'/api/drive')).status,404);
 assert.equal((await request(origin,'/api/drive',{method:'POST'})).status,405);
 assert(!fs.existsSync(database));
 const r=await request(origin,'/models/pack.bin',{headers:{Range:'bytes=1-3'}});
 assert.equal(r.status,206);assert.equal(r.headers.get('content-range'),'bytes 1-3/5');
 assert.deepEqual([...new Uint8Array(await r.arrayBuffer())],[1,2,3]);
});
test('enabled launcher adds only authenticated same-origin API beside identical static files',async t=>{
 const {run,origin,database}=await setup(t);await ready(run({STRADA_PRIVATE_DRIVE_ENABLE:'1'}));
 const i=await request(origin,'/');assert.equal(await i.text(),'strada staging fixture');
 const args={method:'POST',body:'{}',headers:{'Content-Type':'application/json',Origin:origin}};
 const valid=await request(origin,'/api/drive',args);assert.equal(valid.status,400);assert.deepEqual(await valid.json(),{error:'request'});
 const cross=await request(origin,'/api/drive',{...args,headers:{...args.headers,Origin:'https://other.invalid'}});
 assert.equal(cross.status,403);assert.equal(cross.headers.get('access-control-allow-origin'),null);
 assert.equal((await request(origin,'/other',args)).status,405);
 assert.equal((await request(origin,'/op.sqlite')).status,404);
 assert(fs.existsSync(database));
});
test('enabled launcher refuses credentials or SQLite target below public static root',async t=>{
 const {run,dist}=await setup(t);
 const p=run({STRADA_PRIVATE_DRIVE_ENABLE:'1',STRADA_PRIVATE_DRIVE_DATABASE:path.join(dist,'would-publish.sqlite')});
 let message='';p.stderr.on('data',b=>{message+=b});
 const [code]=await once(p,'exit');assert.notEqual(code,0);assert.match(message,/Storage must stay outside/);
 assert(!fs.existsSync(path.join(dist,'would-publish.sqlite')));
});
