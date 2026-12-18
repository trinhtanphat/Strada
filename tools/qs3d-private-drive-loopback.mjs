import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {createPrivateDrive} from '../server/qs3d-private-drive.mjs';
const port=Number(process.env.STRADA_PRIVATE_DRIVE_PORT);
const digestFile=process.env.STRADA_PRIVATE_DRIVE_DIGEST_FILE;
const dbPath=process.env.STRADA_PRIVATE_DRIVE_DATABASE;
if(process.env.STRADA_PRIVATE_DRIVE_ENABLE!=='1'||!Number.isInteger(port)||port<1024||port>65535||
 !digestFile||!path.isAbsolute(digestFile)||!dbPath||!path.isAbsolute(dbPath))
 throw Error('Standalone disabled by default: set enable, loopback port, and absolute private digest and database paths');
const origin='http://127.0.0.1:'+port;
const drive=createPrivateDrive({origin,dbPath,hostHash:fs.readFileSync(digestFile,'utf8').trim()});
const server=http.createServer({headersTimeout:8000,requestTimeout:12000},async(req,res)=>{
 try{if(!await drive.handle(req,res))res.writeHead(404).end()}
 catch{if(!res.headersSent&&!res.destroyed)res.writeHead(503,{'Cache-Control':'private, no-store'}).end();else res.destroy()}
});
server.listen(port,'127.0.0.1',()=>console.log('Private Drive test endpoint ready on loopback; no public route attached.'));
for(const sig of ['SIGTERM','SIGINT'])process.once(sig,()=>{server.close(()=>drive.close());});
