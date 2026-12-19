
import {BufferGeometry,Float32BufferAttribute,Mesh,MeshBasicMaterial,DoubleSide} from 'three';
import {heading,roadPoint} from '../route.js';
import {setup} from '../chassis.js';

const START=547,LINE=566,LANE=[0.02,3.7],MIN=.25,MAX=3.8,STILL=.75,HOLD=1.2;
const o=roadPoint(LINE),a=heading(LINE),fx=Math.sin(a),fz=-Math.cos(a),rx=Math.cos(a),rz=Math.sin(a);
export function measureStop(s){
 const c=roadPoint(s.d,s.l),ang=heading(s.d)+s.yaw,cf=Math.sin(ang),cz=-Math.cos(ang),cr=Math.cos(ang),sr=Math.sin(ang);
 const {nose,tail}=setup[s.carId],edge=s.car.edge;let front=-Infinity,lo=Infinity,hi=-Infinity;
 for(const x of [nose,-tail])for(const y of [-edge,edge]){
  const px=c.x-o.x+x*cf+y*cr,pz=c.z-o.z+x*cz+y*sr;
  if(x===nose)front=Math.max(front,px*fx+pz*fz);
  const line=px*rx+pz*rz;lo=Math.min(lo,line);hi=Math.max(hi,line);
 }
 const yaw=Math.abs(Math.atan2(Math.sin(ang-a),Math.cos(ang-a)))*180/Math.PI;
 return {gap:-front,lane:lo>=LANE[0]&&hi<=LANE[1],yaw};
}
export function advanceStop(q,r,dt){
 if(q.outcome)return;
 if(r.wrecked||r.gap<-.08){q.outcome=r.wrecked?'collision':'crossed';return;}
 if(r.forward&&r.speed>=5&&r.gap>MAX&&r.lane)q.approached=true;
 const ready=q.approached&&r.speed<=STILL&&r.gap>=MIN&&r.gap<=MAX&&r.lane&&r.yaw<=12;
 if(!ready){q.held=0;q.qualified=false;return;}
 if(r.parking){if(q.qualified)q.outcome='done';return;}
 if(r.brake>=.25)q.held+=dt;else if(!q.qualified)q.held=0;
 if(q.held>=HOLD)q.qualified=true;
}
function line(){
 const p=[roadPoint(LINE-.19,LANE[0],.038),roadPoint(LINE+.19,LANE[0],.038),roadPoint(LINE+.19,LANE[1],.038),roadPoint(LINE-.19,LANE[1],.038)];
 const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(p.flatMap(v=>[v.x,v.y,v.z]),3));g.setIndex([0,1,2,0,2,3]);
 const mesh=new Mesh(g,new MeshBasicMaterial({color:0xfff2b7,side:DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,toneMapped:false}));
 mesh.name='QS3D in-game stop line';return mesh;
}
const css='.qs3d-stop-mode{grid-column:1/-1;display:flex;gap:.35rem;flex-wrap:wrap;align-items:center}.qs3d-stop-mode button{min-height:44px}.qs3d-stop-mode [hidden]{display:none}.qs3d-stop-mode output{flex:1;min-width:8rem}.qs3d-stop-mode [data-phase="done"]{color:#c9ffa3}';
const captions={release:'Nhả phanh tay rồi tiến về vạch.',approach:'Tiến thẳng trong làn đến vạch.',stop:'Dừng trước vạch, giữ phanh chân 1,2 giây.',secure:'Gài phanh tay khi xe đã đứng yên.',done:'Đạt: đã dừng đúng vị trí và gài phanh tay.',crossed:'Chưa đạt: đầu xe đã qua vạch.',collision:'Chưa đạt: xe đã va chạm.'};
export class InGameStop {
 constructor(controls){
  this.controls=controls;this.app=controls.app;this.active=false;
  const style=document.createElement('style');style.textContent=css;document.head.append(style);
  const el=this.root=document.createElement('div');el.className='qs3d-stop-mode';el.innerHTML='<button type="button" data-stop-start>Dừng trước vạch</button><button type="button" data-stop-reset hidden>Làm lại</button><button type="button" data-stop-exit hidden>Thoát bài</button><output aria-live="polite" data-stop-status hidden></output><span data-stop-gap hidden></span>';
  controls.root.insertBefore(el,controls.root.querySelector('details'));this.status=el.querySelector('output');this.gap=el.querySelector('[data-stop-gap]');
  el.querySelector('[data-stop-start]').onclick=()=>this.start();
  el.querySelector('[data-stop-reset]').onclick=()=>this.reset();
  el.querySelector('[data-stop-exit]').onclick=()=>this.exit();
 }
 start(){
  const a=this.app,s=a.state;
  if(!a.ready||a.menu.page||s.pair||s.racing||s.competing||s.finished||s.wrecked||s.kmh>2){this.controls.note('Dừng xe trong chế độ tập lái trước khi vào bài.');return;}
  this.back={d:s.d,l:s.l,direction:this.controls.direction,parking:this.controls.parkingBrake};this.active=true;
  this.mesh=line();a.game.scene.add(this.mesh);this.reset();
 }
 reset(){
  if(!this.active)return;
  this.q={approached:false,held:0,qualified:false,outcome:null};
  this.restarting=true;try{this.app.restart(START,'drive');}finally{this.restarting=false;}
  this.app.clearInput();this.app.state.trafficEnabled=false;
  this.controls.direction='D';this.controls.parkingBrake=true;this.controls.drawStatus();
  this.app.invalidate();this.paint();
 }
 exit(){
  if(!this.active)return;
  const a=this.app,b=this.back;this.clear();
  a.restart(b.d,'drive');a.clearInput();a.state.l=b.l;
  this.controls.direction=b.direction;this.controls.parkingBrake=b.parking;this.controls.drawStatus();a.invalidate();this.paint();
 }
 clear(){
  this.active=false;
  if(this.mesh){this.app.game.scene.remove(this.mesh);this.mesh.geometry.dispose();this.mesh.material.dispose();this.mesh=null;}
  this.paint();
 }
 tick(dt,input){
  if(!this.active||!this.q)return;
  const s=this.app.state,b=measureStop(s);
  advanceStop(this.q,{...b,wrecked:s.wrecked,speed:s.kmh,forward:s.vel>0,parking:this.controls.parkingBrake,brake:input.brake},dt);
 }
 paint(){
  for(const cmd of ['start','reset','exit'])this.root.querySelector('[data-stop-'+cmd+']').hidden=cmd==='start'?this.active:!this.active;
  this.status.hidden=this.gap.hidden=!this.active;
  if(!this.active)return;
  const q=this.q,b=measureStop(this.app.state);
  const phase=q.outcome||(q.qualified?'secure':q.approached?'stop':this.controls.parkingBrake?'release':'approach');
  if(this.status.dataset.phase!==phase){this.status.dataset.phase=phase;this.status.textContent=captions[phase];}
  const text=Math.max(0,b.gap).toFixed(1).replace('.',',')+' m';
  if(this.gap.textContent!==text)this.gap.textContent=text;
 }
}
