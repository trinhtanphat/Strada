import fs from 'node:fs';import crypto from 'node:crypto';import assert from 'node:assert/strict';import {join} from 'node:path';
const [dist,poster]=process.argv.slice(2);const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const tagBlock=[
 '<meta name="referrer" content="no-referrer">',
 '<meta name="description" content="Take the wheel on a 24 km drive from an alpine lake to the Italian coast. Three sports cars, six stages, time trials and racing.">',
 '<meta property="og:type" content="website">',
 '<meta property="og:title" content="Strada — Passo Sera">',
 '<meta property="og:description" content="Drive the 24 km mountain road to Punta Stella in your browser.">',
 '<meta property="og:url" content="https://strada.qs3d.site/">',
 '<meta property="og:image" content="https://strada.qs3d.site/strada.png">',
 '<meta property="og:image:width" content="1440">',
 '<meta property="og:image:height" content="810">',
 '<meta property="og:image:alt" content="Corsa 6S in the morning light on the forest road">',
 '<meta name="twitter:card" content="summary_large_image">'
];
const img=fs.readFileSync(poster);assert(img.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])));assert.equal(img.readUInt32BE(16),1440);assert.equal(img.readUInt32BE(20),810);
const blob=crypto.createHash('sha1').update('blob '+img.length+'\0').update(img).digest('hex');assert.equal(blob,'e5aa8a10b2c091ff69206304dc34f9a6f3efb7ba');
const notices=[['Three.js','THREE-LICENSE.txt'],['QR Code Generator','QR-LICENSE.txt']].map(([name,p])=>name+'\n'+fs.readFileSync(join(dist,'licenses',p),'utf8').trim()).join('\n\n');assert(!notices.includes('-->'));const block=tagBlock.map(x=>'  '+x).join('\n')+'\n  <!-- '+notices+'\n  -->\n';
let results={poster:sha(img),documents:{}};
for(const f of ['index.html','direct.html']){
 const path=join(dist,f),input=fs.readFileSync(path,'utf8');assert(input.includes('</head>'));assert(!input.includes('property="og:image"'));assert(!input.includes('__CF$cv$params'));
 const output=input.replace('</head>',block+'</head>'); assert.equal(output.slice(output.indexOf('</head>')),input.slice(input.indexOf('</head>'))); assert.deepEqual([...output.matchAll(/<script\b[^>]*>[\s\S]*?<\/script>/g)].map(x=>x[0]),[...input.matchAll(/<script\b[^>]*>[\s\S]*?<\/script>/g)].map(x=>x[0]));
 fs.writeFileSync(path,output);results.documents[f]={before:sha(input),after:sha(output),bodyEqual:true,scriptsEqual:true,addedLines:block.split('\n').length-1};
}
fs.writeFileSync(join(dist,'strada.png'),img);console.log(JSON.stringify(results));
