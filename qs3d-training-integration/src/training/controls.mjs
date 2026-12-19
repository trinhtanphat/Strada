import {heading,roadPoint} from '../route.js';
import {InGameStop} from './in-game-stop.mjs';
import {AVAILABLE_TRAINING_KEYS,trainingKeys,rebindTrainingKey,wheelTurn,centeredWheel,safelyChooseDirection,selectedTrainingInput,toggleTrainingSignal,STATIONARY_MAX_KPH} from './control-state.mjs';

const PREF='strada-qs3d-training-controls-v1';
const actions={leftSignal:'Xi nhan trái',rightSignal:'Xi nhan phải',parking:'Phanh tay',reverse:'Đổi D/R',upshift:'Tăng số',downshift:'Giảm số'};
const displayKey=key=>key.replace('Key','').replace('Digit','').replace('BracketLeft','[').replace('BracketRight',']');
const css='.qs3d-training{position:fixed;z-index:7;left:50%;bottom:max(8px, env(safe-area-inset-bottom));transform:translateX(-50%);display:grid;grid-template-columns:minmax(66px,100px) 1fr;gap:6px;align-items:center;max-width:min(95vw,550px);width:92vw;padding:7px;color:#fff;background:#172127ef;border:1px solid #6d848d;border-radius:13px;font:600 13px system-ui;box-shadow:0 3px 14px #0007}.qs3d-training[hidden]{display:none}.qs3d-training button,.qs3d-training select{min-height:33px;color:#fff;background:#344851;border:1px solid #71929c;border-radius:6px;padding:4px 7px;font:inherit}.qs3d-training button[aria-pressed="true"]{background:#ffcd6a;color:#241705;border-color:#fff3ca}.qs3d-training button:disabled{opacity:.45}.qs3d-training .wheel{width:100%;height:auto;aspect-ratio:1;font:inherit;text-align:center;touch-action:none;user-select:none;display:grid;place-items:center;padding:2px;border-radius:50%;background:#1a2b30;border:1px solid #859da7}.qs3d-training .wheel svg{width:100%;height:100%;pointer-events:none;transform:rotate(var(--wheel,0deg));max-width:96px}.qs3d-training .train-btn{display:flex;gap:3px;flex-wrap:wrap}.qs3d-training .train-caption{font-size:11px;line-height:1.15;color:#dfe9e9}.qs3d-training .train-note{font-weight:700;color:#ffe6a9}.qs3d-training details{grid-column:1/-1}.qs3d-training details[open]{max-height:35dvh;overflow:auto}.qs3d-training details label{display:inline-flex;padding:3px;gap:3px;align-items:center}.qs3d-training input[type=range]{width:72px;vertical-align:middle}.qs3d-training .train-pedals{display:none}@media(pointer:coarse){.qs3d-training{grid-template-columns:minmax(65px,100px) 1fr minmax(46px,60px)}.qs3d-training .train-pedals{display:grid;gap:4px}.qs3d-training .train-pedals button{min-height:44px;touch-action:none;user-select:none;padding:3px}.qs3d-training .train-pedals button[data-hold="throttle"]{background:#6a4a1c}.qs3d-training .train-pedals button.pressed{background:#e4b14d;color:#251c0a}body:has(.qs3d-training:not([hidden])) #hud #touch{display:none}}@media(max-width:440px){.qs3d-training{grid-template-columns:68px 1fr;gap:4px;bottom:max(5px,env(safe-area-inset-bottom));font-size:11px}.qs3d-training button,.qs3d-training select{min-height:32px;padding:3px 4px}.qs3d-training .train-caption{font-size:10px}}@media(max-width:440px) and (pointer:coarse){.qs3d-training{grid-template-columns:65px 1fr 48px}.qs3d-training .train-pedals button{min-height:44px}}';
const menuInner='<button type="button" class="wheel" aria-label="Kéo vô lăng để lái" data-wheel><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="39" fill="none" stroke="#d1e5e8" stroke-width="10"/><path d="M12 52h27m22 0h27M50 59v30" stroke="#d1e5e8" stroke-width="9"/><circle cx="50" cy="51" r="12" fill="#789298"/><path d="M50 8v9" stroke="#ffcb63" stroke-width="7"/></svg></button><div><div class="train-btn"><button type="button" data-a="leftSignal" aria-label="Xi nhan trái" aria-pressed="false">←</button><button type="button" data-a="rightSignal" aria-label="Xi nhan phải" aria-pressed="false">→</button><button type="button" data-a="parking" aria-pressed="false">Phanh tay</button><button type="button" data-a="reverse" aria-pressed="false" aria-label="Chọn số lùi R">R</button><button type="button" data-a="downshift" aria-label="Giảm số">−</button><button type="button" data-a="upshift" aria-label="Tăng số">+</button><button type="button" data-a="camera">Góc nhìn</button></div><div class="train-caption" data-live aria-live="polite"></div><div class="train-caption">Mô phỏng luyện tập, không tính giờ/km DAT, không thay bài thi chính thức.</div></div><div class="train-pedals" aria-label="Bàn đạp tập lái"><button type="button" data-hold="brake" aria-label="Giữ phanh chân">Phanh</button><button type="button" data-hold="throttle" aria-label="Giữ chân ga">Ga</button></div><details><summary>Thiết lập tập lái</summary><label>Hộp số <select data-trans><option value="auto">Tự động</option><option value="manual">Số sàn</option></select></label><label>Trợ lực tốc độ thấp <input data-boost type="range" min="0" max="20" step="1" value="10"><output data-boost-value>+10%</output></label><div data-keys></div><div class="train-caption">Quay đầu: tìm chỗ đủ rộng và giảm tốc, bật xi nhan rồi tự đánh lái. Dừng hẳn trước khi chọn R.</div></details>';
function load(){
  let raw={};try{raw=JSON.parse(localStorage.getItem(PREF)||'{}')||{}}catch{}
  return {keys:trainingKeys(raw.keys),boost:Number.isFinite(raw.boost)?Math.max(0,Math.min(.20,raw.boost)):.10,trans:raw.trans==='manual'?'manual':'auto'};
}
function persist(p){try{localStorage.setItem(PREF,JSON.stringify(p));}catch{}}
function safeContext(app){const s=app.state;return app.ready&&!app.menu.page&&!s.pair&&!s.competing&&!s.racing&&!s.finished&&!s.wrecked;}
export class TrainingControls {
  constructor(app){
    this.app=app;this.settings=load();this.signal='off';this.direction='D';this.parkingBrake=false;
    this.pointer=null;this.wheel=0;this.lastBlink=false;this.nextSample=0;this.elapsed=0;
    const style=document.createElement('style');style.textContent=css;document.head.append(style);
    const el=this.root=document.createElement('section');el.className='qs3d-training';el.hidden=true;el.setAttribute('aria-label','Điều khiển tập lái đường trường');el.innerHTML=menuInner;document.body.append(el);
    this.wheelEl=el.querySelector('[data-wheel]');this.status=el.querySelector('[data-live]');this.trans=el.querySelector('[data-trans]');
    this.boost=el.querySelector('[data-boost]');this.boost.value=Math.round(this.settings.boost*100);this.trans.value=this.settings.trans;
    this.updateBoostLabel();this.buildKeys();this.stop=new InGameStop(this);
    for(const b of el.querySelectorAll('[data-a]'))b.addEventListener('click',()=>this.act(b.dataset.a));
    this.trans.addEventListener('change',()=>{
      if(!safeContext(app)||app.state.kmh>STATIONARY_MAX_KPH){this.trans.value=this.settings.trans;this.note('Dừng hẳn trước khi đổi kiểu hộp số.');return;}
      this.settings.trans=this.trans.value;app.state.request=0;app.state.manual=this.settings.trans==='manual';persist(this.settings);this.drawStatus();
    });
    this.boost.addEventListener('input',()=>{this.settings.boost=+this.boost.value/100;this.updateBoostLabel();persist(this.settings);});
    addEventListener('keydown',e=>{
      if(!safeContext(app)||e.ctrlKey||e.altKey||e.metaKey||e.target?.closest?.('input,select,textarea,button,[contenteditable]'))return;
      const match=Object.keys(this.settings.keys).find(a=>this.settings.keys[a]===e.code);
      if(match||e.code==='KeyX'||e.code==='KeyZ'){
        e.preventDefault();e.stopImmediatePropagation();
        if(match&&!e.repeat)this.act(match);
      }
    },true);
    const wheel=this.wheelEl;
    const angle=e=>{const box=wheel.getBoundingClientRect();return Math.atan2(e.clientY-(box.top+box.height/2),e.clientX-(box.left+box.width/2));};
    wheel.addEventListener('pointerdown',e=>{
      if(!safeContext(app)||this.pointer||e.button!==0)return;
      this.pointer={id:e.pointerId,angle:angle(e),value:this.wheel};wheel.setPointerCapture(e.pointerId);e.preventDefault();
    });
    wheel.addEventListener('pointermove',e=>{
      if(this.pointer?.id!==e.pointerId)return;
      this.wheel=wheelTurn(this.pointer.angle,angle(e),this.pointer.value);this.paintWheel();e.preventDefault();
    });
    for(const type of ['pointerup','pointercancel','lostpointercapture'])wheel.addEventListener(type,e=>{if(this.pointer?.id===e.pointerId)this.pointer=null;});
    addEventListener('blur',()=>this.resetTransient());
    document.addEventListener('visibilitychange',()=>{if(document.hidden)this.resetTransient();});
  }
  updateBoostLabel(){this.root.querySelector('[data-boost-value]').textContent='+'+Math.round(this.settings.boost*100)+'%';}
  buildKeys(){
    const panel=this.root.querySelector('[data-keys]');panel.replaceChildren();
    for(const [action,title] of Object.entries(actions)){
      const label=document.createElement('label');label.append(title+' ');
      const select=document.createElement('select');select.setAttribute('aria-label','Phím '+title.toLowerCase());
      for(const code of AVAILABLE_TRAINING_KEYS){const opt=document.createElement('option');opt.value=code;opt.textContent=displayKey(code);select.append(opt);}
      select.value=this.settings.keys[action];
      select.addEventListener('change',()=>{this.settings.keys=rebindTrainingKey(this.settings.keys,action,select.value);persist(this.settings);this.buildKeys();});
      label.append(select);panel.append(label);
    }
  }
  note(text){this.noteText=text;this.noteUntil=performance.now()+2500;this.drawStatus();}
  paintWheel(){this.wheelEl.style.setProperty('--wheel',(this.wheel*112).toFixed(1)+'deg');}
  resetTransient(){
    if(this.pointer&&this.wheelEl.hasPointerCapture(this.pointer.id))this.wheelEl.releasePointerCapture(this.pointer.id);
    this.pointer=null;this.wheel=0;this.paintWheel();
  }
  act(action){
    const app=this.app,s=app.state;if(!safeContext(app))return;
    if(action==='leftSignal'||action==='rightSignal')this.signal=toggleTrainingSignal(this.signal,action==='leftSignal'?'left':'right');
    if(action==='parking'){
      if(!this.parkingBrake&&s.kmh>2){this.note('Giảm tốc hoặc dừng trước khi gài phanh tay.');return;}
      this.parkingBrake=!this.parkingBrake;
    }
    if(action==='reverse'){
      const desired=this.direction==='D'?'R':'D';const decided=safelyChooseDirection(this.direction,s.kmh,desired);
      if(decided!==desired){this.note('Dừng hẳn trước khi chuyển D/R.');return;}
      this.direction=decided;s.request=0;s.shift=0;
    }
    if(action==='upshift'||action==='downshift'){
      if(this.settings.trans!=='manual'||this.direction==='R')return;
      app.action(action);
    }
    if(action==='camera')app.action('camera');
    app.invalidate();this.drawStatus();
  }
  drawStatus(now=performance.now()){
    const s=this.app.state;const gear=this.direction==='R'?'R':this.settings.trans==='manual'?String(Math.max(1,s.gear)):'D'+(s.gear>0?String(s.gear):'');
    const status=this.noteText&&now<this.noteUntil?this.noteText:'Số '+gear+' · '+(this.settings.trans==='manual'?'Sàn':'Tự động')+' · '+(this.parkingBrake?'Đã gài phanh tay':'Nhả phanh tay');
    if(this.status.textContent!==status)this.status.textContent=status;
    for(const [event,pressed] of [['leftSignal',this.signal==='left'],['rightSignal',this.signal==='right'],['parking',this.parkingBrake],['reverse',this.direction==='R']]){
      const el=this.root.querySelector('[data-a='+event+']');
      const value=String(pressed);if(el.getAttribute('aria-pressed')!==value)el.setAttribute('aria-pressed',value)
      if(event==='reverse'){
        const lab=pressed?'D':'R';
        if(el.textContent!==lab)el.textContent=lab;
        el.setAttribute('aria-label',pressed?'Chọn số tiến D':'Chọn số lùi R');
      };
    }
    for(const key of ['upshift','downshift']){
      const b=this.root.querySelector('[data-a='+key+']');b.disabled=this.settings.trans!=='manual'||this.direction==='R';
    }
  }
  input(input,sec,now){
    const app=this.app,s=app.state,active=safeContext(app);
    this.root.hidden=!active;
    if(!active){
      if(this.pointer||this.wheel)this.resetTransient();
      if(s.trainingDirection){
        delete s.trainingDirection;delete s.trainingSignal;delete s.trainingBlink;
        s.manual=app.prefs.gearbox===1;app.invalidate();
      }
      return input;
    }
    if(!this.pointer&&this.wheel){this.wheel=centeredWheel(this.wheel,sec);this.paintWheel();}
    s.manual=this.settings.trans==='manual';s.trainingDirection=this.direction;s.trainingSignal=this.signal;
    s.trainingBlink=this.signal!=='off'&&Math.floor(now/430)%2===0;
    if(this.lastBlink!==s.trainingBlink){this.lastBlink=s.trainingBlink;app.invalidate();}
    this.drawStatus(now);this.stop.paint();
    if(this.stop.active&&this.stop.q.outcome)return {...input,throttle:0,brake:1,hand:0};
    if(this.stop.active)input={...input, throttle:(Number(input.throttle)||0)*Math.min(1,Math.max(0,(16-s.kmh)/3)), brake:Math.max(Number(input.brake)||0,Math.min(.3,Math.max(0,(s.kmh-16)/8)))};
    return selectedTrainingInput(input,{wheel:this.wheel,boost:this.settings.boost,parkingBrake:this.parkingBrake,speedKph:s.kmh});
  }
  measure(sec,now){
    if(!safeContext(this.app))return;
    this.elapsed+=Math.max(0,Math.min(sec,.1))*1000;
    if(now<this.nextSample)return;
    this.nextSample=now+100;
    const s=this.app.state,d=roadPoint(s.d,s.l);
    dispatchEvent(new CustomEvent('strada:training-sample',{detail:{
      elapsedMs:this.elapsed,speedKph:s.kmh,signal:this.signal,parkingBrake:this.parkingBrake,headingRad:heading(s.d)+s.yaw,
      worldX:d.x,worldZ:d.z,roadDistanceM:s.d,lateralM:s.l,gear:s.gear,transmission:this.settings.trans,movingReverse:s.vel<-.05
    }}));
  }
}
