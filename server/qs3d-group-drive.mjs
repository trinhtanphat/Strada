import crypto from 'node:crypto';
import {isIP} from 'node:net';
import {privateDriveClientIP,createRateBudgets} from './qs3d-private-drive.mjs';
export const GROUP_ROUTE='/api/group-drive';
const DEFAULT_SEATS=32,MAX_SEATS=128,MAX_HTTP_PER_SECOND=400;
export function configuredGroupSeats(value=String(DEFAULT_SEATS)){
 if(typeof value!=='string'||!(/^(?:[2-9]|[1-9]\d|1[01]\d|12[0-8])$/).test(value))throw Error('Group capacity must be an integer from 2 to 128');
 return Number(value);
}
export function configuredGroupHttpBudget(seats){
 return Math.min(MAX_HTTP_PER_SECOND,Math.max(260,configuredGroupSeats(String(seats))*6+16));
}
const A='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',K=/^[A-Za-z0-9_-]{43}$/,C=/^[A-HJ-NP-Z2-9]{12}$/,H=/^[0-9a-f]{64}$/;
const WINDOW=120000,ABSOLUTE=7200000,PENDING=45000,NEAR=285,CELL=160;
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
export const issueGroupKey=()=>crypto.randomBytes(32).toString('base64url');
export const groupOperatorDigest=k=>hash('host/'+k);
const key=x=>typeof x==='string'&&K.test(x);
const code=x=>typeof x==='string'?x.toUpperCase().replace(/[\s-]/g,''):'';
const answer=(status,body)=>({status,body});
const fail=(status,error)=>answer(status,{error});
const spec=x=>x&&['sector','weather','sky','car'].every((k,i)=>Number.isInteger(x[k])&&x[k]>=0&&x[k]<[6,4,3,3][i]);
function saneFrame(x){
 if(!x||typeof x!=='object'||!Number.isSafeInteger(x.seq)||x.seq<1)return null;
 const limits={d:[0,30000],l:[-15,15],speed:[-45,140],yaw:[-3.2,3.2],steer:[-1.1,1.1],brake:[0,1.1],rot:[-1000000,1000000],sideVel:[-90,90]};
 const f={seq:x.seq};
 for(const [k,[lo,hi]] of Object.entries(limits)){const v=x[k]??0;if(!Number.isFinite(v)||v<lo||v>hi)return null;f[k]=v;}
 for(const b of ['paused','finished','wrecked'])f[b]=x[b]===true;
 return f;
}
export function createGroupSession({operatorHash,maxSeats=DEFAULT_SEATS,maxVisible=8,now=Date.now}={}){
 if(typeof operatorHash!=='string'||!H.test(operatorHash)||!Number.isInteger(maxSeats)||maxSeats<2||maxSeats>MAX_SEATS||
  !Number.isInteger(maxVisible)||maxVisible<1||maxVisible>12)throw Error('Invalid isolated group configuration');
 const secret=Buffer.from(operatorHash,'hex'),nonce=crypto.randomBytes(32);
 const acceptsPace=x=>maxSeats<=64||x.pacing==='paced-128-v1';
 let room=null;const retired=new Set;
 const metrics={queries:0,candidates:0,maxCandidates:0,maxVisible:0};
 const roomCode=hostKey=>Array.from(crypto.createHmac('sha256',nonce).update('room/'+hostKey).digest().subarray(0,12),b=>A[b&31]).join('');
 const proof=k=>hash('group/seat/'+k);
 const pickPin=()=>String(crypto.randomInt(0,10000)).padStart(4,'0');
 function unlink(s){if(s.cell==null)return;const b=room.grid.get(s.cell);b?.delete(s.id);if(!b?.size)room.grid.delete(s.cell);s.cell=null;}
 function retire(){if(room){if(retired.size>=64)retired.delete(retired.values().next().value);retired.add(room.codeHash);}room=null;}
 function drop(s){if(s.id===0){retire();return}unlink(s);room.seats.delete(s.id);room.byKey.delete(s.proof);room.deny.add(s.proof);room.rev++;}
 function expire(ms){if(!room)return;
  const h=room.seats.get(0);if(room.opened+ABSOLUTE<=ms||h.seen+WINDOW<=ms){retire();return;}
  for(const s of room.seats.values())if(s.id!==0&&(s.active?s.seen+WINDOW:s.pendingUntil)<=ms)drop(s);
 }
 function publicSeat(s,ms){return {id:s.id,host:s.id===0,active:s.active,car:s.car,connected:s.seen+WINDOW>ms};}
 function status(s,ms){const body={id:s.id,active:s.active,started:room.started,revision:room.rev,maxSeats,now:ms,setup:room.setup};
  if(!s.active)body.pin=s.pin;
  if(s.id===0)body.pending=[...room.seats.values()].filter(x=>!x.active).map(x=>({id:x.id,car:x.car}));
  return body;
 }
 function nearest(s,ms){
  let examined=0;const result=[],d=s.frame?.d??room.setup.sector*4000,n=Math.floor(d/CELL),edge=Math.ceil(NEAR/CELL);
  for(let k=n-edge;k<=n+edge;k++)for(const id of room.grid.get(k)??[]){
   examined++;if(id===s.id)continue;const x=room.seats.get(id);
   if(!x?.active||!x.frame||x.frameAt+2600<ms)continue;
   const distance=Math.abs(x.frame.d-d);if(distance>NEAR)continue;
   let j=result.length;while(j&&result[j-1].distance>distance)j--;
   if(j<maxVisible){result.splice(j,0,{distance,x});if(result.length>maxVisible)result.pop();}
  }
  metrics.queries++;metrics.candidates+=examined;metrics.maxCandidates=Math.max(metrics.maxCandidates,examined);metrics.maxVisible=Math.max(metrics.maxVisible,result.length);
  return result.map(({x})=>({id:x.id,car:x.car,frame:x.frame}));
 }
 function advance(x,ms,network=null){
  expire(ms=ms??now());
  if(!x||!key(x.key)||!['create','join','poll','admit','revoke','start','sync','leave','close'].includes(x.op))return fail(400,'request');
  const p=proof(x.key);
  if(x.op==='create'){
   if(!key(x.host)||!crypto.timingSafeEqual(Buffer.from(groupOperatorDigest(x.host),'hex'),secret))return fail(403,'closed');
   if(!spec(x.setup))return fail(400,'request');
   if(!acceptsPace(x))return fail(409,'refresh');
   const invitation=roomCode(x.key),ch=hash('group/room/'+invitation);
   if(retired.has(ch))return fail(410,'expired');
   if(room){const h=room.seats.get(0);if(h.proof!==p)return fail(409,'busy');h.seen=ms;return answer(200,{...status(h,ms),code:invitation});}
   const h={id:0,proof:p,client:network?crypto.createHmac('sha256',nonce).update('client/'+network).digest('hex'):null,active:true,car:x.setup.car,seen:ms,frame:null,cell:null,lastSeq:0,perSecond:0,lastWindow:-1};
   const {sector,weather,sky,car}=x.setup;room={codeHash:ch,opened:ms,started:0,setup:{sector,weather,sky,car},
    seats:new Map([[0,h]]),byKey:new Map([[p,h]]),deny:new Set,grid:new Map,rev:1,next:1};
   return answer(200,{...status(h,ms),code:invitation});
  }
  const inv=code(x.code);if(!C.test(inv)||!room||hash('group/room/'+inv)!==room.codeHash)return fail(403,'closed');
  if(room.deny.has(p))return fail(403,'revoked');
  let s=room.byKey.get(p);
  if(x.op==='join'){
   if(!acceptsPace(x))return fail(409,'refresh');
   if(s){s.seen=ms;return answer(200,status(s,ms));}
   if(room.seats.size>=maxSeats||room.deny.size>=maxSeats*4)return fail(429,'capacity');
   const client=network?crypto.createHmac('sha256',nonce).update('client/'+network).digest('hex'):null;
   if(client){const same=[...room.seats.values()].filter(z=>z.client===client);if(same.length>=8||same.filter(z=>!z.active).length>=4)return fail(429,'capacity');}
   if(!Number.isInteger(x.car)||x.car<0||x.car>2)return fail(400,'request');
   s={id:room.next++,proof:p,client,active:false,car:x.car,seen:ms,pendingUntil:ms+PENDING,pin:pickPin(),pinAttempts:0,frame:null,cell:null,lastSeq:0,perSecond:0,lastWindow:-1};
   room.seats.set(s.id,s);room.byKey.set(p,s);room.rev++;return answer(200,status(s,ms));
  }
  if(!s)return fail(403,'closed');
  const w=Math.floor(ms/1000);if(w!==s.lastWindow){s.lastWindow=w;s.perSecond=0;}if(++s.perSecond>12)return fail(429,'throttle');
  s.seen=ms;
  if(x.op==='poll')return answer(200,{...status(s,ms),...(s.active?{roster:[...room.seats.values()].filter(x=>x.active).map(x=>publicSeat(x,ms))}:{})});
  if(x.op==='start'){
   if(s.id!==0)return fail(403,'host');
   if(room.started)return answer(200,status(s,ms));
   if([...room.seats.values()].filter(x=>x.active).length<2)return fail(409,'need-players');
   room.started=ms+4700;room.rev++;return answer(200,status(s,ms));
  }
  if(x.op==='leave'){drop(s);return answer(200,{closed:true});}
  if(x.op==='close'){if(s.id!==0)return fail(403,'host');retire();return answer(200,{closed:true});}
  if(x.op==='admit'||x.op==='revoke'){
   if(s.id!==0)return fail(403,'host');
   const t=room.seats.get(x.id);if(!t||t.id===0)return fail(404,'seat');
   if(x.op==='revoke'){drop(t);return answer(200,status(s,ms));}
   if(!t.active&&t.pinAttempts>=5)return fail(429,'pin-locked');
   if(typeof x.pin!=='string'||x.pin!==t.pin){if(!t.active)t.pinAttempts++;return fail(403,'pin');}
   if(!t.active){t.active=true;room.rev++;}
   return answer(200,status(s,ms));
  }
  if(!s.active)return fail(403,'pending');
  if(x.frame!==undefined){
   if(!room.started)return fail(409,'not-started');
   const f=saneFrame(x.frame);if(!f)return fail(400,'frame');
   if(f.seq<=s.lastSeq)return fail(409,'sequence');
   if(room.started&&ms<room.started&&!f.paused)return fail(409,'countdown');
   const target=Math.floor(f.d/CELL);
   if(target!==s.cell){unlink(s);s.cell=target;if(!room.grid.has(target))room.grid.set(target,new Set);room.grid.get(target).add(s.id);}
   s.frame=f;s.lastSeq=f.seq;s.frameAt=ms;
  }
  const body={...status(s,ms),peers:nearest(s,ms)};
  if(x.revision===room.rev)delete body.pending;
  if(x.revision!==room.rev)body.roster=[...room.seats.values()].filter(x=>x.active).map(x=>publicSeat(x,ms));
  return answer(200,body);
 }
 return {advance,expire,maxSeats,inspect(){return {...metrics,size:room?.seats.size??0,gridCells:room?.grid.size??0};}};
}
function networkPrefix(ip){
 if(/^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$/.test(ip))return ip;
 if(!ip.includes(':'))return 'unknown';
 const [a,b]=ip.split('::'),left=a?a.split(':'):[],right=b?b.split(':'):[];
 const x=b!==undefined?[...left,...Array(8-left.length-right.length).fill('0'),...right]:left;
 return x.slice(0,4).map(z=>z.padStart(4,'0')).join(':')+'/64';
}
const hdr={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
function write(res,status,body){if(!res.destroyed)res.writeHead(status,hdr).end(JSON.stringify(body));}
async function bounded(req,limit){
 return new Promise(resolve=>{let n=0,buf=[],done=false;const finish=x=>{if(!done){done=true;resolve(x)}};
  req.on('data',chunk=>{if(done)return;n+=chunk.length;if(n>limit){buf.length=0;finish(null)}else buf.push(chunk)});
  req.once('end',()=>{if(!done)finish(Buffer.concat(buf,n))});req.once('aborted',()=>finish(null));req.once('error',()=>finish(null));});
}
export function createGroupHttp({origin,allowLoopback=false,trustTunnelIP=false,engine,draining=()=>false,now=Date.now}={}){
 const canonical=new URL(origin),loop=canonical.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(canonical.hostname);
 if(canonical.origin!==origin||(!loop&&canonical.protocol!=='https:')||(loop&&!allowLoopback)||(!loop&&!trustTunnelIP)||!engine)throw Error('Isolated group HTTP guard not configured');
 // Keep the established production-wide 400/s ceiling even for larger rooms.
 // The large-room browser paces guest sync at 520ms and retains host control.
 const roomAllowance=configuredGroupHttpBudget(engine.maxSeats??DEFAULT_SEATS);
 const budget=createRateBudgets({ratePerSecond:roomAllowance,ratePerIP:44,ratePerRoom:roomAllowance});
 return async(req,res)=>{
  if(new URL(req.url,'http://127.0.0.1').pathname!==GROUP_ROUTE)return false;
  if(req.method!=='POST'){req.resume();res.setHeader('Allow','POST');write(res,405,{error:'method'});return true;}
  if(req.headers.host!==canonical.host||req.headers.origin!==origin||req.headers['sec-fetch-site']==='cross-site'){req.resume();write(res,403,{error:'origin'});return true;}
  const ip=privateDriveClientIP(req,trustTunnelIP),remote=privateDriveClientIP(req,false);
  const edge=req.headers['cf-connecting-ip'];
  if(!loop&&(!['127.0.0.1','::1'].includes(remote)||typeof edge!=='string'||!isIP(edge)||['127.0.0.1','::1','unknown'].includes(ip))){req.resume();write(res,403,{error:'edge'});return true;}
  if(!budget.allowIP(ip,now())){req.resume();res.setHeader('Retry-After','1');write(res,429,{error:'throttle'});return true;}
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']??'')||+req.headers['content-length']>2048){req.resume();write(res,400,{error:'request'});return true;}
  try{const raw=await bounded(req,2048);if(!raw){write(res,413,{error:'request'});return true;}
   const data=JSON.parse(raw);if(data?.op==='create'&&draining()){write(res,503,{error:'maintenance'});return true;}
   const response=engine.advance(data,now(),networkPrefix(ip));write(res,response.status,response.body);}
  catch{write(res,400,{error:'request'});}
  return true;
 };
}
