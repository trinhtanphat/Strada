export const GROUP_ROUTE='/api/group-drive';
const USUAL_SYNC_MS=210,LARGE_GUEST_SYNC_MS=520;
export function groupSyncDelay(id,maxSeats){
 return Number.isInteger(id)&&id>0&&Number.isInteger(maxSeats)&&maxSeats>64&&maxSeats<=128?LARGE_GUEST_SYNC_MS:USUAL_SYNC_MS;
}
const rand=()=>{const bytes=crypto.getRandomValues(new Uint8Array(32));return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=/g,'')};
export class GroupLink{
 constructor({room='',seatKey=rand(),paint=0,base=GROUP_ROUTE}={}){this.room=room;this.key=seatKey;this.paint=paint;this.base=base;this.seq=0;this.rev=-1;this.running=false;this.inflight=false;this.roster=[];}
 async call(op,data={}){
  const r=await fetch(this.base,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6000),headers:{'Content-Type':'application/json'},
   body:JSON.stringify({op,key:this.key,code:this.room,...data})});
  const x=await r.json();if(!r.ok)throw Error(x.error??'network');
  if(x.code)this.room=x.code;
  if(Number.isInteger(x.id))this.id=x.id;
  if(Number.isInteger(x.maxSeats)&&x.maxSeats>=2&&x.maxSeats<=128)this.maxSeats=x.maxSeats;
  if(x.roster)this.roster=x.roster;
  if(Number.isInteger(x.revision)&&x.roster)this.rev=x.revision;
  return x;
 }
 create(host,setup){return this.call('create',{host,setup,pacing:'paced-128-v1'});}
 join(){return this.call('join',{car:this.paint,pacing:'paced-128-v1'});}
 poll(){return this.call('poll');}
 admit(id,pin){return this.call('admit',{id,pin});}
 async leave(){this.stop();return this.call('leave');}
 async close(){this.stop();return this.call('close');}
 tick(frame){return this.call('sync',{revision:this.rev,frame:{...frame,seq:++this.seq}});}
 start(getFrame,onFrame,onError=()=>{}){
  if(this.running)return;this.running=true;
  const loop=async()=>{if(!this.running)return;
   try{const f=getFrame();const packet=await this.tick(f);if(this.running)onFrame(packet);}
   catch(error){onError(error);if(['closed','revoked'].includes(error.message))this.stop();}
   finally{if(this.running)this.timer=setTimeout(loop,groupSyncDelay(this.id,this.maxSeats));}
  };this.timer=setTimeout(loop,0);
 }
 stop(){this.running=false;clearTimeout(this.timer);}
}
const tint=['#c43a32','#4182b4','#ebd2aa','#39552f','#b17c34','#dfdfe7','#2d2e37','#4f4f73'];
export function groupFrame(state){
 return {d:Number(state.d)||0,l:Number(state.l)||0,speed:Number(state.vel)||0,yaw:Number(state.yaw)||0,
  steer:Math.max(-1,Math.min(1,Number(state.steer)||0)),brake:Math.max(0,Math.min(1,Number(state.brake)||0)),
  rot:((Number(state.rot)||0)%128),sideVel:Number(state.sideVel)||0,paused:document.hidden,finished:!!state.finished,wrecked:!!state.wrecked};
}
// Ghost-only staging adapter: each peer uses its own traffic-pool mesh, never the
// two-seat partner cache keyed by model ID. Peer additions are render-only, after
// physics, and do not feed into collisions, scoring, damage, or replay.
export function attachGroupGhosts(renderer,invalidate=()=>{}){
 const current=new Map,draw=renderer.draw;
 const value=(f,k)=>Number.isFinite(f[k])?f[k]:0;
 const visiblyChanged=(a,b)=>!a||['d','l','yaw','steer','brake','rot'].some(k=>Math.abs(value(a,k)-value(b,k))>0.015)||['paused','finished','wrecked'].some(k=>Boolean(a[k])!==Boolean(b[k]));
 function init(id,car,f){
  return {groupGhost:true,groupDriver:id,remote:false,id:car,sign:1,active:true,d:value(f,'d'),l:value(f,'l'),speed:0,sideVel:0,yaw:0,rot:0,delay:0,
   steer:0,brake:0,travel:0,frontWheel:0,rearWheel:0,roll:0,pitch:0,heave:0,tyreDamage:[0,0,0,0],engineDamage:0,repairs:0,tint:tint[id%tint.length]};
 }
 const wrapped=function(state,...args){
  const time=performance.now(),normal=state.nearby,peers=[];
  for(const x of current.values()){
   if(time-x.received>2300)continue;
   const dt=Math.max(0,Math.min(x.prediction,(time-x.received)/1000)),f=x.frame,g=x.ghost;
   const ideal=value(f,'d')+value(f,'speed')*dt;
   g.d+=.35*(ideal-g.d);g.l+=.35*(value(f,'l')-g.l);
   for(const k of ['speed','sideVel','yaw','rot','steer','brake'])g[k]=value(f,k);
   g.travel=ideal;g.frontWheel=g.rot;g.rearWheel=g.rot;g.paused=!!f.paused;g.finished=!!f.finished;g.wrecked=!!f.wrecked;
   peers.push(g);
  }
  state.nearby=[...(normal??[]),...peers];
  try{return draw.call(this,state,...args)}finally{state.nearby=normal;}
 };
 renderer.draw=wrapped;
 return {update(packet){
  const keep=new Set;let redraw=false;
  const prediction=groupSyncDelay(1,packet.maxSeats)>USUAL_SYNC_MS ? .52 : .25;
  for(const p of packet.peers??[]){if(!p?.frame||!Number.isInteger(p.id))continue;keep.add(p.id);
   let row=current.get(p.id);if(!row){row={ghost:init(p.id,p.car,p.frame)};current.set(p.id,row);}
   redraw ||= visiblyChanged(row.frame,p.frame);row.received=performance.now();row.frame=p.frame;row.prediction=prediction;
  }
  for(const [id] of current)if(!keep.has(id)){current.delete(id);redraw=true;}
  if(redraw)invalidate();
 },inspection(){const actual=new Set;const peers=[];for(const [id,v] of current){const car=renderer.trafficPool.get(v.ghost);
  const rendered=!!car&&car.parent===renderer.scene;if(rendered)actual.add(car);
  peers.push({id,d:v.ghost.d,rendered});}return {peers,distinctMeshes:actual.size};},
 stop(){if(renderer.draw===wrapped)renderer.draw=draw;const had=current.size>0;current.clear();if(had)invalidate();}};
}
