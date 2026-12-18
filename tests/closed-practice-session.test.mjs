import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {createPracticeSession,NAV,COURSE} from '../src/training/closed-practice-session.mjs';
import {TRAINING_BAY_V1 as B} from '../src/training/closed-uturn-bay.mjs';
import {createRoadCourseBridge} from '../src/training/road-course-hud.mjs';
import {Drive,TICK} from '../src/drive.js';
import {heading,roadPoint} from '../src/route.js';
import {roadWidth} from '../src/contact.js';
const input=(turn=0,throttle=0,brake=0,hand=0)=>({turn,throttle,brake,hand,trainingSteerGain:1.1});
function attach(s){
 const root=new T.Group(),asphalt=s.bay.buildMesh(T),barriers=new T.Group(),terrain=new T.Group();
 for(let i=0;i<4;i++)barriers.add(new T.Mesh(new T.BoxGeometry(1,1,1)));
 root.add(asphalt,terrain,barriers);
 const vehicles=new Map([['learner',new T.Group()]]);
 const binding={root,asphalt,barriers,terrain,nativeGroundDrawn:false,vehicles,propRegistry:s.objects};
 s.bindScene(binding);
 return binding;
}
test('stock Drive has no closed geometry, and only the practice rails widen the actual contact width',()=>{
 const base=new Drive(),s=createPracticeSession();
 assert.equal(base.practiceArea,undefined);
 assert.ok(roadWidth(564,-1,base.rails)<6);
 assert.equal(roadWidth(564,-1,s.state.rails),20);
 assert.equal(roadWidth(564,1,s.state.rails),B.rightEdgeM);
 assert.equal(roadWidth(550,-1,s.state.rails),20);
 assert.equal(s.profile.ground(564,-13),s.bay.terrainHeight(564,-13,roadPoint(564,-13).y));
 assert.notEqual(s.profile.ground(564,-13),roadPoint(564,-13).y);
 assert.equal(s.profile.ground(564,2),roadPoint(564,2).y);
});
test('contact solver accepts a car inside the enlarged apron and physically stops at rigid end rail',()=>{
 const s=createPracticeSession();
 let max=0;
 for(let i=0;i<2600;i++){s.tick(input(0,.7));max=Math.max(max,s.state.d);}
 assert.ok(s.contacts>0);
 assert.ok(max<598-2);
 assert.ok(s.state.kmh<2.5);
 assert.ok(s.state.d>=NAV.start);
});
test('occupancy fails closed before scene or if geometry becomes detached; registry blocks interfering props',()=>{
 const s=createPracticeSession();
 s.tick(input());assert.equal(s.observe(10),undefined);
 const m=attach(s);assert.deepEqual(s.observe(21),{kind:'traffic-snapshot',coverage:'complete',areaId:B.areaId,sampledAtMs:21,vehicleCount:0});
 assert.equal(s.registerProp('in-pad',{minD:558,maxD:562,minL:-8,maxL:-2}),false);
 assert.equal(s.registerProp('outside',{minD:621,maxD:622,minL:-9,maxL:-8}),true);
 assert.equal(s.observe(25).vehicleCount,0);
 m.barriers.removeFromParent();assert.equal(s.observe(27),undefined);
});
test('all actual active traffic must be mapped, even if not visible; mapped traffic blocks clear',()=>{
 const s=createPracticeSession(),m=attach(s);s.tick();
 const vehicle={d:567,l:-9,yaw:0,active:true};s.state.traffic.push(vehicle);
 assert.equal(s.observe(30),undefined);
 m.vehicles.set(vehicle,new T.Group());assert.equal(s.observe(31).vehicleCount,1);
});
test('independent fixed-step commanded steering turns 170° on native physics without teleport or barriers',()=>{
 const s=createPracticeSession();attach(s);
 let n=0;
 while(s.state.d<558&&n++<1200)s.tick(input(0,.32));
 assert.ok(s.state.d>=558&&s.state.d<558.2);
 const fromD=s.state.d,fromL=s.state.l,fromHeading=heading(fromD)+s.state.yaw;
 let relative=0;
 const observations=[];
 for(let i=0;i<900;i++){
  const prev=roadPoint(s.state.d,s.state.l);
  s.tick(input(-1,s.state.kmh<7?.20:0));
  const now=roadPoint(s.state.d,s.state.l);
  assert.ok(Math.hypot(now.x-prev.x,now.z-prev.z)<.2);
  relative=heading(s.state.d)+s.state.yaw-fromHeading;
  if(i%18===0)observations.push(s.observe(i*TICK*1000));
  if(relative< -3.03)break;
 }
 assert.ok(relative< -3.0);
 assert.ok(s.state.l<fromL-8);
 assert.ok(s.state.d<fromD);
 assert.ok(s.bay.drivableVehicle({d:s.state.d,l:s.state.l,absoluteHeading:heading(s.state.d)+s.state.yaw}));
 assert.equal(s.contacts,0);
 assert.ok(!s.state.wrecked);
 assert.ok(observations.every(x=>x?.vehicleCount===0));
});
test('unknown occupancy cannot become a completed U-turn in real authored course bridge',()=>{
 const s=createPracticeSession(),bridge=createRoadCourseBridge(COURSE,{readOccupancy:({sample})=>s.observe(sample.elapsedMs)});
 for(let i=0;i<850;i++){
  s.tick(input(0,.3));
  if(i%12===0){
   const v=s.state,p=roadPoint(v.d,v.l);
   bridge.ingest({elapsedMs:(i+1)*TICK*1000,speedKph:v.kmh,signal:'left',parkingBrake:false,
    headingRad:heading(v.d)+v.yaw,worldX:p.x,worldZ:p.z,roadDistanceM:v.d,lateralM:v.l});
  }
 }
 assert.notEqual(bridge.snapshot().result.phases.find(p=>p.id==='uturn').status,'practiced');
});

test('all five published gates are achievable by continuous manual controls with full simulator occupancy',()=>{
 const s=createPracticeSession();attach(s);
 const bridge=createRoadCourseBridge(COURSE,{readOccupancy:({sample})=>s.observe(sample.elapsedMs)});
 let i=0,parked=true;
 function step(turn=0,throttle=0,brake=0){
  s.tick(input(turn,throttle,brake,parked?1:0));i++;
  if(i===1||i%12===0){
   const v=s.state,p=roadPoint(v.d,v.l);
   bridge.ingest({elapsedMs:i*TICK*1000,speedKph:v.kmh,signal:'left',parkingBrake:parked,headingRad:heading(v.d)+v.yaw,
    worldX:p.x,worldZ:p.z,roadDistanceM:v.d,lateralM:v.l});
  }
 }
 const cap=(speed,p=.17)=>s.state.kmh<speed?p:0;
 for(let j=0;j<120;j++)step();
 parked=false;for(let j=0;j<60;j++)step();
 while(s.state.d<550.04&&i<3000)step(0,cap(9));
 const originHeading=heading(s.state.d)+s.state.yaw;
 const yaw=()=>heading(s.state.d)+s.state.yaw;
 while(yaw()-originHeading>-.645&&i<3500)step(-1,cap(8));
 while(s.state.d<553.04&&i<4000)step(0,cap(8.3));
 while(yaw()-originHeading<-.04&&i<4600)step(1,cap(8.3));
 while(s.state.d<558.22&&i<5200)step(0,cap(8.3));
 const turnStart=yaw();
 while(yaw()-turnStart> -2.995&&i<6700)step(-1,cap(8.3));
 while(s.state.d>555.7&&i<7200)step(0,cap(7));
 while(s.state.kmh>.25&&i<7500)step(0,0,1);
 parked=true;for(let j=0;j<240;j++)step();
 const done=bridge.finish().result;
 assert.equal(done.allDemonstrated,true,JSON.stringify(done.phases));
 assert.ok(done.phases[3].headingDeg>160);
 assert.ok(done.phases[4].heldMs>=1600);
 assert.equal(s.contacts,0);
 assert.equal(done.mode,'practice-only');
});
