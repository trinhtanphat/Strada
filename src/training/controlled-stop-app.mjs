import * as T from 'three';
import {Input} from '../input.js';
import {TICK} from '../drive.js';
import {roadPoint} from '../route.js';
import {makePracticeView} from './closed-practice-view.mjs';
import {STOP,createStopPractice} from './controlled-stop-session.mjs';
const by=id=>document.getElementById(id);
const labels={release:'Nhả phanh tay để bắt đầu.',approach:'Lái thẳng trong làn phải, giữ tốc độ thấp.',
 stop:'Nhả ga, đạp phanh chân và dừng trước vạch trắng.',secure:'Xe đã dừng đúng chỗ. Hãy gài phanh tay.',
 done:'Đã thực hiện: dừng đúng vị trí, giữ xe đứng yên và gài phanh tay.',
 line:'Xe đã qua vạch. Bấm Làm lại để tập phanh sớm hơn.',
 barrier:'Xe chạm rào. Bấm Làm lại và giữ xe trong làn.'};
function launch(){
  const drill=createStopPractice(),state=drill.state,canvas=by('world'),view=makePracticeView(drill.course,{canvas});
  const old=view.scene.getObjectByName('painted-gates');
  if(old)old.removeFromParent();
  const lines=new T.Group();lines.name='stop-lane-markings';view.scene.add(lines);
  function strip(name,start,end,left,right,color){
    const points=[],tris=[],segments=Math.max(1,Math.ceil((end-start)*2));
    for(let i=0;i<=segments;i++){
      const d=start+(end-start)*i/segments;
      for(const l of [left,right]){
        const p=roadPoint(d,l);p.y=drill.course.profile.ground(d,l)+.027;points.push(...p.toArray())
      }
      if(i){const a=(i-1)*2;tris.push(a,a+1,a+2,a+1,a+3,a+2)}
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(points,3));g.setIndex(tris);
    const m=new T.Mesh(g,new T.MeshBasicMaterial({color,side:T.DoubleSide}));m.name=name;lines.add(m);
  }
  strip('white-stop-line',STOP.line-.055,STOP.line+.055,0,4,0xfffaf1);
  strip('yellow-brake-guide',STOP.line-6.15,STOP.line-5.99,.1,3.75,0xf6bb3b);
  for(let d=549;d<578;d+=3)strip('center-dash',d,d+1.8,-.03,.03,0xf4f0e1);
  strip('right-edge',548,578,3.78,3.83,0xf4f0e1);
  let paused=false,lost=false,last=0,remainder=0;
  const prefs={steering:1,reach:1,controlSize:1,contrast:1,vibration:false,camera:0};
  const menu={page:null,key(code){if(code==='Escape')pause();}};
  const app={state,prefs,menu,ready:true,audio:{start(){},ac:true},
    action(action){if(action==='pause')pause();else if(action==='camera')camera();else if(action==='recover')reset();}
  };
  const input=new Input(app);
  function clear(){input.clear();last=0;remainder=0;}
  function pause(mode=!paused){
    paused=mode;menu.page=paused?'pause':null;clear();
    by('pause').textContent=paused?'Tiếp tục':'Tạm dừng';
    by('paused').hidden=!paused;
  }
  function camera(){prefs.camera=(prefs.camera+1)%2;}
  function reset(){drill.reset();pause(false);renderStatus();}
  function hand(){
    if(paused||lost)return;
    if(!drill.toggleParking())by('notice').textContent='Dùng phanh chân để dừng hẳn trước khi gài phanh tay.';
    else by('notice').textContent='';
    renderStatus();
  }
  function renderStatus(){
    const q=drill.status(),speed=Math.round(state.kmh)+' km/h';
    if(by('speed').textContent!==speed)by('speed').textContent=speed;
    const meters=Math.max(0,q.gap).toFixed(1);
    if(by('distance').value!==meters)by('distance').value=meters;
    if(by('status').dataset.phase!==q.phase){
      by('status').dataset.phase=q.phase;by('status').textContent=labels[q.phase];
    }
    const p=by('parking');if(p.getAttribute('aria-pressed')!==String(q.parking))p.setAttribute('aria-pressed',String(q.parking));
    const label=q.parking?'Nhả phanh tay':'Gài phanh tay';
    if(p.textContent!==label)p.textContent=label;
  }
  by('camera').addEventListener('click',camera);by('reset').addEventListener('click',reset);
  by('pause').addEventListener('click',()=>pause());by('parking').addEventListener('click',hand);
  addEventListener('keydown',e=>{
    if(e.code==='KeyK'&&!e.repeat&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.target?.closest?.('input, select, textarea'))hand();
  });
  addEventListener('resize',()=>view.resize());
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause(true);});
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true;app.ready=false;clear();by('failure').hidden=false});
  function frame(now){
    if(lost)return;
    requestAnimationFrame(frame);
    const dt=Math.min(.1,Math.max(0,last?(now-last)/1000:0));last=now;
    if(!paused){remainder+=dt;const v=input.read();while(remainder>=TICK){drill.tick(v);remainder-=TICK;}}
    view.render(state,prefs.camera);renderStatus();
  }
  requestAnimationFrame(frame);
}
try{launch();}catch(error){by('failure').hidden=false;console.error(error);}