import {Drive,TICK} from '../drive.js';
import {heading,roadPoint,PAVE} from '../route.js';
import {roadWidth} from '../contact.js';
import {RailHistory} from '../rails.js';
import {setup} from '../chassis.js';
import {createClosedUturnBay,TRAINING_BAY_V1 as B} from './closed-uturn-bay.mjs';
export const NAV={start:547,startLat:1.45,from:B.fromM,to:B.toM,maxSpeed:B.maxTrainingSpeedKph};
export const COURSE={id:'qs3d-lago-closed-bay-v1',options:{zoneMaxKph:18,zoneMinMs:1000,maneuverMaxKph:18},gates:[
 {id:'start',fromM:545,toM:549,minLateralM:.3,maxLateralM:2.6,direction:0},
 {id:'left-turn',fromM:550,toM:553,minLateralM:-3,maxLateralM:2.6,direction:1},
 {id:'speed-zone',fromM:553,toM:557,minLateralM:-4,maxLateralM:2.7,direction:1},
 {id:'uturn',fromM:557,toM:585,minLateralM:-17.3,maxLateralM:3,direction:1,occupancyAreaId:B.areaId},
 {id:'stop',fromM:552,toM:556,minLateralM:-17.3,maxLateralM:-2,direction:-1}
]};
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const farEnd=B.toM,nearEnd=B.fromM;
const zeroInput={turn:0,throttle:0,brake:0,hand:0};
function radius(s){
 const cfg=setup[s.carId],c=Math.abs(Math.cos(s.yaw)),b=Math.abs(Math.sin(s.yaw));
 return Math.max(cfg.nose,cfg.tail)*c+s.car.edge*b;
}
function vehicleBounds(s,isLearner){
 const len=isLearner?Math.max(setup[s.carId].nose,setup[s.carId].tail):2.49;
 const edge=isLearner?s.car.edge:1.12;
 const c=Math.abs(Math.cos(s.yaw)),n=Math.abs(Math.sin(s.yaw)),d=len*c+edge*n,l=len*n+edge*c;
 return {minD:s.d-d,maxD:s.d+d,minL:s.l-l,maxL:s.l+l,isLearner};
}
export function createPracticeSession(onEvent=()=>{}){
 const bay=createClosedUturnBay({mode:'road-practice-closed-area',variantId:B.id,roadPoint,heading});
 const state=new Drive(onEvent);
 const profile=Object.freeze({
  isApron:bay.containsApron,
  ground(d,l){return bay.terrainHeight(d,l,roadPoint(d,l).y);},
  surface(d,l){
   const p=(dd,ll)=>this.ground(dd,ll);
   return {grade:(p(d+.15,l)-p(d-.15,l))/.30,bank:(p(d,l+.12)-p(d,l-.12))/.24};
  },
  edge(d,side){return side===1?B.rightEdgeM:-PAVE-bay.barrierWidthOffset(d,-1,PAVE);}
 });
 class ClosedRails extends RailHistory {
  offset(d,side){return Math.abs(profile.edge(d,side))-roadWidth(d,side,null);}
  strike(){return false;} // rigid closed-course guardrail, never opens on a tap
 }
 const objects=new Map();
 let mounted=null,ticks=0,boundaryContacts=0;
 function reset(){
  mounted?.vehicles.clear();
  state.trafficEnabled=false;state.assist='sport';state.weather=null;state.wetness=0;
  state.reset(NAV.start,'drive');state.l=NAV.startLat;
  state.practiceArea=profile;state.rails=new ClosedRails();
  state.trainingDirection='D';ticks=0;boundaryContacts=0;
 }
 reset();
 function tick(input=zeroInput){
  const beforeD=state.d;
  // Speed governor resists acceleration only from a sustained approach.
  // No steering, heading, or position targets are ever written by it.
  const speed=state.kmh;
  const throttle=clamp(Number(input.throttle)||0,0,1)*clamp((NAV.maxSpeed-speed)/3,0,1);
  const brake=Math.max(Number(input.brake)||0,clamp((speed-NAV.maxSpeed)/5,0,.5));
  state.tick({...input,throttle,brake},TICK);
  const overhang=radius(state);
  const limit=clamp(state.d,nearEnd+overhang+.08,farEnd-overhang-.08);
  // Native barrier solver owns the sides. End caps close the pad across
  // its actual width and stop only motion into the cap, with no reset,
  // teleport, or steering changes other than contact impulse.
  if(limit!==state.d){
   const end=Math.sign(state.d-limit);
   const forward=Math.cos(state.yaw),right=Math.sin(state.yaw);
   const approach=end*(state.vel*forward-state.sideVel*right);
   state.d=limit;
   if(approach>0){
    state.vel-=end*approach*forward;
    state.sideVel+=end*approach*right;
    state.rot*=.85;
   }
   if(Math.abs(state.d-beforeD)>.005||approach>.25)boundaryContacts++;
  }
  ticks++;
 }
 function bindScene(scene){
  if(mounted)throw Error('One rendered closed scene per session');
  if(!scene?.asphalt?.isMesh||!scene?.terrain?.isGroup||!scene?.barriers?.isGroup||!scene?.root?.isGroup||
     scene.asphalt.parent!==scene.root||scene.terrain.parent!==scene.root||scene.barriers.parent!==scene.root||
     scene.barriers.children.length<4||!(scene.vehicles instanceof Map))throw Error('Closed geometry must be installed before registering observations');
  mounted=scene;
 }
 function registerProp(id,footprint){
  if(typeof id!=='string'||objects.has(id)||!footprint)throw Error('Distinct prop and footprint required');
  if(bay.shouldExcludeSpawn({bounds:footprint}))return false;
  objects.set(id,{...footprint});return true;
 }
 function observe(now){
  const full=state.traffic.filter(a=>a.active).map(a=>vehicleBounds(a,false));
  const visualIds=mounted?.vehicles;
  if(!ticks||!visualIds?.has('learner')||state.practiceArea!==profile||!(state.rails instanceof ClosedRails)||
     state.trafficEnabled||state.pair||state.mode!=='drive'||state.racing||state.competing||
     mounted.asphalt.parent!==mounted.root||mounted.barriers.parent!==mounted.root||mounted.terrain.parent!==mounted.root||
     mounted.nativeGroundDrawn||mounted.vehicles.size!==full.length+1)return;
  // Every active simulator actor is accounted for, even an actor outside
  // the camera. A missing/extra mapping fails closed rather than declaring clear.
  for(const a of state.traffic.filter(a=>a.active))if(!visualIds.has(a))return;
  return bay.occupancy({variantId:B.id,areaId:B.areaId,source:'sim-runtime',sampledAtMs:now,
    terrainMaskActive:!mounted.nativeGroundDrawn,railsRelocated:state.rails instanceof ClosedRails,
    spawnExclusionInstalled:mounted.propRegistry===objects,fullSimTrafficSnapshot:Array.isArray(state.traffic),
    trainerOnlySession:!state.trafficEnabled&&!state.pair,
    vehicles:[vehicleBounds(state,true),...full],props:[...objects.values()]});
 }
 return {state,bay,profile,objects,tick,reset,bindScene,observe,registerProp,get contacts(){return boundaryContacts;},get tickCount(){return ticks;}};
}
