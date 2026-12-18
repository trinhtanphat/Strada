import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {createPrivateDrive} from '../server/qs3d-private-drive.mjs';
import {createStradaRouter} from '../server/qs3d-strada-static-router.mjs';
const staticRoot=process.env.STRADA_STATIC_ROOT;
const port=Number(process.env.STRADA_ROUTER_PORT);
const enable=process.env.STRADA_PRIVATE_DRIVE_ENABLE;
if(!staticRoot||!path.isAbsolute(staticRoot)||!Number.isInteger(port)||port<1024||port>65535)
 throw Error('Explicit static root and loopback port required');
if(enable!==undefined&&!['0','1'].includes(enable))throw Error('Invalid opt-in flag');
let drive;
if(enable==='1'){
 const origin=process.env.STRADA_PRIVATE_DRIVE_ORIGIN;
 const dbPath=process.env.STRADA_PRIVATE_DRIVE_DATABASE;
 const digestFile=process.env.STRADA_PRIVATE_DRIVE_DIGEST_FILE;
 if(!origin||!dbPath||!digestFile||!path.isAbsolute(dbPath)||!path.isAbsolute(digestFile))throw Error('Explicit opt-in requires an origin and private data paths');
 const root=fs.realpathSync(staticRoot);
 const localToStatic=file=>{const actual=fs.existsSync(file)?fs.realpathSync(file):path.join(fs.realpathSync(path.dirname(file)),path.basename(file));const rel=path.relative(root,actual);return !rel||(!rel.startsWith('..'+path.sep)&&!path.isAbsolute(rel));};
 if(localToStatic(dbPath)||localToStatic(digestFile))throw Error('Storage must stay outside the static directory');
 const trust=process.env.STRADA_PRIVATE_DRIVE_TRUST_TUNNEL_IP??'0';
 if(!['0','1'].includes(trust))throw Error('Invalid trusted tunnel IP flag');
 drive=createPrivateDrive({origin,dbPath,hostHash:fs.readFileSync(digestFile,'utf8').trim(),trustTunnelIP:trust==='1'});
}
const route=createStradaRouter({staticRoot,drive});
const server=http.createServer({headersTimeout:8000,requestTimeout:12000},async(req,res)=>{
 try{await route(req,res)}
 catch{if(!res.headersSent&&!res.destroyed)res.writeHead(503,{'Cache-Control':'private, no-store'}).end();else res.destroy()}
});
server.listen(port,'127.0.0.1',()=>console.log(drive?'Private Drive routed on loopback (explicit opt-in).':'Solo static router listening on loopback (Private Drive off).'));
for(const sig of ['SIGTERM','SIGINT'])process.once(sig,()=>server.close(()=>drive?.close()));
