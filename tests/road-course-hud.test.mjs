import test from 'node:test';
import assert from 'node:assert/strict';
import {createRoadCourseBridge,attachRoadDrillHUD} from '../src/training/road-course-hud.mjs';
const gate=(id,fromM,toM,options={})=>({id,fromM,toM,minLateralM:-4.25,maxLateralM:4.25,direction:1,...options});
const course={gates:[gate('start',0,4,{direction:0}),gate('left-turn',5,10),gate('speed-zone',11,16),gate('uturn',17,26,{occupancyAreaId:'closed-test-route-bay'}),gate('stop',26,30)],
 options:{turnMinDeg:10,uturnMinDeg:145}};
function sample(elapsedMs,roadDistanceM,options={}){
 const {dHeading=0,...rest}=options;
 return {elapsedMs,roadDistanceM,lateralM:0,worldX:0,worldZ:-roadDistanceM,parkingBrake:false,
  speedKph:roadDistanceM?12:0,headingRad:dHeading*Math.PI/180,signal:'off',...rest};
}
const start=[
 sample(0,0,{parkingBrake:true}),sample(200,0),sample(600,2,{signal:'left'}),
 sample(1100,3.5,{signal:'left'}),sample(1500,5,{signal:'left'}),
 sample(1800,6,{signal:'left',dHeading:-15}),sample(2200,7.5,{dHeading:-15}),
 sample(2800,9.5,{dHeading:-15}),sample(3350,11,{dHeading:-15}),sample(3800,13),
 sample(4300,15),sample(4800,17,{signal:'left'}),sample(5350,19,{signal:'left'}),
 sample(5620,20,{signal:'left',dHeading:-15})];
const feed=(b,inputs)=>{for(const s of inputs)b.ingest(s);return b;};
test('authored finite gates prove actual checkpoint transitions, native left sign, and deny a lateral miss',()=>{
 const g=createRoadCourseBridge(course);
 g.ingest(sample(0,0,{parkingBrake:true}));
 g.ingest(sample(600,2,{signal:'left'}));
 assert.equal(g.ingest(sample(1100,5.1,{lateralM:6,signal:'left'})).phaseId,'start');
 const g2=feed(createRoadCourseBridge(course),start.slice(0,7));
 assert.equal(g2.snapshot().phaseId,'left-turn');assert.equal(g2.snapshot().result.phases[1].status,'practiced');
});
test('missing fields, teleports and stale clock do not award a checkpoint',()=>{
 const g=feed(createRoadCourseBridge(course),start.slice(0,3));
 assert.match(g.ingest(sample(970,18)).reason,/Chưa đủ dữ liệu/);
 assert.equal(g.snapshot().phaseId,'start');
 assert.match(g.ingest(sample(980,18,{worldX:NaN})).reason,/Chưa đủ dữ liệu/);
 assert.match(g.ingest(sample(2700,19)).reason,/Chưa đủ dữ liệu/);
});
test('unknown, upstream or stale/partial occupancy cannot award a U-turn',()=>{
 for(const readOccupancy of [undefined,
  ({areaId,sample})=>({kind:'traffic-snapshot',coverage:'partial',areaId,sampledAtMs:sample.elapsedMs,vehicleCount:0}),
  ({areaId,sample})=>({kind:'traffic-snapshot',coverage:'complete',areaId,sampledAtMs:sample.elapsedMs-800,vehicleCount:0}),
  ({sample})=>({kind:'traffic-snapshot',coverage:'complete',areaId:'wrong-bay',sampledAtMs:sample.elapsedMs,vehicleCount:0})]){
  const b=feed(createRoadCourseBridge(course,{readOccupancy}),start);
  assert.equal(b.snapshot().phaseId,'uturn');assert.match(b.snapshot().reason,/Chưa đủ dữ liệu/);
  assert.notEqual(b.finish().result.phases[3].status,'practiced');
 }
});
test('fresh observed traffic is not inferred clear and stale evidence mid-turn cannot be scored',()=>{
 let b=feed(createRoadCourseBridge(course,{readOccupancy:({areaId,sample})=>({kind:'traffic-snapshot',coverage:'complete',areaId,sampledAtMs:sample.elapsedMs,vehicleCount:1})}),start);
 assert.ok(b.snapshot().result.phases[3].notes.includes('unsafe-gap'));
 b=feed(createRoadCourseBridge(course,{readOccupancy:({areaId,sample})=>sample.elapsedMs<5800?({kind:'traffic-snapshot',coverage:'complete',areaId,sampledAtMs:sample.elapsedMs,vehicleCount:0}):undefined}),start);
 feed(b,[sample(5900,21,{signal:'left',dHeading:-55}),sample(6200,22,{signal:'left',dHeading:-105}),sample(6600,23,{signal:'left',dHeading:-150})]);
 assert.match(b.snapshot().reason,/Chưa đủ dữ liệu/);assert.ok(b.finish().result.phases[3].notes.includes('occupancy-data-missing'));
});
test('configured empty bay proof credits actual large left heading change; no heuristic without occupancy',()=>{
 const b=feed(createRoadCourseBridge(course,{readOccupancy:({areaId,sample})=>({kind:'traffic-snapshot',coverage:'complete',areaId,sampledAtMs:sample.elapsedMs,vehicleCount:0})}),start);
 feed(b,[sample(5900,21,{signal:'left',dHeading:-55}),sample(6200,22,{signal:'left',dHeading:-105}),sample(6600,23,{signal:'left',dHeading:-152})]);
 assert.equal(b.snapshot().result.phases[3].status,'practiced');
});
test('optional DOM mount consumes event and removes listeners, no default UI/network edits',()=>{
 class El extends EventTarget{
  constructor(doc){super();this.ownerDocument=doc;this.children=[];this.textContent='';}
  append(...ch){for(const v of ch){v.parent=this;this.children.push(v);}}
  setAttribute(){}
  remove(){this.parent.children=this.parent.children.filter(x=>x!==this);}
 }
 const doc={createElement:()=>new El(doc)}, container=new El(doc), et=new EventTarget();
 const hud=attachRoadDrillHUD({container,eventTarget:et,course});
 assert.equal(container.children.length,1);
 et.dispatchEvent(new CustomEvent('strada:training-sample',{detail:sample(0,0,{parkingBrake:true})}));
 assert.equal(hud.snapshot().phaseId,'start');assert.equal(container.children[0].children[2].children.length,5);
 hud.dispose();assert.equal(container.children.length,0);
 et.dispatchEvent(new CustomEvent('strada:training-sample',{detail:sample(100,0)}));assert.equal(hud.snapshot().result.movingMs,0);
});
