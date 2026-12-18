import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';

const html=String.raw`<!doctype html><html lang="vi"><meta charset="utf-8"><main id="target"></main><output id="proof"></output>
<script type="module">
import {attachRoadDrillHUD} from '/src/training/road-course-hud.mjs';
const mount=document.querySelector('#target'),proof=document.querySelector('#proof');
try{
 const gate=(id,fromM,toM,direction=1)=>({id,fromM,toM,direction,minLateralM:-4.25,maxLateralM:4.25});
 const course={gates:[gate('start',0,3,0),gate('left-turn',4,7),gate('speed-zone',8,13),
  {...gate('uturn',15,24),occupancyAreaId:'browser-fixture-only'},gate('stop',25,30)]};
 const ui=attachRoadDrillHUD({container:mount,eventTarget:window,course});
 const emit=detail=>window.dispatchEvent(new CustomEvent('strada:training-sample',{detail}));
 const frame={elapsedMs:0,roadDistanceM:0,lateralM:0,worldX:0,worldZ:0,speedKph:0,headingRad:0,signal:'off',parkingBrake:true};
 emit(frame);
 if(mount.querySelectorAll('li').length!==5||ui.snapshot().phaseId!=='start')throw Error('cannot mount/start');
 emit({...frame,elapsedMs:100,worldZ:-110,roadDistanceM:110});
 if(!mount.textContent.includes('Chưa đủ dữ liệu mô phỏng'))throw Error('teleport not refused');
 mount.querySelector('button').click();
 if(!mount.textContent.includes('không phải kết quả sát hạch')||!mount.querySelector('button').disabled||ui.snapshot().result.allDemonstrated)throw Error('invalid finish');
 ui.dispose();if(mount.children.length)throw Error('not removed');
 proof.textContent='ROAD_COURSE_BROWSER_FIXTURE_PASS';
}catch(e){proof.textContent='ROAD_COURSE_BROWSER_FIXTURE_FAIL '+e.message;}
</script></html>`;
const allowed=new Set(['/src/training/road-course-hud.mjs','/src/training/road-drills.mjs']);
const server=createServer(async(req,res)=>{
 if(req.url==='/')return res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(html);
 if(!allowed.has(req.url))return res.writeHead(404).end();
 res.writeHead(200,{'Content-Type':'text/javascript'}).end(await readFile(new URL('..'+req.url,import.meta.url)));
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
try{
 const chrome=process.env.CHROME_PATH;if(!chrome)throw Error('Set CHROME_PATH to Chromium');
 const proc=spawn(chrome,['--no-sandbox','--headless','--disable-gpu','--disable-background-networking','--virtual-time-budget=5000','--dump-dom','http://127.0.0.1:'+server.address().port+'/'],{stdio:['ignore','pipe','ignore']});
 const chunks=[];proc.stdout.on('data',b=>chunks.push(b));const timer=setTimeout(()=>proc.kill(),20000);
 try{
  const [exit]=await once(proc,'exit');
  assert.equal(exit,0);const d=Buffer.concat(chunks).toString('utf8');
  assert.match(d,/<output id="proof">ROAD_COURSE_BROWSER_FIXTURE_PASS<\/output>/);
  console.log('ROAD_COURSE_BROWSER_FIXTURE_PASS');
 }finally{clearTimeout(timer);}
}finally{await new Promise(r=>server.close(r));}
