// QS3D static Strada origin as deployed. GET/HEAD serving, real-path boundary,
// Range and MIME preserved; optional same-origin Private Drive route staged first.
import fs from 'node:fs';
import path from 'node:path';
import {pipeline} from 'node:stream/promises';
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.wasm':'application/wasm','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.avif':'image/avif','.ico':'image/x-icon','.ogg':'audio/ogg','.wav':'audio/wav','.mp3':'audio/mpeg','.glb':'model/gltf-binary','.txt':'text/plain; charset=utf-8'};
const reject=(res,status)=>res.writeHead(status).end();
export function createStradaRouter({staticRoot, drive=null}={}){
 const root=fs.realpathSync(staticRoot);
 return async(req,res)=>{
 if(drive&&await drive.handle(req,res))return;
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');res.setHeader('Permissions-Policy','geolocation=(), camera=(), microphone=()');
 if(req.method!=='GET'&&req.method!=='HEAD'){res.setHeader('Allow','GET, HEAD');return reject(res,405)}
 let url;try{url=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname)}catch{return reject(res,400)}
 if(url==='/healthz'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});return res.end(req.method==='HEAD'?undefined:JSON.stringify({status:'ok',app:'qs3d-strada',mode:'solo'}))}
 if(url==='/'||url==='/index.html')url='/index.html';
 if(!url.startsWith('/')||url.includes('\\')||url.includes('\0')||url.split('/').some(p=>p.startsWith('.')))return reject(res,404);
 let file,stats;try{
  file=await fs.promises.realpath(path.resolve(root,'.'+url));
  const rel=path.relative(root,file);
  if(!rel||rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel))return reject(res,404);
  stats=await fs.promises.stat(file);if(!stats.isFile())return reject(res,404);
 }catch{return reject(res,404)}
 const size=stats.size,etag='"'+stats.mtimeMs.toString(16)+'-'+size.toString(16)+'"';
 res.setHeader('ETag',etag);res.setHeader('Accept-Ranges','bytes');res.setHeader('Cache-Control',/\/assets\/[^/]+-[A-Za-z0-9_-]{8,}\./.test(url)?'public, max-age=31536000, immutable':'public, max-age=0, must-revalidate');
 res.setHeader('Content-Type',mime[path.extname(file).toLowerCase()]||'application/octet-stream');
 if(req.headers['if-none-match']===etag)return reject(res,304);
 let status=200,s=0,e=size-1;
 if(req.headers.range){const m=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
  if(m&&(m[1]||m[2])){s=m[1]?Number(m[1]):Math.max(0,size-Number(m[2]));e=m[1]&&m[2]?Math.min(e,Number(m[2])):e;}
  if(!m||!Number.isSafeInteger(s)||!Number.isSafeInteger(e)||s<0||s>e||s>=size||!(m[1]||m[2])){res.setHeader('Content-Range','bytes */'+size);return reject(res,416);}
  status=206;res.setHeader('Content-Range','bytes '+s+'-'+e+'/'+size);}
 res.writeHead(status,{'Content-Length':Math.max(0,e-s+1)});
 if(req.method==='HEAD'||size===0){res.end();return}
 try{await pipeline(fs.createReadStream(file,{start:s,end:e}),res)}catch{if(!res.destroyed)res.destroy();}
 };
}
