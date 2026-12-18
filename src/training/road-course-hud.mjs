// Opt-in adapter: actual route coordinates + authored gates => read-only coaching.
import {createRoadDrill,ROAD_DRILL_PHASES,ROAD_DRILL_LABEL} from './road-drills.mjs';

const INSUFFICIENT='Chưa đủ dữ liệu mô phỏng';
const STATUS=Object.freeze({practiced:'Đã thực hành',active:'Đang tập',revisit:'Cần tập lại',pending:'Chưa đến'});
const FINITE=(v)=>typeof v==='number'&&Number.isFinite(v);
const MAX_AGE=300;
const MAX_GAP=1100;
const NOTES=Object.freeze({'signal-before-turn':'Bật xi nhan sớm hơn trước khi xoay vô lăng.',
 'observe-before-uturn':'Chưa xác nhận vùng quay đầu thông thoáng trước khi bắt đầu.',
 'unsafe-gap':'Có xe trong vùng thao tác.',
 'occupancy-data-missing':INSUFFICIENT,
 'maneuver-too-fast':'Giảm tốc khi rẽ hoặc quay đầu.',
 'speed-limit':'Trên tốc độ giới hạn của bài tập.',
 'moving-with-parking-brake':'Hãy nhả phanh tay khi xe đang dừng.',
 'release-while-stopped-first':'Dừng và nhả phanh tay trước khi tăng ga.',
 'heading-discontinuity':'Không xác nhận được hướng xe qua đoạn này.',
 'telemetry-gap':'Mất mẫu mô phỏng giữa thao tác.',
 'not-demonstrated':'Chưa ghi nhận đủ thao tác của bài tập.'});
function defineCourse(course){
 if(!course||!Array.isArray(course.gates)||course.gates.length!==ROAD_DRILL_PHASES.length)throw TypeError('Author exact ordered training gates');
 const gates=course.gates.map((g,i)=>{
  if(!g||g.id!==ROAD_DRILL_PHASES[i]||![g.fromM,g.toM,g.minLateralM,g.maxLateralM].every(FINITE)||
   g.fromM>=g.toM||g.minLateralM>=g.maxLateralM||![-1,0,1].includes(g.direction)||(!i&&g.direction!==0)||(i&&g.direction===0))throw RangeError('Invalid authored travel gate: '+i);
  if(g.id==='uturn'&&(typeof g.occupancyAreaId!=='string'||!g.occupancyAreaId))throw RangeError('The U-turn bay needs an occupancy area ID');
  return Object.freeze({...g});
 });
 return Object.freeze(gates);
}
const within=(x,a,b)=>x>=a&&x<=b;
const inside=(s,g)=>within(s.roadDistanceM,g.fromM,g.toM)&&within(s.lateralM,g.minLateralM,g.maxLateralM);
const entered=(prev,s,g)=>{
 if(!inside(s,g))return false;
 if(g.direction>0)return prev.roadDistanceM<g.fromM&&s.roadDistanceM>=g.fromM;
 return prev.roadDistanceM>g.toM&&s.roadDistanceM<=g.toM;
};
function gapState(source, sample, areaId){
 if(typeof source!=='function')return undefined;
 let g;try{g=source({areaId,sample});}catch{return undefined;}
 if(!g||g.kind!=='traffic-snapshot'||g.coverage!=='complete'||g.areaId!==areaId||!FINITE(g.sampledAtMs)||g.sampledAtMs>sample.elapsedMs||
  sample.elapsedMs-g.sampledAtMs>MAX_AGE||!Number.isInteger(g.vehicleCount)||g.vehicleCount<0)return undefined;
 return g.vehicleCount===0;
}
function valid(s){
 return s&&[s.elapsedMs,s.speedKph,s.worldX,s.worldZ,s.roadDistanceM,s.lateralM,s.headingRad].every(FINITE)&&
 s.elapsedMs>=0&&s.speedKph>=0&&s.speedKph<=500&&typeof s.parkingBrake==='boolean'&&['left','right','off'].includes(s.signal);
}
export function createRoadCourseBridge(course,{readOccupancy}={}){
 const gates=defineCourse(course), evaluator=createRoadDrill({leftHeadingSign:-1,...course.options});
 let index=-1,previous=null,uiState='approach',gap,done=false,recoverGate=false;
 const snapshot=()=>Object.freeze({state:uiState,phaseId:index<0?null:gates[index].id,reason:uiState==='missing'?INSUFFICIENT:null,result:evaluator.snapshot()});
 function ingest(sample){
  if(done)return snapshot();
  if(!valid(sample)||(previous&&sample.elapsedMs<=previous.elapsedMs)){
   uiState='missing';return snapshot();
  }
  const old=previous; previous={...sample};
  // Never award a crossing across a browser pause or from a teleport/forced reset.
  if(old){
   const dt=sample.elapsedMs-old.elapsedMs;
   const motion=Math.max(old.speedKph,sample.speedKph)/3.6*dt/1000+2;
   if(dt>MAX_GAP||Math.hypot(sample.worldX-old.worldX,sample.worldZ-old.worldZ)>motion||
    Math.abs(sample.roadDistanceM-old.roadDistanceM)>motion+1){
    uiState='missing';recoverGate=index>=0;return snapshot();
   }
  }
  if(recoverGate){
   uiState='missing';if(inside(sample,gates[index]))recoverGate=false;return snapshot();
  }
  if(index<0){
   if(!inside(sample,gates[0])){uiState='approach';return snapshot();}
   index=0;
  }else if(old&&index+1<gates.length&&entered(old,sample,gates[index+1])){
   index++;
  }
  const gate=gates[index];
  if(!inside(sample,gate)){
   uiState='approach';return snapshot();
  }
  // A known bay and fresh complete occupancy are required; an unknown area cannot prove a clear gap.
  gap=gate.id==='uturn'&&inside(sample,gate)?gapState(readOccupancy,sample,gate.occupancyAreaId):undefined;
  if(gate.id==='uturn'&&(!inside(sample,gate)||gap===undefined)){
   uiState='missing';
   // Record unknown occupancy deliberately rather than inventing a maneuver-clear signal.
   evaluator.record({...sample,phaseId:gate.id});
   return snapshot();
  }
  evaluator.record({...sample,phaseId:gate.id,safeGap:gap});
  uiState='recording';return snapshot();
 }
 function finish(){done=true;evaluator.finish();uiState='finished';return snapshot();}
 return Object.freeze({ingest,snapshot,finish});
}
export function attachRoadDrillHUD({container,eventTarget,course,readOccupancy}){
 if(!container?.ownerDocument||typeof eventTarget?.addEventListener!=='function')throw TypeError('Pass an explicit training HUD and telemetry target');
 const bridge=createRoadCourseBridge(course,{readOccupancy});
 const d=container.ownerDocument, section=d.createElement('section'),title=d.createElement('strong'),live=d.createElement('p'),
  list=d.createElement('ol'),finish=d.createElement('button');
 title.textContent=ROAD_DRILL_LABEL;live.setAttribute('aria-live','polite');finish.textContent='Xem nhận xét';finish.type='button';
 const rows=ROAD_DRILL_PHASES.map(()=>{const li=d.createElement('li');list.append(li);return li;});
 section.append(title,live,list,finish);container.append(section);
 function paint(s){
  live.textContent=s.reason??(s.state==='approach'?(s.phaseId?'Đi đến mốc có biển tiếp theo.':'Đưa xe đến vạch xuất phát của bài tập.'):s.state==='finished'?'Nhận xét luyện tập, không phải kết quả sát hạch.':'Theo dõi trong chế độ tập lái.');
  for(const [i,p] of s.result.phases.entries()){
   const copy=[STATUS[p.status],p.hint,...p.notes.map(n=>NOTES[n]??INSUFFICIENT)].join(' · ');
   if(rows[i].textContent!==copy)rows[i].textContent=copy;
  }
 }
 const onSample=e=>paint(bridge.ingest(e.detail));
 const onFinish=()=>{paint(bridge.finish());finish.disabled=true;};
 eventTarget.addEventListener('strada:training-sample',onSample);
 finish.addEventListener('click',onFinish);
 paint(bridge.snapshot());
 return Object.freeze({snapshot:bridge.snapshot,dispose(){eventTarget.removeEventListener('strada:training-sample',onSample);finish.removeEventListener('click',onFinish);section.remove();}});
}
