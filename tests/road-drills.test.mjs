import test from 'node:test';
import assert from 'node:assert/strict';
import {createRoadDrill,ROAD_DRILL_LABEL} from '../src/training/road-drills.mjs';
const rad=x=>x*Math.PI/180;
function sample(elapsedMs,phaseId,options={}){
 const {heading=0,...rest}=options;
 return {elapsedMs,phaseId,headingRad:rad(heading),signal:'off',speedKph:0,parkingBrake:false,...rest};
}
function feed(score,steps){for(const s of steps)score.record(sample(...s));return score;}
const start=[[0,'start',{parkingBrake:true}],[100,'start',{}],[300,'start',{speedKph:3}]];
const left=[[400,'left-turn',{speedKph:7,signal:'left'}],[1100,'left-turn',{speedKph:7,signal:'left',heading:5}],[1400,'left-turn',{speedKph:7,signal:'left',heading:45}]];
const zone=[[1500,'speed-zone',{speedKph:38}],[2500,'speed-zone',{speedKph:39}],[3500,'speed-zone',{speedKph:40}]];
const uturn=[[3600,'uturn',{speedKph:5,signal:'left',heading:160,safeGap:true}],
 [4300,'uturn',{speedKph:7,signal:'left',heading:170,safeGap:true}],
 [4550,'uturn',{speedKph:8,signal:'left',heading:-150,safeGap:true}],
 [4800,'uturn',{speedKph:9,signal:'left',heading:-100,safeGap:true}],
 [5050,'uturn',{speedKph:10,signal:'left',heading:-50,safeGap:true}]];
const stop=[[5100,'stop',{speedKph:0}],[5200,'stop',{parkingBrake:true}],
 [6000,'stop',{parkingBrake:true}],[6800,'stop',{parkingBrake:true}]];
const statuses=(s)=>s.phases.map(p=>p.status);
test('five coaching phases succeed with advance indication, start/release, wrap and secured stop',()=>{
 const g=feed(createRoadDrill(),[...start,...left,...zone,...uturn,...stop]);
 const end=g.finish(); assert.deepEqual(statuses(end),Array(5).fill('practiced'));
 assert.equal(end.allDemonstrated,true);
 assert.equal(end.phases[3].headingDeg,150);assert.equal(end.distanceM,27.94);
 assert.match(ROAD_DRILL_LABEL,/không phải sát hạch/);
 assert.deepEqual(g.finish(),end);assert.throws(()=>g.record(sample(7000,'stop')),/finished/);
});
test('late, opposite, and discontinuous turn signals do not award turn credit',()=>{
 for(const signal of ['left','right','off']){
  const g=feed(createRoadDrill(),[...start,[400,'left-turn',{speedKph:5}],[900,'left-turn',{signal,speedKph:8,heading:8}],[1100,'left-turn',{signal,speedKph:8,heading:45}]]);
  assert.equal(g.snapshot().phases[1].status,'revisit');
  assert.deepEqual(g.snapshot().phases[1].notes,['signal-before-turn']);
 }
});
test('moving with parking brake is not counted as a valid start',()=>{
 const g=feed(createRoadDrill(),[[0,'start',{parkingBrake:true}],[100,'start',{parkingBrake:true,speedKph:4}],[200,'start',{}],[300,'start',{speedKph:5}]]);
 assert.deepEqual(g.finish().phases[0].notes,['moving-with-parking-brake']);
});
test('wrong direction or instantaneous heading jumps do not award a U-turn',()=>{
 let g=feed(createRoadDrill(),[...start,...left,...zone,
  [3600,'uturn',{speedKph:8,signal:'left',safeGap:true}],
  [4350,'uturn',{speedKph:6,signal:'left',heading:140,safeGap:true}],[4550,'uturn',{speedKph:6,signal:'left',heading:170,safeGap:true}]]);
 assert.ok(g.finish().phases[3].notes.includes('heading-discontinuity'));
 g=feed(createRoadDrill(),[...start,...left,...zone,
  ...uturn.map(([t,p,v])=>[t,p,{...v,heading:-v.heading}])]);
 assert.equal(g.finish().phases[3].status,'revisit');
});
test('U-turn requires separate prior clear-gap indication and controlled speed',()=>{
 const noObservation=uturn.map(([t,p,v])=>[t,p,{...v,safeGap:undefined}]);
 let g=feed(createRoadDrill(),[...start,...left,...zone,...noObservation]);
 assert.ok(g.finish().phases[3].notes.includes('observe-before-uturn'));
 g=feed(createRoadDrill(),[...start,...left,...zone,...uturn.slice(0,2),[4550,'uturn',{speedKph:25,signal:'left',heading:-150,safeGap:false}]]);
 assert.deepEqual(g.finish().phases[3].notes,['maneuver-too-fast','unsafe-gap']);
});
test('speed limit and stop duration are configurable; slow or secured before gap does not count paused time',()=>{
 const g=feed(createRoadDrill({zoneMaxKph:30,stopHoldMs:1000}),[...start,...left,...zone,...uturn,...stop.slice(0,2),[8000,'stop',{parkingBrake:true}],[8500,'stop',{parkingBrake:true}]]);
 assert.equal(g.finish().phases[2].notes[0],'speed-limit');
 assert.equal(g.snapshot().phases[4].status,'revisit');assert.equal(g.snapshot().phases[4].heldMs,500);
});
test('moving-distance approximation excludes pauses and both endpoints must be moving',()=>{
 const g=feed(createRoadDrill(),[...start,[1300,'start',{speedKph:3}],[4000,'start',{speedKph:3}],[5000,'start',{speedKph:3}],[5100,'start',{}]]);
 assert.equal(g.finish().movingMs,2000);assert.equal(g.snapshot().distanceM,1.67);
});
test('rejects invalid config, duplicates, bad samples, backwards, skipped checkpoints',()=>{
 assert.throws(()=>createRoadDrill({foo:1}));assert.throws(()=>createRoadDrill({turnMinDeg:180}));
 const g=createRoadDrill();
 assert.throws(()=>g.record(sample(100,'uturn')),/Begin/);
 feed(g,start);
 assert.throws(()=>g.record(sample(300,'start')),/must increase/);
 assert.throws(()=>g.record(sample(550,'speed-zone')),/skip/);
 assert.throws(()=>g.record(sample(600,'start',{speedKph:NaN})),/telemetry/);
 g.record(sample(700,'left-turn'));
 assert.throws(()=>g.record(sample(800,'start')),/backward/);
});
test('phase snapshots and notes are immutable and omission is never shown as complete',()=>{
 const g=feed(createRoadDrill(),start);
 const before=g.snapshot();
 assert.throws(()=>before.phases[0].notes.push('fake'));
 const end=g.finish();
 assert.equal(end.allDemonstrated,false);
 assert.deepEqual(statuses(end),['practiced','pending','pending','pending','pending']);
});
