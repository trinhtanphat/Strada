import fs from 'node:fs';
import path from 'node:path';
const [dir='dist']=process.argv.slice(2);
const source=fs.readFileSync(path.join(dir,'index.html'),'utf8');
if(source.split('<html lang="en">').length!==2||!/src="\.\/assets\/index-[\w-]+\.js"/.test(source))throw Error('Expected pinned Vite output; run npm run build first.');
const html=source.replace('<html lang="en">','<html lang="vi" data-qs3d-training="1">').replace(/<title>[^<]*<\/title>/,'<title>STRADA | Tap lai duong truong</title>');
fs.writeFileSync(path.join(dir,'tap-lai.html'),html);
console.log('TRAINING_PAGE '+path.join(dir,'tap-lai.html'));
