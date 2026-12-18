// Reducer helpers are shared by browser and fixed-step vehicle tests.
export const DEFAULT_TRAINING_KEYS=Object.freeze({leftSignal:'KeyJ',rightSignal:'KeyL',parking:'KeyK',reverse:'KeyU',upshift:'KeyX',downshift:'KeyZ'});
export const AVAILABLE_TRAINING_KEYS=Object.freeze(['KeyJ','KeyL','KeyK','KeyU','KeyX','KeyZ','KeyI','KeyO','KeyT','KeyY','BracketLeft','BracketRight','Digit1','Digit2','Digit3','Digit4','Digit5','Digit6']);
export const clampTraining=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
export const STATIONARY_MAX_KPH=.25;
const smooth=(a,b,v)=>{const f=clampTraining((v-a)/(b-a),0,1);return f*f*(3-2*f);};
export function trainingKeys(raw){
  const result={...DEFAULT_TRAINING_KEYS};
  for(const action of Object.keys(result))if(AVAILABLE_TRAINING_KEYS.includes(raw?.[action]))result[action]=raw[action];
  return new Set(Object.values(result)).size===Object.keys(result).length?result:{...DEFAULT_TRAINING_KEYS};
}
export function rebindTrainingKey(keys,action,code){
  if(!(action in DEFAULT_TRAINING_KEYS)||!AVAILABLE_TRAINING_KEYS.includes(code))return {...keys};
  const other=Object.keys(keys).find(a=>a!==action&&keys[a]===code);
  return {...keys,[action]:code,...(other?{[other]:keys[action]}:{})};
}
export function steeringGain(kph,boost=.10){
  const speed=Number.isFinite(kph)?Math.abs(kph):65;
  return 1+clampTraining(Number.isFinite(boost)?boost:.10,0,.2)*(1-smooth(12,65,speed));
}
export function wheelTurn(fromAngle,toAngle,initial){
  if(!Number.isFinite(fromAngle)||!Number.isFinite(toAngle)||!Number.isFinite(initial))return 0;
  const delta=toAngle-fromAngle;
  return clampTraining(initial+Math.atan2(Math.sin(delta),Math.cos(delta))/(Math.PI*.62),-1,1);
}
export function centeredWheel(turn,sec){
  const next=turn*Math.exp(-clampTraining(sec,0,.1)*12);
  return Math.abs(next)<.015?0:next;
}
export function safelyChooseDirection(direction,kph,requested){
  if(!['D','R'].includes(direction)||!['D','R'].includes(requested)||!Number.isFinite(kph)||Math.abs(kph)>STATIONARY_MAX_KPH)return direction;
  return requested;
}
export function selectedTrainingInput(input,{wheel=0,boost=.10,parkingBrake=false,speedKph=0}={}){
  return {...input,turn:Math.abs(input.turn)>.015?input.turn:wheel,
    trainingSteerGain:steeringGain(speedKph,boost),
    throttle:parkingBrake?0:input.throttle,
    hand:parkingBrake?1:input.hand,
    brake:parkingBrake?1:input.brake};
}
export function toggleTrainingSignal(old,next){return next===old?'off':next;}
