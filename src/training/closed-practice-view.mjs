import * as T from 'three';
import {roadPoint,heading} from '../route.js';
import {TRAINING_BAY_V1 as B} from './closed-uturn-bay.mjs';
const vec=(profile,d,l,h=0)=>{
 const p=roadPoint(d,l);p.y=profile.ground(d,l)+h;return p;
};
function vertices(vertices,indices,color,name){
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));g.setIndex(indices);g.computeVertexNormals();
 const mesh=new T.Mesh(g,new T.MeshStandardMaterial({color,roughness:.95,side:T.DoubleSide}));
 mesh.name=name;return mesh;
}
function strip(profile,from,to,count,min,max,material,name,bias=0){
 const v=[],idx=[];
 for(let i=0;i<=count;i++){
  const d=from+(to-from)*i/count,m0=typeof min==='function'?min(d):min,m1=typeof max==='function'?max(d):max;
  v.push(...vec(profile,d,m0,bias).toArray(),...vec(profile,d,m1,bias).toArray());
  if(i){const a=(i-1)*2,b=a+1,c=a+2,e=a+3;idx.push(a,b,c,b,e,c);}
 }
 return vertices(v,idx,material,name);
}
function barrier(profile,name,fn,steps,color){
 const v=[],q=[];
 for(let i=0;i<=steps;i++){
  const [d,l]=fn(i/steps),old=fn(Math.max(0,(i-.5)/steps)),next=fn(Math.min(1,(i+.5)/steps));
  const along=next[0]-old[0],across=next[1]-old[1],m=Math.hypot(along,across)||1;
  const side=[across/m*.16,-along/m*.16];
  for(const [sg,height] of [[1,.04],[1,.58],[-1,.58],[-1,.04]])v.push(...vec(profile,d+sg*side[0],l+sg*side[1],height).toArray());
  if(i){const a=(i-1)*4,b=i*4;for(let n=0;n<4;n++){const e=(n+1)%4;q.push(a+n,a+e,b+n,a+e,b+e,b+n);}}
 }
 return vertices(v,q,color,name);
}
function sedan(){
 const root=new T.Group(),mat=new T.MeshStandardMaterial({color:0x4b7590,metalness:.3,roughness:.38});
 const glass=new T.MeshStandardMaterial({color:0x1d3343,roughness:.27,metalness:.1});
 const tire=new T.MeshStandardMaterial({color:0x202428,roughness:.9});
 const signal=new T.MeshBasicMaterial({color:0xffa524});
 const rear=new T.MeshBasicMaterial({color:0xd6352c});
 const wheel=new T.CylinderGeometry(.32,.32,.21,14),lamps={left:[],right:[],reverse:[]};
 const block=(x,y,z,a,b,c,material,visible=true)=>{
  const m=new T.Mesh(new T.BoxGeometry(a,b,c),material);m.position.set(x,y,z);m.visible=visible;root.add(m);return m;
 };
 block(0,.47,0,1.74,.4,3.94,mat);
 block(0,.84,-.16,1.46,.56,1.83,glass);
 block(0,1.125,-.17,1.4,.07,1.67,mat);
 for(const sx of [-1,1])for(const zz of [-1.23,1.23]){
  const m=new T.Mesh(wheel,tire);m.rotation.z=Math.PI/2;m.position.set(sx*.87,.31,zz);root.add(m);
 }
 for(const x of [-.7,.7]){
  block(x,.52,1.991,.19,.07,.028,rear);
  lamps.reverse.push(block(x*.67,.52,1.999,.13,.07,.032,new T.MeshBasicMaterial({color:0xffffff}),false));
  for(const z of [-1.99,1.99])lamps[x<0?'left':'right'].push(block(x*1.105,.53,z,.14,.085,.045,signal,false));
 }
 return {root,lamps};
}
export function makePracticeView(session,{canvas,markerLayer}={}){
 const {bay,profile}=session,scene=new T.Scene();scene.background=new T.Color(0xb2cbd7);scene.fog=new T.FogExp2(0xb2cbd7,.0085);
 const r=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'low-power'});r.setPixelRatio(Math.min(devicePixelRatio,1.5));
 const root=new T.Group();root.name='qa-closed-pad';scene.add(root);
 const asphalt=bay.buildMesh(T);root.add(asphalt);
 const terrain=new T.Group();terrain.name='qa-closed-pad-native-free-terrain';root.add(terrain);
 terrain.add(strip(profile,B.fromM,B.toM,68,B.stockSeamM,B.rightEdgeM,0x52575b,'bounded-stock-seam',.008));
 terrain.add(strip(profile,B.fromM-9,B.toM+9,84,d=>profile.edge(d,-1)-15,d=>profile.edge(d,-1),0x849487,'outside-left',-.14));
 terrain.add(strip(profile,B.fromM-9,B.toM+9,84,B.rightEdgeM,B.rightEdgeM+15,0x849487,'outside-right',-.14));
 const barriers=new T.Group();barriers.name='qa-closed-physical-rails';root.add(barriers);
 for(const side of [-1,1])barriers.add(barrier(profile,'rail-'+side,t=>{
  const d=B.fromM+(B.toM-B.fromM)*t;return [d,profile.edge(d,side)];
 },68,0xa9b2b8));
 for(const d of [B.fromM,B.toM])barriers.add(barrier(profile,'end-wall-'+d,t=>[d,profile.edge(d,-1)+(B.rightEdgeM-profile.edge(d,-1))*t],1,0xad7152));
 const h=new T.HemisphereLight(0xf6f5e7,0x66737a,2.0);scene.add(h);
 const sun=new T.DirectionalLight(0xfff1ca,2);sun.position.set(45,110,-61);scene.add(sun);
 const {root:car,lamps}=sedan();root.add(car);
 const vehicles=new Map([['learner',car]]);
 const gates=new T.Group();gates.name='painted-gates';root.add(gates);
 const decals=[
  {d:546,l:1.4,text:'Bắt đầu',x:-1.85},
  {d:550.4,l:1.3,text:'Xi nhan trái',x:-1.4},
  {d:553.8,l:.8,text:'Giới hạn 18 km/h',x:-2.7},
  {d:558,l:-6,text:'Vùng quay đầu',x:-13.4},
  {d:554,l:-9,text:'Dừng và gài phanh',x:-14.9}
 ];
 for(const {d,l} of decals)gates.add(strip(profile,d-.13,d+.13,1,l-.65,l+.65,0xf2df90,'paint-marker-'+d,.026));
 for(let d=539;d<592;d+=5)gates.add(strip(profile,d,d+1.6,2,-.043,.043,0xdbe6de,'center-dash',.025));
 const badgeNodes=markerLayer?decals.map(tag=>{
  const el=document.createElement('span');el.textContent=tag.text;markerLayer.append(el);return {el,world:vec(profile,tag.d,tag.x,.6)};
 }):[];
 session.bindScene({root,asphalt,terrain,barriers,vehicles,nativeGroundDrawn:false,propRegistry:session.objects});
 const camera=new T.PerspectiveCamera(59,1,.075,550),q=new T.Vector3(),look=new T.Vector3(),target=new T.Vector3();
 function resize(){
  const b=canvas.getBoundingClientRect(),w=Math.max(1,Math.floor(b.width)),h=Math.max(1,Math.floor(b.height));
  r.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
 }
 resize();
 function render(s,view){
  if(!vehicles.has('learner'))vehicles.set('learner',car);
  const a=heading(s.d)+s.yaw,front=new T.Vector3(Math.sin(a),0,-Math.cos(a));
  car.position.copy(vec(profile,s.d,s.l,.012));car.rotation.y=-a;
  for(const name of ['left','right'])for(const m of lamps[name])m.visible=!!s.trainingBlink&&s.trainingSignal===name;
  for(const m of lamps.reverse)m.visible=!!s.reverseLight;
  const specs=[[-7.2,4.4,4],[-11.7,8.6,7],[.39,1.29,15],[1.63,1.0,17],[-2.65,13.6,2]];
  const [away,height,ahead]=specs[view]??specs[0];
  q.copy(car.position).addScaledVector(front,away);q.y+=height;
  look.copy(car.position).addScaledVector(front,ahead);look.y+=view===4?.15:1.11;
  camera.position.lerp(q,.22);camera.lookAt(look);
  // Hide the simplified cabin shell in the driver/hood views only.
  car.visible=view!==2&&view!==3;
  r.render(scene,camera);
  for(const b of badgeNodes){
   target.copy(b.world);const visible=target.distanceTo(car.position)<35;
   target.project(camera);
   b.el.hidden=!visible||target.z<0||target.z>1||Math.abs(target.x)>1||Math.abs(target.y)>1;
   if(!b.el.hidden){b.el.style.left=((target.x+1)*50).toFixed(1)+'%';b.el.style.top=((1-target.y)*50).toFixed(1)+'%';}
  }
 }
 return {r,scene,camera,car,barriers,resize,render,get actors(){return vehicles.size;}};
}
