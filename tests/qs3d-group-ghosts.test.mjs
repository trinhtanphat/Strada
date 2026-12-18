import test from 'node:test';import assert from 'node:assert/strict';import {attachGroupGhosts} from '../browser/qs3d-group-ghosts.mjs';

test('parked renderer wakes for new remote cars and moves, not unchanged sequence IDs',()=>{
 const scene={},native={trafficPool:new Map(),scene,draw(s){
  for(const [o,mesh] of this.trafficPool)if(!s.nearby.includes(o)){mesh.parent=null;this.trafficPool.delete(o);}
  for(const o of s.nearby)if(o.groupGhost&&!this.trafficPool.has(o)){assert.match(o.tint,/^#[a-f0-9]{6}$/i);
   this.trafficPool.set(o,{parent:scene});}
 }};
 let dirty=false,calls=0,invalidations=0;const state={nearby:[]};
 const ghosts=attachGroupGhosts(native,()=>{dirty=true;invalidations++;});
 const paint=()=>{if(!dirty)return;dirty=false;calls++;native.draw(state);};
 const packet=(seq,x=10,more=true)=>({peers:[{id:1,car:0,frame:{seq,d:x}},...(more?[{id:2,car:0,frame:{seq,d:20}}]:[])]});
 paint();assert.equal(calls,0);
 ghosts.update(packet(1));paint();assert.equal(calls,1);assert.equal(ghosts.inspection().distinctMeshes,2);
 assert.equal(state.nearby.length,0);
 ghosts.update(packet(2));paint();assert.equal(calls,1);assert.equal(invalidations,1);
 ghosts.update(packet(3,12));paint();assert.equal(calls,2);
 ghosts.update(packet(4,12,false));paint();assert.equal(calls,3);assert.equal(ghosts.inspection().distinctMeshes,1);
 ghosts.stop();paint();assert.equal(calls,4);assert.equal(native.trafficPool.size,0);assert.equal(state.nearby.length,0);
});
