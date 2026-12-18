import assert from 'node:assert/strict'
import test from 'node:test'
import {resolutionPlan,nextScale} from '../src/driving-resolution.js'
import {profiles,screenScale,renderPixelCap} from '../src/fidelity.js'
import {outputExtent} from '../src/reconstruct.js'
import {groups} from '../src/settings.js'
test('Sharp image is opt-in and does not lower any quality floor',()=>{
  assert(groups[0][1].find(([key,title])=>key==='sharp'&&title==='Sharp image'))
  for(const p of profiles){
    const a=resolutionPlan(p,844,390,3,60), b=resolutionPlan(p,844,390,3,60,true)
    assert(b.floor>=a.floor && b.initial>=a.initial && b.maxScale===a.maxScale)
    assert(nextScale(b.floor,b,{seconds:1,steady:15},60,48)>=b.floor)
  }
})
test('Auto handheld gets bounded clearer pixels in motion and does not change default caps',()=>{
  const p=profiles[0], w=844,h=390,dpr=3
  function measure(sharp){
    const plan=resolutionPlan(p,w,h,dpr,60,sharp)
    const f=screenScale(w,h,dpr,plan.floor,renderPixelCap(p,true,sharp))
    const [sw,sh]=[Math.round(w*f),Math.round(h*f)]
    const [ow,oh]=outputExtent(sw,sh,w,h,dpr,true,sharp)
    return {scene:sw*sh,picture:ow*oh}
  }
  const a=measure(false),b=measure(true)
  assert.equal(renderPixelCap(p,true),1280000)
  assert(b.scene>a.scene*2.5 && b.picture>a.picture*1.5)
  assert(b.picture<=1760000)
})
test('mode leaves output exactly unchanged if adaptive reconstruction is off',()=>{
  assert.deepEqual(outputExtent(580,268,844,390,3,false,true),[580,268])
})
