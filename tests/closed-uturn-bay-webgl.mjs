import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
const {CHROME_PATH,STRADA_REF_ROUTE,THREE_BUILD_ROOT}=process.env;
if(!CHROME_PATH||!STRADA_REF_ROUTE||!THREE_BUILD_ROOT)throw Error('Set Chromium, exact upstream src/route.js and THREE_BUILD_ROOT');
const html=String.raw`<!doctype html><html><meta charset="utf-8"><output id="proof"></output>
<script type="importmap">{"imports":{"three":"/three/three.module.js"}}</script>
<script type="module">
import * as T from 'three';
import {roadPoint,heading} from '/route.js';
import {createClosedUturnBay,TRAINING_BAY_V1 as def} from '/closed-uturn-bay.mjs';
const proof=document.querySelector('#proof');
try{
 const bay=createClosedUturnBay({mode:'road-practice-closed-area',variantId:def.id,roadPoint,heading});
 const r=new T.WebGLRenderer({preserveDrawingBuffer:true});r.setSize(320,220);document.body.append(r.domElement);
 const center=roadPoint(564,-11,0),scene=new T.Scene(),camera=new T.PerspectiveCamera(58,320/220,.1,180);
 scene.background=new T.Color(0x0047f5);camera.position.set(center.x+22,center.y+44,center.z+26);camera.lookAt(center);
 scene.add(new T.AmbientLight(0xffffff,2.1));const mesh=bay.buildMesh(T);scene.add(mesh);
 r.render(scene,camera);const gl=r.getContext(),a=new Uint8Array(320*220*4);gl.readPixels(0,0,320,220,gl.RGBA,gl.UNSIGNED_BYTE,a);
 let asphalt=0,background=0;for(let i=0;i<a.length;i+=4){if(a[i+2]>a[i]+60)background++;else if(a[i]>25&&a[i]<200&&Math.abs(a[i+2]-a[i])<30)asphalt++;}
 if(!(gl instanceof WebGL2RenderingContext)||mesh.geometry.index.count!==3264||asphalt<600||background<8000)throw Error(JSON.stringify({asphalt,background}));
 proof.textContent='UTURN_MESH_WEBGL_PASS '+asphalt+' '+background;
}catch(e){proof.textContent='UTURN_MESH_WEBGL_FAIL '+e.message}
</script></html>`.replaceAll('\\'+String.fromCharCode(96),String.fromCharCode(96));
const resolver=new Map([['/route.js',STRADA_REF_ROUTE],['/closed-uturn-bay.mjs',new URL('../src/training/closed-uturn-bay.mjs',import.meta.url)],
 ['/three/three.module.js',path.join(THREE_BUILD_ROOT,'three.module.js')],['/three/three.core.js',path.join(THREE_BUILD_ROOT,'three.core.js')]]);
const http=createServer(async(q,s)=>{
 try{
  if(q.url==='/')return s.writeHead(200,{'Content-Type':'text/html'}).end(html);
  const file=resolver.get(q.url);if(!file)return s.writeHead(404).end();
  return s.writeHead(200,{'Content-Type':'text/javascript'}).end(await readFile(file));
 }catch{s.writeHead(500).end();}
});
await new Promise(r=>http.listen(0,'127.0.0.1',r));
try{
 const proc=spawn(CHROME_PATH,['--no-sandbox','--headless','--use-gl=angle','--use-angle=swiftshader',
 '--enable-unsafe-swiftshader','--disable-background-networking','--virtual-time-budget=12000','--dump-dom','http://127.0.0.1:'+http.address().port+'/'],{stdio:['ignore','pipe','ignore']});
 const chunks=[];proc.stdout.on('data',b=>chunks.push(b));const stop=setTimeout(()=>proc.kill(),35000);
 try{const [exit]=await once(proc,'exit');assert.equal(exit,0);const output=Buffer.concat(chunks).toString();
 const status=output.match(/<output id="proof">([^<]*)<\/output>/)?.[1];assert.match(status??'',/^UTURN_MESH_WEBGL_PASS /);console.log(status);
 }finally{clearTimeout(stop);}
}finally{await new Promise(r=>http.close(r));}
