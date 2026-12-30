// Prepara uma vitrine sem banco real. Sem envio para serviços externos.
import {execFileSync} from 'node:child_process'
import {readFileSync,readdirSync} from 'node:fs'
import {build,preview} from 'vite'
const mode=process.argv[2]
const run=(...args)=>execFileSync(process.execPath,args,{stdio:'inherit'})
if(mode==='prepare'){
 if(execFileSync('git',['branch','--show-current'],{encoding:'utf8'}).trim()==='main')throw Error('Use uma branch de revisão.')
 process.env.VITE_SUPABASE_URL=''
 process.env.VITE_SUPABASE_ANON_KEY=''
 process.env.VITE_SUPABASE_PUBLISHABLE_KEY=''
 process.env.VITE_CHECKOUT_ENABLED='false'
 run('node_modules/typescript/bin/tsc','--noEmit')
 for(const name of ['check','db','edge','backup','reload','browser','auth'])run('tests/'+name+'.mjs')
 await build({configLoader:'runner',logLevel:'error'})
 for(const file of readdirSync('dist/assets').filter(f=>f.endsWith('.js'))){
  if(readFileSync('dist/assets/'+file,'utf8').includes('lydxjkgnlvqmezjhzxhl'))throw Error('Referência de produção detectada')
 }
 run('scripts/release.mjs','stage')
}else if(mode==='rollback')run('scripts/release.mjs','rollback')
else if(mode==='serve'){
 const {active}=JSON.parse(readFileSync('.sf-releases/active.json'))
 if(!/^[a-f0-9-]{36}$/.test(active.id))throw Error('Diretório inválido')
 const server=await preview({configLoader:'runner',build:{outDir:'.sf-releases/'+active.id},preview:{host:'127.0.0.1',port:5190,strictPort:true}})
 server.printUrls()
}else throw Error('Use prepare, serve ou rollback')
