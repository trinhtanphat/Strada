import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const [input,output]=process.argv.slice(2);
assert(input&&output&&path.resolve(input)!==path.resolve(output),'Specify separate origin input/output');
const source=fs.readFileSync(input,'utf8');
function replace(s,a,b){assert.equal(s.split(a).length,2,'Unexpected signed origin: '+a);return s.replace(a,b)}
let out=replace(source,"import {createPrivateDrive}", "import {createGroupOverlay} from '../server/qs3d-group-opt-in.mjs';\nimport {configuredGroupSeats} from '../server/qs3d-group-drive.mjs';\nimport {createPrivateDrive}");
out=replace(out,"let drive;","let drive,group;\nconst groupEnable=process.env.STRADA_GROUP_DRIVE_ENABLE??'0';\nif(!['0','1'].includes(groupEnable)||(groupEnable==='1'&&enable!=='1'))throw Error('Group requires explicit opt-in and configured Private Drive authority');");
out=replace(out,"drive=createPrivateDrive({origin,dbPath,hostHash:fs.readFileSync(digestFile,'utf8').trim(),trustTunnelIP:trust==='1'});",`const hostHash=fs.readFileSync(digestFile,'utf8').trim();
 drive=createPrivateDrive({origin,dbPath,hostHash,trustTunnelIP:trust==='1'});
 if(groupEnable==='1'){
  const overlay=process.env.STRADA_GROUP_DRIVE_OVERLAY,drainFile=process.env.STRADA_GROUP_DRIVE_DRAIN_FILE;
  if(!overlay||!path.isAbsolute(overlay)||localToStatic(overlay))throw Error('Separate absolute group overlay required');
  if(!drainFile||!path.isAbsolute(drainFile)||localToStatic(drainFile))throw Error('Group maintenance guard must stay outside static serving');
  const groupTrust=process.env.STRADA_GROUP_DRIVE_TRUST_TUNNEL_IP??'0';
  if(groupTrust!=='1')throw Error('Explicit validated group-only tunnel IP trust is required');
  group=createGroupOverlay({overlay,origin,operatorHash:hostHash,maxSeats:configuredGroupSeats(process.env.STRADA_GROUP_DRIVE_MAX_SEATS),trustTunnelIP:true,drainFile});
 }`);
out=replace(out,"try{await route(req,res)}","try{if(!group||!await group(req,res))await route(req,res)}");
fs.writeFileSync(output,out);