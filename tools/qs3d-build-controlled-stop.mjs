import path from 'node:path';
import {build} from 'vite';
await build({base:'./',configFile:false,publicDir:false,build:{outDir:'dist-controlled-stop',rollupOptions:{input:{'tap-dung-truoc-vach':path.resolve('tap-dung-truoc-vach.html')}}}});