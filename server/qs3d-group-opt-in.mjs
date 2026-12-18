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
 const bundle=fs.readdirSync(path.join(root,'assets')).filter(x=>/^qs3d-group-game-[a-f0-9]{12}\.js$/.test(x));
 if(bundle.length!==1)throw Error('Exact group game bundle required');
 filenames.add('assets/'+bundle[0]);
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