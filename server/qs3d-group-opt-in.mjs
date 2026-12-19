import fs from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {createStradaRouter} from './qs3d-strada-static-router.mjs';
import {createGroupSession,createGroupHttp} from './qs3d-group-drive.mjs';
export function createGroupOverlay({overlay,origin,operatorHash,allowLoopback=false,trustTunnelIP=false,maxSeats=32,drainFile=null}){
 const engine=createGroupSession({operatorHash,maxSeats});
 if(!allowLoopback&&(!drainFile||!path.isAbsolute(drainFile)))throw Error('Absolute group maintenance guard path required');
 if(drainFile&&(!path.isAbsolute(drainFile)||fs.statSync(path.dirname(drainFile)).isDirectory()===false))throw Error('Invalid group maintenance guard path');
 const draining=()=>!!drainFile&&fs.existsSync(drainFile);
 const gate=createGroupHttp({origin,allowLoopback,trustTunnelIP,engine,draining});
 const staticFile=createStradaRouter({staticRoot:overlay}), root=fs.realpathSync(overlay);
 const filenames=new Set(['phong-lai.html','assets/qs3d-group-lobby.css','assets/qs3d-group-lobby.mjs','assets/qs3d-group-ghosts.mjs']);
 const versionedStyle='assets/qs3d-group-lobby-a0c06e665654.css';
 const shell=fs.readFileSync(path.join(root,'phong-lai.html'),'utf8');
 if(shell.includes('href="/'+versionedStyle+'"')){
  const css=fs.readFileSync(path.join(root,versionedStyle));
  if(createHash('sha256').update(css).digest('hex')!=='a0c06e6656545f93f1e6a1af3b3fbc64e423099423d482e751014798db6d40b7')throw Error('Group stylesheet digest mismatch');
  filenames.add(versionedStyle);
 }
 const legacyBundle='assets/qs3d-group-game-ca6bc0913b3a.js';
 const activeBundle=(shell.match(/src="\.\/(assets\/qs3d-group-game-[a-f0-9]{12}\.js)"/g)??[]);
 if(activeBundle.length!==1)throw Error('Exact group game bundle required');
 const gameName=activeBundle[0].slice('src="./'.length,-1);
 function checked(name,prefix=null){
  const bytes=fs.readFileSync(path.join(root,name));
  const digest=createHash('sha256').update(bytes).digest('hex');
  if(prefix?digest!==prefix:!name.includes('-'+digest.slice(0,12)+'.'))throw Error('Group JavaScript digest mismatch');
  filenames.add(name);return bytes.toString('utf8');
 }
 const game=checked(gameName);
 const modules=game.match(/import\("\/(assets\/qs3d-group-lobby-[a-f0-9]{12}\.mjs)"\)/g)??[];
 if(modules.length){
  checked(legacyBundle,'ca6bc0913b3a3737c9d6d8318262a90a4d89a61e0bca6ed40f1a05bddd384092');
  checked('assets/qs3d-group-lobby.mjs','49520e8c5959a2298d660d9acd0503ad62b814af63aa69ee1e05df4684707f93');
  checked('assets/qs3d-group-ghosts.mjs','35823c084dbb70ab542d97904c8220ff04c64d2ab132d1f410e31c8e61847a3b');
  if(modules.length!==1)throw Error('Versioned group lobby required');
  const lobby=checked(modules[0].slice('import("/'.length,-2));
  const ghosts=(lobby.match(/from ['"]\.\/(qs3d-group-ghosts-[a-f0-9]{12}\.mjs)['"]/g)??[]);
  if(ghosts.length!==1)throw Error('Versioned group ghost module required');
  checked('assets/'+ghosts[0].slice('from \'./'.length,-1));
 }else if(maxSeats>64||!game.includes('import("/assets/qs3d-group-lobby.mjs")')){throw Error('Versioned group browser required for large rooms');}
 for(const name of filenames)if(!fs.statSync(path.join(root,name)).isFile())throw Error('Group closure incomplete');
 return async(req,res)=>{
  if(req.url==='/__qs3d_local/group-activity'){
   const peer=req.socket.remoteAddress=== '127.0.0.1'||req.socket.remoteAddress==='::ffff:127.0.0.1';
   const direct=req.headers.host==='127.0.0.1:'+req.socket.localPort&&!Object.keys(req.headers).some(k=>k.startsWith('cf-')||k.startsWith('x-forwarded-')||['forwarded','via','origin','referer','x-real-ip','sec-fetch-site'].includes(k));
   if(!peer||!direct||req.method!=='GET'){res.writeHead(404,{'Cache-Control':'no-store'}).end();return true}
   engine.expire();const count=engine.inspect().size;
   res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}).end(JSON.stringify({occupied:count,draining:draining()}));
   return true;
  }
  if(await gate(req,res))return true;
  const url=new URL(req.url,origin);
  if(!filenames.has(url.pathname.slice(1)))return false;
  await staticFile(req,res);return true;
 };
}