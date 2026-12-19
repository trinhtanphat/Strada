import {TICK} from '../drive.js';
import {heading,roadPoint} from '../route.js';
import {setup} from '../chassis.js';
import {createPracticeSession} from './closed-practice-session.mjs';
import {selectedTrainingInput,STATIONARY_MAX_KPH} from './control-state.mjs';
export const STOP=Object.freeze({line:566,approach:552,lateralMin:.1,lateralMax:3.75,
  minGap:.25,maxGap:3.8,approachKph:5,holdMs:1200});
const neutral=Object.freeze({turn:0,throttle:0,brake:0,hand:0});
const parkingQ=s=>Math.abs(s.kmh)<=STATIONARY_MAX_KPH;
const toDeg=x=>Math.abs(x*180/Math.PI);
const origin=roadPoint(STOP.line),azimuth=heading(STOP.line);
const fx=Math.sin(azimuth),fz=-Math.cos(azimuth),rx=Math.cos(azimuth),rz=Math.sin(azimuth);
export function bumper(s){
  const center=roadPoint(s.d,s.l),angle=heading(s.d)+s.yaw;
  const fnx=Math.sin(angle),fnz=-Math.cos(angle),rnx=Math.cos(angle),rnz=Math.sin(angle);
  const {nose,tail}=setup[s.carId],edge=s.car.edge;
  const px=center.x-origin.x,pz=center.z-origin.z;
  let front=-Infinity,minL=Infinity,maxL=-Infinity;
  for(const u of [nose,-tail])for(const v of [-edge,edge]){
    const x=px+u*fnx+v*rnx,z=pz+u*fnz+v*rnz;
    if(u===nose)front=Math.max(front,x*fx+z*fz);
    const l=x*rx+z*rz;minL=Math.min(minL,l);maxL=Math.max(maxL,l);
  }
  return {gap:-front,lane:minL>=STOP.lateralMin&&maxL<=STOP.lateralMax,
    yaw:toDeg(Math.atan2(Math.sin(angle-azimuth),Math.cos(angle-azimuth)))};
}
export function createStopPractice(){
  const course=createPracticeSession(),s=course.state;
  let parking=true,approached=false,held=0,failed=null,passed=false,qualified=false;
  function reset(){
    course.reset();parking=true;approached=false;held=0;failed=null;passed=false;qualified=false;
  }
  function toggleParking(){
    if(!parking&&!parkingQ(s))return false;
    parking=!parking;return true;
  }
  function tick(raw=neutral){
    if(passed||failed)return;
    const input={...neutral,...raw};
    const movingBrake=Number(input.brake)>=.25&&!parking;
    course.tick(selectedTrainingInput(input,{parkingBrake:parking,speedKph:s.kmh}));
    const b=bumper(s);
    if(s.wrecked||course.contacts){failed='barrier';return;}
    if(b.gap<-.08){failed='line';return;}
    if(s.d>=STOP.approach&&s.vel>0&&s.kmh>=STOP.approachKph&&b.lane&&b.gap>STOP.maxGap){
      approached=true;
    }
    const ready=approached&&b.lane&&b.yaw<=12&&parkingQ(s)&&b.gap>=STOP.minGap&&b.gap<=STOP.maxGap;
    if(!ready){held=0;qualified=false;}
    else if(!parking){
      if(movingBrake)held+=TICK*1000;
      else if(!qualified)held=0;
      if(held>=STOP.holdMs)qualified=true;
    }
    if(parking&&qualified&&ready)passed=true;
  }
  function status(){
    const b=bumper(s);
    const phase=failed|| (passed?'done':parking&&!approached?'release':qualified?'secure':approached?'stop':'approach');
    return {phase,approached,qualified,heldMs:Math.floor(held),parking,complete:passed,
      gap:b.gap,lane:b.lane,yaw:b.yaw,assessment:'practice-only'};
  }
  return {course,state:s,reset,tick,toggleParking,status};
}