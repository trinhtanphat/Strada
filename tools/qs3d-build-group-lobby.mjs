import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
const [root,out]=process.argv.slice(2);
assert(root&&out&&path.resolve(root)!==path.resolve(out),'Input and output must be separate');
const from=p=>fs.readFileSync(path.join(root,p));
const sha=b=>createHash('sha256').update(b).digest('hex');
const html=from('index.html').toString(),rel='assets/index-CobbB2bV.js';
const js=from(rel);
assert.equal(sha(js),'5664ad68fd640b8892357876c93130e026ab07829e14fa5f2eb38441f123e7c9','Unexpected audited stock bundle');
function replace(text,from,to){assert.equal(text.split(from).length,2,from);return text.replace(from,to)}
const patched=replace(js.toString(),'this.ready=!0,this.duo.ready(),','this.ready=!0,this.duo.ready(),import("/assets/qs3d-group-lobby.mjs").then(m=>m.mountGroupLobby(this)).catch(()=>{document.getElementById("group-status").textContent="Không tải được phòng lái nhóm."}),');
const name='assets/qs3d-group-game-'+sha(patched).slice(0,12)+'.js';
const shell=replace(replace(replace(html,'./'+rel,'./'+name),'</head>','<link rel="stylesheet" href="/assets/qs3d-group-lobby.css"><meta name="referrer" content="no-referrer"></head>'),'</body>','<div id="group-lobby"><a href="/">← Strada</a><p id="group-status" role="status">Đang tải phòng lái nhóm…</p></div></body>');
const write=(file,data)=>{const p=path.join(out,file);fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,data)};
write('phong-lai.html',shell);write(name,patched);
for(const file of ['qs3d-group-lobby.mjs','qs3d-group-lobby.css','qs3d-group-ghosts.mjs'])write('assets/'+file,fs.readFileSync(new URL('../browser/'+file,import.meta.url)));
console.log(JSON.stringify({stock:sha(js),shell:sha(shell),game:name,sha:sha(patched)}));