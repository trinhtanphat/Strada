import { readdirSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
const [prior,built,out]=process.argv.slice(2).map(p=>resolve(p))
if(!prior||!built||!out||out===prior||out===built) throw Error('Expected distinct prior, build, output folders')
const original=readFileSync(join(prior,'index.html'),'utf8')
const vite=readFileSync(join(built,'index.html'),'utf8')
const js= vite.match(/<script type="module" crossorigin src="\.\/(assets\/index-[\w-]+\.js)">/i)?.[1]
const css=vite.match(/<link rel="stylesheet" crossorigin href="\.\/(assets\/index-[\w-]+\.css)">/i)?.[1]
const pre=/((<script type="application\/json" id="strada-packs">)([\s\S]*?)<\/script>)/
if(!js||!css||!pre.test(original)||!readFileSync(join(built,js),'utf8').includes('strada-packs'))throw Error('Unknown fixed HTML/pack closure')
const idx=original.replace(/(src="\.\/)assets\/index-[\w-]+\.js"/,'$1'+js+'"').replace(/(href="\.\/)assets\/index-[\w-]+\.css"/,'$1'+css+'"')
if(original===idx||original.match(pre)[0]!==idx.match(pre)[0])throw Error('Pack manifest changed')
const packs=JSON.parse(original.match(pre)[3]), assetUrls=packs.packs??packs.groups
if(!Array.isArray(assetUrls)||assetUrls.length!==7)throw Error('Expected seven model packs, known keys: '+Object.keys(packs))
mkdirSync(join(out,'assets'),{recursive:true})
writeFileSync(join(out,'index.html'),idx)
for(const f of [js,css])copyFileSync(join(built,f),join(out,f))
const sha=(path)=>createHash('sha256').update(readFileSync(path)).digest('hex')
const describe=(files,root)=>Object.fromEntries(files.map(f=>[f,sha(join(root,f))]))
const packFiles=readdirSync(join(prior,'models')).filter(f=>/^set-.*\.bin$/.test(f)).map(f=>'models/'+f).sort()
if(packFiles.length!==7)throw Error('Not all model packs exist')
const result={overlay:describe(['index.html',js,css],out),retain:describe(['direct.html','tap-lai.html',...packFiles],prior)}
writeFileSync(join(out,'sharp-closure.json'),JSON.stringify(result,null,2)+'\n')
console.log(JSON.stringify(result,null,2))
