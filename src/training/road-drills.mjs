// Optional road-practice feedback. No official test scores or recorded training hours.
const TAU=2*Math.PI, DEG=Math.PI/180;
const ORDER=Object.freeze(['start','left-turn','speed-zone','uturn','stop']);
const SIGNALS=new Set(['off','left','right']);
const DEFAULTS=Object.freeze({signalLeadMs:700,maxGapMs:1200,moveKph:2,stoppedKph:0.7,
 turnMinDeg:35,uturnMinDeg:145,maneuverMaxKph:18,zoneMaxKph:40,zoneMinMs:2000,stopHoldMs:1600,leftHeadingSign:1});
const COPY=Object.freeze({
 start:'Dừng xe, nhả phanh tay rồi xuất phát.',
 'left-turn':'Bật xi nhan trái trước khi bắt đầu rẽ.',
 'speed-zone':'Giữ tốc độ không vượt biển giới hạn của bài tập.',
 uturn:'Giảm tốc, quan sát an toàn và bật tín hiệu trước khi quay đầu.',
 stop:'Dừng hẳn rồi kéo phanh tay.'
});
export const ROAD_DRILL_LABEL='Tập lái đường trường • bài tập trong game, không phải sát hạch hoặc giờ DAT';
export const ROAD_DRILL_PHASES=ORDER;
const wrap=(x)=>((x+Math.PI)%TAU+TAU)%TAU-Math.PI;
const round=(x)=>Math.round(x*100)/100;
function makeConfig(supplied={}){
 if(supplied===null||typeof supplied!=='object'||Array.isArray(supplied))throw TypeError('Invalid practice options');
 for(const key of Object.keys(supplied))if(!(Object.hasOwn(DEFAULTS,key)))throw TypeError('Unknown practice option: '+key);
 const c={...DEFAULTS,...supplied};
 for(const key of Object.keys(c))if(!Number.isFinite(c[key])||(key!=='leftHeadingSign'&&c[key]<=0))throw RangeError('Invalid practice option: '+key);
 if(![-1,1].includes(c.leftHeadingSign)||c.stoppedKph>=c.moveKph||c.turnMinDeg>=c.uturnMinDeg||c.uturnMinDeg>180||c.maxGapMs>5000||c.maneuverMaxKph>c.zoneMaxKph)throw RangeError('Inconsistent practice options');
 return Object.freeze(c);
}
function valid(s){
 if(!s||!Number.isFinite(s.elapsedMs)||s.elapsedMs<0||!Number.isFinite(s.speedKph)||s.speedKph<0||s.speedKph>500||
 !Number.isFinite(s.headingRad)||typeof s.parkingBrake!=='boolean'||!SIGNALS.has(s.signal)||!ORDER.includes(s.phaseId)||
 (s.safeGap!==undefined&&typeof s.safeGap!=='boolean'))throw TypeError('Invalid practice telemetry');
 return s;
}
function fresh(id){return { id, notes:new Set(),visited:false,completed:false,parked:false,released:false,observed:false,turnStarted:false,
 signalAtTurn:false,heading:0,heldMs:0,goodMs:0,zoneSample:false,trustedTurn:false };}
export function createRoadDrill(options){
 const c=makeConfig(options), results=ORDER.map(fresh);
 let cursor=0,last=null,signalSince=null,movingMs=0,distance=0,finished=false;
 const note=(p,s)=>p.notes.add(s);
 const fail=(p,s)=>{note(p,s);p.completed=false;};
 const qualifiedSignal=(s)=>s.signal==='left'&&signalSince!==null&&s.elapsedMs-signalSince>=c.signalLeadMs;
 function record(input){
  const s=valid({...input});
  if(last&&s.elapsedMs<=last.elapsedMs)throw RangeError('Elapsed time must increase');
  if(finished)throw Error('Practice drill already finished');
  const target=ORDER.indexOf(s.phaseId);
  if(target<cursor)throw RangeError('Practice checkpoint cannot move backward');
  if(!last&&target!==0)throw RangeError('Begin at the start checkpoint');
  if(target>cursor+1)throw RangeError('Do not skip practice checkpoints');
  const p=results[target],dt=last?s.elapsedMs-last.elapsedMs:0;
  const contiguous=last!==null&&dt<=c.maxGapMs, same=contiguous&&cursor===target;
  if(!last||!contiguous||last.signal!==s.signal)signalSince=s.signal==='off'?null:s.elapsedMs;
  if(contiguous&&last.speedKph>=c.moveKph&&s.speedKph>=c.moveKph){
   movingMs+=dt;distance+=dt*(last.speedKph+s.speedKph)/7200;
  }
  if(target!==cursor){finalize(results[cursor]);cursor=target;}
  p.visited=true;
  if(!same)p.heldMs=0;
  switch(p.id){
   case 'start':
    if(s.parkingBrake&&s.speedKph<=c.stoppedKph)p.parked=true;
    if(p.parked&&!s.parkingBrake&&s.speedKph<=c.stoppedKph)p.released=true;
    if(s.speedKph>=c.moveKph){
     if(s.parkingBrake)fail(p,'moving-with-parking-brake');
     else if(p.released&&p.notes.size===0)p.completed=true;
     else if(!p.released)fail(p,'release-while-stopped-first');
    }
    break;
   case 'left-turn':
   case 'uturn': {
    const observedBefore=p.observed;
    if(!p.turnStarted&&s.safeGap===true)p.observed=true;
    // Wrapped heading crosses are normalized. Only within-phase samples accrue rotation.
    const yaw=same?wrap(s.headingRad-last.headingRad)*c.leftHeadingSign:0;
    if(p.turnStarted&&!same){p.trustedTurn=false;fail(p,'telemetry-gap');}
    if(!p.turnStarted&&same&&Math.abs(yaw)>=0.75*DEG&&s.speedKph>=c.moveKph){
     p.turnStarted=true;p.trustedTurn=true;p.signalAtTurn=qualifiedSignal(s)&&last.signal==='left';
     if(!p.signalAtTurn)fail(p,'signal-before-turn');
     if(p.id==='uturn'&&!observedBefore)fail(p,'observe-before-uturn');
    }
    if(p.turnStarted&&p.trustedTurn&&s.speedKph>=c.moveKph){
     // Reject a discontinuous orientation jump instead of awarding a maneuver.
     if(Math.abs(yaw)>55*DEG){p.trustedTurn=false;fail(p,'heading-discontinuity');break;}
     p.heading+=yaw;
     if(s.speedKph>c.maneuverMaxKph)fail(p,'maneuver-too-fast');
     if(s.safeGap===false)fail(p,'unsafe-gap');
     if(p.id==='uturn'&&s.safeGap===undefined)fail(p,'occupancy-data-missing');
     const needed=(p.id==='uturn'?c.uturnMinDeg:c.turnMinDeg)*DEG;
     if(p.heading>=needed&&p.notes.size===0)p.completed=true;
    }
    break;
   }
   case 'speed-zone':
    p.zoneSample=true;
    if(s.speedKph>c.zoneMaxKph)fail(p,'speed-limit');
    if(same&&s.speedKph>=c.moveKph&&last.speedKph>=c.moveKph&&s.speedKph<=c.zoneMaxKph&&last.speedKph<=c.zoneMaxKph)p.goodMs+=dt;
    if(p.goodMs>=c.zoneMinMs&&p.notes.size===0)p.completed=true;
    break;
   case 'stop': {
    const secured=s.parkingBrake&&s.speedKph<=c.stoppedKph;
    if(s.parkingBrake&&s.speedKph>=c.moveKph)fail(p,'moving-with-parking-brake');
    if(!secured)p.heldMs=0;
    else if(same&&last.parkingBrake&&last.speedKph<=c.stoppedKph)p.heldMs+=dt;
    if(p.heldMs>=c.stopHoldMs&&p.notes.size===0)p.completed=true;
    break;
   }
  }
  last=s;return snapshot();
 }
 function finalize(p){
  if(p.visited&&!p.completed&&p.notes.size===0)p.notes.add('not-demonstrated');
 }
 function finish(){if(!finished){finalize(results[cursor]);finished=true;}return snapshot();}
 function snapshot(){
  const phases=results.map(p=>Object.freeze({id:p.id,hint:COPY[p.id],status:p.completed?'practiced':p.notes.size?'revisit':p.visited?'active':'pending',
   notes:Object.freeze([...p.notes]),headingDeg:round(p.heading/DEG),heldMs:p.heldMs,withinSpeedMs:p.goodMs}));
  return Object.freeze({mode:'practice-only',phaseId:ORDER[cursor],finished,allDemonstrated:finished&&phases.every(x=>x.status==='practiced'),
   movingMs,distanceM:round(distance),phases:Object.freeze(phases)});
 }
 return Object.freeze({record,snapshot,finish});
}
