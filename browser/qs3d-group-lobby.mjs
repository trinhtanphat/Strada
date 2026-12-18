import {GroupLink,attachGroupGhosts,groupFrame} from './qs3d-group-ghosts.mjs';
const errors={'maintenance':'Tạm ngừng tạo phòng để bảo trì. Phòng đang chơi vẫn hoạt động.','closed':'Không tìm thấy phòng hoặc khóa chủ phòng không đúng.','revoked':'Bạn đã rời phòng hoặc bị mời ra.','pin':'PIN không khớp.','need-players':'Cần ít nhất 2 tay lái đã được duyệt.','pin-locked':'PIN sai quá 5 lần. Mời người này ra để họ xin vào lại.','capacity':'Phòng đã đầy hoặc có quá nhiều yêu cầu.','busy':'Đang có một phòng hoạt động.','seat':'Yêu cầu này đã hết hạn.','request':'Kiểm tra lại mã hoặc khóa.'};
const el=(tag,t)=>{const n=document.createElement(tag);if(t)n.textContent=t;return n};
function button(t,id,f){const n=el('button',t);n.type='button';n.id=id;n.onclick=f;return n}
function field(p,k,t,type,max){const l=el('label',t),i=el('input');i.id=k;i.type=type;i.maxLength=max;i.autocomplete='off';i.spellcheck=false;l.append(i);p.append(l);return i}
export function mountGroupLobby(app){
 const box=document.querySelector('#group-lobby');
 const dialog=el('dialog');dialog.id='group-panel';box.replaceChildren(dialog);
 const toolbar=el('div');toolbar.className='group-toolbar';box.append(toolbar);
 const driveStatus=el('span');driveStatus.id='group-drive-status';toolbar.append(driveStatus);
 toolbar.hidden=true;
 const status=el('p');status.id='group-status';status.setAttribute('role','status');
 const body=el('section'),rest=el('section');dialog.append(el('h1','Phòng lái nhóm'),el('p','Mỗi người lái một xe. Cần mã mời và chủ phòng duyệt PIN. Xe của bạn bè không va chạm.'),status,body,rest);
 dialog.addEventListener('cancel',e=>e.preventDefault());
 for(const t of ['keydown','keyup'])dialog.addEventListener(t,e=>{if(e.target instanceof HTMLInputElement)e.stopPropagation()});
 let link,ghosts,timer,countdown,driving=false,epoch=0,busy=false,lastView='';
 const tell=t=>{status.textContent=t;driveStatus.textContent=t};
 const inviteCode=x=>x.toUpperCase().replace(/[\s-]/g,'');
 function schedule(){clearTimeout(timer);if(link&&!driving)timer=setTimeout(poll,850)}
 async function poll(){if(busy)return schedule();const cur=link,e=epoch;if(!cur)return;busy=true;
  try{const x=await cur.poll();if(e===epoch)render(x)}
  catch(err){if(e===epoch){if(['closed','revoked'].includes(err.message))reset(errors[err.message]);else tell('Mất kết nối. Đang thử lại…')}}
  finally{busy=false;schedule()}}
 const err=e=>errors[e.message]||'Chưa kết nối được. Vui lòng thử lại.';
 async function action(f){const e=epoch;for(let i=0;i<25&&busy&&e===epoch;i++)await new Promise(r=>setTimeout(r,40));if(busy||e!==epoch)return;busy=true;try{const x=await f();if(e===epoch&&x)render(x)}catch(e){tell(err(e))}finally{busy=false;schedule()}}
 const solo=()=>{const a=el('a','Về chế độ lái một mình');a.href='/';return a};
 function reset(message=''){
  epoch++;clearTimeout(timer);clearTimeout(countdown);link?.stop();ghosts?.stop();ghosts=null;link=null;driving=false;lastView='';toolbar.hidden=true;
  if(!dialog.open){app.menu.show('pause');dialog.showModal()}
  body.replaceChildren();rest.replaceChildren(solo());tell(message);
  const host=el('form');host.id='group-create-form';const code=field(host,'group-host-key','Khóa chủ phòng','password',43);code.required=true;code.minLength=43;
  const create=el('button','Tạo phòng');create.id='group-create';host.append(create);
  host.onsubmit=e=>{e.preventDefault();void action(async()=>{const l=new GroupLink;const x=await l.create(code.value,{sector:0,weather:0,sky:0,car:app.state.carId??0});code.value='';link=l;return x})};
  const join=el('form');join.id='group-join-form';const inv=field(join,'group-invite','Mã mời','text',20);inv.required=true;inv.autocapitalize='characters';
  const enter=el('button','Xin vào phòng');enter.id='group-join';join.append(enter);
  join.onsubmit=e=>{e.preventDefault();void action(async()=>{const l=new GroupLink({room:inviteCode(inv.value),paint:app.state.carId??0});const x=await l.join();link=l;return x})};
  body.append(host,join);
 }
 function leave(){void action(async()=>{try{await link.call(link.id===0?'close':'leave')}catch(e){if(!['closed','revoked'].includes(e.message))throw e}reset('Đã rời phòng.');return null})}
 toolbar.append(button('Rời phòng','group-road-leave',leave));
 async function drive(x,e){
  if(e!==epoch||driving||!link)return;
  try{
   app.restart(0,'drive');app.state.trafficEnabled=false;
   ghosts=attachGroupGhosts(app.game,()=>app.invalidate());driving=true;dialog.close();toolbar.hidden=false;
   tell('Đang lái cùng nhóm');
   link.start(()=>{if(app.state.pair||app.state.mode!=='drive'){queueMicrotask(leave);return {...groupFrame(app.state),paused:true};}return {...groupFrame(app.state),paused:document.hidden||!!app.menu.page}},packet=>{ghosts.update(packet);tell(packet.peers?.length?'Xe ở gần: '+packet.peers.length:'Đang lái cùng nhóm')},error=>{
    if(['closed','revoked'].includes(error.message))reset(err(error));else tell('Mất kết nối. Đang thử lại…');
   });
  }catch{reset('Không mở được đường lái nhóm.')}
 }
 function render(x){
  if(!link)return;
  if(x.active&&x.started){clearTimeout(countdown);const delay=Math.max(0,x.started-x.now),e=epoch;
   if(delay===0){void drive(x,e);return}
   countdown=setTimeout(()=>void drive(x,e),delay+100);
  }
  const host=link.id===0,r=x.roster??link.roster??[],pending=x.pending??[];
  const view=JSON.stringify([host,x.active,x.started,r,pending,x.pin,x.maxSeats]);
  if(view===lastView)return;lastView=view;body.replaceChildren();rest.replaceChildren();
  if(!x.active){const pin=el('strong',x.pin);pin.id='group-pin';body.append(el('p','Gửi PIN sau cho chủ phòng:'),pin);tell('Đang chờ chủ phòng duyệt.')}
  else{
   const code=el('output',link.room);code.id='group-code';body.append(el('p','Mã mời'),code);
   const ul=el('ul');ul.id='group-roster';
   for(const s of r){const li=el('li',s.host?'Chủ phòng':'Tay lái '+s.id);
    if(host&&!s.host)li.append(button('Mời ra','group-revoke-'+s.id,()=>action(()=>link.call('revoke',{id:s.id}))));
    ul.append(li);
   }
   body.append(el('p',r.length+' / '+x.maxSeats+' chỗ đã duyệt'),ul);
   for(const s of pending){
    const row=el('form'),fieldId='group-approve-pin-'+s.id;const pin=field(row,fieldId,'PIN tay lái '+s.id,'text',4);pin.inputMode='numeric';pin.pattern='[0-9]{4}';pin.required=true;
    const grant=el('button','Duyệt');grant.id='group-approve-'+s.id;row.append(grant);row.onsubmit=e=>{e.preventDefault();void action(()=>link.admit(s.id,pin.value))};row.append(button('Từ chối','group-deny-'+s.id,()=>action(()=>link.call('revoke',{id:s.id}))));body.append(row)
   }
   if(host&&!x.started){const go=button('Bắt đầu','group-start',()=>action(()=>link.call('start')));go.disabled=r.length<2;rest.append(go)}
   tell(x.started?'Chuẩn bị xuất phát…':(host?'Gửi mã cho bạn bè, rồi nhập PIN họ cung cấp.':'Đã vào phòng. Chờ chủ phòng bắt đầu.'));
  }
  rest.append(button(host?'Đóng phòng':'Rời phòng','group-leave',leave),solo());
 }
 reset();
 addEventListener('pagehide',()=>{if(!link)return;const l=link;l.stop();void fetch(l.base,{method:'POST',credentials:'omit',cache:'no-store',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({op:l.id===0?'close':'leave',code:l.room,key:l.key})}).catch(()=>{})});
}