import {Input} from '../input.js';
import {TICK} from '../drive.js';
import {TrainingControls} from './controls.mjs';
import {createPracticeSession,COURSE} from './closed-practice-session.mjs';
import {makePracticeView} from './closed-practice-view.mjs';
import {attachRoadDrillHUD} from './road-course-hud.mjs';
const target=selector=>document.querySelector(selector);
function launch(){
 const session=createPracticeSession(),canvas=target('#world'),markerLayer=target('#marker-layer');
 const view=makePracticeView(session,{canvas,markerLayer});
 const s=session.state;const speed=target('#speed'),pause=target('#pause'),obs=target('[data-observe]');
 const prefs={steering:0,reach:1,controlSize:1,contrast:1,gearbox:0,vibration:false,camera:0};
 let observed=false, last=0, remainder=0, ownHUD=null, deviceInvalid=false;
 function stopInput(){base.clear();controls.resetTransient();remainder=0;}
 function togglePause(){
  app.menu.page=app.menu.page?null:'pause';pause.hidden=!app.menu.page;stopInput();
  target('[data-pause]').textContent=app.menu.page?'Tiếp tục':'Tạm dừng';
 }
 const app={state:s,prefs,ready:true,menu:{page:null,key(key){if(key==='Escape')togglePause();}},
  audio:{start(){},ac:true},invalidate(){},
  action(name){
   if(name==='upshift'||name==='downshift')s.paddle(name==='upshift'?1:-1);
   else if(name==='camera')prefs.camera=(prefs.camera+1)%5;
   else if(name==='pause'||name==='photo')togglePause();
   else if(name==='recover')reset();
  }
 };
 const base=new Input(app),controls=new TrainingControls(app);
 controls.parkingBrake=true;
 const note=()=>{if(app.menu.page||deviceInvalid)return;observed=true;prefs.camera=4;obs.textContent='Đã quan sát';};
 obs.addEventListener('click',note);
 target('[data-pause]').addEventListener('click',togglePause);
 target('[data-reset]').addEventListener('click',reset);
 function attachHUD(){
  ownHUD=attachRoadDrillHUD({container:target('#practice-info'),eventTarget:window,course:COURSE,
      readOccupancy:({sample})=>observed?session.observe(sample.elapsedMs):undefined});
 }
 function reset(){
  stopInput(); session.reset();controls.signal='off';controls.direction='D';controls.parkingBrake=true;
  observed=false;obs.textContent='Quan sát';ownHUD?.dispose();attachHUD();
  if(app.menu.page)togglePause();
 }
 attachHUD();
 addEventListener('resize',()=>view.resize());
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();deviceInvalid=true;stopInput();target('#failure').hidden=false;});
 addEventListener('visibilitychange',()=>{if(document.hidden){if(!app.menu.page)togglePause();last=0;stopInput();}});
 addEventListener('blur',stopInput);
 function frame(now){
  if(deviceInvalid)return;
  requestAnimationFrame(frame);
  const dt=Math.max(0,Math.min(.1,last?(now-last)/1000:0));last=now;
  const v=controls.input(base.read(),dt,now);
  if(!app.menu.page){
   remainder+=dt;while(remainder>=TICK){session.tick(v);remainder-=TICK;}
   controls.measure(dt,now);
  }
  view.render(s,prefs.camera);
  const label=Math.round(s.kmh)+' km/h';if(label!==speed.value)speed.value=label;
 }
 requestAnimationFrame(frame);
 if(new URLSearchParams(location.search).has('diagnostics'))window.__closedPractice={session,view,app,controls,hud:()=>ownHUD.snapshot(),occupancy:()=>session.observe(controls.elapsed)};
}
try{launch();}catch(e){target('#failure').hidden=false;console.error(e);}
