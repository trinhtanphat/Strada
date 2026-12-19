import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Drive} from '../src/drive.js';
import {STOP,createStopPractice} from '../src/training/controlled-stop-session.mjs';
const v=(throttle=0,brake=0,turn=0)=>({throttle,brake,turn,hand:0});
const reach=(x,goal=2.5)=>{
  for(let i=0;i<4500&&x.status().gap>goal&&!['line','barrier'].includes(x.status().phase);i++)
    x.tick(v(x.state.kmh<10?.31:0));
  assert(x.status().gap<=goal&&x.status().gap>.25);
};
const brake=(x,n=300)=>{for(let i=0;i<n;i++)x.tick(v(0,1))};
test('uses the real Drive instance and starts parked with no traffic or network',()=>{
 const x=createStopPractice(),d=x.state.d;
 assert(x.state instanceof Drive);assert.equal(x.state.trafficEnabled,false);
 for(let i=0;i<240;i++)x.tick(v(1));
 assert.equal(x.state.d,d);assert.equal(x.status().phase,'release');assert.equal(x.status().complete,false);
});
test('native forward approach, controlled foot brake, then parking clears the exercise only in order',()=>{
 const x=createStopPractice();x.toggleParking();reach(x);
 assert(x.status().approached);assert(x.state.kmh>5);
 assert.equal(x.toggleParking(),false,'moving parking brake rejected');
 brake(x);
 assert.equal(x.status().phase,'secure');assert(x.status().heldMs>=STOP.holdMs);
 assert.equal(x.status().complete,false);assert.equal(x.state.kmh,0);
 const gap=x.status().gap;x.toggleParking();x.tick(v(0,1));
 assert(x.status().complete);assert.equal(x.status().assessment,'practice-only');
 assert.equal(x.status().gap,gap);assert.equal(x.course.contacts,0);
});
test('short early parking cannot replace holding the foot brake inside the authored stop area',()=>{
 const x=createStopPractice();x.toggleParking();reach(x);brake(x,95);
 assert.notEqual(x.status().phase,'secure');assert(x.state.kmh<.25);x.toggleParking();brake(x,320);
 assert.equal(x.status().complete,false);assert.equal(x.status().heldMs<STOP.holdMs,true);
});
test('crossing the actual bumper line cannot be earned back by braking or reversing',()=>{
 const x=createStopPractice();x.toggleParking();
 for(let i=0;i<4500&&x.status().phase!=='line';i++)x.tick(v(1));
 assert.equal(x.status().phase,'line');assert(x.status().gap<-.08);
 brake(x,800);assert.equal(x.status().complete,false);
 x.reset();assert.equal(x.status().phase,'release');assert(x.status().gap>16);
});
test('foot brake held without approach, and a stock off-lane approach, do not earn completion',()=>{
 const x=createStopPractice();x.toggleParking();brake(x,700);assert.equal(x.status().phase,'approach');
 for(let i=0;i<1050&&x.state.d<551;i++)x.tick(v(.29,0,-.08));
 for(let i=0;i<1300&&x.state.d<561.5&&!['line','barrier'].includes(x.status().phase);i++)x.tick(v(.22,0));
 brake(x);assert.equal(x.status().complete,false);assert.equal(x.status().lane,false);
});