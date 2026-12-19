
import test from 'node:test';
import assert from 'node:assert/strict';
import {Drive,TICK} from '../src/drive.js';
import {measureStop,advanceStop} from '../src/training/in-game-stop.mjs';
const frame={gap:2,lane:true,yaw:0,speed:0,forward:false,parking:false,brake:1};
test('parking alone never qualifies; foot brake hold then park earns completion',()=>{
 const q={approached:true,held:0};
 advanceStop(q,{...frame,parking:true},3);assert(!q.outcome);
 advanceStop(q,frame,1.19);assert(!q.qualified);advanceStop(q,frame,.02);assert(q.qualified);
 advanceStop(q,{...frame,parking:true},.01);assert.equal(q.outcome,'done');
});
test('crossing the bumper line is terminal; off-lane or yaw disqualifies',()=>{
 for(const r of [{...frame,lane:false},{...frame,yaw:18}]){const q={approached:true,held:0};advanceStop(q,r,2);assert(!q.qualified);}
 const q={approached:true,held:0};advanceStop(q,{...frame,gap:-.09},.01);advanceStop(q,{...frame,parking:true},2);assert.equal(q.outcome,'crossed');
});
test('native continuous Drive state earns the integrated stop without setting position after reset',()=>{
 const s=new Drive(()=>{});s.reset(547,'drive');s.trafficEnabled=false;s.trainingDirection='D';
 let braking=false;const q={};
 for(let i=0;i<4000;i++){if(measureStop(s).gap<=3.4)braking=true;const input={turn:0,throttle:braking?0:Math.min(1,Math.max(0,(16-s.kmh)/3)),brake:braking?1:0,hand:0};
   s.tick(input);advanceStop(q,{...measureStop(s),speed:s.kmh,forward:s.vel>0,parking:q.qualified,brake:input.brake,wrecked:s.wrecked},TICK);if(q.outcome)break;}
 assert.equal(q.outcome,'done');assert(s.kmh<.8);
});
