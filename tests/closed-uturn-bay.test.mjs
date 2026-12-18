import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {createClosedUturnBay,TRAINING_BAY_V1 as bay} from '../src/training/closed-uturn-bay.mjs';
const params={mode:'road-practice-closed-area',variantId:bay.id,roadPoint:(d,l)=>({x:l,y:d/100+l/100,z:-d}),heading:()=>0};
const good={variantId:bay.id,areaId:bay.areaId,source:'sim-runtime',sampledAtMs:1000,
 terrainMaskActive:true,railsRelocated:true,spawnExclusionInstalled:true,
 fullSimTrafficSnapshot:true,trainerOnlySession:true,vehicles:[],props:[]};
const box=(minD,maxD,minL,maxL)=>({minD,maxD,minL,maxL});
function normals(positions,indices){
 return Array.from({length:indices.length/3},(_,i)=>{
  const [a,b,c]=indices.slice(i*3,i*3+3).map(n=>n*3);
  return (positions[b+2]-positions[a+2])*(positions[c]-positions[a])-
   (positions[b]-positions[a])*(positions[c+2]-positions[a+2]);
 });
}
test('stock roads cannot instantiate a closed training bay',()=>{
 assert.throws(()=>createClosedUturnBay({...params,mode:'solo-stock'}),/isolated/);
 assert.throws(()=>createClosedUturnBay({...params,variantId:'fake'}),/isolated/);
 assert.throws(()=>createClosedUturnBay({...params,roadPoint:undefined}),/geometry/);
});
test('a continuous, upwards facing apron is triangulated; caller cannot modify the source buffer',()=>{
 const g=createClosedUturnBay(params),{positions,indices}=g.meshData();
 assert.equal(positions.length/3,621);assert.equal(indices.length/3,1088);
 assert.ok(Math.max(...indices)<positions.length/3);
 assert.ok(normals(positions,indices).every(y=>y>0.0001));
 positions.fill(0);assert.notDeepEqual(positions,g.meshData().positions);
});
test('graded asphalt only overrides the authored footprint, and expands the correct collision edge',()=>{
 const b=createClosedUturnBay(params);
 assert.equal(b.terrainHeight(510,-14,15),15);
 assert.equal(b.terrainHeight(564,6,17),17);
 assert.ok(Math.abs(b.terrainHeight(564,-14,40)-5.49012)<1e-6);
 assert.equal(b.barrierWidthOffset(564,1,4.55),0);
 assert.equal(b.barrierWidthOffset(510,-1,4.55),0);
 assert.equal(b.barrierWidthOffset(564,-1,4.55),15.45);
 assert.ok(b.barrierWidthOffset(536,-1,4.55)>0&&b.barrierWidthOffset(536,-1,4.55)<15.45);
});
test('drivable predicate checks all four vehicle corners through a turn and taper',()=>{
 const b=createClosedUturnBay(params);
 assert.ok(b.drivableVehicle({d:564,l:-12,absoluteHeading:Math.PI/2}));
 assert.equal(b.drivableVehicle({d:564,l:-19,absoluteHeading:Math.PI/2}),false);
 assert.equal(b.drivableVehicle({d:533,l:-7,absoluteHeading:0}),false);
 assert.equal(b.drivableVehicle({d:610,l:-8,absoluteHeading:0}),false);
});
test('spawn/tile exclusions use actual bounding boxes and leave distant scenery alone',()=>{
 const b=createClosedUturnBay(params);
 assert.equal(b.shouldExcludeSpawn({bounds:box(563,567,-23,-22)}),true);
 assert.equal(b.shouldExcludeSpawn({bounds:box(563,567,-29,-24)}),false);
 assert.equal(b.nativeFragmentNeedsClipping(box(550,556,-14,-12)),true);
 assert.equal(b.nativeFragmentNeedsClipping(box(550,556,5,8)),false);
 assert.throws(()=>b.shouldExcludeSpawn({bounds:{minD:0}}),/footprint/);
});
test('real complete runtime occupancy must explicitly attest masks, rails, isolated session and all props',()=>{
 const b=createClosedUturnBay(params);
 assert.equal(b.occupancy({...good,source:'keyboard'}),undefined);
 assert.equal(b.occupancy({...good,spawnExclusionInstalled:false}),undefined);
 assert.equal(b.occupancy({...good,trainerOnlySession:false}),undefined);
 assert.equal(b.occupancy({...good,fullSimTrafficSnapshot:false}),undefined);
 assert.equal(b.occupancy({...good,props:[box(554,555,-15,-14)]}),undefined);
 assert.equal(b.occupancy({...good,vehicles:[{}]}),undefined);
 assert.equal(b.occupancy(good).vehicleCount,0);
 const close={...box(560,564,-13,-11)}, own={...close,isLearner:true}, far=box(602,607,-15,-13);
 assert.deepEqual(b.occupancy({...good,vehicles:[own,close,far]}),
  {kind:'traffic-snapshot',coverage:'complete',areaId:bay.areaId,sampledAtMs:1000,vehicleCount:1});
});
test('actual pinned upstream route geometry and natural terrain audit (optional exact reference)',{skip:!process.env.STRADA_REF_ROUTE},async()=>{
 const orig=fs.readFileSync(process.env.STRADA_REF_ROUTE,'utf8');
 const bytes=fs.readFileSync(process.env.STRADA_REF_ROUTE);
 const blob=crypto.createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
 assert.equal(blob,process.env.STRADA_REF_ROUTE_BLOB);
 // Replace only non-geometric three data-container imports; route math is verbatim.
 const sdk='const MathUtils={clamp:(x,a,b)=>Math.max(a,Math.min(b,x)),lerp:(a,b,t)=>a+(b-a)*t}; class Vector3{set(x,y,z){this.x=x;this.y=y;this.z=z;return this}};';
 assert.match(orig,/^import[^\n]+three/);
 const route=await import('data:text/javascript;base64,'+Buffer.from(orig.replace(/^import[^\n]+\n/,sdk+'\n')).toString('base64'));
 const b=createClosedUturnBay({...params,roadPoint:route.roadPoint,heading:route.heading});
 assert.equal(route.PAVE,4.25);assert.ok(route.ranges(564,route.forests));
 assert.ok(route.terrainHeight(564,-14)-route.altitude(564)>4);
 assert.ok(route.terrainHeight(564,14)-route.altitude(564)>10);
 const {positions,indices}=b.meshData();assert.ok(normals(positions,indices).every(y=>y>0.0001));
 assert.ok(b.terrainHeight(564,-14,120)<route.terrainHeight(564,-14)-3.9);
 const face=b.meshData();assert.ok(Math.min(...face.positions.filter((_,i)=>i%3===1))>50);
 assert.ok(b.drivableVehicle({d:564,l:-12,absoluteHeading:route.heading(564)+Math.PI/2}));
});
