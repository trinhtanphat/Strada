import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {buildPacks} from './site-packs.mjs';
import {packedModels} from '../src/asset.js';
// Compose only the pinned upstream STRADA build; generated files stay out of Git.
// Usage: node tools/qs3d-compose-upstream-packs.mjs <baseline-dist> <empty scratch parent>
// The scratch parent must already exist. Its dist subdirectory must not exist.
const [input,output,...extra]=process.argv.slice(2);
assert(input&&output&&!extra.length,'expected baseline dist and empty scratch parent');
const [source,root]=await Promise.all([fs.realpath(input),fs.realpath(output)]);
const nested=(a,b)=>a.toLowerCase()===b.toLowerCase()||b.toLowerCase().startsWith(a.toLowerCase()+path.sep);
assert(!nested(source,root)&&!nested(root,source),'source and destination must be independent');
assert(!/(?:^|[\\/])ProgramData(?:[\\/]|$)/i.test(root),'do not assemble in a live service directory');
assert((await fs.stat(root)).isDirectory(),'output parent must be a directory');
const out=path.join(root,'dist');
let exists=false;try{await fs.stat(out);exists=true}catch(e){assert.equal(e.code,'ENOENT')};assert(!exists,'isolated destination already exists');
const sha=v=>createHash('sha256').update(v).digest('hex');
const old=await fs.readFile(path.join(source,'index.html'));
assert.equal(sha(old),'1ba830631878b0faab8c5938d5f110b517b819250248fe5c0a7a93e30af08506');
const sh=old.toString('utf8');assert.equal(sh.split('</head>').length,2);assert(!sh.includes('strada-packs'));
const chunks=await buildPacks(source);
const packedHtml=Buffer.from(sh.replace('</head>','  '+chunks.markup.join('\n  ')+'\n</head>'));
const json=JSON.parse(packedHtml.toString().match(/<script type="application\/json" id="strada-packs">([^<]+)<\/script>/)[1]);
assert.deepEqual(json,chunks.manifest);
await fs.cp(source,out,{recursive:true,errorOnExist:true,force:false});
await fs.writeFile(path.join(out,'direct.html'),old,{flag:'wx'});
await fs.writeFile(path.join(out,'index.html'),packedHtml);
for(const [name,bytes] of chunks.content)await fs.writeFile(path.join(out,name),bytes,{flag:'wx'});
const readLog=new Set();
const packed=packedModels(json, async url=>{
 assert(/^\.[/][\w./-]+$/.test(url)&&!url.includes('..'));assert(!readLog.has(url),'duplicate pack read');
 readLog.add(url);return new Response(await fs.readFile(path.join(out,url)));
});
const rows=[];
for(const [n,[group,offset,len]] of Object.entries(json.files)){
 const [url,total]=json.groups[group];
 const original=await fs.readFile(path.join(source,n)),direct=await fs.readFile(path.join(out,n));
 assert.equal(len,original.length);
 assert(original.equals(direct),'direct fallback changed '+n);
 const zipped=chunks.content.get(url.slice(2));const buf=gunzipSync(zipped);
 assert.equal(buf.length,total);assert(buf.subarray(offset,offset+len).equals(original),'gzip slice mismatch '+n);
 const live=Buffer.from(await (await packed('./'+n)).arrayBuffer());
 assert(live.equals(original),'actual runtime pack decoder mismatch '+n);
 rows.push({name:n,bytes:len,sha256:sha(live)});
}
assert.equal(rows.length,28);assert.equal(readLog.size,7);
async function walk(dir){return (await Promise.all((await fs.readdir(dir,{withFileTypes:true})).map(async f=>f.isDirectory()?walk(path.join(dir,f.name)):[path.join(dir,f.name)]))).flat()}
const baseline=(await walk(source)).map(x=>path.relative(source,x));
const originalFiles=await Promise.all(baseline.filter(x=>x!=='index.html').map(async x=>{
 const a=await fs.readFile(path.join(source,x)),b=await fs.readFile(path.join(out,x));assert(a.equals(b),x+' changed');
 return {path:x,bytes:a.length,sha256:sha(a)};
}));
assert.equal(baseline.length,70);assert.equal((await walk(out)).length,78);
const groups=json.groups.map(([url,raw,count],i)=>{const b=chunks.content.get(url.slice(2));return {url,raw,wire:b.length,sha256:sha(b),count,startup:i<5}});
const receipt={upstream:'49c6e860c5370dbeac152e8b1a59f57cb88c219a',baseHtml:sha(old),packedHtml:sha(packedHtml),fallback:'direct.html',fallbackSha:sha(old),originalFilesUnchanged:originalFiles.length,filesInDist:78,groups,
 decodedModelCount:rows.length,rows,originalFiles,allModelRaw:groups.reduce((a,b)=>a+b.raw,0),allModelWire:groups.reduce((a,b)=>a+b.wire,0),firstLoadSavings:groups.filter(g=>g.startup).reduce((a,b)=>a+b.raw-b.wire,0)};
await fs.writeFile(path.join(root,'pack-closure-receipt.json'),JSON.stringify(receipt,null,2)+'\n');
console.log(JSON.stringify({path:out,baseHtml:receipt.baseHtml,packedHtml:receipt.packedHtml,fallback:receipt.fallback,filesInDist:receipt.filesInDist,originalFilesUnchanged:receipt.originalFilesUnchanged,decodedModelCount:receipt.decodedModelCount,allModelRaw:receipt.allModelRaw,allModelWire:receipt.allModelWire,firstLoadSavings:receipt.firstLoadSavings}));