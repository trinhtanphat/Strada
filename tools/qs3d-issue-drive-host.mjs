import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {hostIssuer} from '../server/qs3d-private-drive.mjs';
const directory=process.argv[2];
if(!directory||!path.isAbsolute(directory))throw Error('Pass one absolute operator-only directory path');
const root=fs.realpathSync(fileURLToPath(new URL('../',import.meta.url)));
const folder=fs.realpathSync(directory);
const rel=path.relative(root,folder);
if(!rel||(!rel.startsWith('..'+path.sep)&&!path.isAbsolute(rel)))throw Error('Do not put credentials in the source checkout');
if(!fs.lstatSync(directory).isDirectory()||fs.lstatSync(directory).isSymbolicLink())throw Error('Expected a real directory');
if(process.platform==='win32'){
 if(process.env.STRADA_PRIVATE_DRIVE_ACK_WINDOWS_ACL!=='1')throw Error('Restrict NTFS ACL to the operator first, then set STRADA_PRIVATE_DRIVE_ACK_WINDOWS_ACL=1');
}else if((fs.statSync(folder).mode&0o077)!==0)throw Error('Restrict permissions to owner before issuing credentials');
const keyFile=path.join(folder,'host-token.txt');
const hashFile=path.join(folder,'host-sha256.txt');
if(fs.existsSync(keyFile)||fs.existsSync(hashFile))throw Error('Credentials already exist; use a fresh restricted directory for rotation');
const issue=hostIssuer();
fs.writeFileSync(keyFile,issue.token+'\n',{mode:0o600,flag:'wx'});
try{fs.writeFileSync(hashFile,issue.hash+'\n',{mode:0o600,flag:'wx'});}
catch(err){fs.unlinkSync(keyFile);throw err}
console.log('Issued an independent host token and digest in the operator directory. No credentials printed.');
