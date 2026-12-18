import path from 'node:path';
import {build} from 'vite';
await build({base:'./',configFile:false,publicDir:false,build:{outDir:'dist-closed-practice',rollupOptions:{input:{'tap-quay-dau':path.resolve('tap-quay-dau.html')}}}});
