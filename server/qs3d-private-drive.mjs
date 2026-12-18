import fs from 'node:fs';
import crypto from 'node:crypto';
import {isIP} from 'node:net';
import {DatabaseSync} from 'node:sqlite';
import {exchange} from './qs3d-private-drive-upstream.mjs';

const MAX_BODY=12288;
const HASH=/^[a-f0-9]{64}$/;
const TICKET=/^[A-Za-z0-9_-]{43}$/;
const RETIRED_AGE=86400000;
const digest=value=>crypto.createHash('sha256').update(value).digest('hex');
const head={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store',
  'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const send=(res,status,data)=>res.writeHead(status,head).end(JSON.stringify(data));
export function hostIssuer(){
  const token=crypto.randomBytes(32).toString('base64url');
  return {token,hash:digest('host/'+token)};
}
function readBody(req,maximum){
  return new Promise((resolve,reject)=>{
    let size=0,done=false;const parts=[];
    const finish=value=>{if(!done){done=true;resolve(value)}};
    req.once('error',err=>{if(!done){done=true;reject(err)}});
    req.once('aborted',()=>finish(null));
    req.on('data',chunk=>{
      if(done)return;
      size+=chunk.length;
      if(size>maximum){parts.length=0;finish(null);return}
      parts.push(chunk);
    });
    req.once('end',()=>{if(!done)finish(Buffer.concat(parts,size))});
  });
}
function normalizedIP(value){
 if(typeof value!=='string'||value.includes('%')||!isIP(value))return null;
 const lower=value.toLowerCase();
 if(lower.startsWith('::ffff:')&&isIP(lower.slice(7))===4)return lower.slice(7);
 if(isIP(lower)===4)return lower;
 const canonical=new URL('http://['+lower+']').hostname.slice(1,-1);
 const mapped=canonical.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
 if(!mapped)return canonical;
 const a=parseInt(mapped[1],16),b=parseInt(mapped[2],16);return [a>>8,a&255,b>>8,b&255].join('.');
}
export function privateDriveClientIP(req,trustTunnelIP=false){
 const socket=normalizedIP(req.socket?.remoteAddress)??'unknown';
 // Do not use X-Forwarded-For. Off unless operator verifies edge overwrites CF-Connecting-IP.
 if(trustTunnelIP&&(socket==='127.0.0.1'||socket==='::1'))return normalizedIP(req.headers?.['cf-connecting-ip'])??socket;
 return socket;
}
export function createRateBudgets({ratePerSecond=80,ratePerIP=36,ratePerRoom=30}={}){
 if(![ratePerSecond,ratePerIP,ratePerRoom].every(x=>Number.isSafeInteger(x)&&x>0)||ratePerIP>ratePerSecond||ratePerRoom>ratePerSecond)throw Error('Invalid rate limits');
 let window=-1,count=0;const addresses=new Map(),rooms=new Map();
 function reset(ms){const time=Math.floor(ms/1000);if(time!==window){window=time;count=0;addresses.clear();rooms.clear()}}
 function enter(map,key,limit){const old=map.get(key)??0;if(old>=limit||(!old&&map.size>=ratePerSecond))return false; map.set(key,old+1);return true;}
 return {allowIP(ip,ms){reset(ms);if(count>=ratePerSecond||!enter(addresses,ip,ratePerIP))return false;count++;return true;},
  allowRoom(room,ms){reset(ms);return enter(rooms,room,ratePerRoom);},
  inspect(){return {accepted:count,ipKeys:addresses.size,roomKeys:rooms.size}}};
}
const limited=res=>{res.setHeader('Retry-After','1');send(res,429,{error:'network'});};
export function createPrivateDrive({origin,dbPath,hostHash,now=Date.now,ratePerSecond=80,ratePerIP=36,ratePerRoom=30,trustTunnelIP=false}={}){
  const canonical=new URL(origin);
  if(canonical.origin!==origin||!['https:','http:'].includes(canonical.protocol)||
    (canonical.protocol==='http:'&&!['127.0.0.1','localhost','[::1]'].includes(canonical.hostname)))
    throw Error('Expected HTTPS public origin or HTTP loopback development origin');
  if(typeof hostHash!=='string'||!HASH.test(hostHash)||typeof dbPath!=='string'||!dbPath)throw Error('Explicit database path and host digest required');
  const budgets=createRateBudgets({ratePerSecond,ratePerIP,ratePerRoom});
  const secret=Buffer.from(hostHash,'hex');
  const db=new DatabaseSync(dbPath,{allowExtension:false});
  db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=1500; PRAGMA foreign_keys=ON;');
  db.exec(fs.readFileSync(new URL('./qs3d-private-drive-schema.sql',import.meta.url),'utf8'));
  const adapter={prepare(sql){return {bind(...params){return {first(){return db.prepare(sql).get(...params)??null;}}}}}};
  const prune=db.prepare('DELETE FROM retired_drive WHERE retired < ?');
  let closed=false;
  return {async handle(req,res){
    const pathname=new URL(req.url,'http://127.0.0.1').pathname;
    if(pathname!=='/api/drive')return false;
    if(req.method!=='POST'){req.resume();res.setHeader('Allow','POST');send(res,405,{error:'method'});return true}
    if(req.headers.origin!==origin||req.headers['sec-fetch-site']==='cross-site'){
      req.resume();send(res,403,{error:'closed'});return true;
    }
    if(closed){req.resume();send(res,503,{error:'offline'});return true}
    const ms=now();
    if(!budgets.allowIP(privateDriveClientIP(req,trustTunnelIP),ms)){req.resume();limited(res);return true}
    if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']??'')){
      req.resume();send(res,400,{error:'request'});return true;
    }
    if(+req.headers['content-length']>MAX_BODY){req.resume();send(res,413,{error:'request'});return true}
    let body,msg;
    try{body=await readBody(req,MAX_BODY);if(!body){send(res,413,{error:'request'});return true} msg=JSON.parse(body.toString('utf8'))}
    catch{if(!res.destroyed)send(res,400,{error:'request'});return true}
    if(msg?.op==='create'){
      const token=msg.host;
      if(msg.seat!==0||typeof token!=='string'||!TICKET.test(token)||!crypto.timingSafeEqual(Buffer.from(digest('host/'+token),'hex'),secret)){
        send(res,403,{error:'closed'});return true;
      }
      prune.run(ms-RETIRED_AGE);
    }
    if(typeof msg?.room==='string'&&HASH.test(msg.room)&&!budgets.allowRoom(msg.room,ms)){limited(res);return true}
    const request=new Request(origin+'/api/drive',{method:'POST',headers:{'Origin':origin,'Content-Type':'application/json'},body});
    const response=await exchange(request,{DB:adapter,STRADA_HOST_SHA256:hostHash},ms);
    const result=Buffer.from(await response.arrayBuffer());
    if(!res.destroyed)res.writeHead(response.status,Object.fromEntries(response.headers)).end(result);
    return true;
  },close(){closed=true;db.close()}};
}
