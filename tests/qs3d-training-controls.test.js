import test from 'node:test';
import assert from 'node:assert/strict';
import {Drive,TICK} from '../src/drive.js';
import {DEFAULT_TRAINING_KEYS,trainingKeys,rebindTrainingKey,steeringGain,wheelTurn,centeredWheel,safelyChooseDirection,selectedTrainingInput,toggleTrainingSignal} from '../src/training/control-state.mjs';
const control=(x={})=>({turn:0,throttle:0,brake:0,hand:0,back:0,...x});
const step=(s,input,n)=>{for(let i=0;i<n;i++)s.tick(input,TICK);};
const testCar=()=>{const d=new Drive(()=>{});d.reset(105);d.traffic=[];return d;};
test('training key map validates, swaps collisions and preserves legacy controls by default',()=>{
 const keys=trainingKeys({});assert.deepEqual(keys,DEFAULT_TRAINING_KEYS);
 const now=rebindTrainingKey(keys,'upshift','KeyZ');
 assert.equal(now.upshift,'KeyZ');assert.equal(now.downshift,'KeyX');
 assert.deepEqual(rebindTrainingKey(now,'upshift','KeyW'),now);
 assert.deepEqual(trainingKeys({...now,reverse:'KeyX'}),DEFAULT_TRAINING_KEYS);
});
test('wheel response is signed, bounded and centered after releasing; keyboard has priority',()=>{
 assert.equal(wheelTurn(0,Math.PI,0),1);assert.equal(wheelTurn(0,-Math.PI,0),-1);
 assert.ok(wheelTurn(3.13,-3.13,0)>0);
 assert.equal(wheelTurn(NaN,1,0),0);
 let x=.94;for(let i=0;i<10;i++)x=centeredWheel(x,.08);assert.equal(x,0);
 assert.equal(selectedTrainingInput(control({turn:-.7}),{wheel:1}).turn,-.7);
 assert.equal(selectedTrainingInput(control(),{wheel:1}).turn,1);
});
test('steering gain has bounded +10% default low-speed and no boost by 65 km/h',()=>{
 assert.equal(steeringGain(3),1.10);assert.equal(steeringGain(-3),1.10);
 assert.equal(steeringGain(66),1);assert.ok(steeringGain(25)>steeringGain(53));
 assert.equal(steeringGain(0,5),1.2);assert.equal(steeringGain(NaN,1),1);
});
test('training steering boost changes actual rack and signed motion; stock remains unaltered',()=>{
 const stock=testCar(),plus=testCar(),left=testCar();
 plus.trainingDirection='D';left.trainingDirection='D';
 for(const d of [stock,plus,left])d.vel=1.8;
 step(stock,control({throttle:.16,turn:.75}),45);
 step(plus,selectedTrainingInput(control({throttle:.16,turn:.75}),{speedKph:6.5}),45);
 step(left,selectedTrainingInput(control({throttle:.16,turn:-.75}),{speedKph:6.5}),45);
 assert.ok(plus.steer>stock.steer*1.06,[plus.steer,stock.steer]);
 assert.ok(plus.yaw>0&&left.yaw<0,[plus.yaw,left.yaw]);
 const a=testCar(),b=testCar();a.vel=b.vel=1.8;step(a,control({turn:.9}),40);step(b,control({turn:.9,trainingSteerGain:1.2}),40);
 assert.equal(a.steer,b.steer);assert.equal(a.d,b.d);
});
test('forward-to-R gate rejects moving car; auto and manual reverse on accelerator and brake independently',()=>{
 assert.equal(safelyChooseDirection('D',27,'R'),'D');
 assert.equal(safelyChooseDirection('R',2,'D'),'R');
 assert.equal(safelyChooseDirection('D',.15,'R'),'R');
 for(const manual of [false,true]){
  const s=testCar();s.manual=manual;
  s.trainingDirection=safelyChooseDirection('D',s.kmh,'R');
  step(s,control({throttle:.6}),168);
  assert.ok(s.d<104&&s.vel<-.5,[s.d,s.vel]);
  assert.equal(s.gear,-1);assert.equal(s.reverseLight,1);
  const prior=s.kmh;step(s,control({brake:1}),74);
  assert.ok(s.kmh<prior);assert.ok(s.kmh<=.25);assert.ok(s.brakeLight>.6); const stopped=s.d;step(s,control({brake:1}),70);assert.equal(s.d,stopped);
 }
});
test('ordinary brake no longer auto-reverses when explicit training D is selected; parking blocks throttle',()=>{
 const d=testCar();d.trainingDirection='D';step(d,control({brake:1}),130);
 assert.ok(d.gear>0);assert.equal(d.reverseLight,0);assert.ok(d.vel>=0);
 const held=selectedTrainingInput(control({throttle:1}),{parkingBrake:true});step(d,held,120);
 assert.equal(held.throttle,0);assert.equal(held.hand,1);assert.ok(Math.abs(d.vel)<.07);
});
test('selectable manual has real paddle shifts while automatic ignores remapped paddle action upstream',()=>{
 const manual=testCar(),auto=testCar();
 for(const s of [manual,auto]){s.trainingDirection='D';s.vel=11;s.started=true;}
 manual.manual=true;auto.manual=false;
 assert.equal(manual.paddle(1),true);assert.equal(auto.paddle(1),false);
 step(manual,control({throttle:.15}),27);assert.equal(manual.gear,2);
 assert.equal(manual.paddle(-1),true);step(manual,control({throttle:.15}),35);assert.equal(manual.gear,1);
});
test('blink state toggles without inventing movement',()=>{
 assert.equal(toggleTrainingSignal('off','left'),'left');
 assert.equal(toggleTrainingSignal('left','left'),'off');
 assert.equal(toggleTrainingSignal('left','right'),'right');
});
